import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type ActorAnchor, type MenuEntry, type Renderer } from '../../shared';
import { fakeSnapshot } from '../dev/fakes';
import type { SpriteCache } from '../draw/sprites';
import type { TextRenderer } from '../draw/text';
import { createWorldOverlay, defenceColor, easeDarkness, fadeDarkness, defenceText, healthRatio, tooltipRect, tooltipText } from './world';

/** A 2D context that records the calls the test cares about and ignores the rest. */
function recordingCtx(log: string[]): CanvasRenderingContext2D {
  return new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      return (...args: unknown[]) => {
        if (['save', 'restore', 'clip'].includes(k)) log.push(k);
        if (k === 'rect') log.push(`rect ${args.join(',')}`);
        if (k === 'measureText') return { width: 0 };
        return undefined;
      };
    },
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
}

describe('world overlay', () => {
  it('clips tiles, bars and splats to the 3D view but not the mouse-over text', () => {
    const log: string[] = [];
    const renderer = { projectTile: () => null } as unknown as Renderer;
    const sprites = new Proxy({}, { get: () => () => null }) as unknown as SpriteCache;
    const text = { draw: (_c: unknown, s: string) => void log.push(`text ${s}`), width: () => 0 } as unknown as TextRenderer;
    const world = createWorldOverlay(renderer, sprites, text);
    const snap = fakeSnapshot();
    const anchor = { visible: true, head: { x: 900, y: 50 }, centre: { x: 900, y: 80 }, feet: { x: 900, y: 120 } } as unknown as ActorAnchor;
    world.ingest(snap);
    const walk: MenuEntry = { option: 'Walk here', target: '', targetColor: 'none', select: () => {} };
    const args = {
      snapshot: snap, anchors: new Map([['n1', anchor]]), cycle: snap.cycleBase + 1, now: 0, settings: DEFAULT_SETTINGS,
      hoverTile: null, mouse: { x: 1000, y: 600 }, hoverEntries: [walk, { ...walk, option: 'Cancel' }], menuOpen: false,
      clip: { x: 4, y: 4, w: 512, h: 334 },
    };
    world.draw(recordingCtx(log), args);
    world.drawHover(recordingCtx(log), args);
    expect(log.slice(0, 3)).toEqual(['save', 'rect 4,4,512,334', 'clip']);
    const restore = log.lastIndexOf('restore');
    const hover = log.findIndex((l) => l.startsWith('text Walk here'));
    expect(log.indexOf('text 37')).toBeGreaterThan(2);
    expect(log.indexOf('text 37')).toBeLessThan(restore);
    expect(hover).toBeGreaterThan(restore);
  });

  it('screen darkness eases 1 per 20 ms toward the target, drawn over the view under the splats', () => {
    expect(easeDarkness(0, 205, 100)).toBe(5);
    expect(easeDarkness(200, 205, 1000)).toBe(205);
    expect(easeDarkness(205, 0, 40)).toBe(203);
    expect(easeDarkness(3, 0, 1000)).toBe(0);
    const log: string[] = [];
    const ctx = recordingCtx(log);
    const fills: string[] = [];
    (ctx as unknown as { fillRect: (...a: number[]) => void }).fillRect = (...a: number[]) => void fills.push(`${ctx.fillStyle} ${a.join(',')}`);
    const renderer = { projectTile: () => null } as unknown as Renderer;
    const sprites = new Proxy({}, { get: () => () => null }) as unknown as SpriteCache;
    const text = { draw: () => {}, width: () => 0 } as unknown as TextRenderer;
    const world = createWorldOverlay(renderer, sprites, text);
    const snap = { ...fakeSnapshot(), screenDarkness: 128 };
    const args = {
      snapshot: snap, anchors: new Map(), cycle: snap.cycleBase, settings: DEFAULT_SETTINGS, hoverTile: null, mouse: null,
      hoverEntries: [], menuOpen: false, clip: { x: 4, y: 4, w: 512, h: 334 },
    };
    // A frame steps at most a second (50).
    world.draw(ctx, { ...args, now: 10_000 });
    expect(fills.at(-1)).toBe(`rgba(0,0,0,${50 / 256}) 4,4,512,334`);
    world.draw(ctx, { ...args, now: 11_000 });
    world.draw(ctx, { ...args, now: 11_000 + 20 * 28 });
    expect(fills.at(-1)).toBe('rgba(0,0,0,0.5) 4,4,512,334');
  });

  it('a timed screen fade runs linearly from the shown value over its client cycles, 0 = at once', () => {
    expect(fadeDarkness(0, 255, 50, 0)).toBe(0);
    expect(fadeDarkness(0, 255, 50, 500)).toBe(127.5);
    expect(fadeDarkness(0, 255, 50, 1000)).toBe(255);
    expect(fadeDarkness(255, 0, 50, 5000)).toBe(0);
    expect(fadeDarkness(255, 0, 50, 200)).toBe(204);
    expect(fadeDarkness(0, 255, 0, 0)).toBe(255);
    const fills: string[] = [];
    const ctx = recordingCtx([]);
    (ctx as unknown as { fillRect: (...a: number[]) => void }).fillRect = (...a: number[]) => void fills.push(`${ctx.fillStyle} ${a.join(',')}`);
    const renderer = { projectTile: () => null } as unknown as Renderer;
    const sprites = new Proxy({}, { get: () => () => null }) as unknown as SpriteCache;
    const text = { draw: () => {}, width: () => 0 } as unknown as TextRenderer;
    const world = createWorldOverlay(renderer, sprites, text);
    const base = fakeSnapshot();
    const args = {
      anchors: new Map(), cycle: base.cycleBase, settings: DEFAULT_SETTINGS, hoverTile: null, mouse: null,
      hoverEntries: [], menuOpen: false, clip: { x: 4, y: 4, w: 512, h: 334 },
    };
    const black = { ...base, screenDarkness: 255, screenFade: 0 };
    world.draw(ctx, { ...args, snapshot: black, now: 10_000 });
    expect(fills.at(-1)).toBe(`rgba(0,0,0,${255 / 256}) 4,4,512,334`);
    const clear = { ...base, screenFade: 50 };
    world.draw(ctx, { ...args, snapshot: clear, now: 10_100 });
    world.draw(ctx, { ...args, snapshot: clear, now: 10_600 });
    expect(fills.at(-1)).toBe(`rgba(0,0,0,${127.5 / 256}) 4,4,512,334`);
    const n = fills.length;
    world.draw(ctx, { ...args, snapshot: clear, now: 11_100 });
    expect(fills.length).toBe(n);
  });
});

