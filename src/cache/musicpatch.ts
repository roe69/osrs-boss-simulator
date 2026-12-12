// Music patches (instruments), index 15: one group per patch id (bank * 128 + program), file 0. Byte layout and
// the per-key rules are the game client's; this decoder is our own (docs/cache.md 11.1).
//
// Layout: three zero-terminated run-length lists (exclusive class, pan, envelope set), each followed by its value
// column; envelope-set table and point counts; a fourth run list for samples; per-key root pitch (two cumulative
// byte columns); per-run sample refs (varints); per-key values read run by run; envelope points; tuning bytes.

import type { MusicPatch, PatchKey, PatchShape } from '../shared';

/** Sample id and source of a key's sample ref. */
export function sampleOfRef(ref: number): { id: number; vorbis: boolean } {
  return { id: (ref - 1) >> 2, vorbis: ((ref - 1) & 1) !== 0 };
}

class Cursor {
  constructor(readonly b: Uint8Array, public p = 0) {}
  u8(): number {
    return this.b[this.p++]!;
  }
  s8(): number {
    return (this.b[this.p++]! << 24) >> 24;
  }
  /** Zero-terminated list of signed bytes (the terminator is consumed). */
  list(): number[] {
    const out: number[] = [];
    for (let c = this.b[this.p++]!; c !== 0; c = this.b[this.p++]!) out.push((c << 24) >> 24);
    return out;
  }
  varint(): number {
    let v = 0;
    let c = this.s8();
    for (; c < 0; c = this.s8()) v = (v | (c & 127)) << 7;
    return v | c;
  }
}

/** Steps through run lengths: next() is true when a new run starts at this key (a list past its end = one endless run). */
function runs(lengths: readonly number[]): () => boolean {
  let left = 0;
  let i = 0;
  return () => {
    const fresh = left === 0;
    if (fresh) left = i < lengths.length ? lengths[i++]! : -1;
    left--;
    return fresh;
  };
}

/** Floor division as the client rounds the curve steps. */
function floorDiv(a: number, b: number): number {
  return Math.floor(a / b);
}

/** Applies a key curve (pairs of key, level) to per-key values: f(key, level, value) -> new value. */
function applyCurve(curve: Int16Array, f: (value: number, level: number) => number, values: Int8Array | Uint8Array): void {
  let fromKey = curve[0]!;
  let fromLevel = curve[1]!;
  for (let k = 0; k < fromKey && k < 128; k++) values[k] = f(values[k]!, fromLevel);
  for (let i = 2; i < curve.length; i += 2) {
    const toKey = curve[i]!;
    const toLevel = curve[i + 1]!;
    const span = toKey - fromKey;
    let acc = fromLevel * span + (span >> 1);
    for (let k = fromKey; k < toKey && k < 128; k++) {
      values[k] = f(values[k]!, floorDiv(acc, span));
      acc += toLevel - fromLevel;
    }
    fromKey = toKey;
    fromLevel = toLevel;
  }
  for (let k = fromKey; k < 128; k++) values[k] = f(values[k]!, fromLevel);
}

