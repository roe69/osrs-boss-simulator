import { describe, expect, it } from 'vitest';
import { JAU14, type NpcDef } from '../shared';
import { ENCOUNTERS } from '../content';
import { OrbitCamera, PITCH_MAX, PITCH_MIN, projectPoint } from '../render/camera';
import { dockLayout, estimateLabel, stageLayout } from '../ui/screens/bossSelectLayout';
import { LOBBY_BASE, LOBBY_ORDER, LOBBY_SIZE, RING_CENTRE, selectGroups, showcaseModels, type LobbyExtent } from './lobby';
import { EXTENT, SIZE } from './lobbyExtents.fixture';
import {
  RING, RING_DISTANCE, RING_ENVELOPE_FILL, RING_FILL, RING_PITCH, ringEnvelope, SWING_MIN_SCALE, blendView, cameraYaw, createRingTurn, cylinderBox, fitDistance, groupStep,
  FRONT_DISTANCE, FRONT_FIT, RING_REACH, RING_ZOOM, WHOLE_BOX, crowdAt, crowdFades, drawnSlots, frontBoxes, partsBox, ringViews, subBox, ringFocus, ringLayout, ringPitch, ringPoint, ringView, slotDistance, slotOf, slotOpacity, spotlights, yawAt, type RingView,
} from './ring';

const def = (size: number): NpcDef => ({ size, standSeq: 1, walkSeq: -1, name: 'n', combatLevel: 1 }) as unknown as NpcDef;
const registered = () => showcaseModels(ENCOUNTERS.map((e) => e.info), (id) => def(SIZE[id]!), (i) => EXTENT[i.lobbyNpcId]);
const SIZES: readonly (readonly [number, number])[] = [[1000, 720], [1280, 720], [1600, 900], [1920, 1080]];
/** The stage the select screen fits a boss into at a window size. */
const stageAt = (w: number, h: number) => {
  const groups = selectGroups(ENCOUNTERS.map((e) => e.info)).map((g) => ({ count: g.items.length, label: estimateLabel(g.name) }));
  return stageLayout(w, h, dockLayout(w, h, groups).view).stage;
};
const TAU = 2 * Math.PI;
/** Signed JAU14 difference, -8192..8191. */
const dYaw = (a: number, b: number): number => ((((a - b) % JAU14) + JAU14 + 8192) % JAU14) - 8192;

