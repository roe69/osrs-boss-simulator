import { describe, expect, it } from 'vitest';
import { PRESENCE, PRESENCE_SHOWN, createPresence } from './presence';

describe('stage spawn / despawn', () => {
  it('waits hidden until loaded, then grows from nothing about its feet, glowing, and rests shown', () => {
    const p = createPresence(1);
    expect(p.sync(0, true, true, 10)).toBe(true);
    expect([p.state(0), p.look(0, 10).visible]).toEqual(['waiting', false]);
    p.ready(0);
    p.sync(0, true, true, 30);
    expect(p.state(0)).toBe('spawning');
    expect(p.look(0, 30)).toEqual({ visible: true, scale: 0, glow: 1 });
    // Eased out: over 0.4 of its size a quarter of the way in, full at `grow`, the glow still cooling (held at first).
    expect(p.look(0, 30 + PRESENCE.grow / 4).scale).toBeGreaterThan(0.4);
    expect(p.look(0, 30 + PRESENCE.cool / 5).glow).toBeGreaterThan(0.85);
    const grown = p.look(0, 30 + PRESENCE.grow);
    expect(grown.scale).toBe(1);
    expect(grown.glow).toBeGreaterThan(0);
    expect(p.look(0, 30 + PRESENCE.cool).glow).toBe(0);
    p.sync(0, true, true, 30 + Math.max(PRESENCE.grow, PRESENCE.cool));
    expect([p.state(0), p.look(0, 60)]).toEqual(['shown', PRESENCE_SHOWN]);
  });

  it('spawn and despawn each take 0.5 to 0.7 s (20 ms cycles), never a sudden pop', () => {
    const ms = (cycles: number): number => cycles * 20;
    expect(ms(Math.max(PRESENCE.grow, PRESENCE.cool))).toBeGreaterThanOrEqual(500);
    expect(ms(Math.max(PRESENCE.grow, PRESENCE.cool))).toBeLessThanOrEqual(700);
    expect(ms(PRESENCE.heat + PRESENCE.shrink)).toBeGreaterThanOrEqual(500);
    expect(ms(PRESENCE.heat + PRESENCE.shrink)).toBeLessThanOrEqual(700);
  });

  it('despawns by heating up at full size, then shrinking into its feet, then hides', () => {
    const p = createPresence(1);
    p.ready(0);
    p.sync(0, true, false, 0);
    expect(p.state(0)).toBe('shown');
    p.sync(0, false, true, 100);
    expect(p.look(0, 100)).toEqual({ visible: true, scale: 1, glow: 0 });
    expect(p.look(0, 100 + PRESENCE.heat)).toEqual({ visible: true, scale: 1, glow: 1 });
    // Eased at both ends: still most of its size a quarter into the shrink, and slowing to nothing at the end.
    expect(p.look(0, 100 + PRESENCE.heat + PRESENCE.shrink / 4).scale).toBeGreaterThan(0.8);
    expect(p.look(0, 100 + PRESENCE.heat + PRESENCE.shrink - 2).scale).toBeLessThan(0.05);
    const end = 100 + PRESENCE.heat + PRESENCE.shrink;
    expect(p.look(0, end).scale).toBe(0);
    p.sync(0, false, true, end);
    expect([p.state(0), p.look(0, end).visible]).toEqual(['hidden', false]);
  });

  it('a despawn during a spawn starts from its size and glow, and a spawn during a despawn from its size', () => {
    const p = createPresence(1);
    p.ready(0);
    p.sync(0, true, true, 0);
    const half = p.look(0, 4);
    p.sync(0, false, true, 4);
    expect(p.look(0, 4).scale).toBeCloseTo(half.scale);
    expect(p.look(0, 4).glow).toBeCloseTo(half.glow);
    const back = p.look(0, 12);
    expect(back.scale).toBeLessThan(half.scale);
    p.sync(0, true, true, 12);
    expect(p.state(0)).toBe('spawning');
    expect(p.look(0, 12).scale).toBeCloseTo(back.scale);
  });

  it('appears and leaves at once out of view, and never spawns before it is loaded', () => {
    const p = createPresence(2);
    p.sync(0, true, false, 0);
    expect(p.state(0)).toBe('waiting');
    p.ready(0);
    p.sync(0, true, false, 5);
    expect(p.state(0)).toBe('shown');
    p.sync(0, false, false, 6);
    expect(p.state(0)).toBe('hidden');
    p.sync(1, true, true, 0);
    p.sync(1, false, true, 1);
    expect(p.state(1)).toBe('hidden');
  });

  it('a fade swap snaps one slot off and the next on at full size, with no frame of spawn or despawn', () => {
    const p = createPresence(2);
    p.ready(0);
    p.ready(1);
    p.sync(0, true, false, 0);
    // The cut: the old slot is gone and the new one stands at full size, no glow, on the same cycle.
    p.snap(0, false);
    p.snap(1, true);
    expect([p.state(0), p.look(0, 1).visible]).toEqual(['hidden', false]);
    expect([p.state(1), p.look(1, 1)]).toEqual(['shown', PRESENCE_SHOWN]);
    // main.ts then wants the new slot in view and not the old one: nothing changes, so its size is never fractional.
    for (let c = 1; c < 60; c++) {
      expect(p.sync(1, true, true, c)).toBe(false);
      expect(p.sync(0, false, true, c)).toBe(false);
      expect(p.look(1, c).scale).toBe(1);
    }
    // A slot not loaded yet waits rather than showing.
    const q = createPresence(1);
    q.snap(0, true);
    expect(q.state(0)).toBe('waiting');
  });

  it('nothing changes for a slot that already is as wanted', () => {
    const p = createPresence(1);
    p.ready(0);
    expect(p.sync(0, false, true, 0)).toBe(false);
    p.sync(0, true, false, 0);
    expect(p.sync(0, true, true, 10)).toBe(false);
  });

  it('changes one scene for the next (a skill\'s place for the next one) by a despawn and a spawn, never a cut', () => {
    // As main.ts drives the scene's presence: a new sim:scene unwants the shown one; the new one is applied once it
    // is hidden and wanted from there. Every cycle the scene's size moves by less than a sudden pop would.
    const p = createPresence(1);
    p.ready(0);
    p.sync(0, true, false, 0);
    let scene = 'woodcutting', next: string | null = 'fishing', last = 1, hiddenAt = -1, shownAt = -1;
    for (let c = 1; c < 200; c++) {
      if (next && p.state(0) === 'hidden') (scene = next), (next = null), (hiddenAt = c);
      p.sync(0, !next, true, c);
      const lk = p.look(0, c), size = lk.visible ? lk.scale : 0;
      expect(Math.abs(size - last), `cycle ${c} (${scene})`).toBeLessThan(0.2);
      last = size;
      if (scene === 'fishing' && shownAt < 0 && p.state(0) === 'shown') shownAt = c;
    }
    expect(scene).toBe('fishing');
    // 0.64 s out, 0.7 s in.
    expect(hiddenAt * 20).toBeGreaterThanOrEqual(600);
    expect((shownAt - hiddenAt) * 20).toBeLessThanOrEqual(800);
  });
});
