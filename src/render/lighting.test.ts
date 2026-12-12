import { describe, expect, it } from 'vitest';
import { buildGroups, computeNormals, faceTransparency, flattenBoneWeights, itemLight, lightModel, locLight, lootLight, npcLight, shade, spotLight } from './lighting';
import { testModel } from './testModel';

// One triangle in the ground plane: normal (0,-256,0) after the >>1 loop (cross = -10000 -> -5000).
const tri = { verts: [[0, 0, 0], [100, 0, 0], [0, 0, 100]] as const, faces: [[0, 1, 2]] as const };

describe('computeNormals', () => {
  it('halves the cross product into +-8192 and normalises to 256', () => {
    const m = testModel(tri);
    const n = computeNormals(m.vertexX, m.vertexY, m.vertexZ, m.faceA, m.faceB, m.faceC, null);
    expect(Array.from(n.vertex.subarray(0, 4))).toEqual([0, -256, 0, 1]);
  });

  it('stores flat faces as face normals, not into vertices', () => {
    const m = testModel({ ...tri, renderTypes: [1] });
    const n = computeNormals(m.vertexX, m.vertexY, m.vertexZ, m.faceA, m.faceB, m.faceC, m.faceRenderTypes);
    expect(Array.from(n.face)).toEqual([0, -256, 0]);
    expect(n.vertex[3]).toBe(0);
  });
});

describe('lightModel (ItemSpriteFactory.light)', () => {
  // L = (-50,-10,-50): mag 71, k = 71*768>>8 = 213; dot = 2560.
  it('lights a smooth face per vertex: 2560/213 + 64 = 76 -> lum 100*76>>7 = 59', () => {
    const lit = lightModel(testModel(tri), itemLight(0, 0));
    expect([lit.color1[0], lit.color2[0], lit.color3[0]]).toEqual([59, 59, 59]);
  });

  it('loot light: the def ambient / contrast kept, lifted and flatter than the icon light', () => {
    const icon = lightModel(testModel(tri), itemLight(0, 0)).color1[0]!;
    const loot = lightModel(testModel(tri), lootLight(0, 0)).color1[0]!;
    expect(loot).toBeGreaterThan(icon);
    expect(lootLight(10, 20).ambient - lootLight(0, 0).ambient).toBe(10);
    expect(lootLight(10, 20).contrast - lootLight(0, 0).contrast).toBe(20);
  });

  it('lights a flat face once: 2560/(106+213) + 64 = 72 -> 56, colour3 -1', () => {
    const lit = lightModel(testModel({ ...tri, renderTypes: [1] }), itemLight(0, 0));
    expect([lit.color1[0], lit.color3[0]]).toEqual([56, -1]);
  });

  it('keeps hue/sat bits and clamps lum to 2..126', () => {
    expect(shade(0xfc00 | 127, 1000)).toBe(0xfc00 | 126);
    expect(shade(0xfc00 | 10, 1)).toBe(0xfc00 | 2);
  });

  it('alpha 255 hides the face, 254 is flat HSL 128', () => {
    const m = testModel({ verts: tri.verts, faces: [[0, 1, 2], [0, 1, 2]], alphas: [255, 254] });
    const lit = lightModel(m, itemLight(0, 0));
    expect(lit.color3[0]).toBe(-2);
    expect([lit.color1[1], lit.color3[1]]).toEqual([128, -1]);
  });

  it('recolours before lighting', () => {
    const m = testModel({ ...tri, colors: [500] });
    const lit = lightModel(m, itemLight(0, 0), { recolor: { find: [500], replace: [0x8000 | 100] } });
    expect(lit.color1[0]).toBe(0x8000 | 59);
  });

  it('computes radius and top', () => {
    const lit = lightModel(testModel({ verts: [[3, -4, 0], [0, 0, 0], [0, 0, 1]], faces: [[0, 1, 2]] }), itemLight(0, 0));
    expect([lit.radius, lit.minY]).toEqual([5, -4]);
  });
});

describe('animation tables and transparency', () => {
  it('groups indices by label', () => {
    const g = buildGroups(Int32Array.from([2, 0, 2, 1]));
    expect(g.map((x) => Array.from(x))).toEqual([[1], [3], [0, 2]]);
  });

  it('combines model and face transparency (ModelUploader.faceTransparency)', () => {
    expect(faceTransparency(-1, 0)).toBe(255);
    expect(faceTransparency(0, 100)).toBe(100);
    expect(faceTransparency(128, 0)).toBe(126);
    expect(faceTransparency(128, 253)).toBe(253);
  });
});

describe('lighting constants (skeletal.md 10)', () => {
  it('npcs: ambient + 64, contrast byte * 5 + 850, light (-30, -50, -30)', () => {
    expect(npcLight(25, 20)).toEqual({ ambient: 89, contrast: 950, lx: -30, ly: -50, lz: -30 });
  });

  it('spotanims take the contrast byte raw; locs use +64, +768, (-50, -10, -50)', () => {
    expect(spotLight(60, 60)).toEqual({ ambient: 124, contrast: 910, lx: -30, ly: -50, lz: -30 });
    expect(locLight(0, 25)).toEqual({ ambient: 64, contrast: 793, lx: -50, ly: -10, lz: -50 });
  });
});

describe('bone weights', () => {
  it('flattens per-vertex (bone, weight) lists; none = null', () => {
    const w = flattenBoneWeights([[{ bone: 3, scale: 200 }, { bone: 4, scale: 55 }], [], [{ bone: 1, scale: 255 }]])!;
    expect([...w.offsets]).toEqual([0, 2, 2, 3]);
    expect([...w.ids]).toEqual([3, 4, 1]);
    expect([...w.weights]).toEqual([200, 55, 255]);
    expect(flattenBoneWeights([[], []])).toBeNull();
    expect(flattenBoneWeights(null)).toBeNull();
  });
});
