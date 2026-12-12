// Music samples, index 14: Vorbis I audio packets (mono) without Ogg framing. Group 0 file 0 holds one setup shared
// by every sample; each other group is one sample (file 0). The decoding (codebooks, floor 1, residue, IMDCT,
// windows, overlap-add) follows the public Vorbis I specification and is our own code; the container layout below
// is the game client's.
//
// Setup = the Vorbis setup header without its packet type and "vorbis" tag, preceded by two 4-bit block size
// exponents (short, long); a sample = s32 rate, s32 sample count, s32 loop start, s32 loop end (negative = ~end and
// a back-and-forth loop), s32 packet count, then each packet with a 255-continued length.

import type { MusicSample } from '../shared';

class Bits {
  private p = 0;
  private bit = 0;
  constructor(private readonly b: Uint8Array) {}
  read(n: number): number {
    let v = 0;
    let shift = 0;
    while (n > 0) {
      const take = Math.min(n, 8 - this.bit);
      const byte = this.b[this.p] ?? 0;
      v |= ((byte >> this.bit) & ((1 << take) - 1)) << shift;
      shift += take;
      n -= take;
      this.bit += take;
      if (this.bit === 8) {
        this.bit = 0;
        this.p++;
      }
    }
    return v >>> 0;
  }
  flag(): boolean {
    return this.read(1) === 1;
  }
}

function ilog(x: number): number {
  let n = 0;
  while (x > 0) {
    n++;
    x >>>= 1;
  }
  return n;
}

function float32Unpack(x: number): number {
  const mantissa = x & 0x1fffff;
  const exponent = (x >>> 21) & 0x3ff;
  return (x & 0x80000000 ? -mantissa : mantissa) * 2 ** (exponent - 788);
}

/** Largest r with r^dims <= entries. */
export function lookup1Values(entries: number, dims: number): number {
  let r = Math.floor(entries ** (1 / dims)) + 1;
  while (r ** dims > entries) r--;
  return r;
}

interface Codebook {
  dims: number;
  /** Decode tree: tree[2 * node + bit] = child node, or ~entry for a leaf (0 = no child). */
  tree: Int32Array;
  /** VQ vectors, dims per entry; null when the book has no lookup. */
  vq: Float32Array | null;
  /** The only used entry of a single-entry book, else -1. */
  single: number;
}

function buildTree(lengths: Uint8Array): { tree: Int32Array; single: number } {
  // Vorbis assigns each entry, in order, the lowest unused codeword of its length that no other codeword prefixes.
  const used = lengths.reduce((n, l) => n + (l > 0 ? 1 : 0), 0);
  if (used === 1) return { tree: new Int32Array(2), single: lengths.findIndex((l) => l > 0) };
  const left: number[] = [0];
  const right: number[] = [0];
  const full: boolean[] = [false];
  const leaf: number[] = [-1];
  const child = (node: number, bit: number): number => {
    const arr = bit ? right : left;
    if (arr[node] === 0) {
      arr[node] = left.length;
      left.push(0);
      right.push(0);
      full.push(false);
      leaf.push(-1);
    }
    return arr[node]!;
  };
  const insert = (node: number, depth: number, len: number, entry: number): boolean => {
    if (full[node] || leaf[node]! >= 0) return false;
    if (depth === len) {
      if (left[node] !== 0 || right[node] !== 0) return false;
      leaf[node] = entry;
      full[node] = true;
      return true;
    }
    const ok = insert(child(node, 0), depth + 1, len, entry) || insert(child(node, 1), depth + 1, len, entry);
    if (ok) full[node] = left[node] !== 0 && right[node] !== 0 && full[left[node]!]! && full[right[node]!]!;
    return ok;
  };
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i]! > 0 && !insert(0, 0, lengths[i]!, i)) throw new Error('vorbis: overspecified codebook');
  }
  const tree = new Int32Array(left.length * 2);
  for (let n = 0; n < left.length; n++) {
    for (const [bit, arr] of [[0, left], [1, right]] as const) {
      const c = arr[n]!;
      tree[n * 2 + bit] = c === 0 ? 0 : leaf[c]! >= 0 ? ~leaf[c]! : c;
    }
  }
  return { tree, single: -1 };
}

