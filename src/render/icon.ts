// Inventory item icons, 36x32, drawn on the CPU like the client's software rasteriser. Ported from RuneLite
// cache/item/ItemSpriteFactory.createSpritePixels, Model.calculateBoundsCylinder / projectAndDraw and
// SpritePixels.drawBorder / drawShadow (BSD-2): stack model by countObj/countCo, resize, recolour, item
// lighting, zoom2d/xan2d/yan2d/zan2d/offsets, centre (16, 16), zoom 512, painter's order, 1-px border, shadow.
// The triangle fill (pixel coverage, gouraud HSL per pixel) is our own; UNVERIFIED pixel-exact against Graphics3D.
// Noted items (notedTemplate) draw as the plain item: the cache module does not merge note templates.

import type { ModelData, ObjDef, TextureDef } from '../shared';
import { faceTransparency, itemLight, lightModel, shade } from './lighting';
import { transformModel } from './models';
import { FaceSorter } from './order';
import { COSINE, SINE } from './trig';

export const ICON_W = 36;
export const ICON_H = 32;
/** Inventory icon shadow colour (RuneLite SpritePixels.DEFAULT_SHADOW_COLOR, border 1). */
export const ICON_SHADOW = 0x302020;
const ZOOM = 512;
const CENTRE = 16;

export interface IconDefs {
  obj(id: number): ObjDef | undefined;
  model(id: number): ModelData | undefined;
  texture(id: number): TextureDef | undefined;
}

/** The def whose model the icon shows for `qty` (countObj / countCo), or the base def. */
export function stackDef(defs: IconDefs, def: ObjDef, qty: number): ObjDef {
  if (qty <= 1 || def.countObj.length === 0) return def;
  let id = -1;
  for (let i = 0; i < 10; i++) {
    const co = def.countCo[i] ?? 0;
    if (co !== 0 && qty >= co) id = def.countObj[i] ?? -1;
  }
  return (id !== -1 && defs.obj(id)) || def;
}

/** Packed 0xRRGGBB pixels, 0 = transparent; null until the def and model are loaded. */
export function rasterIcon(
  defs: IconDefs, def: ObjDef, palette: Uint32Array, border = 1, shadow = ICON_SHADOW,
): Uint32Array<ArrayBuffer> | null {
  const raw = defs.model(def.inventoryModel);
  if (!raw) return null;
  const sized = def.resizeX !== 128 || def.resizeY !== 128 || def.resizeZ !== 128
    ? transformModel(raw, 0, def.resizeX, def.resizeY, def.resizeZ)
    : raw;
  // ObjDef.contrast arrives already scaled (op 114 * 5 on decode, as the client's ItemComposition).
  const m = lightModel(sized, itemLight(def.ambient, def.contrast), def);

  // Model.calculateBoundsCylinder.
  let height = 0, bottom = 0, xz = 0;
  for (let v = 0; v < m.vertexCount; v++) {
    const y = m.vy[v]!, d = m.vx[v]! * m.vx[v]! + m.vz[v]! * m.vz[v]!;
    if (-y > height) height = -y;
    if (y > bottom) bottom = y;
    if (d > xz) xz = d;
  }
  xz = Math.trunc(Math.sqrt(xz) + 0.99);
  const radius = Math.trunc(Math.sqrt(xz * xz + height * height) + 0.99);
  const diameter = radius + Math.trunc(Math.sqrt(xz * xz + bottom * bottom) + 0.99);

  const xan = def.xan2d & 2047, yan = def.yan2d & 2047, zan = def.zan2d & 2047;
  const zoom = def.zoom2d;
  const yOff = Math.trunc(height / 2) + ((zoom * SINE[xan]!) >> 16) + def.offsetY2d;
  const zOff = ((zoom * COSINE[xan]!) >> 16) + def.offsetY2d;
  const xOff = def.offsetX2d;

  // Model.projectAndDraw(0, yan2d, zan2d, xan2d, ...): z-axis, then y-axis turn, offset, then pitch by xan2d.
  const sx = new Int32Array(m.vertexCount), sy = new Int32Array(m.vertexCount), sz = new Int32Array(m.vertexCount);
  const ok = new Uint8Array(m.vertexCount);
  const sinX = SINE[xan]!, cosX = COSINE[xan]!;
  const zRel = (sinX * yOff + cosX * zOff) >> 16;
  for (let v = 0; v < m.vertexCount; v++) {
    let x = m.vx[v]!, y = m.vy[v]!, z = m.vz[v]!;
    if (zan !== 0) {
      const s = SINE[zan]!, c = COSINE[zan]!;
      const t = (y * s + x * c) >> 16;
      y = (y * c - x * s) >> 16;
      x = t;
    }
    if (yan !== 0) {
      const s = SINE[yan]!, c = COSINE[yan]!;
      const t = (z * s + x * c) >> 16;
      z = (z * c - x * s) >> 16;
      x = t;
    }
    x += xOff;
    y += yOff;
    z += zOff;
    const t = (y * cosX - z * sinX) >> 16;
    z = (y * sinX + z * cosX) >> 16;
    sz[v] = z - zRel;
    if (z <= 0) continue;
    ok[v] = 1;
    sx[v] = Math.trunc((x * ZOOM) / z) + CENTRE;
    sy[v] = Math.trunc((t * ZOOM) / z) + CENTRE;
  }

  const depth = new Int32Array(m.faceCount);
  for (let f = 0; f < m.faceCount; f++) {
    depth[f] = -1;
    if (m.color3[f] === -2) continue;
    const a = m.fa[f]!, b = m.fb[f]!, c = m.fc[f]!;
    if (!ok[a] || !ok[b] || !ok[c]) continue;
    if ((sx[a]! - sx[b]!) * (sy[c]! - sy[b]!) - (sx[c]! - sx[b]!) * (sy[a]! - sy[b]!) <= 0) continue;
    const k = Math.trunc((sz[a]! + sz[b]! + sz[c]!) / 3) + radius;
    depth[f] = k < 0 ? 0 : k >= diameter ? diameter - 1 : k;
  }
  const order = new Int32Array(m.faceCount);
  const n = new FaceSorter().sort(depth, m.faceCount, Math.max(1, diameter), m.priorities, order);

  const px = new Uint32Array(ICON_W * ICON_H);
  for (let i = 0; i < n; i++) {
    const f = order[i]!;
    let c1 = m.color1[f]!, c2 = m.color2[f]!, c3 = m.color3[f]!;
    if (c3 === -1) c2 = c3 = c1;
    const tex = m.textures ? m.textures[f]! : -1;
    if (tex >= 0) {
      // No texture sampling yet: the texture's average colour at the face's light levels.
      const avg = defs.texture(tex)?.averageHsl ?? 0;
      c1 = shade(avg, c1);
      c2 = shade(avg, c2);
      c3 = shade(avg, c3);
    }
    const alpha = faceTransparency(0, m.alphas ? m.alphas[f]! : 0);
    const a = m.fa[f]!, b = m.fb[f]!, c = m.fc[f]!;
    fillTriangle(px, palette, sx[a]!, sy[a]!, sx[b]!, sy[b]!, sx[c]!, sy[c]!, c1, c2, c3, alpha);
  }
  let out = px;
  if (border >= 1) out = drawBorder(out, 1);
  if (shadow !== 0) drawShadow(out, shadow);
  return out;
}

