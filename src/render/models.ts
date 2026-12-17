// Turning cache defs into lit models: merge parts, recolour, bake loc rotation/scale, light once, cache.

import { KIT_WEARPOS, type Assets, type LocDef, type ModelData, type PlayerAppearance, type SeqDef } from '../shared';
import { lightModel, locLight, lootLight, npcLight, recolorModel, spotLight, type LitModel } from './lighting';
import { applyBodyColors } from './bodyColors';
import { COSINE, SINE } from './trig';

/** Wear position of each worn slot (stage scenes also name arms / hair / jaw); other slots merge last. */
const WORN_POS: { readonly [slot: string]: number } = {
  head: 0, cape: 1, amulet: 2, weapon: 3, body: 4, shield: 5, arms: 6, legs: 7, hair: 8, hands: 9, feet: 10, jaw: 11,
};

/**
 * A player's look while a seq plays, as the game client builds it: the seq's hand items (op 6 shield, op 7 weapon;
 * obj id + 512, under 512 = an empty hand, -1 = keep what is worn) replace the worn shield and weapon. Skilling seqs
 * hold their own tool this way (the harpoon thrust holds an obj rigged to its bones, a woodcutting axe sits in the
 * shield slot), and most emotes empty both hands. The same object when the seq changes nothing.
 */
export function seqHands(a: PlayerAppearance, seq: Pick<SeqDef, 'leftHandItem' | 'rightHandItem'> | undefined): PlayerAppearance {
  if (!seq || (seq.leftHandItem < 0 && seq.rightHandItem < 0)) return a;
  const worn: { -readonly [K in keyof PlayerAppearance['worn']]: PlayerAppearance['worn'][K] } = { ...a.worn };
  const hold = (slot: 'shield' | 'weapon', v: number): void => {
    if (v >= 512) worn[slot] = v - 512;
    else if (v >= 0) delete worn[slot];
  };
  hold('shield', seq.leftHandItem);
  hold('weapon', seq.rightHandItem);
  return { ...a, worn };
}

/**
 * Merge models (npc parts, player kits + worn items) into one as the game client does: faces concatenate, and a face
 * corner at a position an earlier corner already took shares that vertex (with its label and bone weights), so
 * unused vertices drop out. Unwelded, a seam where two parts meet opens when their labels move apart (the laugh
 * emote's head tilt opened the neck and showed the floor through the head). Per-face arrays default where absent.
 */
export function mergeModels(parts: readonly ModelData[]): ModelData {
  if (parts.length === 1) return parts[0]!;
  let vc = 0, fc = 0;
  for (const p of parts) {
    vc += p.vertexCount;
    fc += p.faceCount;
  }
  const any = <K extends keyof ModelData>(k: K): boolean => parts.some((p) => p[k] != null);
  const vx = new Int32Array(vc), vy = new Int32Array(vc), vz = new Int32Array(vc);
  const vskin = any('vertexSkins') ? new Int32Array(vc).fill(-1) : null;
  const weights = any('boneWeights') ? new Array<NonNullable<ModelData['boneWeights']>[number]>(vc) : null;
  const seen = new Map<string, number>();
  let used = 0;
  const vertex = (p: ModelData, v: number): number => {
    const x = p.vertexX[v]!, y = p.vertexY[v]!, z = p.vertexZ[v]!;
    const key = `${x},${y},${z}`;
    const found = seen.get(key);
    if (found !== undefined) return found;
    vx[used] = x;
    vy[used] = y;
    vz[used] = z;
    if (vskin && p.vertexSkins) vskin[used] = p.vertexSkins[v]!;
    if (weights) weights[used] = p.boneWeights?.[v] ?? [];
    seen.set(key, used);
    return used++;
  };
  const fa = new Int32Array(fc), fb = new Int32Array(fc), fcc = new Int32Array(fc);
  const colors = new Uint16Array(fc);
  const rt = any('faceRenderTypes') ? new Int8Array(fc) : null;
  // Parts with one model priority each (no per-face table) still differ: a flat array keeps every part's own.
  const mixed = parts.some((p) => p.modelPriority !== parts[0]!.modelPriority);
  const pri = any('facePriorities') || mixed ? new Int8Array(fc) : null;
  const alpha = any('faceAlphas') ? new Uint8Array(fc) : null;
  const tex = any('faceTextures') ? new Int16Array(fc).fill(-1) : null;
  const bias = any('faceBias') ? new Int8Array(fc) : null;
  const uvs = any('faceUVs') ? new Float32Array(fc * 6) : null;
  const fskin = any('faceSkins') ? new Int32Array(fc).fill(-1) : null;
  let fo = 0;
  for (const p of parts) {
    for (let f = 0; f < p.faceCount; f++) {
      fa[fo + f] = vertex(p, p.faceA[f]!);
      fb[fo + f] = vertex(p, p.faceB[f]!);
      fcc[fo + f] = vertex(p, p.faceC[f]!);
    }
    colors.set(p.faceColors, fo);
    if (rt && p.faceRenderTypes) rt.set(p.faceRenderTypes, fo);
    if (pri) {
      if (p.facePriorities) pri.set(p.facePriorities, fo);
      else pri.fill(p.modelPriority, fo, fo + p.faceCount);
    }
    if (alpha && p.faceAlphas) alpha.set(p.faceAlphas, fo);
    if (tex && p.faceTextures) tex.set(p.faceTextures, fo);
    if (bias && p.faceBias) bias.set(p.faceBias, fo);
    if (uvs && p.faceUVs) uvs.set(p.faceUVs, fo * 6);
    if (fskin && p.faceSkins) fskin.set(p.faceSkins, fo);
    fo += p.faceCount;
  }
  return {
    id: parts[0]!.id,
    vertexCount: used,
    faceCount: fc,
    vertexX: vx.slice(0, used),
    vertexY: vy.slice(0, used),
    vertexZ: vz.slice(0, used),
    faceA: fa,
    faceB: fb,
    faceC: fcc,
    faceColors: colors,
    faceRenderTypes: rt,
    facePriorities: pri,
    modelPriority: parts[0]!.modelPriority,
    faceAlphas: alpha,
    faceTextures: tex,
    faceTextureCoords: null,
    texTriangleP: null,
    texTriangleM: null,
    texTriangleN: null,
    texRenderTypes: null,
    vertexSkins: vskin && vskin.slice(0, used),
    faceSkins: fskin,
    faceBias: bias,
    boneWeights: weights && weights.slice(0, used),
    vertexNormals: null,
    faceNormals: null,
    faceUVs: uvs,
    vertexGroups: null,
    faceGroups: null,
  };
}