function readCodebook(r: Bits): Codebook {
  r.read(24); // sync pattern
  const dims = r.read(16);
  const entries = r.read(24);
  const lengths = new Uint8Array(entries);
  if (r.flag()) {
    let len = r.read(5) + 1;
    for (let i = 0; i < entries; len++) {
      const n = r.read(ilog(entries - i));
      for (let j = 0; j < n && i < entries; j++) lengths[i++] = len;
    }
  } else {
    const sparse = r.flag();
    for (let i = 0; i < entries; i++) lengths[i] = sparse && !r.flag() ? 0 : r.read(5) + 1;
  }
  const { tree, single } = buildTree(lengths);
  let vq: Float32Array | null = null;
  const lookup = r.read(4);
  if (lookup === 1 || lookup === 2) {
    const min = float32Unpack(r.read(32));
    const delta = float32Unpack(r.read(32));
    const bits = r.read(4) + 1;
    const sequence = r.flag();
    const count = lookup === 1 ? lookup1Values(entries, dims) : entries * dims;
    const mult = new Uint32Array(count);
    for (let i = 0; i < count; i++) mult[i] = r.read(bits);
    vq = new Float32Array(entries * dims);
    for (let e = 0; e < entries; e++) {
      let last = 0;
      let divisor = 1;
      for (let d = 0; d < dims; d++) {
        const off = lookup === 1 ? Math.floor(e / divisor) % count : e * dims + d;
        const v = mult[off]! * delta + min + last;
        vq[e * dims + d] = v;
        if (sequence) last = v;
        divisor *= count;
      }
    }
  } else if (lookup !== 0) throw new Error(`vorbis: lookup type ${lookup}`);
  return { dims, tree, vq, single };
}

function decodeEntry(book: Codebook, r: Bits): number {
  if (book.single >= 0) {
    r.read(1);
    return book.single;
  }
  let node = 0;
  for (;;) {
    const next = book.tree[node * 2 + r.read(1)]!;
    if (next < 0) return ~next;
    if (next === 0) return -1;
    node = next;
  }
}

interface Floor1 {
  partitionClass: number[];
  classDims: number[];
  classSubBits: number[];
  classMaster: number[];
  subBooks: number[][];
  multiplier: number;
  xs: number[];
  /** Indexes of xs in ascending x, and each point's low / high neighbour. */
  order: number[];
  low: number[];
  high: number[];
}

function readFloor(r: Bits): Floor1 {
  const type = r.read(16);
  if (type !== 1) throw new Error(`vorbis: floor type ${type}`);
  const partitions = r.read(5);
  const partitionClass: number[] = [];
  let classes = 0;
  for (let i = 0; i < partitions; i++) {
    const c = r.read(4);
    partitionClass.push(c);
    classes = Math.max(classes, c + 1);
  }
  const classDims: number[] = [];
  const classSubBits: number[] = [];
  const classMaster: number[] = [];
  const subBooks: number[][] = [];
  for (let c = 0; c < classes; c++) {
    classDims.push(r.read(3) + 1);
    const sub = r.read(2);
    classSubBits.push(sub);
    classMaster.push(sub ? r.read(8) : -1);
    const books: number[] = [];
    for (let j = 0; j < 1 << sub; j++) books.push(r.read(8) - 1);
    subBooks.push(books);
  }
  const multiplier = r.read(2) + 1;
  const rangeBits = r.read(4);
  const xs = [0, 1 << rangeBits];
  for (const c of partitionClass) for (let j = 0; j < classDims[c]!; j++) xs.push(r.read(rangeBits));
  const order = xs.map((_, i) => i).sort((a, b) => xs[a]! - xs[b]!);
  const low: number[] = [0, 0];
  const high: number[] = [0, 0];
  for (let i = 2; i < xs.length; i++) {
    let lo = 0;
    let hi = 1;
    let loX = -1;
    let hiX = 1 << 30;
    for (let j = 0; j < i; j++) {
      if (xs[j]! < xs[i]! && xs[j]! > loX) {
        lo = j;
        loX = xs[j]!;
      }
      if (xs[j]! > xs[i]! && xs[j]! < hiX) {
        hi = j;
        hiX = xs[j]!;
      }
    }
    low.push(lo);
    high.push(hi);
  }
  return { partitionClass, classDims, classSubBits, classMaster, subBooks, multiplier, xs, order, low, high };
}

