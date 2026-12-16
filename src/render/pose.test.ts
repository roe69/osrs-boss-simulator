import { describe, expect, it } from 'vitest';
import type { FrameData, Framemap, SeqDef } from '../shared';
import { itemLight, lightModel } from './lighting';
import { transformModel } from './models';
import { actionFrame, applyFrame, applyInterleaved, applyTween, newPose, seqFrameAt, skeletalFrameAt, spotDone, turnPose } from './pose';
import { testModel } from './testModel';

function seq(lengths: number[], frameStep = -1, maxLoops = 99): SeqDef {
  return {
    id: 1, frameLengths: Uint16Array.from(lengths), frameIds: new Int32Array(lengths.length), frameStep,
    interleave: null, boneMask: null, forcedPriority: 5, leftHandItem: -1, rightHandItem: -1, maxLoops, precedenceAnimating: -1,
    priority: -1, replyMode: 2, animMayaId: -1, mayaStart: 0, mayaEnd: 0, sounds: [],
  };
}

describe('seqFrameAt', () => {
  // Jad ranged 2652: 5x7, 3, 2, 5, 5, 5 = 55 cycles (render.md 10.1).
  const ranged = seq([5, 5, 5, 5, 5, 5, 5, 3, 2, 5, 5, 5]);

  it('holds each frame for its length in cycles', () => {
    expect(seqFrameAt(ranged, 0, false)).toMatchObject({ frame: 0, next: 1, t: 0, done: false });
    expect(seqFrameAt(ranged, 4.5, false)).toMatchObject({ frame: 0, t: 0.9 });
    expect(seqFrameAt(ranged, 5, false).frame).toBe(1);
    expect(seqFrameAt(ranged, 36, false)).toMatchObject({ frame: 7, t: 1 / 3 });
    expect(seqFrameAt(ranged, 54.9, false).frame).toBe(11);
  });

  it('an action seq without a loop is done at its total length', () => {
    expect(seqFrameAt(ranged, 55, false).done).toBe(true);
  });

  it('a dead actor holds the last frame of its ended death seq; a live one falls back', () => {
    expect(actionFrame(ranged, 30, false)).toMatchObject({ frame: 6, done: false });
    expect(actionFrame(ranged, 4000, false)).toBeNull();
    expect(actionFrame(ranged, 4000, true)).toMatchObject({ frame: 11, next: 11, t: 0 });
  });

  it('a one-pass seq ends after its frames even with a frameStep and maxLoops (a scene boss: the Olm attack)', () => {
    // 3 frames of 10, frameStep 1, maxLoops 99: the game would hold the last frame ~100 passes.
    const s = seq([10, 10, 10], 1, 99);
    expect(actionFrame(s, 100, false)).toMatchObject({ frame: 2, done: false });
    expect(actionFrame(s, 100, false, true)).toBeNull();
    expect(actionFrame(s, 29, false, true)).toMatchObject({ frame: 2 });
    expect(actionFrame(s, 30, false, true)).toBeNull();
  });

  it('a movement seq wraps', () => {
    expect(seqFrameAt(ranged, 55 + 6, true)).toMatchObject({ frame: 1, done: false });
    expect(seqFrameAt(ranged, 54, true).next).toBe(0);
  });

  it('a movement seq with a frameStep loops its last frameStep frames, back to frame 0 after maxLoops passes', () => {
    // As the crab dance loop 10052: opening frames once, then the tail; 3 frames of 10, frameStep 2, maxLoops 3.
    const s = seq([10, 10, 10], 2, 3);
    expect(seqFrameAt(s, 29, true)).toMatchObject({ frame: 2, next: 1 });
    expect(seqFrameAt(s, 30, true).frame).toBe(1);
    expect(seqFrameAt(s, 30 + 20, true).frame).toBe(1);
    expect(seqFrameAt(s, 30 + 39, true).frame).toBe(2);
    // Pass 1 (30) + 2 tails (40) = 70 cycles, then frame 0 again.
    expect(seqFrameAt(s, 70, true).frame).toBe(0);
    expect(seqFrameAt(s, 70 + 30, true).frame).toBe(1);
  });

  it('frameStep steps back that many frames, up to maxLoops', () => {
    const s = seq([10, 10, 10], 2, 3);
    expect(seqFrameAt(s, 30, false).frame).toBe(1);
    expect(seqFrameAt(s, 45, false).frame).toBe(2);
    expect(seqFrameAt(s, 30 + 20, false).frame).toBe(1);
    expect(seqFrameAt(s, 30 + 39, false)).toMatchObject({ frame: 2, done: false });
    expect(seqFrameAt(s, 30 + 40, false).done).toBe(true);
  });
});

