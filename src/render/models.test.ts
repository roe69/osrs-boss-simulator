import { describe, expect, it } from 'vitest';
import type { Assets, LocDef, ModelData, PlayerAppearance, SpotAnimDef } from '../shared';
import { DIAGONAL_YAW, ModelStore, locModelIds, mergeModels, seqHands, transformModel, wallDecorParts } from './models';
import { lightModel, npcLight } from './lighting';
import { newPose } from './pose';
import { testModel } from './testModel';

const tri = testModel({ verts: [[100, 0, 0], [0, -50, 0], [0, 0, 100]], faces: [[0, 1, 2]] });

function spot(rotation: number): SpotAnimDef {
  return { id: 1, model: 7, seq: -1, scaleXZ: 128, scaleY: 128, rotation, ambient: 0, contrast: 0, recolor: null, retexture: null };
}

const assetsWith = (s: SpotAnimDef): Assets =>
  ({ spotAnim: () => s, model: () => tri } as unknown as Assets);

describe('ModelStore.spot', () => {
  it('keeps the base model: resize and rotation apply after posing (docs/skeletal.md 6)', () => {
    const m = new ModelStore(assetsWith({ ...spot(90), scaleXZ: 256, scaleY: 64 })).spot(1)!;
    expect([m.vx[0], m.vy[1], m.vz[2]]).toEqual([100, -50, 100]);
  });

  it('reads SpotAnimDef.rotation degrees as quarter turns', () => {
    expect([0, 90, 180, 270].map(ModelStore.spotTurns)).toEqual([0, 1, 2, 3]);
  });
});

describe('loc models', () => {
  const def = (models: { model: number; shape: number }[]): LocDef => ({ models } as unknown as LocDef);

  it('shape 11 uses shape 10 models; the agnostic list serves shapes 10/11 only', () => {
    expect(locModelIds(def([{ model: 5, shape: 10 }, { model: 6, shape: 0 }]), 11)).toEqual([5]);
    expect(locModelIds(def([{ model: 9, shape: -1 }]), 10)).toEqual([9]);
    expect(locModelIds(def([{ model: 9, shape: -1 }]), 11)).toEqual([9]);
    expect(locModelIds(def([{ model: 9, shape: -1 }]), 0)).toEqual([]);
    expect(locModelIds(def([{ model: 9, shape: -1 }]), 22)).toEqual([]);
  });

  it('reads loc offsets as signed shorts (Fight Caves floor plates: offsetHeight 65533 = -3)', () => {
    const d = { models: [{ model: 7, shape: 22 }], modelSizeX: 128, modelSizeHeight: 128, modelSizeY: 128,
      offsetX: 0, offsetHeight: 65533, offsetY: 2, ambient: 0, contrast: 0, recolor: null, retexture: null } as unknown as LocDef;
    const m = new ModelStore({ loc: () => d, model: () => tri } as unknown as Assets).loc(1, 22, 0)!;
    expect(m.vy[1]).toBe(-53);
    expect(m.vz[2]).toBe(102);
  });

  it('bakes the 45 degree diagonal turn in integer tables', () => {
    const m = transformModel(tri, 0, 128, 128, 128, 0, 0, 0, DIAGONAL_YAW);
    // (100, 0) turned by 256 JAU11: x = 100 cos45, z = -100 sin45 (>> 16 floors).
    expect(m.vertexX[0]).toBe(70);
    expect(m.vertexZ[0]).toBe(-71);
    expect(m.vertexY[1]).toBe(-50);
  });

  it('builds wall decoration shapes 4..8 from shape-4 models, pushed off what they hang on', () => {
    // Shape 5 on a west wall (rotation 0): 16 + 1 east of the tile centre; on a north wall with displacement 30: 31 south.
    expect(wallDecorParts(5, 0, undefined)).toEqual([{ rotation: 0, dx: 17, dz: 0 }]);
    expect(wallDecorParts(5, 1, 30)).toEqual([{ rotation: 1, dx: 0, dz: -31 }]);
    expect(wallDecorParts(4, 2, 30)).toEqual([{ rotation: 2, dx: -1, dz: 0 }]);
    // Diagonals draw the model turned onto the diagonal (rotation + 4); 8 = the outer side and the inner one.
    expect(wallDecorParts(6, 0, undefined)).toEqual([{ rotation: 4, dx: 9, dz: -9 }]);
    expect(wallDecorParts(7, 0, undefined)).toEqual([{ rotation: 6, dx: -1, dz: 1 }]);
    expect(wallDecorParts(8, 1, 20)).toEqual([{ rotation: 5, dx: -11, dz: -11 }, { rotation: 7, dx: 1, dz: 1 }]);
    expect(wallDecorParts(10, 0, undefined)).toEqual([]);
    // A rotation 4..7 shape-4 model: mirrored, turned 45 degrees and moved (45, -45) before its quarter turns.
    const d = { models: [{ model: 7, shape: 4 }], modelSizeX: 128, modelSizeHeight: 128, modelSizeY: 128,
      offsetX: 0, offsetHeight: 0, offsetY: 0, ambient: 0, contrast: 0, recolor: null, retexture: null } as unknown as LocDef;
    const m = new ModelStore({ loc: () => d, model: () => tri } as unknown as Assets).loc(1, 4, 4)!;
    expect([m.vx[0], m.vz[0]]).toEqual([70 + 45, -71 - 45]);
  });
});

