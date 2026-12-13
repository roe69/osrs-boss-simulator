// A crowd's pure parts (stage embed scene `crowd`, docs/embed.md "Crowd"): which animation cell each player is in at a
// cycle, the detail level for its size on screen, and one posed model turned into a reusable vertex run (every face,
// no per-view culling or sorting: the GPU culls back faces and the depth buffer orders them). The instanced draw is
// crowdDraw.ts.

import type { CrowdView } from '../shared';
import { faceTransparency, shade, type LitModel } from './lighting';
import type { Pose } from './pose';
import { overFloor, packAbhsl, WORDS, type VertexWriter } from './vertices';

export const CROWD = {
  /** Client cycles between the sampled frames of an emote at full detail. */
  cycleStep: 3,
  /** Most sampled frames of one emote. */
  maxCells: 20,
  /** Sampled frames of the stand loop. */
  standCells: 4,
  /** A player's height, units: its on-screen size is this over the eye distance. */
  height: 200,
  /** On-screen heights (CSS px) above which a player is drawn at full detail, then at the middle one. */
  lodPx: [48, 24, 12],
  /**
   * Model units a vertex cluster spans per detail level (0 = every face); coarser levels merge vertices and drop the
   * faces that collapse. Each spans at most about a pixel and a half at its level's tallest (a player is 200 units
   * tall), so a far player keeps its shape: clusters of several pixels drew the crowd as blocks.
   */
  lodCluster: [0, 6, 10, 16],
  /** A player of a `live` crowd shorter than this on screen (CSS px) holds still whatever its look. */
  livePx: 24,
  /** Sampled frames a level skips: farther players share fewer frames, so fewer draw calls. */
  lodStep: [2, 4, 6, 10],
} as const;

/** Slots of a group key: bodies, animations (stand + emotes), frames, detail levels. */
export const KEY = { looks: 32, anims: 8, cells: 24, lods: 4 } as const;
export const KEYS = KEY.looks * KEY.anims * KEY.cells * KEY.lods;

export const groupKey = (look: number, anim: number, cell: number, lod: number): number => ((look * KEY.anims + anim) * KEY.cells + cell) * KEY.lods + lod;

/** Sampled frames of an emote `len` cycles long. */
export const cellsOf = (len: number): number => Math.max(1, Math.min(CROWD.maxCells, Math.ceil(len / CROWD.cycleStep)));

/** Where a player is in its animation: 0 = standing, 1 + n = emote n; and the sampled frame. */
export interface CrowdAnim {
  anim: number;
  cell: number;
}