// Two vertices in group 0, one in group 1. Framemap: 0 origin, 1 translate, 2 rotate, 3 scale - all on group 0.
const model = lightModel(
  testModel({ verts: [[100, 0, 0], [300, 0, 0], [0, 0, 50]], faces: [[0, 1, 2]], skins: [0, 0, 1] }),
  itemLight(0, 0),
);
const map: Framemap = {
  id: 1,
  types: Uint8Array.from([0, 1, 2, 3]),
  labels: [Uint8Array.of(0), Uint8Array.of(0), Uint8Array.of(0), Uint8Array.of(0)],
  boneCount: 0,
  bones: null,
};
const frame = (labels: number[], d: [number, number, number][]): FrameData => ({
  id: 1, framemapId: 1, labels: Int32Array.from(labels),
  dx: Int32Array.from(d.map((v) => v[0])), dy: Int32Array.from(d.map((v) => v[1])), dz: Int32Array.from(d.map((v) => v[2])),
  showing: false,
});

describe('spotDone', () => {
  it('ends a spotanim after one pass of its frames, frameStep and maxLoops ignored', () => {
    // Blood Barrage impact 377 plays seq 1967: 14 frames, 55 cycles, frameStep 13, maxLoops 99.
    const blood = seq([1, 4, 4, 4, 3, 3, 3, 4, 4, 4, 4, 4, 6, 7], 13, 99);
    expect(spotDone(blood, 54)).toBe(false);
    expect(spotDone(blood, 55)).toBe(true);
    // As an action seq it would loop its tail.
    expect(seqFrameAt(blood, 60, false).done).toBe(false);
    expect(spotDone(seq([]), 0)).toBe(true);
  });
});

