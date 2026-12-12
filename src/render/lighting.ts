// Model normals and lighting, done once per model def (never per frame). Ported from RuneLite
// cache/definitions/ModelDefinition.computeNormals and cache/item/ItemSpriteFactory.light (BSD-2).

import type { ModelData } from '../shared';

/** Lighting parameters: final ambient, contrast and the light vector (docs/render.md 4.2). */
export interface LightParams {
  readonly ambient: number;
  readonly contrast: number;
  readonly lx: number;
  readonly ly: number;
  readonly lz: number;
}

/** Inventory icons: ItemSpriteFactory (verified in RuneLite). */
export function itemLight(ambient: number, contrast: number): LightParams {
  return { ambient: ambient + 64, contrast: contrast + 768, lx: -50, ly: -10, lz: -50 };
}

/**
 * Loot items floating on a stage (embed scenes): the icon light with the def's own ambient / contrast kept, but lifted
 * and flattened. An item turns in the world while its light is baked in model space, so the icon's hard
 * light left the side turned away near black on a dark arena.
 */
export const LOOT_LIGHT = { ambient: 44, contrast: 1100 } as const;
export function lootLight(ambient: number, contrast: number): LightParams {
  return { ambient: ambient + 64 + LOOT_LIGHT.ambient, contrast: contrast + 768 + LOOT_LIGHT.contrast, lx: -50, ly: -10, lz: -50 };
}

/**
 * NPCs and spotanims in the 3D world (docs/skeletal.md 10, read from the rev-241 client): ambient + 64,
 * contrast + 850, L = (-30, -50, -30). `contrast` is the def's raw byte; npcs scale it by 5, spotanims raw.
 */
export function npcLight(ambient: number, contrastByte: number): LightParams {
  return { ambient: ambient + 64, contrast: contrastByte * 5 + 850, lx: -30, ly: -50, lz: -30 };
}
export function spotLight(ambient: number, contrast: number): LightParams {
  return { ambient: ambient + 64, contrast: contrast + 850, lx: -30, ly: -50, lz: -30 };
}
/** Locs (docs/skeletal.md 10); LocDef.contrast is already op 39 * 25 (ObjectLoader). */
export function locLight(ambient: number, contrast: number): LightParams {
  return { ambient: ambient + 64, contrast: contrast + 768, lx: -50, ly: -10, lz: -50 };
}

/** Flattened per-vertex bone weights (type3 models). */
export interface BoneWeights {
  readonly offsets: Int32Array;
  readonly ids: Uint8Array;
  readonly weights: Uint8Array;
}

export function flattenBoneWeights(w: ModelData['boneWeights']): BoneWeights | null {
  if (!w || !w.some((l) => l.length > 0)) return null;
  const offsets = new Int32Array(w.length + 1);
  for (let v = 0; v < w.length; v++) offsets[v + 1] = offsets[v]! + w[v]!.length;
  const ids = new Uint8Array(offsets[w.length]!), weights = new Uint8Array(ids.length);
  w.forEach((list, v) => list.forEach((e, j) => {
    ids[offsets[v]! + j] = e.bone;
    weights[offsets[v]! + j] = e.scale;
  }));
  return { offsets, ids, weights };
}

/** Geometry the renderer consumes: base pose plus colours lit from it. */
export interface LitModel {
  readonly vertexCount: number;
  readonly faceCount: number;
  readonly vx: Int32Array;
  readonly vy: Int32Array;
  readonly vz: Int32Array;
  readonly fa: Int32Array;
  readonly fb: Int32Array;
  readonly fc: Int32Array;
  /** HSL (untextured) or light level 2..126 (textured). color3 -1 = flat (use color1), -2 = never drawn. */
  readonly color1: Int32Array;
  readonly color2: Int32Array;
  readonly color3: Int32Array;
  /** Face transparency byte, null = all 0. */
  readonly alphas: Uint8Array | null;
  readonly priorities: Int8Array | null;
  readonly bias: Int8Array | null;
  readonly textures: Int16Array | null;
  readonly uvs: Float32Array | null;
  readonly vertexGroups: readonly Int32Array[] | null;
  readonly faceGroups: readonly Int32Array[] | null;
  /** Skeletal weights: vertex v uses entries offsets[v] .. offsets[v + 1] - 1 of ids / weights (sum 255). */
  readonly bones: BoneWeights | null;
  /** Bounding radius about the origin, ceil, >= 1. */
  readonly radius: number;
  /** Most negative y (top of the model; y grows downward). */
  readonly minY: number;
}