describe('ring layout', () => {
  const { models, ring } = registered();

  it('places every registered boss once, in group order, round the ring centre inside the stage square', () => {
    expect(ring.slots.map((s) => s.id)).toEqual(LOBBY_ORDER.filter((id) => ENCOUNTERS.some((e) => e.info.id === id)));
    expect(ring.slots).toHaveLength(ENCOUNTERS.length);
    expect([ring.cx, ring.cy]).toEqual([RING_CENTRE.x, RING_CENTRE.y]);
    models.forEach((m, i) => {
      const s = ring.slots[i]!;
      expect(m.spawn.tile).toEqual({ x: s.tile.x, y: s.tile.y, plane: 0 });
      expect([s.cx, s.cy]).toEqual([s.tile.x + m.spawn.size / 2, s.tile.y + m.spawn.size / 2]);
      // The whole cylinder stays in the stage's square.
      const r = m.extent.radius / 128;
      expect(s.cx - r).toBeGreaterThan(LOBBY_BASE.x);
      expect(s.cy - r).toBeGreaterThan(LOBBY_BASE.y);
      expect(s.cx + r).toBeLessThan(LOBBY_BASE.x + LOBBY_SIZE);
      expect(s.cy + r).toBeLessThan(LOBBY_BASE.y + LOBBY_SIZE);
    });
  });

  it('never overlaps two bosses\' cylinders, with a wider gap between groups', () => {
    const d = (i: number, j: number): number => Math.hypot(ring.slots[i]!.cx - ring.slots[j]!.cx, ring.slots[i]!.cy - ring.slots[j]!.cy) * 128;
    const n = models.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) expect(d(i, j), `${models[i]!.info.id} / ${models[j]!.info.id}`).toBeGreaterThan(models[i]!.extent.radius + models[j]!.extent.radius + 60);
    }
    // Clear space between neighbours: wider where the group changes (both after rounding to tiles).
    const clear = (i: number): number => d(i, (i + 1) % n) - models[i]!.extent.radius - models[(i + 1) % n]!.extent.radius;
    const inside = models.flatMap((m, i) => (models[(i + 1) % n]!.group === m.group ? [clear(i)] : []));
    const between = models.flatMap((m, i) => (models[(i + 1) % n]!.group !== m.group ? [clear(i)] : []));
    expect(between.length).toBe(new Set(models.map((m) => m.group)).size);
    const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
    expect(mean(between) - mean(inside)).toBeGreaterThan(RING.groupGap * 0.7);
    // Spread out: neighbours keep about 1.4x the old 180 units clear, groups proportionally more (old 180 + 260).
    expect(RING.gap).toBeGreaterThanOrEqual(1.4 * 180 - 1);
    expect((RING.gap + RING.groupGap) / RING.gap).toBeCloseTo((180 + 260) / 180, 1);
    // Rounding each footprint to whole tiles moves a centre up to half a tile each way, so means, not minima.
    expect(mean(inside)).toBeGreaterThan(RING.gap * 0.9);
    expect(mean(between)).toBeGreaterThan((RING.gap + RING.groupGap) * 0.9);
    expect(Math.min(...inside)).toBeGreaterThan(RING.gap - 128);
  });

  it('turns each boss to face straight out from the ring centre, the next one to its right as seen from outside', () => {
    for (const s of ring.slots) {
      const a = (s.orientation / 2048) * TAU;
      // JAU11 facing (0 south, 512 west): (-sin, -cos) in x east, y north.
      const fx = -Math.sin(a), fy = -Math.cos(a);
      const ox = (s.cx - ring.cx) / s.dist, oy = (s.cy - ring.cy) / s.dist;
      expect(fx * ox + fy * oy).toBeGreaterThan(0.9999);
    }
    // Angles fall slot by slot, once round.
    let turned = 0;
    for (let i = 0; i < ring.slots.length; i++) {
      const a = ring.slots[i]!.angle, b = ring.slots[(i + 1) % ring.slots.length]!.angle;
      const step = (((a - b) % TAU) + TAU) % TAU;
      expect(step).toBeGreaterThan(0);
      turned += step;
    }
    expect(turned).toBeCloseTo(TAU, 9);
  });

  it('runs the camera path through every slot and once round in n slots', () => {
    const n = ring.slots.length;
    for (let i = 0; i < n; i++) {
      const f = ringFocus(ring, i), s = ring.slots[i]!;
      expect(f.x).toBeCloseTo(s.cx, 9);
      expect(f.y).toBeCloseTo(s.cy, 9);
      const g = ringFocus(ring, i - 2 * n);
      expect(g.x).toBeCloseTo(s.cx, 9);
      expect(ringPoint(ring, i + n).angle).toBeCloseTo(ringPoint(ring, i).angle - TAU, 9);
    }
    expect(slotOf(-1, n)).toBe(n - 1);
    expect(slotOf(n + 0.4, n)).toBe(0);
    expect(slotOf(2.6, n)).toBe(3);
  });

  it('lays out one boss and two without failing', () => {
    expect(ringLayout([{ id: 'a', group: 'g', size: 3, radius: 200 }], 100, 100).slots).toHaveLength(1);
    const two = ringLayout([{ id: 'a', group: 'g', size: 3, radius: 200 }, { id: 'b', group: 'h', size: 5, radius: 300 }], 100, 100);
    expect(Math.hypot(two.slots[0]!.cx - two.slots[1]!.cx, two.slots[0]!.cy - two.slots[1]!.cy) * 128).toBeGreaterThan(500);
  });

  it('lays out a subset ring (stage embed) in the asked order, spaced and grouped like the full ring', () => {
    const sub = showcaseModels(ENCOUNTERS.map((e) => e.info), (id) => def(SIZE[id]!), (i) => EXTENT[i.lobbyNpcId], ['zuk', 'nope', 'jad', 'verzik']);
    expect(sub.ring.slots.map((s) => s.id)).toEqual(['zuk', 'jad', 'verzik']);
    expect(sub.models.map((m) => m.group)).toEqual(['Inferno and Fight Caves', 'Inferno and Fight Caves', 'Theatre of Blood']);
    expect(sub.ring.groupStarts).toEqual([0, 2]);
    expect(groupStep(sub.ring, 0, 1)).toBe(2);
    const s = sub.ring.slots, m = sub.models;
    for (let i = 0; i < s.length; i++) {
      const j = (i + 1) % s.length;
      const d = Math.hypot(s[i]!.cx - s[j]!.cx, s[i]!.cy - s[j]!.cy) * 128;
      const gap = RING.gap + (s[i]!.group !== s[j]!.group ? RING.groupGap : 0);
      // Tile rounding moves each centre at most half a tile each way.
      expect(d).toBeGreaterThan(m[i]!.extent.radius + m[j]!.extent.radius + gap - 128 * Math.SQRT2);
    }
  });

  it('steps Up / Down to the first boss of the previous / next group', () => {
    const g = ring.groupStarts;
    expect(g[0]).toBe(0);
    expect(groupStep(ring, 0, 1)).toBe(g[1]);
    expect(groupStep(ring, g[1]!, -1)).toBe(0);
    // Inside a group Up goes to its first boss, then to the previous group's.
    expect(groupStep(ring, g[3]! + 1, -1)).toBe(g[3]);
    expect(groupStep(ring, 0, -1)).toBe(g.at(-1));
    expect(groupStep(ring, g.at(-1)! + 2, 1)).toBe(0);
  });

  it('draws the front boss and RING_REACH neighbours each side, fading to nothing at the next one, wrapping round', () => {
    const n = ring.slots.length;
    expect(RING_REACH).toBe(3);
    const at = drawnSlots(n, 0);
    expect(at.map((d) => d.index).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, n - 3, n - 2, n - 1]);
    expect(at[0]).toEqual({ index: 0, opacity: 1 });
    for (const k of [1, 2, 3]) {
      const o = at.find((d) => d.index === k)!.opacity;
      expect(at.find((d) => d.index === n - k)!.opacity).toBe(o);
      expect(o).toBeCloseTo(1 - k / 4, 9);
    }
    expect(slotOpacity(RING_REACH + 1)).toBe(0);
    // Mid-turn: the slot entering at the far end is barely there, nothing at distance 4 or more.
    for (const u of [0.5, 5.25, 17.9, n - 0.3, -2.6]) {
      for (const d of drawnSlots(n, u)) {
        expect(slotDistance(d.index, u, n)).toBeLessThan(RING_REACH + 1);
        expect(d.opacity).toBeGreaterThan(0);
      }
      expect(drawnSlots(n, u).length).toBeLessThanOrEqual(2 * RING_REACH + 2);
    }
  });

  it('puts the spotlight on the front boss at rest and hands it to the next one as the ring turns', () => {
    const n = ring.slots.length, out = new Float64Array(4);
    const weightOf = (i: number): number => (out[0] === i ? out[1]! : 0) + (out[2] === i ? out[3]! : 0);
    const r = createRingTurn(n, 4, 0);
    spotlights(n, r.u, out);
    expect(weightOf(4)).toBe(1);
    expect(weightOf(5)).toBe(0);
    // A step: the old front fades out and the new one in, summing to 1, monotonic, the new one full at rest.
    r.step(1, 0);
    let last = 1;
    for (let t = 16; t < 3000 && !r.settled; t += 16) {
      r.update(t);
      spotlights(n, r.u, out);
      expect(weightOf(4) + weightOf(5)).toBeCloseTo(1, 9);
      expect(weightOf(4)).toBeLessThanOrEqual(last + 1e-9);
      last = weightOf(4);
      for (let i = 0; i < n; i++) if (i !== 4 && i !== 5) expect(weightOf(i)).toBe(0);
    }
    expect(r.settled).toBe(true);
    spotlights(n, r.u, out);
    expect(weightOf(5)).toBe(1);
    expect(weightOf(4)).toBe(0);
    // Halfway it is shared evenly; wraps round the ring end; nothing for an empty ring.
    expect(spotlights(n, 7.5, out)[1]).toBeCloseTo(0.5, 9);
    spotlights(n, -0.25, out);
    expect([out[0], out[2]]).toEqual([n - 1, 0]);
    expect(weightOf(0)).toBeGreaterThan(weightOf(n - 1));
    expect(Array.from(spotlights(0, 3, out))).toEqual([-1, 0, -1, 0]);
    // A far jump: after the cut the light is already on the target when the fade comes back in.
    const j = createRingTurn(n, 0, 0);
    j.jump(Math.floor(n / 2), 0);
    let t = 0;
    while (j.opacity > 0 || t === 0) j.update((t += 16));
    spotlights(n, j.u, out);
    expect(Math.max(weightOf(Math.floor(n / 2)), weightOf(Math.floor(n / 2) - 1), weightOf(Math.floor(n / 2) + 1))).toBeGreaterThan(0.2);
    while (!j.settled) j.update((t += 16));
    spotlights(n, j.u, out);
    expect(weightOf(Math.floor(n / 2))).toBe(1);
  });

  it('never draws a boss from the far side of the ring, whatever lands in the view (smallest and largest boss, every size)', () => {
    const n = ring.slots.length;
    const byRadius = [...models.keys()].sort((a, b) => models[a]!.extent.radius - models[b]!.extent.radius);
    let farInView = 0;
    for (const i of [byRadius[0]!, byRadius.at(-1)!]) {
      const m = models[i]!;
      const drawn = new Set(drawnSlots(n, i).map((d) => d.index));
      for (const [w, h] of SIZES) {
        const v = ringView(m.extent, m.extent, m.pitch, stageAt(w, h), w, h);
        const cam = new OrbitCamera();
        Object.assign(cam, { pitch: v.pitch, zoom: RING_ZOOM, distance: v.distance, yaw: cameraYaw(ring, i) });
        cam.setShift(v.shiftX, v.shiftY);
        const f = ringFocus(ring, i);
        cam.setFocus({ x: (f.x - LOBBY_BASE.x) * 128, y: -50, z: (f.y - LOBBY_BASE.y) * 128 });
        const view = cam.view(w, h);
        const onScreen = (j: number): boolean => {
          const s = ring.slots[j]!, x = (s.cx - LOBBY_BASE.x) * 128, z = (s.cy - LOBBY_BASE.y) * 128;
          return [0, -models[j]!.extent.top].some((y) => {
            const p = projectPoint(view, x, y, z);
            return !!p && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
          });
        };
        expect(onScreen(i), `${m.info.id} ${w}x${h}`).toBe(true);
        for (let j = 0; j < n; j++) {
          if (slotDistance(j, i, n) <= RING_REACH) continue;
          expect(drawn.has(j), `${models[j]!.info.id} behind ${m.info.id} at ${w}x${h}`).toBe(false);
          if (onScreen(j)) farInView++;
        }
      }
    }
    // The pulled-back camera does see the far side, which is why it must never be drawn.
    expect(farInView).toBeGreaterThan(0);
  });
});