describe('mouse tooltips (RuneLite Mouse Tooltips)', () => {
  const walk: MenuEntry = { option: 'Walk here', target: '', targetColor: 'none', select: () => {} };
  const cancel: MenuEntry = { option: 'Cancel', target: '', targetColor: 'none', select: () => {} };
  const attack: MenuEntry = { option: 'Attack', target: 'TzTok-Jad', targetColor: 'npc', level: 702, select: () => {} };

  it('show the top entry, never Walk here or Cancel, and nothing with the menu open', () => {
    expect(tooltipText([attack, walk, cancel], false, 126)).toBe('Attack <col=ffff00>TzTok-Jad<col=ff0000>  (level-702)');
    expect(tooltipText([walk, cancel], false)).toBeNull();
    expect(tooltipText([cancel], false)).toBeNull();
    expect(tooltipText([attack, cancel], true)).toBeNull();
  });

  it('sit 24 px under the cursor and stay inside the canvas', () => {
    expect(tooltipRect(100, { x: 300, y: 200 }, 1600, 1000)).toEqual({ x: 300, y: 224, w: 108, h: 22 });
    expect(tooltipRect(100, { x: 1580, y: 990 }, 1600, 1000)).toEqual({ x: 1492, y: 968, w: 108, h: 22 });
  });

  it('the mouse-over text is drawn whatever the saved settings, and the tooltip by the cursor while it is on', () => {
    const drawn: [string, number, number][] = [];
    const text = { draw: (_c: unknown, s: string, x: number, y: number) => void drawn.push([s, x, y]), width: () => 50 } as unknown as TextRenderer;
    const w = createWorldOverlay({ projectTile: () => null } as unknown as Renderer, new Proxy({}, { get: () => () => null }) as unknown as SpriteCache, text);
    const off = Object.fromEntries(Object.entries(DEFAULT_SETTINGS.plugins).map(([k, v]) => [k, { ...v, on: false }])) as unknown as typeof DEFAULT_SETTINGS.plugins;
    const args = (plugins: typeof DEFAULT_SETTINGS.plugins) => ({
      snapshot: fakeSnapshot(), anchors: new Map(), cycle: 0, now: 0, settings: { ...DEFAULT_SETTINGS, plugins },
      hoverTile: null, mouse: { x: 300, y: 200 }, hoverEntries: [attack, cancel], menuOpen: false, clip: { x: 0, y: 0, w: 1600, h: 1000 },
    });
    const ctx = recordingCtx([]);
    Object.assign(ctx, { canvas: { width: 1600, height: 1000 } });
    w.drawHover(ctx, args(off));
    expect(drawn.map((d) => d[0])).toEqual(['Attack <col=ffff00>TzTok-Jad<col=ff0000>  (level-702)']);
    drawn.length = 0;
    w.drawHover(ctx, args(DEFAULT_SETTINGS.plugins));
    expect(drawn).toHaveLength(2);
    expect(drawn[1]!.slice(1)).toEqual([304, 239]);
  });
});

describe('always-shown health bar and the defence tracker text', () => {
  const npc = { ...fakeSnapshot().actors[0]!, kind: 'npc' as const, health: null, healthUntil: 0, hpRatio: 0.4 };
  it('shows the hitpoints before any hit only with the setting on, and a hit bar wins', () => {
    expect(healthRatio(npc, 10, false)).toBeNull();
    expect(healthRatio(npc, 10, true)).toBe(0.4);
    expect(healthRatio({ ...npc, health: 0.9, healthUntil: 20 }, 10, true)).toBe(0.9);
    expect(healthRatio({ ...npc, health: 0.9, healthUntil: 5 }, 10, true)).toBe(0.4);
  });

  it('never draws the always-on bar for an npc the player cannot attack or a player', () => {
    expect(healthRatio({ ...npc, attackable: false }, 10, true)).toBeNull();
    expect(healthRatio({ ...npc, kind: 'player' }, 10, true)).toBeNull();
  });

  it('writes the Defence as current/spawn (-drain), red at 0', () => {
    expect(defenceText({ base: 480, current: 360 })).toBe('360/480 (-120)');
    expect([defenceColor({ current: 360 }), defenceColor({ current: 0 })]).toEqual(['#ffffff', '#ff5050']);
  });
});
