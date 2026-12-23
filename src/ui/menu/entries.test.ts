import { describe, expect, it } from 'vitest';
import type { ActorView, InputPacket, LocDef, MenuContext, NpcDef, ObjDef, WorldSnapshot } from '../../shared';
import { buildCastMenu, buildEquipmentMenu, buildInventoryMenu, buildPrayerMenu, buildUseMenu, buildWorldMenu, entryText, levelColor, prayerName, type MenuDeps, type UseTarget } from './entries';
import { createContextMenu } from './contextMenu';
import { fakeSnapshot } from '../dev/fakes';

function deps(over: Partial<MenuDeps> = {}): MenuDeps & { packets: InputPacket[]; chat: string[] } {
  const packets: InputPacket[] = [];
  const chat: string[] = [];
  return {
    packets,
    chat,
    input: { push: (p) => void packets.push(p) },
    npcDef: () => undefined,
    objDef: () => undefined,
    message: (t) => void chat.push(t),
    ctrl: () => false,
    frameId: () => 7,
    ...over,
  };
}

const npc = (index: number, name: string, level: number, npcId = 1): ActorView => ({
  ...fakeSnapshot().actors[1]!,
  key: `n${index}`,
  npcId,
  name,
  combatLevel: level,
});

function ctx(snapshot: WorldSnapshot, actors: MenuContext['actors'], tile = { x: 10, y: 20, plane: 0 }): MenuContext {
  return { actors, tile, snapshot, shift: false, t: 100, frameId: 7 };
}

describe('world menu order', () => {
  const snap = fakeSnapshot();
  it('npc: Attack, Walk here, Examine, Cancel (ux.md 2 and 4)', () => {
    const s = { ...snap, actors: [snap.actors[0]!, npc(3, 'TzTok-Jad', 702)] };
    const m = buildWorldMenu(ctx(s, ['n3']), deps());
    expect(m.map(entryText)).toEqual(['Attack TzTok-Jad  (level-702)', 'Walk here', 'Examine TzTok-Jad  (level-702)', 'Cancel']);
  });

  it('uses the def ops in op order and skips its Examine op', () => {
    const def = { ops: ['Talk-to', 'Attack', null, null, 'Examine'] } as unknown as NpcDef;
    const s = { ...snap, actors: [npc(1, 'Yt-HurKot', 108)] };
    const m = buildWorldMenu(ctx(s, ['n1']), deps({ npcDef: () => def }));
    expect(m.map((e) => e.option)).toEqual(['Talk-to', 'Attack', 'Walk here', 'Examine', 'Cancel']);
  });

  it('stacks several npcs front to back, examines after Walk here', () => {
    const s = { ...snap, actors: [npc(1, 'Yt-HurKot', 108), npc(2, 'TzTok-Jad', 702)] };
    const m = buildWorldMenu(ctx(s, ['n2', 'n1']), deps());
    expect(m.map(entryText)).toEqual([
      'Attack TzTok-Jad  (level-702)',
      'Attack Yt-HurKot  (level-108)',
      'Walk here',
      'Examine TzTok-Jad  (level-702)',
      'Examine Yt-HurKot  (level-108)',
      'Cancel',
    ]);
  });

  it('lets a player walk under an encounter teammate and offers no combat target', () => {
    const ally: ActorView = {
      ...npc(4, 'AI Mage', 0, -1), attackable: false,
      appearance: { female: false, kits: [], worn: {}, colors: [], standSeq: 808, walkSeq: 819, runSeq: 824 },
    };
    const at = ctx({ ...snap, actors: [ally] }, ['n4']);
    expect(buildWorldMenu(at, deps()).map(entryText)).toEqual(['Walk here', 'Examine AI Mage', 'Cancel']);
    expect(buildCastMenu(at, deps(), { selected: 1 }).map(entryText)).toEqual(['Cancel']);
    expect(buildUseMenu(at, deps(), { selected: { slot: 0, obj: 1 } }).map(entryText)).toEqual(['Cancel']);
  });

  it('"depends" puts Attack on a higher-level npc below Walk here', () => {
    const s = { ...snap, actors: [npc(2, 'TzTok-Jad', 702)] };
    const m = buildWorldMenu(ctx(s, ['n2']), deps(), 'depends');
    expect(m[0]!.option).toBe('Walk here');
    expect(m[1]!.option).toBe('Attack');
  });

  it('hands the parts to the add-on hook, which may reorder them', () => {
    const s = { ...snap, actors: [snap.actors[0]!, npc(4, 'Ocellus', 1601), npc(5, 'Void Rift', 50)] };
    let seen: string[] = [];
    const d = deps({
      sortWorldMenu: (m) => {
        seen = [...m.attackers];
        expect(m.npcOps(s.actors[1]!).map(entryText)).toEqual(['Attack Ocellus  (level-1601)']);
        m.top.reverse();
      },
    });
    expect(buildWorldMenu(ctx(s, ['n4', 'n5']), d).map((e) => e.target)).toEqual(['Void Rift', 'Ocellus', '', 'Ocellus', 'Void Rift', '']);
    expect(seen).toEqual(['n4', 'n5']);
  });

  it('skips the local player and dead npcs; empty ground is Walk here, Cancel', () => {
    const dead = { ...npc(4, 'Dead', 10), dead: true };
    const s = { ...snap, actors: [snap.actors[0]!, dead] };
    expect(buildWorldMenu(ctx(s, ['p0', 'n4']), deps()).map((e) => e.option)).toEqual(['Walk here', 'Cancel']);
    expect(buildWorldMenu({ ...ctx(s, []), tile: null }, deps()).map((e) => e.option)).toEqual(['Cancel']);
  });

  it('entries enqueue packets with the selecting press time', () => {
    const d = deps({ ctrl: () => true });
    const s = { ...snap, actors: [npc(3, 'TzTok-Jad', 702)] };
    const m = buildWorldMenu(ctx(s, ['n3']), d);
    m[0]!.select(1234.5);
    m[1]!.select(1300);
    expect(d.packets).toEqual([
      { kind: 'opnpc', index: 3, op: 2, t: 1234.5, frameId: 7 },
      { kind: 'walk', x: 10, y: 20, ctrl: true, t: 1300, frameId: 7 },
    ]);
  });
});

