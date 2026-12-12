// Per-frame emission of one posed model (actor, spotanim, projectile): place, project, cull, sort
// (FaceSorter, render.md 5.1) and append to the opaque / alpha streams; records its pick box and faces (pick.ts).

import { NEAR, type ViewState } from './camera';
import { faceTransparency, shade, type LitModel } from './lighting';
import { convexHull } from './hull';
import { FaceSorter } from './order';
import { modelBox, type PickBuffer } from './pick';
import { interpolateHsl } from './palette';
import type { Pose } from './pose';
import { cos11, cos14, sin11, sin14 } from './trig';
import { overFloor, packAbhsl, WORDS, type VertexWriter } from './vertices';
import type { ScreenPoint } from '../shared';

/** Where and how one model instance is drawn. */
export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** JAU11, fractional allowed. */
  readonly orientation: number;
  /** Nose-up JAU11 (projectiles), 0 = none. */
  readonly pitch: number;
  /** 128 = 1.0. */
  readonly scaleXZ: number;
  readonly scaleY: number;
  readonly tint: { readonly h: number; readonly s: number; readonly l: number; readonly amount: number } | null;
  /** Whole-model transparency 0..255 (ActorView.transparency), absent = 0. */
  readonly transparency?: number;
  /** Texture id -> average HSL fallback until textures upload. */
  readonly textureColor: (id: number) => number;
  /** Quarter turns after the resize (spotanim rotation, x' = z, z' = -x), before pitch and orientation. */
  readonly turns?: number;
  /** Texture array layer of a texture id, -1 while not uploaded (then textureColor is drawn). */
  readonly textureLayer?: (id: number) => number;
  /** Picked by its box alone (as the client: size-1 npcs, players), else box and faces (pick.ts). */
  readonly boundsOnly?: boolean;
  /** Flag 2 on every vertex: the main shader leaves the stage fog off it (loot items stay readable far from the front stand). */
  readonly unfogged?: boolean;
  /** Row-major 3x3 rotation applied about the model's bounding-box centre, first (loot tumble); filled per frame by the caller. */
  readonly tumble?: ArrayLike<number>;
  /**
   * Faces turned away from the eye are drawn too, from behind (an item's inventory model is an open shell made to be
   * seen from its icon's side: rolled over, its inside would be see-through).
   */
  readonly twoSided?: boolean;
}

/** Result of emitting one instance: its top in world y and its view-space centre depth. */
export interface Emitted {
  readonly topY: number;
  readonly faces: number;
}

export class DynamicEmitter {
  private wx = new Float32Array(0);
  private wy = new Float32Array(0);
  private wz = new Float32Array(0);
  private sx = new Float32Array(0);
  private sy = new Float32Array(0);
  private sd = new Float32Array(0);
  private depth = new Int32Array(0);
  private order = new Int32Array(0);
  private readonly sorter = new FaceSorter();
  private readonly texUv = new Int32Array(6);
  private lastVertices = 0;
  /** 1 for each vertex of the last emitted model that a drawn face uses (not hidden, not fully transparent). */
  private seen = new Uint8Array(0);

  /**
   * Screen convex hull of the last emitted model's vertices in front of the camera (CSS px); `visible` keeps only
   * the vertices of faces that are drawn (a hidden shield or shell does not widen it).
   */
  hull(visible = false): ScreenPoint[] {
    const sd = this.sd, seen = this.seen;
    return convexHull(this.sx, this.sy, this.lastVertices, (i) => sd[i]! >= NEAR && (!visible || seen[i] === 1));
  }

  private ensure(v: number, f: number): void {
    if (this.wx.length < v) {
      this.wx = new Float32Array(v);
      this.wy = new Float32Array(v);
      this.wz = new Float32Array(v);
      this.sx = new Float32Array(v);
      this.sy = new Float32Array(v);
      this.sd = new Float32Array(v);
    }
    if (this.depth.length < f) {
      this.depth = new Int32Array(f);
      this.order = new Int32Array(f);
    }
  }