describe('applyFrame (ModelDefinition.animate)', () => {
  it('translates only the listed groups', () => {
    const p = newPose(model);
    applyFrame(p, model, frame([1], [[5, -7, 9]]), map, true);
    expect([p.x[0], p.y[0], p.z[0], p.x[2]]).toEqual([105, -7, 9, 0]);
  });

  it('rotates about the origin pivot (mean of the group = (200,0,0)); yaw 512 = quarter turn', () => {
    const p = newPose(model);
    // dy = 64 -> 64 * 8 = 512 JAU11 about y: x' = z sin + x cos, z' = z cos - x sin
    applyFrame(p, model, frame([0, 2], [[0, 0, 0], [0, 64, 0]]), map, true);
    expect(Array.from([p.x[0]!, p.z[0]!, p.x[1]!, p.z[1]!])).toEqual([200, 99, 200, -100]); // SINE[512] = 65535: floor snaps 99.99 to 99
  });

  it('integer path floors like Java >> 16, float path keeps fractions', () => {
    const a = newPose(model);
    const b = newPose(model);
    const f = frame([0, 2], [[0, 0, 0], [0, 0, 3]]); // roll 24 units
    applyFrame(a, model, f, map, true);
    applyFrame(b, model, f, map, false);
    expect(Number.isInteger(a.x[0]!)).toBe(true);
    expect(Number.isInteger(b.y[0]!)).toBe(false);
    expect(Math.abs(a.y[0]! - b.y[0]!)).toBeLessThan(1);
  });

  it('scales about the pivot with 128 = 1.0', () => {
    const p = newPose(model);
    applyFrame(p, model, frame([0, 3], [[0, 0, 0], [256, 128, 128]]), map, true);
    expect([p.x[0], p.x[1]]).toEqual([0, 400]);
  });

  it('a rotated loc poses unrotated, then turns: its frames move along the unrotated axes', () => {
    const rotated = lightModel(transformModel(testModel({ verts: [[100, 0, 0], [300, 0, 0], [0, 0, 50]], faces: [[0, 1, 2]], skins: [0, 0, 1] }), 3), itemLight(0, 0));
    const f = frame([0, 1, 2], [[0, 0, 0], [7, -3, 11], [16, 0, 0]]);
    const plain = newPose(model);
    applyFrame(plain, model, f, map, true);
    for (let t = 0; t < 3; t++) turnPose(plain, 1);
    const loc = newPose(rotated);
    turnPose(loc, -3);
    applyFrame(loc, rotated, f, map, true);
    turnPose(loc, 3);
    for (let v = 0; v < 3; v++) expect([loc.x[v], loc.y[v], loc.z[v]]).toEqual([plain.x[v], plain.y[v], plain.z[v]]);
    expect([rotated.vx[0], rotated.vz[0]]).toEqual([0, 100]);
    turnPose(loc, -3);
    turnPose(loc, 3);
    expect([loc.x[0], loc.z[0]]).toEqual([plain.x[0], plain.z[0]]);
  });

  it('interleave masks: "in" only touches listed labels, origins always run', () => {
    const p = newPose(model);
    applyFrame(p, model, frame([1], [[5, 0, 0]]), map, true, Uint8Array.of(2), 'in');
    expect(p.x[0]).toBe(100);
    applyFrame(p, model, frame([1], [[5, 0, 0]]), map, true, Uint8Array.of(2), 'out');
    expect(p.x[0]).toBe(105);
  });

  it('smoothing blends the transform values: translation linearly, a missing label as 0', () => {
    const p = newPose(model);
    applyTween(p, model, frame([1], [[0, 0, 0]]), frame([1], [[10, 0, 0]]), map, 0.25);
    expect(p.x[0]).toBeCloseTo(102.5);
    const q = newPose(model);
    applyTween(q, model, frame([1], [[8, 0, 0]]), frame([0], [[0, 0, 0]]), map, 0.5);
    expect(q.x[0]).toBeCloseTo(104);
  });

  it('smoothing turns a part the short way round and keeps its length (posed-vertex lerp cut through the pivot)', () => {
    // Yaw 32 -> 224 of 256: the short way is -64 through 0, a quarter of the way = 16.
    const p = newPose(model);
    applyTween(p, model, frame([0, 2], [[0, 0, 0], [0, 32, 0]]), frame([0, 2], [[0, 0, 0], [0, 224, 0]]), map, 0.25);
    const r = (v: number): number => Math.hypot(p.x[v]! - 200, p.z[v]!);
    expect(r(0)).toBeCloseTo(100);
    expect(r(1)).toBeCloseTo(100);
    const half = newPose(model);
    applyFrame(half, model, frame([0, 2], [[0, 0, 0], [0, 16, 0]]), map, false);
    for (let v = 0; v < 2; v++) {
      expect(p.x[v]).toBeCloseTo(half.x[v]!);
      expect(p.z[v]).toBeCloseTo(half.z[v]!);
    }
  });

  it('smoothing at t 0 is the frame itself (real trig vs the sine table: within a hundredth of a unit)', () => {
    const f = frame([0, 2, 3], [[0, 0, 0], [5, 40, 3], [140, 128, 100]]);
    const a = newPose(model);
    const b = newPose(model);
    applyFrame(a, model, f, map, false);
    applyTween(b, model, f, frame([1], [[50, 0, 0]]), map, 0);
    for (let v = 0; v < 3; v++) for (const k of ['x', 'y', 'z'] as const) expect(Math.abs(b[k][v]! - a[k][v]!)).toBeLessThan(0.01);
  });

  it('op 3: listed labels come from the movement frame, the rest from the action (skeletal.md 7)', () => {
    const two: Framemap = { id: 2, types: Uint8Array.of(1, 1), labels: [Uint8Array.of(0), Uint8Array.of(1)], boneCount: 0, bones: null };
    const p = newPose(model);
    const act = frame([0, 1], [[10, 0, 0], [20, 0, 0]]);
    const mov = frame([0, 1], [[1, 0, 0], [2, 0, 0]]);
    applyInterleaved(p, model, act, two, mov, two, true, Uint8Array.of(1));
    // Group 0 (label 0, not listed) from the action, group 1 (label 1, listed) from the movement.
    expect([p.x[0], p.x[1], p.x[2]]).toEqual([110, 310, 2]);
  });

  it('frame alpha: clamp(base + dx * 8) on the label groups, even without vertex groups (skeletal.md 8)', () => {
    const m = lightModel(
      testModel({ verts: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], faces: [[0, 1, 2], [0, 2, 1]], alphas: [100, 0], faceSkins: [3, 4] }),
      itemLight(0, 0),
    );
    const am: Framemap = { id: 3, types: Uint8Array.of(5), labels: [Uint8Array.of(3)], boneCount: 0, bones: null };
    const p = newPose(m);
    applyFrame(p, m, frame([0], [[4, 0, 0]]), am, true);
    expect([...p.alphas!]).toEqual([132, 0]);
    expect([...m.alphas!]).toEqual([100, 0]);
    const q = newPose(m);
    applyFrame(q, m, frame([0], [[32, 0, 0]]), am, true);
    expect(q.alphas![0]).toBe(255);
  });
});

