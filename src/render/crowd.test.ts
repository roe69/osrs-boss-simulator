import { describe, expect, it } from 'vitest';
import { CROWD, KEY, KEYS, cellCycle, cellsOf, crowdAnimAt, crowdMoves, crowdShown, emitCell, groupKey, lodOf, stillCell, type CrowdAnim } from './crowd';
import { lightModel, npcLight, type LitModel } from './lighting';
import { newPose } from './pose';
import { VertexWriter, WORDS } from './vertices';
import type { ModelData } from '../shared';

const C = 30;
/** A flat 8 x 8 grid of quads (128 triangles), a vertex every 8 units. */
function grid(): LitModel {
  const n = 9, vc = n * n, fc = 2 * 8 * 8;
  const vx = new Int32Array(vc), vy = new Int32Array(vc), vz = new Int32Array(vc);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) (vx[j * n + i] = i * 8), (vy[j * n + i] = -(i + j) * 2), (vz[j * n + i] = j * 8);
  const fa = new Int32Array(fc), fb = new Int32Array(fc), fcc = new Int32Array(fc);
  let f = 0;
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      const a = j * n + i;
      fa[f] = a; fb[f] = a + 1; fcc[f++] = a + n;
      fa[f] = a + 1; fb[f] = a + n + 1; fcc[f++] = a + n;
    }
  }
  const m: ModelData = {
    id: 1, vertexCount: vc, faceCount: fc, vertexX: vx, vertexY: vy, vertexZ: vz, faceA: fa, faceB: fb, faceC: fcc,
    faceColors: new Uint16Array(fc).fill(1000), faceRenderTypes: null, facePriorities: null, modelPriority: 0, faceAlphas: null, faceTextures: null,
    faceTextureCoords: null, texTriangleP: null, texTriangleM: null, texTriangleN: null, texRenderTypes: null, vertexSkins: null, faceSkins: null,
    faceBias: null, boneWeights: null, vertexNormals: null, faceNormals: null, faceUVs: null, vertexGroups: null, faceGroups: null,
  };
  return lightModel(m, npcLight(0, 0));
}

describe('crowd animation cells', () => {
  const crowd = {
    start: 100, period: 300, phase: new Float32Array([0, 60, 400]), emote: new Uint8Array([0, 1, 1]), emotes: [10, 11],
    rate: new Float32Array([1, 1, 1]), rest: 0,
  };
  const out: CrowdAnim = { anim: 0, cell: 0 };
  const lens = [30, 30];

  it('stands before its first round, then plays an emote of the round, then stands again', () => {
    crowdAnimAt(crowd, 1, 100 + 59, lens, 100, out);
    expect(out.anim).toBe(0);
    crowdAnimAt(crowd, 1, 100 + 60, lens, 100, out);
    expect(out.anim).toBeGreaterThan(0);
    expect(out.cell).toBe(0);
    crowdAnimAt(crowd, 1, 100 + 60 + 29, lens, 100, out);
    expect(out.cell).toBe(cellsOf(30) - 1);
    crowdAnimAt(crowd, 1, 100 + 60 + 30, lens, 100, out);
    expect(out.anim).toBe(0);
  });

  it('draws each round its own emote, a rest share stands, and the draw is the same every time', () => {
    const seen = new Set<number>();
    for (let r = 0; r < 200; r++) {
      crowdAnimAt(crowd, 0, 100 + r * 300, lens, 100, out);
      seen.add(out.anim);
    }
    expect([...seen].sort()).toEqual([1, 2]);
    const lazy = { ...crowd, rest: 128 };
    let stood = 0;
    for (let r = 0; r < 400; r++) {
      crowdAnimAt(lazy, 0, 100 + r * 300, lens, 100, out);
      if (out.anim === 0) stood++;
    }
    expect(stood).toBeGreaterThan(140);
    expect(stood).toBeLessThan(260);
    crowdAnimAt(lazy, 0, 100 + 7 * 300, lens, 100, out);
    const first = out.anim;
    crowdAnimAt(lazy, 0, 100 + 7 * 300, lens, 100, out);
    expect(out.anim).toBe(first);
  });

  it('a faster player is further through its round than a slower one at the same cycle', () => {
    const fast = { ...crowd, phase: new Float32Array([0, 0, 0]), rate: new Float32Array([1.25, 0.8, 1]) };
    const cells = [0, 1].map((i) => {
      crowdAnimAt(fast, i, 100 + 20, [60, 60], 100, out);
      return out.cell;
    });
    expect(cells[0]!).toBeGreaterThan(cells[1]!);
  });

  it('a growing crowd shows none, then more, then all of its players as the camera pulls out', () => {
    const c = { count: 1000, grow: { from: 1000, cycles: 100 } };
    expect(crowdShown(c, 900)).toBe(0);
    const mid = crowdShown(c, 1050);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1000);
    expect(crowdShown(c, 1100)).toBe(1000);
    expect(crowdShown({ count: 1000 }, 0)).toBe(1000);
  });

  it('an emote that is not loaded (length 0) stands; the stand loop is a few cells', () => {
    crowdAnimAt(crowd, 0, 100 + 5, [0, 0], 100, out);
    expect(out.anim).toBe(0);
    const cells = new Set<number>();
    for (let c = 0; c < 100; c++) {
      crowdAnimAt(crowd, 2, c, lens, 100, out);
      if (out.anim === 0) cells.add(out.cell);
    }
    expect(cells.size).toBe(CROWD.standCells);
  });

  it('cells are bounded and sample the whole emote', () => {
    expect(cellsOf(1)).toBe(1);
    expect(cellsOf(1000)).toBe(CROWD.maxCells);
    expect(cellCycle(0, 10, 50)).toBe(0);
    expect(cellCycle(9, 10, 50)).toBe(45);
    expect(CROWD.maxCells).toBeLessThanOrEqual(KEY.cells);
  });

  it('group keys are unique and inside the table', () => {
    const seen = new Set<number>();
    for (const look of [0, 31]) for (const anim of [0, 7]) for (const cell of [0, 23]) for (const lod of [0, 1, 2, 3]) {
      const k = groupKey(look, anim, cell, lod);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThan(KEYS);
      seen.add(k);
    }
    expect(seen.size).toBe(2 * 2 * 2 * 4);
  });

  it('detail steps down with the size on screen, each level merging about a pixel at most', () => {
    expect(lodOf(100)).toBe(0);
    expect(lodOf(30)).toBe(1);
    expect(lodOf(20)).toBe(2);
    expect(lodOf(5)).toBe(3);
    for (let l = 1; l < 4; l++) expect(CROWD.lodCluster[l]!).toBeLessThanOrEqual((1.5 * CROWD.height) / CROWD.lodPx[l - 1]!);
  });

  it('a live crowd animates only the first looks of its deck, and only players big enough to see', () => {
    const c = { live: 2, looks: [{}, {}, {}, {}] } as never;
    expect(crowdMoves(c, 1, 100)).toBe(true);
    expect(crowdMoves(c, 2, 100)).toBe(false);
    expect(crowdMoves(c, 1, CROWD.livePx - 1)).toBe(false);
    expect(crowdMoves({ live: 4, looks: [{}, {}, {}, {}] } as never, 3, 1)).toBe(true);
    const cells = new Set(Array.from({ length: 50 }, (_, i) => stillCell(i)));
    expect(cells.size).toBe(CROWD.standCells);
  });
});