describe('ring turn', () => {
  const n = 29;
  /** Runs `t` from `from` to `to` ms in `dt` steps. */
  const run = (r: ReturnType<typeof createRingTurn>, from: number, to: number, dt = 16): number => {
    let t = from;
    for (; t < to; t += dt) r.update(t);
    r.update(to);
    return to;
  };

  it('has nothing to drag: only steps and jumps move it', () => {
    const r = createRingTurn(n, 4, 0) as unknown as Record<string, unknown>;
    for (const k of ['grab', 'drag', 'release', 'dragging']) expect(k in r, k).toBe(false);
  });

  it('cuts to a slot at once, at rest, with no fade, even mid-turn or mid-fade', () => {
    const r = createRingTurn(n, 4, 0);
    r.jump(20, 0);
    run(r, 0, 100);
    r.cut(25, 100);
    expect([((r.u % n) + n) % n, r.target, r.settled, r.speed, r.opacity]).toEqual([25, 25, true, 0, 1]);
    r.cut(3, 116);
    expect([r.target, r.settled]).toEqual([3, true]);
  });

  it('eases a step to the next slot without overshooting it', () => {
    const r = createRingTurn(n, 10, 0);
    r.step(-1, 0);
    let last = r.u;
    for (let t = 16; t < 3000; t += 16) {
      r.update(t);
      expect(r.u).toBeLessThanOrEqual(last + 1e-9);
      expect(r.u).toBeGreaterThanOrEqual(9 - 1e-9);
      last = r.u;
    }
    expect([r.u, r.settled, r.speed]).toEqual([9, true, 0]);
  });

  it('runs the same at any frame rate', () => {
    const a = createRingTurn(n, 0, 0), b = createRingTurn(n, 0, 0);
    a.step(2, 0);
    b.step(2, 0);
    run(a, 0, 300, 8);
    run(b, 0, 300, 33);
    expect(a.u).toBeCloseTo(b.u, 6);
  });

  it('steps one boss per wheel notch, arrow key or side button, adding up repeated steps', () => {
    const r = createRingTurn(n, 3, 0);
    r.step(1, 0);
    r.step(1, 10);
    expect(r.target).toBe(5);
    run(r, 10, 3000);
    expect(r.u).toBe(5);
    r.step(-1, 3000);
    run(r, 3000, 6000);
    expect(r.u).toBe(4);
    // Steps past the end wrap round the ring.
    const w = createRingTurn(n, n - 1, 0);
    w.step(1, 0);
    run(w, 0, 3000);
    expect(slotOf(w.u, n)).toBe(0);
  });

  it('jumps the short way round, and fades a far jump out, cuts and fades it back in', () => {
    const near = createRingTurn(n, 1, 0);
    near.jump(n - 1, 0);
    run(near, 0, 3000);
    // Two slots back, not 27 forward.
    expect(near.u).toBe(-1);
    expect(slotOf(near.u, n)).toBe(n - 1);
    expect(near.opacity).toBe(1);

    const far = createRingTurn(n, 0, 0);
    far.jump(12, 0);
    let hidden = false, maxStep = 0, last = far.u;
    for (let t = 16; t < 4000; t += 16) {
      far.update(t);
      if (far.opacity === 0) hidden = true;
      // Any step bigger than a boss per frame happens only while the ring is hidden.
      if (Math.abs(far.u - last) > 1) expect(far.opacity).toBe(0);
      if (far.opacity > 0) maxStep = Math.max(maxStep, Math.abs(far.u - last));
      last = far.u;
    }
    expect(hidden).toBe(true);
    expect(maxStep).toBeLessThan(0.5);
    expect([far.u, far.opacity, far.settled]).toEqual([12, 1, true]);
  });

  it('a dock card jump ends with that boss at the front, the dock\'s selection, from anywhere, the short way', () => {
    for (let from = 0; from < n; from += 3) {
      for (let to = 0; to < n; to++) {
        const r = createRingTurn(n, from, 0);
        r.jump(to, 0);
        expect(r.target).toBe(to);
        // The front the dock marks each frame is slotOf(u): never more than half the ring away on the way.
        let fronts = 0, last = slotOf(r.u, n);
        for (let t = 16; t < 4000; t += 16) {
          r.update(t);
          const f = slotOf(r.u, n);
          if (f !== last && r.opacity > 0) fronts++;
          last = f;
        }
        expect(slotOf(r.u, n), `${from} -> ${to}`).toBe(to);
        expect(r.settled).toBe(true);
        expect(fronts).toBeLessThanOrEqual(RING.farJump);
      }
    }
  });

  it('a step mid-turn and a jump mid-fade still end on the asked boss', () => {
    const r = createRingTurn(n, 0, 0);
    r.jump(10, 0);
    r.update(60);
    r.step(1, 60);
    run(r, 60, 4000);
    expect(slotOf(r.u, n)).toBe(11);
    r.jump(3, 4000);
    r.update(4060);
    r.jump(20, 4060);
    run(r, 4060, 8000);
    expect([slotOf(r.u, n), r.opacity, r.settled]).toEqual([20, 1, true]);
  });

  it('fades in when the screen opens', () => {
    const r = createRingTurn(n, 7, 0, true);
    expect(r.opacity).toBe(0);
    run(r, 0, RING.fadeInMs + 20);
    expect([r.opacity, r.u, r.settled]).toEqual([1, 7, true]);
  });
});