export function decodeMusicPatch(bytes: Uint8Array): MusicPatch {
  const c = new Cursor(bytes);
  const exclRuns = c.list();
  const exclCol = c.p;
  c.p += exclRuns.length + 1;
  const panRuns = c.list();
  const panCol = c.p;
  c.p += panRuns.length + 1;
  const shapeRuns = c.list();

  // Which shape each shape run uses: 0 and 1 are the first two, later entries name an earlier one or a new one.
  const runShape = new Int32Array(shapeRuns.length + 1);
  let shapeCount = shapeRuns.length + 1;
  if (shapeRuns.length > 0) {
    runShape[1] = 1;
    let last = 1;
    shapeCount = 2;
    for (let i = 2; i < runShape.length; i++) {
      let v = c.u8();
      if (v === 0) last = shapeCount++;
      else {
        if (v <= last) v--;
        last = v;
      }
      runShape[i] = last;
    }
  }

  // Envelope point counts per shape, then the key-volume and key-pan curve point counts.
  const attack: (Int16Array | null)[] = [];
  const release: (Int16Array | null)[] = [];
  for (let s = 0; s < shapeCount; s++) {
    const a = c.u8();
    attack.push(a > 0 ? new Int16Array(a * 2) : null);
    const r = c.u8();
    const rel = r > 0 ? new Int16Array(r * 2 + 2) : null;
    if (rel) rel[1] = 64;
    release.push(rel);
  }
  const volCurveN = c.u8();
  const volCurve = volCurveN > 0 ? new Int16Array(volCurveN * 2) : null;
  const panCurveN = c.u8();
  const panCurve = panCurveN > 0 ? new Int16Array(panCurveN * 2) : null;
  const sampleRuns = c.list();

  // Root pitch: low byte column then high byte column, both cumulative, kept to 16 bits.
  const pitch = new Int32Array(128);
  let acc = 0;
  for (let k = 0; k < 128; k++) pitch[k] = acc += c.u8();
  acc = 0;
  for (let k = 0; k < 128; k++) pitch[k] = (pitch[k]! + ((acc += c.u8()) << 8)) & 0xffff;

  const refs = new Int32Array(128);
  let nextRun = runs(sampleRuns);
  let ref = 0;
  for (let k = 0; k < 128; k++) {
    if (nextRun()) ref = c.varint();
    pitch[k] = (pitch[k]! + (((ref - 1) & 2) << 14)) & 0xffff;
    refs[k] = ref;
  }

  // Per-key values below run only over keys that have a sample.
  const excl = new Int8Array(128);
  nextRun = runs(exclRuns);
  let col = exclCol;
  let v = 0;
  for (let k = 0; k < 128; k++) {
    if (refs[k] === 0) continue;
    if (nextRun()) v = ((bytes[col++]! << 24) >> 24) - 1;
    excl[k] = v;
  }
  const pan = new Uint8Array(128);
  nextRun = runs(panRuns);
  col = panCol;
  for (let k = 0; k < 128; k++) {
    if (refs[k] === 0) continue;
    if (nextRun()) v = (((bytes[col++]! << 24) >> 24) + 16) << 2;
    pan[k] = v;
  }
  const shapeOf = new Int32Array(128);
  nextRun = runs(shapeRuns);
  let runIndex = 0;
  let shape = 0;
  for (let k = 0; k < 128; k++) {
    if (refs[k] === 0) continue;
    if (nextRun()) shape = runShape[runIndex++]!;
    shapeOf[k] = shape;
  }
  const volume = new Int8Array(128);
  nextRun = runs(sampleRuns);
  v = 0;
  for (let k = 0; k < 128; k++) {
    if (nextRun() && refs[k]! > 0) v = c.u8() + 1;
    volume[k] = v;
  }
  const patchVolume = c.u8() + 1;

  // Envelope levels, curve levels, then positions (release before attack), as the file orders them.
  for (let s = 0; s < shapeCount; s++) {
    const a = attack[s];
    if (a) for (let i = 1; i < a.length; i += 2) a[i] = c.s8();
    const r = release[s];
    if (r) for (let i = 3; i < r.length - 2; i += 2) r[i] = c.s8();
  }
  if (volCurve) for (let i = 1; i < volCurve.length; i += 2) volCurve[i] = c.s8();
  if (panCurve) for (let i = 1; i < panCurve.length; i += 2) panCurve[i] = c.s8();
  const positions = (e: Int16Array | null): void => {
    if (!e) return;
    let pos = 0;
    for (let i = 2; i < e.length; i += 2) e[i] = (pos = (1 + pos + c.u8()) & 255);
  };
  release.forEach(positions);
  attack.forEach(positions);
  const curvePositions = (e: Int16Array | null): void => {
    if (!e) return;
    let pos = (e[0] = c.u8());
    for (let i = 2; i < e.length; i += 2) e[i] = (pos = (pos + 1 + c.u8()) & 255);
  };
  curvePositions(volCurve);
  if (volCurve) applyCurve(volCurve, (val, level) => (level * val + 32) >> 6, volume);
  curvePositions(panCurve);
  if (panCurve) {
    // Pan levels are doubled before the steps are interpolated.
    const doubled = panCurve.map((x, i) => (i & 1 ? x << 1 : x));
    applyCurve(doubled, (val, level) => Math.max(0, Math.min(128, level + val)), pan);
  }

  const decay = new Int32Array(shapeCount);
  for (let s = 0; s < shapeCount; s++) decay[s] = c.u8();
  const aScale = new Int32Array(shapeCount);
  const rScale = new Int32Array(shapeCount);
  const dScale = new Int32Array(shapeCount);
  for (let s = 0; s < shapeCount; s++) {
    if (attack[s]) aScale[s] = c.u8();
    if (release[s]) rScale[s] = c.u8();
    if (decay[s]! > 0) dScale[s] = c.u8();
  }
  const vRate = new Int32Array(shapeCount);
  const vDepth = new Int32Array(shapeCount);
  const vDelay = new Int32Array(shapeCount);
  for (let s = 0; s < shapeCount; s++) vRate[s] = c.u8();
  for (let s = 0; s < shapeCount; s++) if (vRate[s]! > 0) vDepth[s] = c.u8();
  for (let s = 0; s < shapeCount; s++) if (vDepth[s]! > 0) vDelay[s] = c.u8();

  const shapes: PatchShape[] = [];
  for (let s = 0; s < shapeCount; s++) {
    shapes.push({
      attack: attack[s] ? { points: attack[s]! } : null,
      release: release[s] ? { points: release[s]! } : null,
      decay: decay[s]!, attackScale: aScale[s]!, releaseScale: rScale[s]!, decayScale: dScale[s]!,
      vibratoRate: vRate[s]!, vibratoDepth: vDepth[s]!, vibratoDelay: vDelay[s]!,
    });
  }
  const keys: (PatchKey | null)[] = [];
  for (let k = 0; k < 128; k++) {
    keys.push(refs[k] === 0 ? null : {
      sampleRef: refs[k]!, root: pitch[k]! & 0x7fff, loop: (pitch[k]! & 0x8000) !== 0, volume: volume[k]!,
      pan: pan[k]!, exclusive: excl[k]!, shape: shapes[shapeOf[k]!]!,
    });
  }
  return { volume: patchVolume, keys };
}