describe('mergeModels priorities', () => {
  const part = (modelPriority: number, priorities?: number[]): ModelData =>
    ({ ...testModel({ verts: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2]], priorities }), modelPriority });

  it('keeps each part\'s own model priority when no part has a per-face table (armadyl body + chest)', () => {
    const m = mergeModels([part(3), part(10)]);
    expect(Array.from(m.facePriorities!)).toEqual([3, 10]);
  });

  it('fills a flat part with its model priority beside a per-face part (bandos body + fire cape)', () => {
    const m = mergeModels([part(10), part(0, [5])]);
    expect(Array.from(m.facePriorities!)).toEqual([10, 5]);
  });

  it('stays table-free when every part shares one priority', () => {
    expect(mergeModels([part(4), part(4)]).facePriorities).toBeNull();
  });
});

describe('mergeModels vertex weld', () => {
  // A head (label 1) and a body (label 2) meeting at the neck; the body also has a vertex no face uses.
  const head = testModel({ verts: [[-5, -160, 0], [5, -160, 0], [0, -190, 0]], faces: [[0, 1, 2]], skins: [1, 1, 1] });
  const body = testModel({ verts: [[5, -160, 0], [-5, -160, 0], [0, -100, 0], [9, 9, 9]], faces: [[0, 1, 2]], skins: [2, 2, 2, 2] });

  it('shares a corner at a position an earlier part already took, keeping that part\'s label, as the game client does', () => {
    const m = mergeModels([head, body]);
    expect(m.vertexCount).toBe(4);
    expect([m.faceA[1], m.faceB[1], m.faceC[1]]).toEqual([1, 0, 3]);
    expect(Array.from(m.vertexSkins!)).toEqual([1, 1, 1, 2]);
    expect(Array.from(m.vertexY)).toEqual([-160, -160, -190, -100]);
  });

  it('keeps the seam closed when the head\'s label moves (the laugh emote tilting the head back)', () => {
    const m = lightModel(mergeModels([head, body]), npcLight(0, 0));
    const p = newPose(m);
    for (const v of m.vertexGroups![1]!) p.z[v] = p.z[v]! - 20;
    // The body's top corners are the head's: they moved with it, so no gap opens between the parts.
    expect([p.z[m.fa[1]!], p.z[m.fb[1]!], p.z[m.fc[1]!]]).toEqual([-20, -20, 0]);
  });
});

describe('ModelStore.player part order', () => {
  // A hood (head slot, label 5) and a jaw kit (label 1) sharing a corner at the chin, plus a torso kit (label 2).
  const hood = testModel({ verts: [[0, -200, 0], [20, -220, 0], [-20, -220, 0]], faces: [[0, 1, 2]], skins: [5, 5, 5] });
  const jaw = testModel({ verts: [[0, -200, 0], [10, -190, 0], [-10, -190, 0]], faces: [[0, 1, 2]], skins: [1, 1, 1] });
  const torso = testModel({ verts: [[0, -150, 0], [30, -100, 0], [-30, -100, 0]], faces: [[0, 1, 2]], skins: [2, 2, 2] });
  const models: Record<number, ModelData> = { 1: hood, 2: jaw, 3: torso };
  const assets = {
    model: (id: number) => models[id],
    kit: (id: number) => ({ 10: { models: [2] }, 18: { models: [3] } } as Record<number, { models: number[] }>)[id],
    obj: (id: number) => (id === 9803 ? { male: { models: [1, -1] }, female: { models: [1, -1] } } : undefined),
  } as unknown as Assets;
  const look: PlayerAppearance = {
    female: false, kits: [-1, 10, 18, -1, -1, -1, -1], worn: { head: 9803 }, colors: [0, 0, 0, 0, 0], standSeq: 808, walkSeq: 819, runSeq: 824,
  };

  it('merges in wear position order, so a hood keeps its own labels where it meets the jaw, as the game client does', () => {
    const m = new ModelStore(assets).player(look)!;
    // Head slot first, then the torso (4), then the jaw (11).
    expect(Array.from(m.vy.slice(0, 3))).toEqual([-200, -220, -220]);
    expect(Array.from(m.vertexGroups![5]!)).toEqual([0, 1, 2]);
    expect(Array.from(m.vertexGroups![2]!)).toEqual([3, 4, 5]);
    // The shared chin corner stays the hood's: the jaw's group holds only its own two corners.
    expect(Array.from(m.vertexGroups![1]!)).toEqual([6, 7]);
  });
});

describe('seqHands', () => {
  const look: PlayerAppearance = {
    female: false, kits: [0], worn: { weapon: 21028, shield: 8850, body: 10939 }, colors: [0, 0, 0, 0, 0], standSeq: 808, walkSeq: 819, runSeq: 824,
  };

  it('keeps the worn look for a seq with no hand items', () => {
    expect(seqHands(look, { leftHandItem: -1, rightHandItem: -1 })).toBe(look);
    expect(seqHands(look, undefined)).toBe(look);
  });

  it('holds the seq\'s items (obj id + 512) and empties a hand under 512', () => {
    // The dragon harpoon thrust (seq 7401): shield 0, weapon 4481 = obj 3969, a harpoon rigged to the seq's bones.
    expect(seqHands(look, { leftHandItem: 0, rightHandItem: 4481 }).worn).toEqual({ weapon: 3969, body: 10939 });
    // Woodcutting with a rune axe (seq 867): the axe (1359) in the shield slot, the weapon hand empty.
    expect(seqHands(look, { leftHandItem: 1871, rightHandItem: 0 }).worn).toEqual({ shield: 1359, body: 10939 });
    expect(look.worn.weapon).toBe(21028);
  });
});