describe('item menus', () => {
  const potion = { name: 'Bastion potion(4)', iops: ['Drink', null, 'Empty', null, 'Drop'] } as unknown as ObjDef;
  it('inventory: iops 0-2, Use, iops 3-4, Examine, Cancel (ux.md 4)', () => {
    const m = buildInventoryMenu(5, { id: 22461, qty: 1 }, deps({ objDef: () => potion }));
    expect(m.map((e) => e.option)).toEqual(['Drink', 'Empty', 'Use', 'Drop', 'Examine', 'Cancel']);
    expect(m[0]!.target).toBe('Bastion potion(4)');
    expect(m[0]!.targetColor).toBe('item');
  });

  it('wieldable item: Wield first, sends its iop index', () => {
    const bow = { name: 'Twisted bow', iops: [null, 'Wield', null, null, 'Drop'] } as unknown as ObjDef;
    const d = deps({ objDef: () => bow });
    const m = buildInventoryMenu(0, { id: 20997, qty: 1 }, d);
    expect(m.map((e) => e.option)).toEqual(['Wield', 'Use', 'Drop', 'Examine', 'Cancel']);
    m[0]!.select(50);
    expect(d.packets).toEqual([{ kind: 'inv', slot: 0, obj: 20997, op: 1, t: 50, frameId: 7 }]);
  });

  it('rune pouch: Open lists the stored runes in chat and sends no packet', () => {
    const pouchDef = { name: 'Rune pouch', iops: ['Open', null, 'Empty', 'Configure', 'Destroy'] } as unknown as ObjDef;
    const d = deps({ objDef: (id) => (id === 12791 ? pouchDef : undefined) });
    const msgs = d.chat;
    const m = buildInventoryMenu(2, { id: 12791, qty: 1 }, d, undefined, [{ id: 560, qty: 16000 }, { id: 4696, qty: 5 }]);
    expect(m[0]!.option).toBe('Open');
    m[0]!.select(10);
    expect(msgs).toEqual(['16,000 x Death rune', '5 x Dust rune']);
    expect(d.packets).toEqual([]);
    msgs.length = 0;
    buildInventoryMenu(2, { id: 12791, qty: 1 }, d)[0]!.select(10);
    expect(msgs).toEqual(['Your rune pouch is empty.']);
  });

  it('equipment: Remove sends unequip', () => {
    const d = deps();
    const m = buildEquipmentMenu('weapon', { id: 1, qty: 1 }, d);
    expect(m.map((e) => e.option)).toEqual(['Remove', 'Examine', 'Cancel']);
    m[0]!.select(9);
    expect(d.packets).toEqual([{ kind: 'unequip', slot: 'weapon', t: 9, frameId: 7 }]);
  });

  it('prayer: Activate / Deactivate with the book name', () => {
    expect(prayerName('protect_from_missiles')).toBe('Protect from Missiles');
    expect(prayerName('burst_of_strength')).toBe('Burst of Strength');
    expect(entryText(buildPrayerMenu('piety', false, deps())[0]!)).toBe('Activate Piety');
    expect(entryText(buildPrayerMenu('piety', true, deps())[0]!)).toBe('Deactivate Piety');
  });
});

