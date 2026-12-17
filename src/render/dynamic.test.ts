import { describe, expect, it } from 'vitest';
import { OrbitCamera, projectPoint, viewProjection } from './camera';
import { BACK_FACE_BIAS, DynamicEmitter, type Placement } from './dynamic';
import { itemLight, lightModel } from './lighting';
import { PickBuffer } from './pick';
import { newPose } from './pose';
import { testModel } from './testModel';
import { OVER_FLOOR_BIAS, VertexWriter } from './vertices';

describe('DynamicEmitter', () => {
  // A quad facing up (two triangles) at the focus, one opaque, one 50% alpha; camera looks down at it.
  const quad = testModel({
    verts: [[-100, 0, -100], [100, 0, -100], [100, 0, 100], [-100, 0, 100]],
    faces: [[0, 1, 2], [0, 2, 3], [0, 2, 1]],
    alphas: [0, 128, 0],
  });
  const m = lightModel(quad, itemLight(0, 0));
  const cam = new OrbitCamera();
  cam.setFocus({ x: 1000, y: 0, z: 1000 });
  const view = cam.view(800, 600);
  const at: Placement = { x: 1000, y: 0, z: 1000, orientation: 0, pitch: 0, scaleXZ: 128, scaleY: 128, tint: null, textureColor: () => 0 };

  it('keeps faces GL draws as front (CCW on screen, frontFace CCW) and culls the rest', () => {
    // GL's rule, independent of the emitter: visually counter-clockwise on a y-down screen = negative area.
    const screenArea = (f: readonly number[]): number => {
      const p = f.map((i) => {
        const v = quad.vertexX[i]!, z = quad.vertexZ[i]!;
        return projectPoint(view, 1000 + v, 0, 1000 + z)!;
      });
      return (p[1]!.x - p[0]!.x) * (p[2]!.y - p[0]!.y) - (p[2]!.x - p[0]!.x) * (p[1]!.y - p[0]!.y);
    };
    expect(screenArea([0, 1, 2])).toBeLessThan(0);
    expect(screenArea([0, 2, 3])).toBeLessThan(0);
    expect(screenArea([0, 2, 1])).toBeGreaterThan(0);
    const o = new VertexWriter(), a = new VertexWriter(), pick = new PickBuffer();
    const e = new DynamicEmitter().emit(m, newPose(m), at, view, o, a, pick, 7);
    expect(e.faces).toBe(2);
    expect(o.count).toBe(3);
    expect(a.count).toBe(3);
    expect(a.abhsl(0) >>> 24).toBe(128);
    // Face 2 (reversed winding) was culled: the opaque face is face 0's triangle.
    expect(o.pos(0)).toEqual([900, 0, 900]);
    expect(o.pos(1)).toEqual([1100, 0, 900]);
    expect(pick.hit(400, 300)).toEqual([7]);
  });

  it('twoSided keeps a face seen from behind, wound the other way so GL draws it as a front face', () => {
    const o = new VertexWriter(), a = new VertexWriter();
    const e = new DynamicEmitter().emit(m, newPose(m), { ...at, twoSided: true }, view, o, a, null, 0);
    expect(e.faces).toBe(3);
    expect(o.count).toBe(6);
    // Face 2 is [0, 2, 1] seen from behind: written as 0, 1, 2 (the same screen winding as face 0).
    const tris = [0, 3].map((i) => [o.pos(i), o.pos(i + 1), o.pos(i + 2)]);
    for (const t of tris) expect(t).toEqual([[900, 0, 900], [1100, 0, 900], [1100, 0, 1100]]);
  });

  it('twoSided: a face seen from behind gives way to a front face at the same depth (two-layer items)', () => {
    const o = new VertexWriter(), a = new VertexWriter();
    new DynamicEmitter().emit(m, newPose(m), { ...at, twoSided: true }, view, o, a, null, 0);
    const biases = [0, 3].map((i) => (o.abhsl(i) >>> 16) & 255).sort((x, y) => x - y);
    expect(biases).toEqual([OVER_FLOOR_BIAS - BACK_FACE_BIAS, OVER_FLOOR_BIAS]);
  });

  it('fades the whole model by its transparency: opaque faces go to the alpha stream, alpha faces fade further', () => {
    const o = new VertexWriter(), a = new VertexWriter();
    new DynamicEmitter().emit(m, newPose(m), { ...at, transparency: 128 }, view, o, a, null, 0);
    expect(o.count).toBe(0);
    expect(a.count).toBe(6);
    // face + (253 - face) * t >> 8: 0 -> 126, 128 -> 190.
    const alphas = [a.abhsl(0) >>> 24, a.abhsl(3) >>> 24].sort((x, y) => x - y);
    expect(alphas).toEqual([126, 190]);
  });

  it('orientation 512 turns (x, z) -> (z sin + x cos, z cos - x sin)', () => {
    const tri = lightModel(testModel({ verts: [[100, 0, 0], [0, 0, 0], [0, 0, 100]], faces: [[0, 1, 2], [0, 2, 1]] }), itemLight(0, 0));
    const o = new VertexWriter(), a = new VertexWriter();
    new DynamicEmitter().emit(tri, newPose(tri), { ...at, orientation: 512 }, view, o, a, null, 0);
    const xs = Array.from({ length: o.count }, (_, i) => o.pos(i));
    const moved = xs.find((p) => Math.abs(p[2] - 900) < 1e-3);
    expect(moved).toBeDefined();
    expect(moved![0]).toBeCloseTo(1000, 3);
  });

  const tri = lightModel(testModel({ verts: [[100, 0, 0], [0, 0, 0], [0, 0, 100]], faces: [[0, 1, 2], [0, 2, 1]] }), itemLight(0, 0));
  const positions = (w: VertexWriter): [number, number, number][] => Array.from({ length: w.count }, (_, i) => w.pos(i));

  it('scales the posed vertices (npc and spotanim resize after posing, skeletal.md 6)', () => {
    const p = newPose(tri);
    p.x[0] = 150; // as if an animation moved it
    const o = new VertexWriter(), a = new VertexWriter();
    new DynamicEmitter().emit(tri, p, { ...at, scaleXZ: 256 }, view, o, a, null, 0);
    expect(positions(o).some((v) => Math.abs(v[0] - 1300) < 1e-3)).toBe(true);
  });

  it('spotanim quarter turns apply after the resize: x\' = z, z\' = -x', () => {
    const o = new VertexWriter(), a = new VertexWriter();
    new DynamicEmitter().emit(tri, newPose(tri), { ...at, scaleXZ: 256, turns: 1 }, view, o, a, null, 0);
    const v = positions(o);
    // (100, 0, 0) -> scaled (200, 0, 0) -> turned (0, 0, -200); (0, 0, 100) -> (200, 0, 0).
    expect(v.some((p) => Math.abs(p[0] - 1000) < 1e-3 && Math.abs(p[2] - 800) < 1e-3)).toBe(true);
    expect(v.some((p) => Math.abs(p[0] - 1200) < 1e-3 && Math.abs(p[2] - 1000) < 1e-3)).toBe(true);
  });

  it('a textured face with an uploaded layer carries layer + 1 and its uv * 256; else the average colour', () => {
    const base = testModel({ verts: [[100, 0, 0], [0, 0, 0], [0, 0, 100]], faces: [[0, 1, 2], [0, 2, 1]] });
    const tex = lightModel(
      { ...base, faceTextures: Int16Array.of(215, 215), faceUVs: Float32Array.of(2, 0, 2.5, 0, 2, 1, 2, 0, 2, 1, 2.5, 0) },
      itemLight(0, 0),
    );
    const o = new VertexWriter(), a = new VertexWriter();
    new DynamicEmitter().emit(tex, newPose(tex), { ...at, textureLayer: (id) => (id === 215 ? 3 : -1) }, view, o, a, null, 0);
    const t = Array.from({ length: o.count }, (_, i) => o.tex(i));
    expect(t.every((x) => x[0] === 4)).toBe(true);
    // Whole repeats dropped: u 2 .. 2.5 travel as 0 .. 128.
    expect(t.some((x) => x[1] === 128)).toBe(true);
    const o2 = new VertexWriter();
    new DynamicEmitter().emit(tex, newPose(tex), { ...at, textureLayer: () => -1 }, view, o2, new VertexWriter(), null, 0);
    expect(o2.tex(0)[0]).toBe(0);
  });

  it('actor faces win the depth test over the floor under them, not over a wall half a tile in front', () => {
    const o = new VertexWriter(), a = new VertexWriter();
    new DynamicEmitter().emit(m, newPose(m), at, view, o, a, null, 0);
    for (const w of [o, a]) for (let i = 0; i < w.count; i++) expect((w.abhsl(i) >>> 16) & 255).toBe(OVER_FLOOR_BIAS);
    // Window depth as the vert shader computes it (reverse Z: larger = nearer, depthFunc GREATER).
    const vp = viewProjection(view);
    const depth = (p: readonly number[], bias: number): number => {
      const cz = vp[2]! * p[0]! + vp[6]! * p[1]! + vp[10]! * p[2]! + vp[14]!;
      const cw = vp[3]! * p[0]! + vp[7]! * p[1]! + vp[11]! * p[2]! + vp[15]!;
      return (cz + bias / 128) / cw;
    };
    const eye = [view.eyeX, view.eyeY, view.eyeZ];
    const toward = (p: readonly number[], d: number): number[] => {
      const v = eye.map((e, k) => e - p[k]!);
      const n = Math.hypot(v[0]!, v[1]!, v[2]!);
      return p.map((c, k) => c + (v[k]! * d) / n);
    };
    // Where the eye ray through p crosses the floor (y = 0; y grows down).
    const floorOnRay = (p: readonly number[]): number[] => {
      const t = eye[1]! / (eye[1]! - p[1]!);
      return eye.map((e, k) => e + (p[k]! - e) * t);
    };
    for (const p of [[1000, 0, 1000], [1300, 0, 800], [1000, 10, 1000]]) {
      expect(depth(p, OVER_FLOOR_BIAS)).toBeGreaterThan(depth(floorOnRay(p), 0));
    }
    // A wall face half a tile nearer on the same ray still hides the actor.
    expect(depth(toward([1000, -100, 1000], 64), 0)).toBeGreaterThan(depth([1000, -100, 1000], OVER_FLOOR_BIAS));
  });

  it('emitRim draws a band round the silhouette: the faces seen from behind, pushed out, flat colour, behind the model', () => {
    // A closed cube (y up is negative), each quad wound as the up-facing quad above: (b - a) x (c - a) points out.
    const v: [number, number, number][] = [];
    for (const y of [0, -100]) for (const [x, z] of [[-50, -50], [50, -50], [50, 50], [-50, 50]] as const) v.push([x, y, z]);
    const quads = [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const cube = lightModel(testModel({ verts: v, faces: quads.flatMap(([a, b, c, d]) => [[a!, b!, c!], [a!, c!, d!]] as [number, number, number][]) }), itemLight(0, 0));
    const cam2 = new OrbitCamera();
    cam2.setFocus({ x: 1000, y: -50, z: 1000 });
    const view2 = cam2.view(800, 600);
    const e = new DynamicEmitter(), o2 = new VertexWriter(), rim = new VertexWriter();
    const shown = e.emit(cube, newPose(cube), at, view2, o2, new VertexWriter(), null, 0).faces;
    expect(shown).toBeGreaterThanOrEqual(4);
    e.emitRim(cube, newPose(cube), view2, rim, 0x1234, 100, 3, 1);
    // The rest of the faces (seen from behind), give or take one edge-on side.
    expect(Math.abs(rim.count / 3 - (12 - shown))).toBeLessThanOrEqual(2);
    for (let i = 0; i < rim.count; i++) {
      expect(rim.abhsl(i) & 0xffff).toBe(0x1234);
      expect(rim.abhsl(i) >>> 24).toBe(155);
      expect(rim.i16[i * 12 + 11]).toBe(2);
    }
    // Wider on screen than the cube, and pushed back: its nearest corner is well behind the cube's nearest one.
    const span = (w: VertexWriter): number => {
      const xs = Array.from({ length: w.count }, (_, i) => projectPoint(view2, ...w.pos(i))!.x);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(span(rim)).toBeGreaterThan(span(o2) + 2);
    const near = (w: VertexWriter): number =>
      Math.min(...Array.from({ length: w.count }, (_, i) => { const p = w.pos(i); return Math.hypot(p[0] - view2.eyeX, p[1] - view2.eyeY, p[2] - view2.eyeZ); }));
    expect(near(rim)).toBeGreaterThan(near(o2) + 20);
  });
});