interface Residue {
  type: number;
  begin: number;
  end: number;
  partitionSize: number;
  classifications: number;
  classBook: number;
  books: Int32Array;
}

function readResidue(r: Bits): Residue {
  const type = r.read(16);
  if (type > 2) throw new Error(`vorbis: residue type ${type}`);
  const begin = r.read(24);
  const end = r.read(24);
  const partitionSize = r.read(24) + 1;
  const classifications = r.read(6) + 1;
  const classBook = r.read(8);
  const cascade: number[] = [];
  for (let c = 0; c < classifications; c++) {
    const lowBits = r.read(3);
    const highBits = r.flag() ? r.read(5) : 0;
    cascade.push((highBits << 3) | lowBits);
  }
  const books = new Int32Array(classifications * 8);
  for (let c = 0; c < classifications; c++) for (let p = 0; p < 8; p++) books[c * 8 + p] = cascade[c]! & (1 << p) ? r.read(8) : -1;
  return { type, begin, end, partitionSize, classifications, classBook, books };
}

interface Mapping {
  mux: number;
  floors: number[];
  residues: number[];
}

function readMapping(r: Bits): Mapping {
  r.read(16); // type 0
  const submaps = r.flag() ? r.read(4) + 1 : 1;
  if (r.flag()) r.read(8); // coupling steps; a mono stream carries no channel pairs
  r.read(2);
  const mux = submaps > 1 ? r.read(4) : 0;
  const floors: number[] = [];
  const residues: number[] = [];
  for (let i = 0; i < submaps; i++) {
    r.read(8);
    floors.push(r.read(8));
    residues.push(r.read(8));
  }
  return { mux, floors, residues };
}

export interface VorbisSetup {
  readonly blockSizes: readonly [number, number];
  readonly books: readonly Codebook[];
  readonly floors: readonly Floor1[];
  readonly residues: readonly Residue[];
  readonly mappings: readonly Mapping[];
  readonly modes: readonly { long: boolean; mapping: number }[];
}

/** Index 14 group 0 file 0. */
export function decodeVorbisSetup(bytes: Uint8Array): VorbisSetup {
  const r = new Bits(bytes);
  const short = 1 << r.read(4);
  const long = 1 << r.read(4);
  const books = Array.from({ length: r.read(8) + 1 }, () => readCodebook(r));
  const times = r.read(6) + 1;
  for (let i = 0; i < times; i++) r.read(16);
  const floors = Array.from({ length: r.read(6) + 1 }, () => readFloor(r));
  const residues = Array.from({ length: r.read(6) + 1 }, () => readResidue(r));
  const mappings = Array.from({ length: r.read(6) + 1 }, () => readMapping(r));
  const modes = Array.from({ length: r.read(6) + 1 }, () => {
    const long = r.flag();
    r.read(16);
    r.read(16);
    return { long, mapping: r.read(8) };
  });
  return { blockSizes: [short, long], books, floors, residues, mappings, modes };
}

// ---- IMDCT: N outputs from N/2 coefficients, y[n] = sum X[k] cos(2 pi / N (n + 1/2 + N/4)(k + 1/2)), via a
// DCT-IV of size M = N/2 computed with an M/2-point complex FFT (pre- and post-twiddle).

interface ImdctPlan {
  n: number;
  twRe: Float64Array; // e^{-i pi (k + 1/8) / M}
  twIm: Float64Array;
  fftRe: Float64Array; // e^{-2 pi i j / (M/2)}
  fftIm: Float64Array;
  bitrev: Uint32Array;
}

const plans = new Map<number, ImdctPlan>();