describe('crowd cell vertices', () => {
  it('writes every face in the model space at full detail', () => {
    const m = grid(), w = new VertexWriter(64);
    const n = emitCell(m, newPose(m), 0, w);
    expect(n).toBe(m.faceCount * 3);
    expect(w.count).toBe(n);
    // Vertex 0 of face 0 is the model's own vertex, no view or placement applied.
    expect(w.pos(0)).toEqual([m.vx[m.fa[0]!]!, m.vy[m.fa[0]!]!, m.vz[m.fa[0]!]!]);
    expect(w.f32.length).toBeGreaterThanOrEqual(n * WORDS);
  });

  it('coarser levels keep fewer faces, every one still a real triangle', () => {
    const m = grid();
    const counts = [0, 1, 2, 3].map((lod) => emitCell(m, newPose(m), lod, new VertexWriter(64)));
    expect(counts[0]).toBeGreaterThanOrEqual(counts[1]!);
    expect(counts[1]).toBeGreaterThanOrEqual(counts[2]!);
    expect(counts[0]).toBeGreaterThan(counts[3]!);
    expect(counts[3]).toBeGreaterThan(0);
    const w = new VertexWriter(64);
    emitCell(m, newPose(m), 3, w);
    for (let f = 0; f < w.count; f += 3) {
      const a = w.pos(f), b = w.pos(f + 1), c = w.pos(f + 2);
      expect(a).not.toEqual(b);
      expect(b).not.toEqual(c);
      expect(a).not.toEqual(c);
    }
  });

  it('leaves out a face the model never draws and a translucent one', () => {
    const m = grid();
    const hidden = { ...m, color3: Int32Array.from(m.color3, (c, i) => (i === 0 ? -2 : c)) };
    expect(emitCell(hidden, newPose(hidden), 0, new VertexWriter(64))).toBe((m.faceCount - 1) * 3);
    const ghost = { ...m, alphas: Uint8Array.from({ length: m.faceCount }, (_, i) => (i < 4 ? 200 : 0)) };
    expect(emitCell(ghost, newPose(ghost), 0, new VertexWriter(64))).toBe((m.faceCount - 4) * 3);
  });
});