/**
 * Rotate by quarter turns (ModelDefinition.rotate1: x' = z, z' = -x), scale (128 = 1.0) and offset vertices.
 * Returns a copy; animation tables are rebuilt by lightModel from the skins.
 */
export function transformModel(
  m: ModelData, quarterTurns: number, sx = 128, sy = 128, sz = 128, ox = 0, oy = 0, oz = 0, yaw = 0,
): ModelData {
  const x = new Int32Array(m.vertexCount), y = new Int32Array(m.vertexCount), z = new Int32Array(m.vertexCount);
  const ys = SINE[yaw & 2047]!, yc = COSINE[yaw & 2047]!;
  for (let v = 0; v < m.vertexCount; v++) {
    let a = m.vertexX[v]!, c = m.vertexZ[v]!;
    for (let r = 0; r < (quarterTurns & 3); r++) {
      const t = a;
      a = c;
      c = -t;
    }
    if (yaw !== 0) {
      // Same turn as a dynamic orientation (dynamic.ts), in the client's integer tables.
      const t = (c * ys + a * yc) >> 16;
      c = (c * yc - a * ys) >> 16;
      a = t;
    }
    x[v] = Math.trunc((a * sx) / 128) + ox;
    y[v] = Math.trunc((m.vertexY[v]! * sy) / 128) + oy;
    z[v] = Math.trunc((c * sz) / 128) + oz;
  }
  return { ...m, vertexX: x, vertexY: y, vertexZ: z, vertexNormals: null, faceNormals: null };
}

/**
 * Whether a loc placement draws its model mirrored (ObjectComposition.getModelData): typed models mirror when
 * op 62 XOR rotation > 3; the shape-agnostic list flips op 62 only for shape 2 with rotation > 3.
 */
export function locMirrored(def: LocDef, shape: number, rotation: number): boolean {
  const m = def.mirror === true;
  if (def.models.some((x) => x.shape === -1)) return shape === 2 && rotation > 3 ? !m : m;
  return m !== rotation > 3;
}

/** Mirror on z (ModelData mirror: z = -z, faces swap their first and third vertex to keep the winding). */
export function mirrorModel(m: ModelData): ModelData {
  const z = new Int32Array(m.vertexCount);
  for (let v = 0; v < m.vertexCount; v++) z[v] = -m.vertexZ[v]!;
  const a = m.faceC.slice(), c = m.faceA.slice();
  let uvs = m.faceUVs;
  if (uvs) {
    uvs = uvs.slice();
    for (let f = 0; f < m.faceCount; f++) {
      const o = f * 6;
      const u = uvs[o]!, w = uvs[o + 1]!;
      uvs[o] = uvs[o + 4]!;
      uvs[o + 1] = uvs[o + 5]!;
      uvs[o + 4] = u;
      uvs[o + 5] = w;
    }
  }
  return { ...m, vertexZ: z, faceA: a, faceC: c, faceUVs: uvs, vertexNormals: null, faceNormals: null };
}