/** Normals as computeNormals builds them: per vertex (x, y, z, magnitude), per flat face (x, y, z). */
export interface Normals {
  readonly vertex: Int32Array;
  readonly face: Int32Array;
}

/** ModelDefinition.computeNormals. Render type: 0 smooth (vertex normals), 1 flat (a face normal), 2 and up neither (the client's rule). */
export function computeNormals(
  vx: Int32Array, vy: Int32Array, vz: Int32Array,
  fa: Int32Array, fb: Int32Array, fc: Int32Array,
  renderTypes: Int8Array | null,
): Normals {
  const vertex = new Int32Array(vx.length * 4);
  const face = new Int32Array(fa.length * 3);
  for (let f = 0; f < fa.length; f++) {
    const a = fa[f]!, b = fb[f]!, c = fc[f]!;
    const xA = vx[b]! - vx[a]!, yA = vy[b]! - vy[a]!, zA = vz[b]! - vz[a]!;
    const xB = vx[c]! - vx[a]!, yB = vy[c]! - vy[a]!, zB = vz[c]! - vz[a]!;
    let nx = yA * zB - yB * zA;
    let ny = zA * xB - zB * xA;
    let nz = xA * yB - xB * yA;
    while (nx > 8192 || ny > 8192 || nz > 8192 || nx < -8192 || ny < -8192 || nz < -8192) {
      nx >>= 1;
      ny >>= 1;
      nz >>= 1;
    }
    let len = Math.trunc(Math.sqrt(nx * nx + ny * ny + nz * nz));
    if (len <= 0) len = 1;
    nx = Math.trunc((nx * 256) / len);
    ny = Math.trunc((ny * 256) / len);
    nz = Math.trunc((nz * 256) / len);
    const type = renderTypes ? renderTypes[f]! : 0;
    if (type === 0) {
      for (const v of [a, b, c]) {
        const o = v * 4;
        vertex[o] = vertex[o]! + nx;
        vertex[o + 1] = vertex[o + 1]! + ny;
        vertex[o + 2] = vertex[o + 2]! + nz;
        vertex[o + 3] = vertex[o + 3]! + 1;
      }
    } else if (type === 1) {
      face[f * 3] = nx;
      face[f * 3 + 1] = ny;
      face[f * 3 + 2] = nz;
    }
  }
  return { vertex, face };
}

function bound2to126(v: number): number {
  return v < 2 ? 2 : v > 126 ? 126 : v;
}

/** ItemSpriteFactory.method2608: scale the 7 lightness bits by a light level (128 = 1.0). */
export function shade(hsl: number, light: number): number {
  return (hsl & 0xff80) + bound2to126(((hsl & 127) * light) >> 7);
}

/** Apply find -> replace pairs (recolour or retexture), copying the array. */
function replaceAll<T extends Uint16Array | Int16Array>(src: T, find: readonly number[], repl: readonly number[]): T {
  const out = src.slice() as T;
  for (let i = 0; i < out.length; i++) {
    const k = find.indexOf(out[i]!);
    if (k >= 0) out[i] = repl[k]!;
  }
  return out;
}

/** A model with its face colours and textures swapped by a def's pairs (a worn item before it is merged into a player). */
export function recolorModel(m: ModelData, opts: LightOptions): ModelData {
  if (!opts.recolor && !(opts.retexture && m.faceTextures)) return m;
  return {
    ...m,
    faceColors: opts.recolor ? replaceAll(m.faceColors, opts.recolor.find, opts.recolor.replace) : m.faceColors,
    ...(m.faceTextures && opts.retexture ? { faceTextures: replaceAll(m.faceTextures, opts.retexture.find, opts.retexture.replace) } : {}),
  };
}

export interface LightOptions {
  readonly recolor?: { readonly find: readonly number[]; readonly replace: readonly number[] } | null;
  readonly retexture?: { readonly find: readonly number[]; readonly replace: readonly number[] } | null;
}