function plan(n: number): ImdctPlan {
  let p = plans.get(n);
  if (p) return p;
  const m = n >> 1;
  const q = m >> 1;
  const twRe = new Float64Array(q);
  const twIm = new Float64Array(q);
  for (let k = 0; k < q; k++) {
    const a = (-Math.PI * (k + 0.125)) / m;
    twRe[k] = Math.cos(a);
    twIm[k] = Math.sin(a);
  }
  const fftRe = new Float64Array(q >> 1);
  const fftIm = new Float64Array(q >> 1);
  for (let j = 0; j < q >> 1; j++) {
    fftRe[j] = Math.cos((-2 * Math.PI * j) / q);
    fftIm[j] = Math.sin((-2 * Math.PI * j) / q);
  }
  const bits = ilog(q - 1);
  const bitrev = new Uint32Array(q);
  for (let i = 0; i < q; i++) {
    let v = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) v |= 1 << (bits - 1 - b);
    bitrev[i] = v;
  }
  p = { n, twRe, twIm, fftRe, fftIm, bitrev };
  plans.set(n, p);
  return p;
}

/** In-place IMDCT: coef holds N/2 coefficients; out gets N samples. */
export function imdct(coef: Float32Array | Float64Array, out: Float32Array | Float64Array, n: number): void {
  const p = plan(n);
  const m = n >> 1;
  const q = m >> 1;
  const re = new Float64Array(q);
  const im = new Float64Array(q);
  for (let k = 0; k < q; k++) {
    const a = coef[2 * k]!;
    const b = coef[m - 1 - 2 * k]!;
    const j = p.bitrev[k]!;
    re[j] = a * p.twRe[k]! - b * p.twIm[k]!;
    im[j] = a * p.twIm[k]! + b * p.twRe[k]!;
  }
  for (let size = 2; size <= q; size <<= 1) {
    const half = size >> 1;
    const step = q / size;
    for (let start = 0; start < q; start += size) {
      for (let j = 0; j < half; j++) {
        const wr = p.fftRe[j * step]!;
        const wi = p.fftIm[j * step]!;
        const i0 = start + j;
        const i1 = i0 + half;
        const xr = re[i1]! * wr - im[i1]! * wi;
        const xi = re[i1]! * wi + im[i1]! * wr;
        const yr = re[i0]!;
        const yi = im[i0]!;
        re[i1] = yr - xr;
        im[i1] = yi - xi;
        re[i0] = yr + xr;
        im[i0] = yi + xi;
      }
    }
  }
  // u = DCT-IV of the coefficients: u[2j] = Re Z[j], u[M - 1 - 2j] = -Im Z[j].
  const u = new Float64Array(m);
  for (let j = 0; j < q; j++) {
    const zr = re[j]! * p.twRe[j]! - im[j]! * p.twIm[j]!;
    const zi = re[j]! * p.twIm[j]! + im[j]! * p.twRe[j]!;
    u[2 * j] = zr;
    u[m - 1 - 2 * j] = -zi;
  }
  const h = m >> 1;
  for (let i = 0; i < h; i++) out[i] = u[i + h]!;
  for (let i = h; i < 3 * h; i++) out[i] = -u[3 * h - 1 - i]!;
  for (let i = 3 * h; i < n; i++) out[i] = -u[i - 3 * h]!;
}

const INVERSE_DB = Float32Array.from({ length: 256 }, (_, i) => 1.0649863e-7 * (1 / 1.0649863e-7) ** (i / 255));

function renderLine(x0: number, y0: number, x1: number, y1: number, v: Float32Array, n: number): void {
  const dy = y1 - y0;
  const adx = x1 - x0;
  const base = Math.trunc(dy / adx);
  const sy = dy < 0 ? base - 1 : base + 1;
  const ady = Math.abs(dy) - Math.abs(base) * adx;
  let y = y0;
  let err = 0;
  if (x0 < n) v[x0]! *= INVERSE_DB[y]!;
  for (let x = x0 + 1; x < x1 && x < n; x++) {
    err += ady;
    if (err >= adx) {
      err -= adx;
      y += sy;
    } else y += base;
    v[x]! *= INVERSE_DB[y]!;
  }
}