/** Fill pixels whose centres lie inside the triangle, HSL interpolated per pixel; alpha 0 = opaque. */
export function fillTriangle(
  px: Uint32Array, palette: Uint32Array,
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
  h1: number, h2: number, h3: number, alpha: number,
): void {
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (area === 0 || alpha >= 255) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(ICON_W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(ICON_H - 1, Math.ceil(Math.max(ay, by, cy)));
  const keep = 256 - alpha;
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5;
      const w1 = ((cx - bx) * (py - by) - (cy - by) * (qx - bx)) / area;
      const w2 = ((ax - cx) * (py - cy) - (ay - cy) * (qx - cx)) / area;
      const w3 = 1 - w1 - w2;
      if (w1 < 0 || w2 < 0 || w3 < 0) continue;
      const hsl = h1 === h2 && h2 === h3 ? h1 : Math.trunc(w1 * h1 + w2 * h2 + w3 * h3);
      const src = palette[hsl & 0xffff]!;
      const i = y * ICON_W + x;
      if (alpha === 0) px[i] = src;
      else {
        const dst = px[i]!;
        px[i] = ((((src & 0xff00ff) * keep) >>> 8) & 0xff00ff) + ((((src & 0xff00) * keep) >> 8) & 0xff00)
          + ((((dst & 0xff00ff) * alpha) >>> 8) & 0xff00ff) + ((((dst & 0xff00) * alpha) >> 8) & 0xff00);
      }
    }
  }
}

/** SpritePixels.drawBorder: empty pixels next to a filled one (W, N, E, S) take `color`. */
export function drawBorder(px: Uint32Array, color: number): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(px.length);
  for (let y = 0; y < ICON_H; y++) {
    for (let x = 0; x < ICON_W; x++) {
      const i = y * ICON_W + x;
      let p = px[i]!;
      if (p === 0 && ((x > 0 && px[i - 1] !== 0) || (y > 0 && px[i - ICON_W] !== 0)
        || (x < ICON_W - 1 && px[i + 1] !== 0) || (y < ICON_H - 1 && px[i + ICON_W] !== 0))) p = color;
      out[i] = p;
    }
  }
  return out;
}

/** SpritePixels.drawShadow: an empty pixel whose north-west neighbour is filled takes `color` (in place). */
export function drawShadow(px: Uint32Array, color: number): void {
  for (let y = ICON_H - 1; y > 0; y--) {
    for (let x = ICON_W - 1; x > 0; x--) {
      const i = y * ICON_W + x;
      if (px[i] === 0 && px[i - 1 - ICON_W] !== 0) px[i] = color;
    }
  }
}

/** Pixels to RGBA bytes for ImageData (0 stays transparent). */
export function iconRgba(px: Uint32Array): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(px.length * 4);
  for (let i = 0; i < px.length; i++) {
    const p = px[i]!;
    if (p === 0) continue;
    out[i * 4] = (p >> 16) & 255;
    out[i * 4 + 1] = (p >> 8) & 255;
    out[i * 4 + 2] = p & 255;
    out[i * 4 + 3] = 255;
  }
  return out;
}