/** ItemSpriteFactory.light over a decoded model: the lit colours of the unanimated pose. */
export function lightModel(m: ModelData, p: LightParams, opts: LightOptions = {}): LitModel {
  const colors = opts.recolor ? replaceAll(m.faceColors, opts.recolor.find, opts.recolor.replace) : m.faceColors;
  const textures = m.faceTextures && opts.retexture
    ? replaceAll(m.faceTextures, opts.retexture.find, opts.retexture.replace)
    : m.faceTextures;
  const n = computeNormals(m.vertexX, m.vertexY, m.vertexZ, m.faceA, m.faceB, m.faceC, m.faceRenderTypes);
  const mag = Math.trunc(Math.sqrt(p.lx * p.lx + p.ly * p.ly + p.lz * p.lz));
  const k = (mag * p.contrast) >> 8;
  const fc = m.faceCount;
  const c1 = new Int32Array(fc), c2 = new Int32Array(fc), c3 = new Int32Array(fc);
  const vertexLight = (v: number): number => {
    const o = v * 4;
    const d = p.ly * n.vertex[o + 1]! + p.lz * n.vertex[o + 2]! + p.lx * n.vertex[o]!;
    return Math.trunc(d / (k * Math.max(1, n.vertex[o + 3]!))) + p.ambient;
  };
  const faceLight = (f: number): number => {
    const o = f * 3;
    const d = p.ly * n.face[o + 1]! + p.lz * n.face[o + 2]! + p.lx * n.face[o]!;
    return Math.trunc(d / ((k >> 1) + k)) + p.ambient;
  };
  for (let f = 0; f < fc; f++) {
    let type = m.faceRenderTypes ? m.faceRenderTypes[f]! : 0;
    const alpha = m.faceAlphas ? m.faceAlphas[f]! : 0;
    if (alpha === 254) type = 3;
    if (alpha === 255) type = 2;
    const tex = textures ? textures[f]! : -1;
    const hsl = colors[f]!;
    if (tex === -1) {
      if (type === 0) {
        c1[f] = shade(hsl, vertexLight(m.faceA[f]!));
        c2[f] = shade(hsl, vertexLight(m.faceB[f]!));
        c3[f] = shade(hsl, vertexLight(m.faceC[f]!));
      } else if (type === 1) {
        c1[f] = shade(hsl, faceLight(f));
        c3[f] = -1;
      } else if (type === 3) {
        c1[f] = 128;
        c3[f] = -1;
      } else {
        c3[f] = -2;
      }
    } else if (type === 0) {
      c1[f] = bound2to126(vertexLight(m.faceA[f]!));
      c2[f] = bound2to126(vertexLight(m.faceB[f]!));
      c3[f] = bound2to126(vertexLight(m.faceC[f]!));
    } else if (type === 1) {
      c1[f] = bound2to126(faceLight(f));
      c3[f] = -1;
    } else {
      c3[f] = -2;
    }
  }
  let r2 = 1;
  let minY = 0;
  for (let v = 0; v < m.vertexCount; v++) {
    const x = m.vertexX[v]!, y = m.vertexY[v]!, z = m.vertexZ[v]!;
    r2 = Math.max(r2, x * x + y * y + z * z);
    minY = Math.min(minY, y);
  }
  return {
    vertexCount: m.vertexCount,
    faceCount: fc,
    vx: m.vertexX,
    vy: m.vertexY,
    vz: m.vertexZ,
    fa: m.faceA,
    fb: m.faceB,
    fc: m.faceC,
    color1: c1,
    color2: c2,
    color3: c3,
    alphas: m.faceAlphas,
    priorities: m.facePriorities,
    bias: m.faceBias,
    textures,
    uvs: m.faceUVs,
    vertexGroups: m.vertexGroups ?? (m.vertexSkins ? buildGroups(m.vertexSkins) : null),
    faceGroups: m.faceGroups ?? (m.faceSkins ? buildGroups(m.faceSkins) : null),
    bones: flattenBoneWeights(m.boneWeights),
    radius: Math.ceil(Math.sqrt(r2)),
    minY,
  };
}

/** ModelDefinition.computeAnimationTables: label -> member indices. */
export function buildGroups(labels: Int32Array): Int32Array[] {
  let max = -1;
  for (const l of labels) max = Math.max(max, l);
  const counts = new Int32Array(max + 1);
  for (const l of labels) if (l >= 0) counts[l] = counts[l]! + 1;
  const groups = Array.from(counts, (c) => new Int32Array(c));
  counts.fill(0);
  labels.forEach((l, i) => {
    if (l >= 0) groups[l]![counts[l]!++] = i;
  });
  return groups;
}

/** ModelUploader.faceTransparency: combine a model-level transparency with a face's byte. */
export function faceTransparency(modelTransparency: number, face: number): number {
  if (modelTransparency === -1) return 255;
  const t = modelTransparency & 255;
  if (t > 0 && face < 253) return face + (((253 - face) * t) >> 8);
  return face;
}