/** Floor 1 decode + curve; multiplies v (n/2 values) by the curve. False when the floor is unused for the block. */
function applyFloor(f: Floor1, setup: VorbisSetup, r: Bits, v: Float32Array, half: number): boolean {
  if (!r.flag()) return false;
  const range = [256, 128, 86, 64][f.multiplier - 1]!;
  const ys: number[] = [r.read(ilog(range - 1)), r.read(ilog(range - 1))];
  for (const c of f.partitionClass) {
    const dims = f.classDims[c]!;
    const bits = f.classSubBits[c]!;
    let cval = bits ? decodeEntry(setup.books[f.classMaster[c]!]!, r) : 0;
    for (let j = 0; j < dims; j++) {
      const book = f.subBooks[c]![cval & ((1 << bits) - 1)]!;
      cval >>>= bits;
      ys.push(book >= 0 ? decodeEntry(setup.books[book]!, r) : 0);
    }
  }
  // Amplitude synthesis: each point predicted from its neighbours, the coded value an offset around it.
  const n = f.xs.length;
  const final = new Int32Array(n);
  const step2 = new Uint8Array(n);
  step2[0] = step2[1] = 1;
  final[0] = ys[0]!;
  final[1] = ys[1]!;
  for (let i = 2; i < n; i++) {
    const lo = f.low[i]!;
    const hi = f.high[i]!;
    const x = f.xs[i]!;
    const x0 = f.xs[lo]!;
    const x1 = f.xs[hi]!;
    const y0 = final[lo]!;
    const y1 = final[hi]!;
    const dy = y1 - y0;
    const off = Math.trunc((Math.abs(dy) * (x - x0)) / (x1 - x0));
    const predicted = dy < 0 ? y0 - off : y0 + off;
    const val = ys[i]!;
    const highRoom = range - predicted;
    const lowRoom = predicted;
    const room = (highRoom < lowRoom ? highRoom : lowRoom) * 2;
    if (val !== 0) {
      step2[lo] = step2[hi] = step2[i] = 1;
      if (val >= room) final[i] = highRoom > lowRoom ? val - lowRoom + predicted : predicted - val + highRoom - 1;
      else final[i] = val & 1 ? predicted - ((val + 1) >> 1) : predicted + (val >> 1);
    } else final[i] = predicted;
  }
  let hx = 0;
  let hy = final[0]! * f.multiplier;
  let lx = 0;
  for (let k = 1; k < n; k++) {
    const i = f.order[k]!;
    if (!step2[i]) continue;
    hx = f.xs[i]!;
    const y = final[i]! * f.multiplier;
    renderLine(lx, hy, hx, y, v, half);
    lx = hx;
    hy = y;
  }
  for (let x = hx; x < half; x++) v[x]! *= INVERSE_DB[hy]!;
  return true;
}

function decodeResidue(res: Residue, setup: VorbisSetup, r: Bits, v: Float32Array, half: number): void {
  const begin = Math.min(res.begin, half);
  const end = Math.min(res.end, half);
  const parts = Math.floor((end - begin) / res.partitionSize);
  if (parts <= 0) return;
  const classBook = setup.books[res.classBook]!;
  const perWord = classBook.dims;
  const classes = new Int32Array(parts + perWord);
  for (let pass = 0; pass < 8; pass++) {
    let p = 0;
    while (p < parts) {
      if (pass === 0) {
        let word = decodeEntry(classBook, r);
        for (let i = perWord - 1; i >= 0; i--) {
          classes[p + i] = word % res.classifications;
          word = Math.floor(word / res.classifications);
        }
      }
      for (let i = 0; i < perWord && p < parts; i++, p++) {
        const bookId = res.books[classes[p]! * 8 + pass]!;
        if (bookId < 0) continue;
        const book = setup.books[bookId]!;
        const vq = book.vq!;
        const dims = book.dims;
        const offset = begin + p * res.partitionSize;
        if (res.type === 0) {
          const step = res.partitionSize / dims;
          for (let j = 0; j < step; j++) {
            const e = decodeEntry(book, r);
            if (e < 0) return;
            for (let k = 0; k < dims; k++) v[offset + j + k * step]! += vq[e * dims + k]!;
          }
        } else {
          for (let j = 0; j < res.partitionSize; ) {
            const e = decodeEntry(book, r);
            if (e < 0) return;
            for (let k = 0; k < dims; k++) v[offset + j++]! += vq[e * dims + k]!;
          }
        }
      }
    }
  }
}

