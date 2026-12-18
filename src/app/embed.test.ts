import { describe, expect, it } from 'vitest';
import { INSET_KEEP, NO_INSET, createLoadSum, embedCommand, insetStage, npcSlotId, npcSlotInfo, parseEmbed, sceneLoopTick, stageRing } from './embed';

describe('sceneLoopTick', () => {
  it('is the loop tick the scene plays, wrapping, and null before its clock began', () => {
    expect(sceneLoopTick(9, 10, 0, 40)).toBeNull();
    expect(sceneLoopTick(10, Infinity, 0, 40)).toBeNull();
    expect(sceneLoopTick(10, 10, 0, 40)).toBe(0);
    expect(sceneLoopTick(13, 10, 0, 40)).toBe(3);
    expect(sceneLoopTick(50, 10, 0, 40)).toBe(0);
    expect(sceneLoopTick(12, 10, 5, 40)).toBe(7);
    expect(sceneLoopTick(60, 10, 0, 40, true)).toBe(50);
  });
});

const KNOWN = ['jad', 'zuk', 'verzik', 'sol'];

describe('stage embed query', () => {
  it('is off without embed=stage', () => {
    expect(parseEmbed('', KNOWN)).toBeNull();
    expect(parseEmbed('?embed=other&bosses=jad', KNOWN)).toBeNull();
  });

  it('keeps the asked ids in order, drops unknown and repeated ones, every boss when none is left', () => {
    expect(parseEmbed('?embed=stage&bosses=zuk,x,jad,zuk&front=jad', KNOWN)).toMatchObject({ bosses: ['zuk', 'jad'], front: 'jad' });
    expect(parseEmbed('?embed=stage&bosses=', KNOWN)).toMatchObject({ bosses: null, front: null });
    expect(parseEmbed('?embed=stage&bosses=x,y', KNOWN)).toMatchObject({ bosses: null, front: null });
    expect(parseEmbed('?embed=stage', KNOWN)).toMatchObject({ bosses: null, front: null });
  });

  it('waits for the host ring only with wait=1', () => {
    expect(parseEmbed('?embed=stage', KNOWN)?.wait).toBe(false);
    expect(parseEmbed('?embed=stage&wait=1&fit=front', KNOWN)).toMatchObject({ wait: true, bosses: null, front: null });
    expect(parseEmbed('?embed=stage&wait=true', KNOWN)?.wait).toBe(false);
    expect(parseEmbed('?embed=stage&wait=', KNOWN)?.wait).toBe(false);
  });

  it('stands bosses in their arenas only with arena=1', () => {
    expect(parseEmbed('?embed=stage', KNOWN)?.arena).toBe(false);
    expect(parseEmbed('?embed=stage&arena=1', KNOWN)?.arena).toBe(true);
    expect(parseEmbed('?embed=stage&arena=yes', KNOWN)?.arena).toBe(false);
  });

  it('fits one camera on every slot unless fit=front asks for the front slot\'s own fit', () => {
    expect(parseEmbed('?embed=stage', KNOWN)?.fit).toBe('ring');
    expect(parseEmbed('?embed=stage&fit=other', KNOWN)?.fit).toBe('ring');
    expect(parseEmbed('?embed=stage&bosses=jad&fit=front', KNOWN)?.fit).toBe('front');
  });

  it('starts solo only with solo=1', () => {
    expect(parseEmbed('?embed=stage', KNOWN)?.solo).toBe(false);
    expect(parseEmbed('?embed=stage&solo=yes', KNOWN)?.solo).toBe(false);
    expect(parseEmbed('?embed=stage&bosses=jad,zuk&solo=1', KNOWN)?.solo).toBe(true);
  });

  it('waits for a preload only with preload=1', () => {
    expect(parseEmbed('?embed=stage', KNOWN)?.preload).toBe(false);
    expect(parseEmbed('?embed=stage&preload=yes', KNOWN)?.preload).toBe(false);
    expect(parseEmbed('?embed=stage&bosses=jad&preload=1', KNOWN)?.preload).toBe(true);
  });
});

describe('stage embed npc slots', () => {
  it('reads npc:<id> keys in bosses and npcs ids after them, in order, without repeats', () => {
    expect(parseEmbed('?embed=stage&bosses=zuk,npc:2215,jad&npcs=12345,2215&front=npc:2215', KNOWN)).toMatchObject({
      bosses: ['zuk', 'npc:2215', 'jad', 'npc:12345'], front: 'npc:2215',
    });
    expect(parseEmbed('?embed=stage&npcs=7,8', KNOWN)).toMatchObject({ bosses: ['npc:7', 'npc:8'], front: null });
  });

  it('drops keys that are neither a known boss nor npc:<digits>', () => {
    expect(parseEmbed('?embed=stage&bosses=npc:,npc:x,npc:-1,npc:1.5&npcs=a,,3', KNOWN)).toMatchObject({ bosses: ['npc:3'], front: null });
  });

  it('npcSlotId reads only npc keys', () => {
    expect(npcSlotId('npc:2215')).toBe(2215);
    expect(npcSlotId('jad')).toBeNull();
    expect(npcSlotId('npc:2215x')).toBeNull();
  });

  it('a slot info has the slot key as its id and the npc as its lobby npc', () => {
    expect(npcSlotInfo(2215, 'General Graardor')).toMatchObject({ id: 'npc:2215', name: 'General Graardor', lobbyNpcId: 2215, tags: [] });
    expect(npcSlotInfo(5, '').name).toBe('Npc 5');
  });
});