/**
 * Loc ops 70-72 are signed shorts: the Fight Caves floor plates (locs 11847-11850) carry offsetHeight 65533 = -3;
 * read unsigned they sink 65533 units under the floor and the arena draws flat black.
 */
export function s16(v: number): number {
  return (v << 16) >> 16;
}

/** Shape 11 (diagonal centrepiece) draws shape 10's models turned 45 degrees, JAU11. */
export const DIAGONAL_YAW = 256;
/** How far a diagonal wall decoration's model is moved (x, z) before its quarter turns (ObjectComposition model build). */
const DIAGONAL_SHIFT = [45, -45] as const;

/** (x, z) turned by `rotation` quarter turns, the rule transformModel turns vertices by. */
function quarterTurn(x: number, z: number, rotation: number): [number, number] {
  for (let r = 0; r < (rotation & 3); r++) [x, z] = [z, -x];
  return [x, z];
}

/** Off-wall push per rotation of straight (shapes 4, 5) and diagonal (6..8) wall decoration, x and z (client tables). */
const DECOR_X = [1, 0, -1, 0], DECOR_Z = [0, -1, 0, 1];
const DIAG_X = [1, -1, -1, 1], DIAG_Z = [-1, -1, 1, 1];

/**
 * The models a wall decoration placement draws, as the client loads shapes 4..8: shape-4 models at `rotation` (4..7 =
 * turned onto the diagonal, ModelStore.loc), moved (dx, dz) units off the tile centre (z north). `disp` = the
 * decorDisplacement of what it hangs on, on the same tile (shape 5: the wall, shapes 6 / 8: the object), undefined
 * with none: shape 5 sits disp + 1 (default 16 + 1) off its wall, 6 and 8 disp / 2 + 1 (default 8 + 1) off the
 * diagonal, 4 and 7 one unit. The client draws only the camera's side of a diagonal pair (shape 8); the sim both.
 */
export function wallDecorParts(shape: number, rotation: number, disp: number | undefined): { rotation: number; dx: number; dz: number }[] {
  const r = rotation & 3, r2 = (r + 2) & 3;
  const off = shape === 5 ? (disp ?? 16) + 1 : shape === 6 || shape === 8 ? (disp === undefined ? 8 : disp >> 1) + 1 : 1;
  const diag = (q: number, k: number): { rotation: number; dx: number; dz: number } => ({ rotation: q + 4, dx: k * DIAG_X[q]!, dz: k * DIAG_Z[q]! });
  switch (shape) {
    case 4:
    case 5: return [{ rotation: r, dx: off * DECOR_X[r]!, dz: off * DECOR_Z[r]! }];
    case 6: return [diag(r, off)];
    case 7: return [diag(r2, 1)];
    case 8: return [diag(r, off), diag(r2, 1)];
    default: return [];
  }
}

/**
 * Loc model ids for a placement shape: 11 uses 10's models; the shape-agnostic list (op 5, shape -1) serves
 * shapes 10/11 only, other shapes then have no model (UNVERIFIED against a client dump, audit wave 1).
 */
export function locModelIds(def: LocDef, shape: number): number[] {
  const want = shape === 11 ? 10 : shape;
  const generic = def.models.filter((m) => m.shape === -1);
  if (generic.length > 0) return want === 10 ? generic.map((m) => m.model) : [];
  return def.models.filter((m) => m.shape === want).map((m) => m.model);
}

/** Lit models by def, built on first use from finished Assets (null until every part is loaded). */
export class ModelStore {
  private readonly cache = new Map<string, LitModel | null>();

  constructor(private readonly assets: Assets) {}

  private parts(ids: readonly number[]): ModelData[] | null {
    const out: ModelData[] = [];
    for (const id of ids) {
      const m = this.assets.model(id);
      if (!m) return null;
      out.push(m);
    }
    return out.length > 0 ? out : null;
  }

  private memo(key: string, build: () => LitModel | null): LitModel | null {
    if (this.cache.has(key)) return this.cache.get(key)!;
    const m = build();
    if (m) this.cache.set(key, m);
    return m;
  }

  npc(id: number): LitModel | null {
    return this.memo(`n${id}`, () => {
      const def = this.assets.npc(id);
      const parts = def && this.parts(def.models);
      if (!def || !parts) return null;
      return lightModel(mergeModels(parts), npcLight(def.ambient, def.contrast), def);
    });
  }

