// Extent of a model as drawn on its seq (every frame), for framing a boss on the boss select stage: posed models reach well past their
// rest pose (the Duke's ice sheet) or fold inside it, and faces never drawn (hidden, alpha 254+) do not count.
// The extent is a bounding cylinder about the model's vertical axis, so it frames the same at every camera yaw.

import type { Assets } from '../shared';
import type { LitModel } from './lighting';
import { ModelStore } from './models';
import { applyFrame, newPose, resetPose, skeletalFrameAt } from './pose';
import { SkeletalAnimator } from './skeletal';

/** Most frames sampled per seq (evenly spread). */
const MAX_FRAMES = 40;

export interface PosedExtent {
  /** Farthest drawn vertex from the vertical axis through the origin (units, scaled). */
  readonly radius: number;
  /** Highest drawn vertex above the origin (units, scaled). */
  readonly top: number;
}

/**
 * Extent of `m` over the frames of seq `seqId` (its rest pose when the seq is missing), at a def scale; `dx` / `dz`
 * move the model off the axis (scaled units, x east, z north).
 */
export function posedExtent(assets: Assets, m: LitModel, seqId: number, scaleXZ = 128, scaleY = 128, dx = 0, dz = 0): PosedExtent {
  const seq = seqId >= 0 ? assets.seq(seqId) : undefined;
  const skeletal = !!seq && seq.animMayaId >= 0;
  const frames = !seq ? 1 : Math.max(1, skeletal ? seq.mayaEnd - seq.mayaStart : seq.frameIds.length);
  const step = Math.max(1, Math.ceil(frames / MAX_FRAMES));
  const animator = skeletal ? new SkeletalAnimator(assets) : null;
  const p = newPose(m);
  const drawn = new Uint8Array(m.vertexCount);
  const k = scaleXZ / 128;
  let radius = 0, top = 0;
  for (let f = 0; f < frames; f += step) {
    resetPose(p, m);
    if (seq && animator) animator.pose(p, m, seq, skeletalFrameAt(seq, f, false), undefined, 0);
    else if (seq) {
      const id = seq.frameIds[f];
      const fd = id === undefined ? undefined : assets.frame(id);
      const fm = fd && assets.framemap(fd.framemapId);
      if (fd && fm) applyFrame(p, m, fd, fm, true);
    }
    drawn.fill(0);
    for (let i = 0; i < m.faceCount; i++) {
      if (m.color3[i] === -2 || (p.alphas && p.alphas[i]! >= 254)) continue;
      drawn[m.fa[i]!] = drawn[m.fb[i]!] = drawn[m.fc[i]!] = 1;
    }
    for (let v = 0; v < m.vertexCount; v++) {
      if (!drawn[v]) continue;
      radius = Math.max(radius, Math.hypot(p.x[v]! * k + dx, p.z[v]! * k + dz));
      top = Math.max(top, -p.y[v]!);
    }
  }
  return { radius, top: (top * scaleY) / 128 };
}

const join = (a: PosedExtent, b: PosedExtent): PosedExtent => ({ radius: Math.max(a.radius, b.radius), top: Math.max(a.top, b.top) });

/**
 * An npc on its stand seq at its def scale, joined with a loc drawn over it (shape 10, its def anim; the loc's
 * def scale is baked into its model) whose centre sits `locOffset` (units, x east, z north) from the npc's.
 * `seqs` (the boss select showcase seqs) widen it over their frames too: played by the loc when there is one,
 * else by the npc; a seq not loaded counts as the rest pose. `standSeq` replaces the def's (EncounterInfo.lobbyStand).
 * Undefined until the npc's models are loaded.
 */
export function standingExtent(
  assets: Assets, npcId: number, locId?: number, locOffset = { x: 0, z: 0 }, seqs: readonly number[] = [], standSeq?: number,
  beside: readonly { id: number; x: number; z: number }[] = [],
): PosedExtent | undefined {
  const store = new ModelStore(assets);
  const def = assets.npc(npcId);
  const m = def && store.npc(npcId);
  if (!def || !m) return undefined;
  const loc = locId === undefined ? undefined : assets.loc(locId);
  const lm = loc && store.loc(locId!, 10, 0);
  let e = posedExtent(assets, m, standSeq ?? def.standSeq, def.widthScale, def.heightScale);
  if (!loc || !lm) {
    for (const s of seqs) e = join(e, posedExtent(assets, m, s, def.widthScale, def.heightScale));
    return e;
  }
  for (const s of [loc.anim, ...seqs]) e = join(e, posedExtent(assets, lm, s, 128, 128, locOffset.x, locOffset.z));
  // Locs beside it (the Olm's claws, lobbyBesideOffsets) on their own def anims.
  for (const b of beside) {
    const bl = assets.loc(b.id), bm = bl && store.loc(b.id, 10, 0);
    if (bl && bm) e = join(e, posedExtent(assets, bm, bl.anim, 128, 128, b.x, b.z));
  }
  return e;
}

/** A loc on its def anim (shape 10, rotation 0; the def scale is baked into its model). Undefined until loaded. */
export function locExtent(assets: Assets, locId: number): PosedExtent | undefined {
  const loc = assets.loc(locId);
  const m = loc && new ModelStore(assets).loc(locId, 10, 0);
  return loc && m ? posedExtent(assets, m, loc.anim) : undefined;
}