describe('stage embed messages', () => {
  it('reads sim:select and sim:hold, nothing else', () => {
    expect(embedCommand({ type: 'sim:select', id: 'jad' })).toEqual({ type: 'sim:select', id: 'jad' });
    expect(embedCommand({ type: 'sim:hold', on: true })).toEqual({ type: 'sim:hold', on: true });
    expect(embedCommand({ type: 'sim:hold' })).toEqual({ type: 'sim:hold', on: false });
    expect(embedCommand({ type: 'sim:solo', on: true })).toEqual({ type: 'sim:solo', on: true });
    expect(embedCommand({ type: 'sim:solo', on: 0 })).toEqual({ type: 'sim:solo', on: false });
    expect(embedCommand({ type: 'sim:empty', on: true })).toEqual({ type: 'sim:empty', on: true });
    expect(embedCommand({ type: 'sim:empty' })).toEqual({ type: 'sim:empty', on: false });
    expect(embedCommand({ type: 'sim:tall', on: true })).toEqual({ type: 'sim:tall', on: true });
    expect(embedCommand({ type: 'sim:tall', on: false })).toEqual({ type: 'sim:tall', on: false });
    expect(embedCommand({ type: 'sim:tall', on: 1 })).toEqual({ type: 'sim:tall', on: null });
    expect(embedCommand({ type: 'sim:select', id: 3 })).toBeNull();
    expect(embedCommand({ type: 'sim:ready' })).toBeNull();
    expect(embedCommand(null)).toBeNull();
    expect(embedCommand('sim:select')).toBeNull();
  });

  it('reads sim:preload scenes as a list, dropping null entries, a missing or bad list as none', () => {
    const scene = { loop: 4 };
    expect(embedCommand({ type: 'sim:preload', scenes: [scene, null, 3] })).toEqual({ type: 'sim:preload', scenes: [scene, 3] });
    expect(embedCommand({ type: 'sim:preload' })).toEqual({ type: 'sim:preload', scenes: [] });
    expect(embedCommand({ type: 'sim:preload', scenes: 'x' })).toEqual({ type: 'sim:preload', scenes: [] });
  });

  it('reads sim:ring as string slot keys and a string front, anything else dropped', () => {
    expect(embedCommand({ type: 'sim:ring', bosses: ['jad', 'npc:2042'], front: 'jad' })).toEqual({ type: 'sim:ring', bosses: ['jad', 'npc:2042'], front: 'jad' });
    expect(embedCommand({ type: 'sim:ring', bosses: ['jad', 3, null], front: 7 })).toEqual({ type: 'sim:ring', bosses: ['jad'], front: null });
    expect(embedCommand({ type: 'sim:ring', bosses: 'jad' })).toEqual({ type: 'sim:ring', bosses: [], front: null });
  });

  it('checks a sim:ring as the query bosses / front, null when no slot is left', () => {
    expect(stageRing({ bosses: ['zuk', 'x', ' jad ', 'zuk', 'npc:12', 'npc:x'], front: 'jad' }, KNOWN)).toEqual({ bosses: ['zuk', 'jad', 'npc:12'], front: 'jad' });
    expect(stageRing({ bosses: ['sol'], front: null }, KNOWN)).toEqual({ bosses: ['sol'], front: null });
    expect(stageRing({ bosses: [], front: 'jad' }, KNOWN)).toBeNull();
    expect(stageRing({ bosses: ['x', 'npc:'], front: null }, KNOWN)).toBeNull();
    const q = parseEmbed('?embed=stage&bosses=zuk,x,jad,zuk,npc:12&front=jad', KNOWN)!;
    expect(stageRing({ bosses: ['zuk', 'x', 'jad', 'zuk', 'npc:12'], front: 'jad' }, KNOWN)).toEqual({ bosses: q.bosses, front: q.front });
  });

  it('passes a scene through whole, fixed included (parseScene checks it)', () => {
    const scene = { loop: 4, fixed: true, actors: [{ id: 'fan', player: [1163], at: [0, 0] }] };
    expect(embedCommand({ type: 'sim:scene', scene })).toEqual({ type: 'sim:scene', scene });
  });

  it('reads sim:inset as px per side, anything not a finite number as 0, negatives as 0', () => {
    expect(embedCommand({ type: 'sim:inset', right: 320 })).toEqual({ type: 'sim:inset', inset: { left: 0, right: 320, top: 0, bottom: 0 } });
    expect(embedCommand({ type: 'sim:inset', left: -5, top: '10', bottom: Infinity, right: 12.5 })).toEqual({
      type: 'sim:inset', inset: { left: 0, right: 12.5, top: 0, bottom: 0 },
    });
  });

  it('the stage is the frame less its insets, each axis keeping INSET_KEEP of the frame', () => {
    expect(insetStage(1000, 600, NO_INSET)).toEqual({ x: 0, y: 0, w: 1000, h: 600 });
    expect(insetStage(1000, 600, { left: 100, right: 300, top: 0, bottom: 50 })).toEqual({ x: 100, y: 0, w: 600, h: 550 });
    const s = insetStage(1000, 600, { left: 0, right: 5000, top: 0, bottom: 0 });
    expect(s.x).toBe(0);
    expect(s.w).toBeCloseTo(1000 * INSET_KEEP, 6);
  });
});

describe('stage embed load progress', () => {
  it('sums each load latest counts and never goes down', () => {
    const p = createLoadSum();
    p.update('boot', 0, 10);
    p.update('boot', 4, 10);
    expect([p.loaded, p.total]).toEqual([4, 10]);
    p.update('scene', 1, 5);
    expect([p.loaded, p.total]).toEqual([5, 15]);
    p.update('boot', 3, 8);
    expect([p.loaded, p.total]).toEqual([5, 15]);
    p.update('boot', 10, 10);
    p.update('scene', 5, 5);
    expect([p.loaded, p.total]).toEqual([15, 15]);
  });
});