/** One index 14 sample (not group 0). */
export function decodeVorbisSample(setup: VorbisSetup, bytes: Uint8Array): MusicSample {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = dv.getInt32(0);
  const count = dv.getInt32(4);
  const loopStart = dv.getInt32(8);
  let loopEnd = dv.getInt32(12);
  const pingPong = loopEnd < 0;
  if (pingPong) loopEnd = ~loopEnd;
  const packets = dv.getInt32(16);
  let p = 20;
  const out = new Int16Array(Math.max(0, count));
  let written = 0;
  const [shortN, longN] = setup.blockSizes;
  const modeBits = ilog(setup.modes.length - 1);
  let prev: Float32Array | null = null;
  let prevN = 0;
  let prevUsed = false;
  let prevRight = 0; // end of the previous block's right slope
  for (let i = 0; i < packets && written < count; i++) {
    let len = 0;
    for (let c = 255; c === 255; ) len += c = bytes[p++]!;
    const r = new Bits(bytes.subarray(p, p + len));
    p += len;
    r.read(1);
    const mode = setup.modes[r.read(modeBits)]!;
    const n = mode.long ? longN : shortN;
    let prevFlag = false;
    let nextFlag = false;
    if (mode.long) {
      prevFlag = r.flag();
      nextFlag = r.flag();
    }
    const half = n >> 1;
    const leftStart = mode.long && !prevFlag ? (n >> 2) - (shortN >> 2) : 0;
    const leftN = mode.long && !prevFlag ? shortN >> 1 : half;
    const rightStart = mode.long && !nextFlag ? n - (n >> 2) - (shortN >> 2) : half;
    const rightN = mode.long && !nextFlag ? shortN >> 1 : half;
    const rightEnd = rightStart + rightN;

    const mapping = setup.mappings[mode.mapping]!;
    const spectrum = new Float32Array(half);
    const block = new Float32Array(n);
    const floor = setup.floors[mapping.floors[mapping.mux]!]!;
    // The floor is read first in the packet, applied after the residue.
    const curve = new Float32Array(half).fill(1);
    const used = applyFloor(floor, setup, r, curve, half);
    if (used) {
      decodeResidue(setup.residues[mapping.residues[mapping.mux]!]!, setup, r, spectrum, half);
      for (let k = 0; k < half; k++) spectrum[k]! *= curve[k]!;
      imdct(spectrum, block, n);
      for (let k = 0; k < leftStart; k++) block[k] = 0;
      for (let k = leftStart; k < leftStart + leftN; k++) {
        const s = Math.sin(((k - leftStart + 0.5) / leftN) * (Math.PI / 2));
        block[k]! *= Math.sin((Math.PI / 2) * s * s);
      }
      for (let k = rightStart; k < rightEnd; k++) {
        const s = Math.sin(((k - rightStart + 0.5) / rightN) * (Math.PI / 2) + Math.PI / 2);
        block[k]! *= Math.sin((Math.PI / 2) * s * s);
      }
      for (let k = rightEnd; k < n; k++) block[k] = 0;
    }
    if (prev) {
      // Output runs from the previous block's centre to this block's centre.
      const total = (prevN >> 2) + (n >> 2);
      const pcm = new Float32Array(total);
      if (prevUsed) for (let k = 0; k < prevRight - (prevN >> 1) && k < total; k++) pcm[k] = prev[(prevN >> 1) + k]!;
      if (used) for (let k = leftStart; k < half; k++) pcm[total - half + k]! += block[k]!;
      for (let k = 0; k < total && written < count; k++) {
        const s = Math.trunc(pcm[k]! * 32768);
        out[written++] = s < -32768 ? -32768 : s > 32767 ? 32767 : s;
      }
    }
    prev = block;
    prevN = n;
    prevUsed = used;
    prevRight = rightEnd;
  }
  return { sampleRate, samples: out, loopStart, loopEnd, pingPong };
}