  spot(id: number): LitModel | null {
    return this.memo(`s${id}`, () => {
      const def = this.assets.spotAnim(id);
      const parts = def && this.parts([def.model]);
      if (!def || !parts) return null;
      // Resize and the quarter turn apply after posing (docs/skeletal.md 6): the renderer's Placement does them.
      return lightModel(mergeModels(parts), spotLight(def.ambient, def.contrast), def);
    });
  }

  /** An npc's model lit as a floating item (lootLight: the light must not turn with a rolling model); embed scene items drawn as an npc. */
  lootNpc(id: number): LitModel | null {
    return this.memo(`ln${id}`, () => {
      const def = this.assets.npc(id);
      const parts = def && this.parts(def.models);
      if (!def || !parts) return null;
      return lightModel(mergeModels(parts), lootLight(def.ambient, def.contrast), def);
    });
  }

  /** An item's inventory model, resized and recoloured as its icon, lit for the stage (lootLight; embed scenes). */
  obj(id: number): LitModel | null {
    return this.memo(`o${id}`, () => {
      const def = this.assets.obj(id);
      const raw = def && this.assets.model(def.inventoryModel);
      if (!def || !raw) return null;
      const sized = def.resizeX !== 128 || def.resizeY !== 128 || def.resizeZ !== 128 ? transformModel(raw, 0, def.resizeX, def.resizeY, def.resizeZ) : raw;
      return lightModel(sized, lootLight(def.ambient, def.contrast), def);
    });
  }

  /** SpotAnimDef.rotation (degrees, 0/90/180/270) as quarter turns (x' = z, z' = -x). */
  static spotTurns(rotation: number): number {
    return Math.round(rotation / 90) & 3;
  }

  /** Loc model for one placement, rotation and def scale/offset baked in (static scene). */
  loc(id: number, shape: number, rotation: number): LitModel | null {
    return this.memo(`l${id}:${shape}:${rotation}`, () => {
      const def = this.assets.loc(id);
      if (!def) return null;
      const parts = this.parts(locModelIds(def, shape));
      if (!parts) return null;
      const merged = mergeModels(parts);
      // Wall decoration on a diagonal (rotation 4..7, wallDecorParts): turned 45 degrees and moved (45, -45) before
      // its quarter turns, as the client builds it.
      const diag = shape === 4 && rotation > 3;
      const [dx, dz] = diag ? quarterTurn(DIAGONAL_SHIFT[0], DIAGONAL_SHIFT[1], rotation) : [0, 0];
      const m = transformModel(
        locMirrored(def, shape, rotation) ? mirrorModel(merged) : merged, rotation, def.modelSizeX, def.modelSizeHeight, def.modelSizeY,
        s16(def.offsetX) + Math.trunc((dx * def.modelSizeX) / 128), s16(def.offsetHeight), s16(def.offsetY) + Math.trunc((dz * def.modelSizeY) / 128),
        shape === 11 || diag ? DIAGONAL_YAW : 0,
      );
      return lightModel(m, locLight(def.ambient, def.contrast), def);
    });
  }

  /**
   * Player from kits + worn items, the body colours (hair, torso, legs, feet, skin) applied over all of it. Parts
   * merge in wear position order (head 0 .. jaw 11), the game client's: the weld keeps the first part's label, so a
   * hood after the jaw took the jaw's labels and floated off the body under a skilling seq.
   */
  player(a: PlayerAppearance): LitModel | null {
    return this.memo(`p${JSON.stringify(a)}`, () => {
      const slots: { pos: number; kit?: number; obj?: number }[] = [];
      a.kits.forEach((k, i) => { if (k >= 0) slots.push({ pos: KIT_WEARPOS[i] ?? 99, kit: k }); });
      for (const [slot, objId] of Object.entries(a.worn)) if (objId != null) slots.push({ pos: WORN_POS[slot] ?? 99, obj: objId });
      // Stable: a kit stays before an item of its own position, as the client checks the kit first.
      slots.sort((x, y) => x.pos - y.pos);
      const parts: ModelData[] = [];
      for (const s of slots) {
        if (s.kit !== undefined) {
          const kit = this.assets.kit(s.kit);
          const models = kit && this.parts(kit.models);
          if (!kit || (kit.models.length && !models)) return null;
          if (models) parts.push(...models);
          continue;
        }
        // Worn models carry their item's recolours (rune armour is a recoloured base model).
        const obj = this.assets.obj(s.obj!);
        if (!obj) return null;
        const ids = (a.female ? obj.female : obj.male).models.filter((m) => m >= 0);
        const worn = this.parts(ids);
        if (worn) parts.push(...worn.map((m) => recolorModel(m, obj)));
        else if (ids.length) return null;
      }
      return parts.length ? lightModel(applyBodyColors(mergeModels(parts), a.colors), npcLight(0, 0)) : null;
    });
  }
}