describe('level colours', () => {
  it('follow the OSRS combat difference bands', () => {
    expect(levelColor(126, 702)).toBe('#ff0000');
    expect(levelColor(126, 126)).toBe('#ffff00');
    expect(levelColor(126, 127)).toBe('#ffb000');
    expect(levelColor(126, 123)).toBe('#c0ff00');
    expect(levelColor(126, 2)).toBe('#00ff00');
  });
});

describe('context menu box', () => {
  const entries = buildWorldMenu(ctx(fakeSnapshot(), []), deps());
  it('centres on the cursor, clamps to the screen and hit-tests rows', () => {
    const m = createContextMenu((t) => t.length * 6);
    m.setBounds(800, 600);
    m.show(400, 300, entries);
    const r = m.rect;
    expect(r.x).toBe(Math.round(400 - r.w / 2));
    expect(r.y).toBe(300);
    expect(m.rowAt(r.x + 5, r.y + 19 + 2)).toBe(0);
    expect(m.rowAt(r.x + 5, r.y + 19 + 15 + 2)).toBe(1);
    expect(m.rowAt(r.x + 5, r.y + 5)).toBe(-1);
    m.show(799, 599, entries);
    expect(m.rect.x + m.rect.w).toBeLessThanOrEqual(800);
    expect(m.rect.y + m.rect.h).toBeLessThanOrEqual(600);
  });

  it('closes when the mouse leaves by more than 10 px, not on Esc-free moves inside', () => {
    const m = createContextMenu((t) => t.length * 6);
    m.show(400, 300, entries);
    const r = m.rect;
    m.pointerMove(r.x + r.w + 9, r.y);
    expect(m.open).toBe(true);
    m.pointerMove(r.x + r.w + 11, r.y);
    expect(m.open).toBe(false);
  });
});

describe('ground marker entries (RuneLite GroundMarkerPlugin)', () => {
  const snap = fakeSnapshot();
  const markers = (marked: boolean, on = true) => {
    const calls: string[] = [];
    return {
      calls,
      gm: { on: () => on, marked: () => marked, toggle: () => void calls.push('toggle'), label: () => void calls.push('label'), color: () => void calls.push('color') },
    };
  };
  const shifted = (c: MenuContext): MenuContext => ({ ...c, shift: true });

  it('Shift on an unmarked tile: Mark Tile under Walk here (Shift + left click walks, the menu marks)', () => {
    const { gm, calls } = markers(false);
    const m = buildWorldMenu(shifted(ctx(snap, [])), deps({ groundMarkers: gm }));
    expect(m.map(entryText)).toEqual(['Walk here', 'Mark Tile', 'Cancel']);
    m[1]!.select(1);
    expect(calls).toEqual(['toggle']);
  });

  it('Shift over an npc: Walk here on top, so Shift + left click walks instead of attacking', () => {
    const s = { ...snap, actors: [snap.actors[0]!, npc(3, 'TzTok-Jad', 702)] };
    const plain = buildWorldMenu(ctx(s, ['n3']), deps());
    const held = buildWorldMenu(shifted(ctx(s, ['n3'])), deps());
    expect(plain[0]!.option).toBe('Attack');
    expect(held[0]!.option).toBe('Walk here');
    expect(held.map((e) => e.option).sort()).toEqual(plain.map((e) => e.option).sort());
  });

  it('Shift on a marked tile: Unmark, Label, Color', () => {
    const { gm } = markers(true);
    const m = buildWorldMenu(shifted(ctx(snap, [])), deps({ groundMarkers: gm }));
    expect(m.map(entryText)).toEqual(['Walk here', 'Unmark Tile', 'Label Tile', 'Color Tile', 'Cancel']);
  });

  it('nothing without Shift, with the plugin off or with no tile', () => {
    expect(buildWorldMenu(ctx(snap, []), deps({ groundMarkers: markers(false).gm })).map(entryText)).toEqual(['Walk here', 'Cancel']);
    expect(buildWorldMenu(shifted(ctx(snap, [])), deps({ groundMarkers: markers(false, false).gm })).map(entryText)).toEqual(['Walk here', 'Cancel']);
    expect(buildWorldMenu({ ...shifted(ctx(snap, [])), tile: null }, deps({ groundMarkers: markers(false).gm })).map(entryText)).toEqual(['Cancel']);
  });
});