  emit(
    m: LitModel, pose: Pose, at: Placement, view: ViewState,
    opaque: VertexWriter, alpha: VertexWriter, pick: PickBuffer | null, owner: number,
  ): Emitted {
    this.ensure(m.vertexCount, m.faceCount);
    this.lastVertices = m.vertexCount;
    if (this.seen.length < m.vertexCount) this.seen = new Uint8Array(m.vertexCount);
    const seen = this.seen.fill(0, 0, m.vertexCount);
    const { wx, wy, wz, sx, sy, sd } = this;
    const os = sin11(at.orientation), oc = cos11(at.orientation);
    const ps = sin11(at.pitch), pc = cos11(at.pitch);
    const ys = sin14(view.yaw), yc = cos14(view.yaw), vs = sin14(view.pitch), vc = cos14(view.pitch);
    const kxz = at.scaleXZ / 128, ky = at.scaleY / 128;
    const turns = (at.turns ?? 0) & 3;
    // Depth of the model origin, for the bucket key (radius + mean face depth relative to it).
    const odx = at.x - view.eyeX, ody = at.y - view.eyeY, odz = at.z - view.eyeZ;
    const zero = (odz * yc - odx * ys) * vc + ody * vs;
    let radius = 1;
    let topY = 0;
    const R = at.tumble;
    let cx = 0, cy = 0, cz = 0;
    if (R) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let v = 0; v < m.vertexCount; v++) {
        const x = pose.x[v]!, y = pose.y[v]!, z = pose.z[v]!;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      if (m.vertexCount > 0) { cx = ((x0 + x1) / 2) * kxz; cy = ((y0 + y1) / 2) * ky; cz = ((z0 + z1) / 2) * kxz; }
    }
    for (let v = 0; v < m.vertexCount; v++) {
      let x = pose.x[v]! * kxz, y = pose.y[v]! * ky, z = pose.z[v]! * kxz;
      if (R) {
        const dx = x - cx, dy = y - cy, dz = z - cz;
        x = cx + R[0]! * dx + R[1]! * dy + R[2]! * dz;
        y = cy + R[3]! * dx + R[4]! * dy + R[5]! * dz;
        z = cz + R[6]! * dx + R[7]! * dy + R[8]! * dz;
      }
      radius = Math.max(radius, x * x + y * y + z * z);
      topY = Math.min(topY, y);
      for (let t = 0; t < turns; t++) {
        const tx = x;
        x = z;
        z = -tx;
      }
      if (at.pitch !== 0) {
        // Nose up about the x axis: model forward is -z (south) at orientation 0.
        const t = y * pc + z * ps;
        z = z * pc - y * ps;
        y = t;
      }
      if (at.orientation !== 0) {
        const t = z * os + x * oc;
        z = z * oc - x * os;
        x = t;
      }
      x += at.x;
      y += at.y;
      z += at.z;
      wx[v] = x;
      wy[v] = y;
      wz[v] = z;
      const dx = x - view.eyeX, dy = y - view.eyeY, dz = z - view.eyeZ;
      const y1 = dz * yc - dx * ys;
      const d = y1 * vc + dy * vs;
      sd[v] = d;
      if (d >= NEAR) {
        sx[v] = view.cx + ((dx * yc + dz * ys) * view.scale) / d;
        sy[v] = view.cy + ((dy * vc - y1 * vs) * view.scale) / d;
      }
    }
    const boundsOnly = at.boundsOnly ?? false, twoSided = at.twoSided ?? false;
    if (pick) {
      // The box is taken from the offsets at this orientation (world minus origin), then restored.
      for (let v = 0; v < m.vertexCount; v++) {
        wx[v] = wx[v]! - at.x; wy[v] = wy[v]! - at.y; wz[v] = wz[v]! - at.z;
      }
      pick.box(owner, at.x, at.y, at.z, modelBox(wx, wy, wz, m.vertexCount, boundsOnly), boundsOnly, view);
      for (let v = 0; v < m.vertexCount; v++) {
        wx[v] = wx[v]! + at.x; wy[v] = wy[v]! + at.y; wz[v] = wz[v]! + at.z;
      }
    }
    const r = Math.ceil(Math.sqrt(radius)) + 1;
    const diameter = 2 * r + 1;
    const { depth, order } = this;
    for (let f = 0; f < m.faceCount; f++) {
      depth[f] = -1;
      if (m.color3[f] === -2) continue;
      const a = m.fa[f]!, b = m.fb[f]!, c = m.fc[f]!;
      if (!pose.alphas || pose.alphas[f]! < 254) seen[a] = seen[b] = seen[c] = 1;
      // Tested before culling: the client tests back faces too (draw0).
      if (pick && !boundsOnly && sd[a]! >= NEAR && sd[b]! >= NEAR && sd[c]! >= NEAR) {
        pick.face(owner, sx[a]!, sy[a]!, sx[b]!, sy[b]!, sx[c]!, sy[c]!, (sd[a]! + sd[b]! + sd[c]!) / 3);
      }
      const behind = sd[a]! < NEAR || sd[b]! < NEAR || sd[c]! < NEAR;
      if (!behind && !twoSided && (sx[a]! - sx[b]!) * (sy[c]! - sy[b]!) - (sx[c]! - sx[b]!) * (sy[a]! - sy[b]!) <= 0) continue;
      if (sd[a]! < NEAR && sd[b]! < NEAR && sd[c]! < NEAR) continue;
      const key = r + Math.trunc((sd[a]! + sd[b]! + sd[c]! - 3 * zero) / 3);
      depth[f] = key < 0 ? 0 : key >= diameter ? diameter - 1 : key;
    }
    const n = this.sorter.sort(depth, m.faceCount, diameter, m.priorities, order);
    const alphas = pose.alphas;
    const modelAlpha = at.transparency ?? 0;
    const texUv = this.texUv;
    for (let i = 0; i < n; i++) {
      const f = order[i]!;
      const a = m.fa[f]!, b = m.fb[f]!, c = m.fc[f]!;
      let c1 = m.color1[f]!, c2 = m.color2[f]!, c3 = m.color3[f]!;
      if (c3 === -1) c2 = c3 = c1;
      // A two-sided face seen from behind is wound the other way round (second and third corner swapped), so the
      // GPU's back-face cull keeps it.
      const back = twoSided && sd[a]! >= NEAR && sd[b]! >= NEAR && sd[c]! >= NEAR
        && (sx[a]! - sx[b]!) * (sy[c]! - sy[b]!) - (sx[c]! - sx[b]!) * (sy[a]! - sy[b]!) <= 0;
      let texLayer = 0;
      const tex = m.textures ? m.textures[f]! : -1;
      const layer = tex >= 0 && m.uvs && at.textureLayer ? at.textureLayer(tex) : -1;
      if (layer >= 0) {
        // Textured: colour = texel * light / 127 in the shader (render.md 6); c1..c3 are the light levels.
        texLayer = layer + 1;
        const uv = m.uvs!;
        const o = f * 6;
        // UVs travel as i16 * 256: drop the whole repeats (REPEAT wrap) so they stay in range.
        const du = Math.floor(Math.min(uv[o]!, uv[o + 2]!, uv[o + 4]!));
        const dv = Math.floor(Math.min(uv[o + 1]!, uv[o + 3]!, uv[o + 5]!));
        for (let k = 0; k < 3; k++) {
          texUv[k * 2] = Math.round((uv[o + k * 2]! - du) * 256);
          texUv[k * 2 + 1] = Math.round((uv[o + k * 2 + 1]! - dv) * 256);
        }
      } else if (tex >= 0) {
        texLayer = 0;
        // Light levels until the texture uploads: shade the texture's average colour.
        const avg = at.textureColor(tex);
        c1 = shade(avg, c1);
        c2 = shade(avg, c2);
        c3 = shade(avg, c3);
      } else if (at.tint && at.tint.amount > 0) {
        const t = at.tint;
        c1 = interpolateHsl(c1, t.h, t.s, t.l, t.amount);
        c2 = interpolateHsl(c2, t.h, t.s, t.l, t.amount);
        c3 = interpolateHsl(c3, t.h, t.s, t.l, t.amount);
      }
      const al = faceTransparency(modelAlpha, alphas ? alphas[f]! : 0);
      const bias = overFloor(m.bias ? m.bias[f]! : 0);
      // Written in place (VertexWriter.reserve): same fields as push(), untextured faces get tex, u, v = 0.
      const w = al !== 0 ? alpha : opaque;
      const o = w.reserve(3);
      const F = w.f32, I = w.i32, H = w.i16;
      for (let j = 0; j < 3; j++) {
        const k = back && j > 0 ? 3 - j : j;
        const vi = k === 0 ? a : k === 1 ? b : c;
        const ok = o + j * WORDS;
        F[ok] = wx[vi]!;
        F[ok + 1] = wy[vi]!;
        F[ok + 2] = wz[vi]!;
        I[ok + 3] = packAbhsl(al, bias, k === 0 ? c1 : k === 1 ? c2 : c3);
        const h = ok * 2 + 8;
        H[h] = texLayer;
        H[h + 1] = texLayer > 0 ? texUv[k * 2]! : 0;
        H[h + 2] = texLayer > 0 ? texUv[k * 2 + 1]! : 0;
        H[h + 3] = at.unfogged ? 2 : 0;
      }
    }
    return { topY: topY, faces: n };
  }
}