describe('skeletalFrameAt (skeletal.md 6: one frame per cycle)', () => {
  const sk = (len: number, frameStep: number, maxLoops = 99): SeqDef => ({ ...seq([], frameStep, maxLoops), animMayaId: 1 << 16, mayaEnd: len });

  it('counts cycles with the sub-cycle fraction', () => {
    expect(skeletalFrameAt(sk(90, -1), 12.25, false)).toMatchObject({ frame: 12, t: 0.25, done: false });
    expect(seqFrameAt(sk(90, -1), 12.25, false).frame).toBe(12);
  });

  it('step -1 plays once; step = length loops; step 60 of 90 loops the last 60; step 1 holds the last frame', () => {
    expect(skeletalFrameAt(sk(90, -1), 90, false).done).toBe(true);
    expect(skeletalFrameAt(sk(90, 90), 95, false)).toMatchObject({ frame: 5, done: false });
    expect(skeletalFrameAt(sk(90, 60), 90, false).frame).toBe(30);
    expect(skeletalFrameAt(sk(90, 60), 155, false).frame).toBe(35);
    expect(skeletalFrameAt(sk(250, 1), 260, false)).toMatchObject({ frame: 249, done: false });
  });

  it('an action ends after maxLoops loops; a movement seq restarts at 0', () => {
    expect(skeletalFrameAt(sk(10, 10, 3), 29, false).done).toBe(false);
    expect(skeletalFrameAt(sk(10, 10, 3), 30, false).done).toBe(true);
    expect(skeletalFrameAt(sk(60, -1), 61, true)).toMatchObject({ frame: 1, done: false });
  });

  it('a dead actor holds the last skeletal frame', () => {
    expect(actionFrame(sk(250, -1), 1000, true)).toMatchObject({ frame: 249, done: true });
    expect(actionFrame(sk(250, -1), 1000, false)).toBeNull();
  });
});