describe('clickable locs and item use', () => {
  const snap = fakeSnapshot();
  const logs = { name: 'Logs', ops: ['Take-axe', null, null, null, 'Examine'] } as unknown as LocDef;
  const withLoc = { ...snap, opLocs: [{ id: 777, tile: { x: 10, y: 19, plane: 0 }, sizeX: 2, sizeY: 2 }] };

  it('a clickable loc under the cursor puts its ops above Walk here and its Examine after the npc ones', () => {
    const d = deps({ locDef: () => logs });
    const m = buildWorldMenu(ctx(withLoc, []), d);
    expect(m.map(entryText)).toEqual(['Take-axe Logs', 'Walk here', 'Examine Logs', 'Cancel']);
    m[0]!.select(5);
    expect(d.packets).toEqual([{ kind: 'oploc', id: 777, x: 10, y: 19, op: 1, t: 5, frameId: 7 }]);
    // Outside the footprint: nothing.
    expect(buildWorldMenu(ctx(withLoc, [], { x: 12, y: 20, plane: 0 }), d).map(entryText)).toEqual(['Walk here', 'Cancel']);
  });

  it('a runtime loc is clicked on its model too, off its footprint or with no tile behind it', () => {
    const d = deps({ locDef: () => logs });
    const off = { ...ctx(withLoc, [], { x: 12, y: 20, plane: 0 }), props: ['l777'] };
    expect(buildWorldMenu(off, d).map(entryText)).toEqual(['Take-axe Logs', 'Walk here', 'Examine Logs', 'Cancel']);
    expect(buildWorldMenu({ ...off, tile: null }, d).map(entryText)).toEqual(['Take-axe Logs', 'Examine Logs', 'Cancel']);
    // Two clickable locs of one id: the model does not say which, so only the footprint counts.
    const two = { ...withLoc, opLocs: [...withLoc.opLocs, { id: 777, tile: { x: 30, y: 30, plane: 0 }, sizeX: 2, sizeY: 2 }] };
    expect(buildWorldMenu({ ...off, snapshot: two }, d).map(entryText)).toEqual(['Walk here', 'Cancel']);
  });

  it('Use mode: Use <item> -> <npc> for each npc, then Cancel; choosing drops the selection', () => {
    const use: UseTarget = { selected: { slot: 3, obj: 6664 } };
    const d = deps({ objDef: () => ({ name: 'Fishing explosive' }) as ObjDef });
    const s = { ...snap, actors: [npc(2, 'Whirlpool', 0)] };
    const m = buildUseMenu(ctx(s, ['n2']), d, use);
    expect(m.map((e) => e.option)).toEqual(['Use', 'Cancel']);
    expect(m[0]!.target).toContain('Whirlpool');
    m[0]!.select(9);
    expect(d.packets).toEqual([{ kind: 'useonnpc', slot: 3, obj: 6664, index: 2, t: 9, frameId: 7 }]);
    expect(use.selected).toBeNull();
  });
});