describe('ring camera', () => {
  const { models } = registered();

  it('without fit=front every slot gets the one envelope view, whatever the slots and scene props', () => {
    const slots = models.map((m) => ({ extent: m.extent, pitch: m.pitch, props: [{ x: 0, z: 900, radius: 64, top: 200 }] }));
    for (const [w, h] of SIZES) {
      const stage = stageAt(w, h);
      const all = ringEnvelope(models.map((m) => m.extent));
      const one = ringView(all, all, RING_PITCH, stage, w, h, RING_ENVELOPE_FILL);
      const views = ringViews('ring', slots, stage, w, h);
      expect(views).toHaveLength(models.length);
      for (const v of views) expect(v).toEqual(one);
    }
  });

  // The host frames fit=front is used in: the launcher's stage, wide, square-ish tall, full HD, and two extremes;
  // each also with a panel over a quarter of its right side (sim:inset).
  const FRAMES: readonly (readonly [number, number])[] = [[700, 380], [1280, 800], [1064, 1050], [1920, 1080], [2400, 600], [500, 1000]];
  // Measured model boxes in their cylinders (main.ts measureModels), from the cylinder itself to wide-and-short and tall-and-thin.
  const MODELS = [undefined, { x0: 0.27, y0: 0.17, x1: 0.73, y1: 0.82 }, { x0: 0.29, y0: 0.32, x1: 0.71, y1: 0.86 }, { x0: 0, y0: 0.5, x1: 1, y1: 1 }, { x0: 0.45, y0: 0, x1: 0.55, y1: 1 }];
  const box = (v: RingView, m: { extent: LobbyExtent; model?: (typeof MODELS)[number] }, w: number, h: number) => {
    const b = subBox(cylinderBox(m.extent, v.pitch, v.distance, w, h), m.model ?? WHOLE_BOX);
    return { ...b, x: b.x + v.shiftX, y: b.y + v.shiftY };
  };

  it('fit=front draws every front model FRONT_FIT.height of the stage height, never past FRONT_FIT.width of its width, centred, at any aspect', () => {
    for (const [w, h] of FRAMES) {
      for (const stage of [{ x: 0, y: 0, w, h }, { x: 0, y: 0, w: Math.round(w * 0.75), h }]) {
        const slots = models.flatMap((m) => MODELS.map((model) => ({ extent: m.extent, pitch: m.pitch, model, id: m.info.id })));
        const views = ringViews('front', slots, stage, w, h);
        slots.forEach((s, i) => {
          const v = views[i]!, b = box(v, s, w, h), what = `${s.id} ${w}x${h} stage ${stage.w}`;
          expect(v.pitch).toBe(s.pitch);
          expect(b.w / stage.w, what).toBeLessThanOrEqual(FRONT_FIT.width + 1e-3);
          expect(b.h / stage.h, what).toBeLessThanOrEqual(FRONT_FIT.height + 1e-3);
          // Height-fitted unless the width cap or the nearest camera stops it first.
          if (v.distance > FRONT_DISTANCE.min) expect(Math.max(b.h / stage.h / FRONT_FIT.height, b.w / stage.w / FRONT_FIT.width), what).toBeCloseTo(1, 2);
          expect(b.x + b.w / 2, what).toBeCloseTo(stage.x + stage.w / 2, 0);
          expect(b.y + b.h / 2, what).toBeCloseTo(stage.y + stage.h / 2, 0);
        });
      }
    }
    // A wide frame and a tall one draw a boss at the same share of the height (the fit is not by the limiting side).
    const m = models.find((x) => x.info.id === 'duke')!, slot = { extent: m.extent, pitch: m.pitch, model: MODELS[1] };
    const share = ([w, h]: readonly [number, number]) => box(ringViews('front', [slot], { x: 0, y: 0, w, h }, w, h)[0]!, slot, w, h).h / h;
    expect(share([1920, 1080])).toBeCloseTo(FRONT_FIT.height, 2);
    expect(share([1064, 1050])).toBeCloseTo(FRONT_FIT.height, 2);
    const small = models.reduce((a, x) => (x.extent.top < a.extent.top ? x : a));
    const big = models.reduce((a, x) => (x.extent.top > a.extent.top ? x : a));
    const views = ringViews('front', [small, big].map((x) => ({ extent: x.extent, pitch: x.pitch })), { x: 0, y: 0, w: 960, h: 480 }, 960, 480);
    expect(views[0]!.distance).toBeLessThan(views[1]!.distance);
  }, 30_000); // every slot x frame x aspect: ~5 s on a busy runner

  it('fit=front fades a neighbour whose box covers more than FRONT_CROWD of the stage, and none that are small or far', () => {
    const w = 960, h = 480, stage = { x: 0, y: 0, w, h };
    // A tiny slot with a tall pillar 3 tiles behind it and another far to the side, all facing south (angle 0:
    // toward the viewer is -y).
    const slots = [{ cx: 0, cy: 3, angle: 0 }, { cx: 0, cy: 0, angle: 0 }, { cx: 30, cy: 3, angle: 0 }];
    const extents = [{ radius: 300, top: 3000 }, { radius: 64, top: 120 }, { radius: 300, top: 3000 }];
    const views = ringViews('front', extents.map((e) => ({ extent: e, pitch: 1500 })), stage, w, h);
    const fades = crowdFades(slots, extents, [], views, stage, w, h);
    // Resting on the tiny one: the pillar behind it covers the stage and fades out, the far one is off the stage.
    expect(fades[1]![1]).toBe(1);
    expect(fades[1]![0]).toBe(0);
    expect(fades[1]![2]).toBe(1);
    // Resting on a pillar: the tiny one is small on screen, never faded.
    expect(fades[0]![1]).toBe(1);
    // Between rests the fade eases from one rest's value to the next.
    expect(crowdAt(fades, 1, 0)).toBe(0);
    expect(crowdAt(fades, 0, 0)).toBe(1);
    expect(crowdAt(fades, 0.5, 0)).toBeCloseTo(0.5, 5);
  });

  it('fit=front widens a slot\'s fit for its scene props and keeps them inside FRONT_FIT.parts of the stage', () => {
    const w = 960, h = 480, stage = { x: 0, y: 0, w, h };
    const extent = { radius: 200, top: 400 }, pitch = 1600;
    const props = [{ x: -900, z: 256, radius: 64, top: 200 }, { x: 900, z: 640, radius: 64, top: 200 }];
    const [bare, withProps] = [ringViews('front', [{ extent, pitch }], stage, w, h)[0]!, ringViews('front', [{ extent, pitch, props }], stage, w, h)[0]!];
    expect(withProps.distance).toBeGreaterThan(bare.distance);
    const b = frontBoxes([{ x: 0, z: 0, ...extent }, ...props], pitch, withProps.distance, w, h).all;
    expect(Math.max(b.w / w, b.h / h)).toBeCloseTo(FRONT_FIT.parts, 2);
    // A prop toward the viewer draws lower on the screen than the slot's own feet.
    const feet = partsBox([{ x: 0, z: 0, radius: 1, top: 1 }], pitch, withProps.distance, w, h);
    const near = partsBox([{ x: 0, z: 640, radius: 1, top: 1 }], pitch, withProps.distance, w, h);
    expect(near.y).toBeGreaterThan(feet.y);
  });

  it('fit=front on a tall stage keeps marked tiles in view and centres the props, not the frame; a wide stage ignores both', () => {
    const extent = { radius: 64, top: 240 }, pitch = 1150;
    const actor = { x: 0, z: 256, radius: 64, top: 200, actor: true };
    const marks = [{ x: -640, z: 256, radius: 64, top: 0, mark: true }, { x: 900, z: 384, radius: 64, top: 0, mark: true }];
    // A wide stage: marks and aim parts change nothing.
    const wide = { x: 0, y: 0, w: 1280, h: 720 };
    const plain = ringViews('front', [{ extent, pitch, props: [actor] }], wide, 1280, 720)[0]!;
    const flagged = ringViews('front', [{ extent, pitch, props: [actor, ...marks, { ...actor, x: 500, aim: true }] }], wide, 1280, 720)[0]!;
    expect(flagged).toEqual(plain);
    // A tall stage: the marks fit (zoomed out) inside FRONT_FIT.parts across.
    const tallStage = { x: 0, y: 0, w: 400, h: 420 };
    const tall = ringViews('front', [{ extent, pitch, props: [actor, ...marks], tall: { stand: true } }], tallStage, 400, 420)[0]!;
    expect(tall.distance).toBeGreaterThan(ringViews('front', [{ extent, pitch, props: [actor] }], tallStage, 400, 420)[0]!.distance);
    const b = frontBoxes([{ x: 0, z: 0, ...extent }, actor, ...marks], pitch, tall.distance, 400, 420).all;
    expect(b.w / 400).toBeLessThanOrEqual(FRONT_FIT.parts + 1e-6);
    // A framed scene: the frame sets the size, the props (aim) the centre.
    const frame = [{ x: -1280, z: 256, radius: 64, top: 200, frame: true }, { x: 1280, z: 256, radius: 64, top: 200, frame: true }];
    const aimed = ringViews('front', [{ extent, pitch, props: [...frame, { ...actor, x: 640, aim: true }], tall: { stand: true } }], tallStage, 400, 420)[0]!;
    const unaimed = ringViews('front', [{ extent, pitch, props: frame, tall: { stand: true } }], tallStage, 400, 420)[0]!;
    expect(aimed.distance).toBe(unaimed.distance);
    expect(aimed.shiftX).toBeLessThan(unaimed.shiftX);
  });

  it('fit=front centres props off to one side by where they stand, not by their drawn boxes', () => {
    // An empty stage's fit: the stand-in on row 0, then a frame two rows deep over columns 0..3 (three tiles to the right).
    const w = 1280, h = 720, stage = { x: 0, y: 0, w, h }, z = 384, T = 128;
    const frame = [0, 3].flatMap((x) => [0, 1].map((y) => ({ x: x * T, z: z + y * T, radius: 64, top: 200 })));
    const v = ringViews('front', [{ extent: { radius: 64, top: 240 }, pitch: 1150, props: frame }], stage, w, h)[0]!;
    const feet = (x: number): number => { const b = partsBox([{ x: x * T, z, radius: 1, top: 1 }], v.pitch, v.distance, w, h); return b.x + b.w / 2 + v.shiftX; };
    // The players on columns 0 and 3 stand either side of the middle (the drawn boxes put them a tile left of it).
    expect(Math.abs((feet(0) + feet(3)) / 2 - w / 2)).toBeLessThan(0.03 * w);
  });

  it('fit=front centres on the props that stay put: a loose one (a move target) is kept in view without pulling the boss off centre', () => {
    const w = 960, h = 480, stage = { x: 0, y: 0, w, h };
    const extent = { radius: 200, top: 400 }, pitch = 1600;
    const far = { x: 700, z: 256, radius: 64, top: 200 };
    const view = (props: typeof far[] | (typeof far & { loose?: boolean })[]): RingView => ringViews('front', [{ extent, pitch, props }], stage, w, h)[0]!;
    const fixed = view([far]), loose = view([{ ...far, loose: true }]);
    // The same distance either way (both keep it in view); only the centring differs.
    expect(loose.distance).toBeCloseTo(fixed.distance, 6);
    const centreOf = (v: RingView): number => { const b = frontBoxes([{ x: 0, z: 0, ...extent }], pitch, v.distance, w, h).model; return b.x + b.w / 2 + v.shiftX; };
    expect(centreOf(loose)).toBeCloseTo(w / 2, 3);
    expect(centreOf(fixed)).toBeLessThan(w / 2 - 20);
    const all = frontBoxes([{ x: 0, z: 0, ...extent }, far], pitch, loose.distance, w, h).all;
    expect(all.x + loose.shiftX).toBeGreaterThanOrEqual(-1e-6);
    expect(all.x + all.w + loose.shiftX).toBeLessThanOrEqual(w + 1e-6);
    // A loose prop that would leave the stage pulls the view just far enough to stay inside it.
    const edge = { x: 1400, z: 256, radius: 64, top: 200, loose: true };
    const tight = ringViews('front', [{ extent, pitch, props: [edge] }], { x: 300, y: 0, w: w - 300, h }, w, h)[0]!;
    const box = frontBoxes([{ x: 0, z: 0, ...extent }, edge], pitch, tight.distance, w, h).all;
    expect(box.x + box.w + tight.shiftX).toBeLessThanOrEqual(w + 1e-6);
    expect(box.x + tight.shiftX).toBeGreaterThanOrEqual(300 - 1e-6);
  });

  it('fit=front stands further back from a small boss with players in its scene: a player is at most FRONT_FIT.actor of the height', () => {
    const w = 1280, h = 720, stage = { x: 0, y: 0, w, h }, pitch = 1600;
    // A player two tiles in front of the boss's feet.
    const player = { x: 0, z: 150 + 256, radius: 64, top: 200, actor: true };
    const view = (top: number, capActors: boolean): RingView => ringViews('front', [{ extent: { radius: 150, top }, pitch, props: [player], capActors }], stage, w, h)[0]!;
    const playerH = (v: RingView): number => partsBox([player], pitch, v.distance, w, h).h / h;
    // A boss barely taller than a player: without the rule the player nearly matches it on screen.
    expect(playerH(view(270, false))).toBeGreaterThan(FRONT_FIT.actor + 0.05);
    expect(playerH(view(270, true))).toBeCloseTo(FRONT_FIT.actor, 2);
    // A tall boss already keeps the player small: nothing changes.
    expect(view(900, true).distance).toBeCloseTo(view(900, false).distance, 6);
  });

  it('fits one view on the envelope of every boss, so stepping between bosses never changes the zoom', () => {
    const all = ringEnvelope(models.map((m) => m.extent));
    for (const m of models) {
      expect(all.radius).toBeGreaterThanOrEqual(m.extent.radius);
      expect(all.top).toBeGreaterThanOrEqual(m.extent.top);
    }
    expect(models.some((m) => m.extent.radius === all.radius)).toBe(true);
    expect(models.some((m) => m.extent.top === all.top)).toBe(true);
    for (const [w, h] of [[1000, 720], [1280, 720], [1600, 900], [1920, 1080]] as const) {
      const stage = stageAt(w, h);
      const v = ringView(all, all, RING_PITCH, stage, w, h, RING_ENVELOPE_FILL);
      expect(v.distance).toBeGreaterThan(RING_DISTANCE.min);
      expect(v.distance).toBeLessThan(RING_DISTANCE.max);
      // Every boss stands inside the stage at that one distance.
      for (const m of models) {
        const b = cylinderBox(m.extent, RING_PITCH, v.distance, w, h);
        expect(Math.max(b.w / stage.w, b.h / stage.h), `${m.info.id} at ${w}x${h}`).toBeLessThanOrEqual(RING_ENVELOPE_FILL + 0.01);
      }
    }
  });

  it('picks a lower pitch for tall narrow bosses than for wide flat ones, inside the vanilla limits', () => {
    const tall = ringPitch({ radius: 100, top: 600 }), flat = ringPitch({ radius: 600, top: 300 }), mid = ringPitch({ radius: 300, top: 400 });
    expect(tall).toBeLessThan(mid);
    expect(mid).toBeLessThan(flat);
    expect(ringPitch({ radius: 300, top: 400 }, 1500)).toBe(1500);
    for (const m of models) {
      expect(m.pitch).toBeGreaterThanOrEqual(PITCH_MIN);
      expect(m.pitch).toBeLessThanOrEqual(PITCH_MAX);
    }
    expect(new Set(models.map((m) => m.pitch)).size).toBeGreaterThanOrEqual(3);
  });

  it('fits every registered boss to half the stage, centred, at every window size, clear of the distance limits', () => {
    expect(RING_FILL).toBe(0.5);
    for (const [w, h] of SIZES) {
      const stage = stageAt(w, h);
      const distances = new Set<number>();
      for (const m of models) {
        const v = ringView(m.extent, m.extent, m.pitch, stage, w, h);
        distances.add(Math.round(v.distance));
        expect(v.distance, `${m.info.id} at ${w}x${h}`).toBeGreaterThan(RING_DISTANCE.min);
        expect(v.distance, `${m.info.id} at ${w}x${h}`).toBeLessThan(RING_DISTANCE.max);
        const b = cylinderBox(m.extent, v.pitch, v.distance, w, h);
        const fill = Math.max(b.w / stage.w, b.h / stage.h);
        expect(fill, `${m.info.id} at ${w}x${h}`).toBeCloseTo(RING_FILL, 2);
        // Centred on the stage by the lens shift.
        expect(b.x + v.shiftX + b.w / 2).toBeCloseTo(stage.x + stage.w / 2, 6);
        expect(b.y + v.shiftY + b.h / 2).toBeCloseTo(stage.y + stage.h / 2, 6);
      }
      // Views differ per boss.
      expect(distances.size).toBeGreaterThan(models.length / 2);
    }
  });

  it('widens the fit for a boss\'s showcase swing, but never past SWING_MIN_SCALE of its stand fit', () => {
    const stage = stageAt(1280, 720);
    const stand: LobbyExtent = { radius: 300, top: 450 };
    const small = ringView(stand, { radius: 330, top: 480 }, 1400, stage, 1280, 720);
    expect(small.distance).toBeCloseTo(fitDistance({ radius: 330, top: 480 }, 1400, stage, 1280, 720), 6);
    const huge = ringView(stand, { radius: 1200, top: 1300 }, 1400, stage, 1280, 720);
    expect(huge.distance).toBeCloseTo(fitDistance(stand, 1400, stage, 1280, 720) / SWING_MIN_SCALE, 6);
    expect(ringView(stand, stand, 1400, stage, 1280, 720).distance).toBeLessThan(small.distance);
  });

  it('blends the camera between two bosses\' views as the ring turns', () => {
    const views: RingView[] = [
      { pitch: 1200, distance: 2000, shiftX: 10, shiftY: 0 },
      { pitch: 1800, distance: 4000, shiftX: 30, shiftY: 20 },
    ];
    const out = { pitch: 0, distance: 0, shiftX: 0, shiftY: 0 };
    blendView(views, 0, out);
    expect(out).toEqual(views[0]);
    blendView(views, 1, out);
    expect(out).toEqual(views[1]);
    blendView(views, 0.5, out);
    expect(out).toEqual({ pitch: 1500, distance: 3000, shiftX: 20, shiftY: 10 });
    blendView(views, 2, out);
    expect(out).toEqual(views[0]);
  });

  it('keeps the front boss facing the camera: the view never turns more than 35 degrees off its front', () => {
    const { ring } = registered();
    const n = ring.slots.length;
    const limit = (35 / 360) * JAU14;
    for (let u = -3; u <= n + 3; u += 0.05) {
      const front = ring.slots[slotOf(u, n)]!;
      // The camera faces the boss's front when it looks opposite the boss's facing: yawAt(angle).
      const want = yawAt(front.angle);
      expect(Math.abs(dYaw(cameraYaw(ring, u), want)), `u ${u.toFixed(2)}`).toBeLessThanOrEqual(limit);
    }
    for (let i = 0; i < n; i++) expect(cameraYaw(ring, i)).toBe(yawAt(ring.slots[i]!.angle));
  });
});