/** A seeded integer mix of two numbers (no Math.random: the same crowd plays the same on every draw). */
export function mix(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/**
 * Player `i` at `cycle`: on its own clock (start offset `phase`, speed `rate`) each round of `period` plays an emote
 * drawn for that player and round, or stands when the draw falls in the `rest` share. `lens` are the emotes' cycle
 * lengths (0 = not loaded: stands).
 */
export function crowdAnimAt(
  c: Pick<CrowdView, 'start' | 'phase' | 'period' | 'emote' | 'emotes' | 'rate' | 'rest'>, i: number, cycle: number, lens: ArrayLike<number>, standLen: number, out: CrowdAnim,
): void {
  const rate = c.rate[i]!;
  const t = (cycle - c.start - c.phase[i]!) * rate;
  if (t >= 0) {
    const r = Math.floor(t / c.period), u = t - r * c.period;
    const h = mix(i * 977 + c.emote[i]!, r);
    if ((h & 255) >= c.rest) {
      const e = (h >>> 8) % c.emotes.length;
      const len = lens[e]!;
      if (len > 0 && u < len) {
        const n = cellsOf(len);
        out.anim = e + 1;
        out.cell = Math.min(n - 1, Math.floor((u / len) * n));
        return;
      }
    }
  }
  out.anim = 0;
  out.cell = standLen > 0 ? Math.floor(((((cycle * rate + i * 37) % standLen) + standLen) % standLen) / standLen * CROWD.standCells) : 0;
}

/**
 * Whether player `i` (look `look`, `px` CSS px tall on screen) animates: every player when `live` covers the whole
 * deck, else only one whose look is among the first `live` of the deck and that is at least `CROWD.livePx` tall. The
 * rest stand still on a stand frame of their own (`stillCell`), so the runs drawn stay few.
 */
export const crowdMoves = (c: Pick<CrowdView, 'live' | 'looks'>, look: number, px: number): boolean =>
  c.live >= c.looks.length || (look < c.live && px >= CROWD.livePx);

/** The stand frame a still player holds. */
export const stillCell = (i: number): number => mix(i, 0x51ed) % CROWD.standCells;

/** How many players show at `cycle` (the arrays are ordered nearest first): all, or the share a growing crowd has reached (area follows the camera's pull squared). */
export function crowdShown(c: Pick<CrowdView, 'count' | 'grow'>, cycle: number): number {
  if (!c.grow) return c.count;
  const t = Math.min(1, Math.max(0, (cycle - c.grow.from) / c.grow.cycles));
  const p = t * t * (3 - 2 * t);
  return Math.min(c.count, Math.floor(c.count * p * p));
}

/** The cycle into its seq a sampled frame is posed at. */
export const cellCycle = (cell: number, cells: number, len: number): number => Math.floor((cell * len) / cells);

/** Detail level for a player `px` CSS px tall on screen. */
export const lodOf = (px: number): number => (px > CROWD.lodPx[0] ? 0 : px > CROWD.lodPx[1] ? 1 : px > CROWD.lodPx[2] ? 2 : 3);

let rx = new Float32Array(0), ry = new Float32Array(0), rz = new Float32Array(0), rn = new Int32Array(0), cid = new Int32Array(0);
const clusters = new Map<number, number>();
const texUv = new Int32Array(6);

/**
 * Append a posed model as triangles: every face but those never drawn or translucent, in the model's own space (no
 * view), the faces' lit colours as the dynamic emitter writes them. At a coarser level the vertices are merged by
 * grid cell and a face whose corners fall in one cell is dropped. Returns the vertices appended.
 */
export function emitCell(
  m: LitModel, pose: Pose, lod: number, out: VertexWriter, textureLayer?: (id: number) => number, textureColor?: (id: number) => number,
): number {
  const first = out.count;
  const cs = CROWD.lodCluster[lod]!;
  let X = pose.x, Y = pose.y, Z = pose.z;
  const merged = cs > 0;
  if (merged) {
    if (cid.length < m.vertexCount) {
      cid = new Int32Array(m.vertexCount);
      rx = new Float32Array(m.vertexCount);
      ry = new Float32Array(m.vertexCount);
      rz = new Float32Array(m.vertexCount);
      rn = new Int32Array(m.vertexCount);
    }
    clusters.clear();
    let k = 0;
    for (let v = 0; v < m.vertexCount; v++) {
      const key = ((Math.floor(X[v]! / cs) + 64) << 16) | ((Math.floor(Y[v]! / cs) + 64) << 8) | (Math.floor(Z[v]! / cs) + 64);
      let id = clusters.get(key);
      if (id === undefined) {
        id = k++;
        clusters.set(key, id);
        rx[id] = ry[id] = rz[id] = rn[id] = 0;
      }
      cid[v] = id;
      rx[id] = rx[id]! + X[v]!;
      ry[id] = ry[id]! + Y[v]!;
      rz[id] = rz[id]! + Z[v]!;
      rn[id] = rn[id]! + 1;
    }
    for (let id = 0; id < k; id++) {
      const n = rn[id]!;
      rx[id] = rx[id]! / n;
      ry[id] = ry[id]! / n;
      rz[id] = rz[id]! / n;
    }
    X = rx;
    Y = ry;
    Z = rz;
  }
  for (let f = 0; f < m.faceCount; f++) {
    let c1 = m.color1[f]!, c2 = m.color2[f]!, c3 = m.color3[f]!;
    if (c3 === -2) continue;
    const alpha = pose.alphas ? pose.alphas[f]! : 0;
    if (faceTransparency(0, alpha) >= 100) continue;
    let a = m.fa[f]!, b = m.fb[f]!, c = m.fc[f]!;
    if (merged) {
      a = cid[a]!;
      b = cid[b]!;
      c = cid[c]!;
      if (a === b || b === c || a === c) continue;
    }
    if (c3 === -1) c2 = c3 = c1;
    let texLayer = 0;
    const tex = m.textures ? m.textures[f]! : -1;
    const layer = tex >= 0 && m.uvs && textureLayer ? textureLayer(tex) : -1;
    if (layer >= 0) {
      // Textured: the colour words carry light levels, the texel is read in the shader.
      texLayer = layer + 1;
      const uv = m.uvs!, o = f * 6;
      const du = Math.floor(Math.min(uv[o]!, uv[o + 2]!, uv[o + 4]!)), dv = Math.floor(Math.min(uv[o + 1]!, uv[o + 3]!, uv[o + 5]!));
      for (let k = 0; k < 3; k++) {
        texUv[k * 2] = Math.round((uv[o + k * 2]! - du) * 256);
        texUv[k * 2 + 1] = Math.round((uv[o + k * 2 + 1]! - dv) * 256);
      }
    } else if (tex >= 0) {
      const avg = textureColor ? textureColor(tex) : 0;
      c1 = shade(avg, c1);
      c2 = shade(avg, c2);
      c3 = shade(avg, c3);
    }
    const bias = overFloor(m.bias ? m.bias[f]! : 0);
    const o = out.reserve(3);
    const F = out.f32, I = out.i32, H = out.i16;
    for (let k = 0; k < 3; k++) {
      const vi = k === 0 ? a : k === 1 ? b : c;
      const ok = o + k * WORDS;
      F[ok] = X[vi]!;
      F[ok + 1] = Y[vi]!;
      F[ok + 2] = Z[vi]!;
      I[ok + 3] = packAbhsl(0, bias, k === 0 ? c1 : k === 1 ? c2 : c3);
      const h = ok * 2 + 8;
      H[h] = texLayer;
      H[h + 1] = texLayer > 0 ? texUv[k * 2]! : 0;
      H[h + 2] = texLayer > 0 ? texUv[k * 2 + 1]! : 0;
      H[h + 3] = 0;
    }
  }
  return out.count - first;
}
