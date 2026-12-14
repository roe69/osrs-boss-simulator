import { describe, expect, it } from 'vitest';
import { type EncounterInfo, type NpcDef } from '../shared';
import { jadEncounter } from '../content/jad';
import { ENCOUNTERS } from '../content';
import { buildLobbyFx } from '../render/renderer';
import {
  LOBBY_BASE, LOBBY_GROUPS, LOBBY_ORDER, LOBBY_SIZE, LOBBY_START, MORE, MORE_TINT, RING_CENTRE, footprintExtent, lobbyLoc,
  lobbyLocOffset, lobbyShotShift, selectGroups, showcaseEncounter, showcaseModels, showcaseScene, type ShowcaseDriver,
} from './lobby';
import { EXTENT, SIZE } from './lobbyExtents.fixture';
import { CUE_IDLE, CUE_NONE } from './showcaseSeq';

const info = (id: string, npc: number): EncounterInfo => ({ ...jadEncounter.info, id, lobbyNpcId: npc });
const def = (size: number): NpcDef => ({ size, standSeq: 100 + size, walkSeq: -1, name: `n${size}`, combatLevel: 7 }) as unknown as NpcDef;
const registered = () => showcaseModels(ENCOUNTERS.map((e) => e.info), (id) => def(SIZE[id]!), (i) => EXTENT[i.lobbyNpcId]);

describe('boss select groups', () => {
  it('puts every registered encounter in a group of LOBBY_GROUPS (a new boss fails until it has one)', () => {
    for (const e of ENCOUNTERS) {
      expect(LOBBY_ORDER, `${e.info.id} has a boss select group`).toContain(e.info.id);
      expect(SIZE[e.info.lobbyNpcId], `${e.info.id} lobby npc ${e.info.lobbyNpcId} size (lobbyExtents.fixture.ts)`).toBeDefined();
      expect(EXTENT[e.info.lobbyNpcId], `${e.info.id} lobby npc posed extent (lobbyExtents.fixture.ts)`).toBeDefined();
    }
    expect(LOBBY_GROUPS.map((g) => g.name)).toEqual([
      'Chambers of Xeric', 'Theatre of Blood', 'Tombs of Amascut', 'The Fractured Archive', 'God Wars Dungeon', 'Desert Treasure II',
      'Inferno and Fight Caves', 'Fortis Colosseum', 'Slayer bosses', 'Kourend and Kebos', 'Varlamore', 'World bosses',
      'Wilderness bosses', 'Quest bosses', 'Minigames', 'Free-to-play bosses', 'Practice',
    ]);
    // Raids in room order; the sandbox alone and last.
    expect(LOBBY_GROUPS[0]!.ids.at(-1)).toBe('olm');
    expect(LOBBY_GROUPS[1]!.ids).toEqual(['maiden', 'bloat', 'nylocas', 'sotetseg', 'xarpus', 'verzik']);
    expect(LOBBY_GROUPS[2]!.ids).toEqual(['akkha', 'baba', 'kephri', 'zebak', 'wardens']);
    expect(LOBBY_GROUPS[3]!.ids).toEqual(['archive-guardian', 'bork', 'ezekiel', 'dreadnoth', 'moia', 'xarth', 'dagonhai', 'ocellus']);
    expect(LOBBY_GROUPS[4]!.ids).toEqual(['kree-arra', 'zilyana', 'graardor', 'kril', 'nex']);
    expect(LOBBY_GROUPS.at(-1)!.ids).toEqual(['sandbox']);
    // The dock test (bossSelectLayout.test.ts) lays out these sizes.
    expect(LOBBY_GROUPS.map((g) => g.ids.length)).toEqual([9, 6, 5, 8, 5, 4, 2, 2, 9, 5, 5, 10, 9, 6, 5, 4, 1]);
    // Families stay small: only a raid may hold more than 10.
    for (const g of LOBBY_GROUPS.slice(4)) expect(g.ids.length, g.name).toBeLessThanOrEqual(10);
    expect(new Set(LOBBY_ORDER).size).toBe(LOBBY_ORDER.length);
    // Every grouped id is a registered encounter: no stale ids.
    for (const id of LOBBY_ORDER) expect(ENCOUNTERS.some((e) => e.info.id === id), id).toBe(true);
  });

  it('gives each group one muted tint of its own', () => {
    const keys = LOBBY_GROUPS.map((g) => g.tint.join(','));
    expect(new Set(keys).size).toBe(LOBBY_GROUPS.length);
    for (const g of [...LOBBY_GROUPS.map((x) => x.tint), MORE_TINT]) {
      expect(g).toHaveLength(3);
      // Muted: no channel at full, none black, the channels not far apart.
      expect(Math.max(...g)).toBeLessThanOrEqual(0.85);
      expect(Math.min(...g)).toBeGreaterThanOrEqual(0.18);
      expect(Math.max(...g) - Math.min(...g)).toBeLessThan(0.65);
    }
  });

  it('keeps the table order, drops empty groups and puts ungrouped encounters in a last group', () => {
    const groups = selectGroups([{ id: 'other' }, { id: 'zuk' }, { id: 'jad' }, { id: 'sol' }]);
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([
      ['Inferno and Fight Caves', ['jad', 'zuk']],
      ['Fortis Colosseum', ['sol']],
      [MORE, ['other']],
    ]);
    expect(groups.at(-1)!.tint).toEqual(MORE_TINT);
  });

  it('with an order keeps only those ids in that order, a group per run of one group', () => {
    const groups = selectGroups([{ id: 'other' }, { id: 'zuk' }, { id: 'jad' }, { id: 'sol' }], ['jad', 'sol', 'zuk', 'other', 'gone']);
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([
      ['Inferno and Fight Caves', ['jad']],
      ['Fortis Colosseum', ['sol']],
      ['Inferno and Fight Caves', ['zuk']],
      [MORE, ['other']],
    ]);
  });
});

describe('showcaseModels', () => {
  it('stands each boss on its ring slot at its def size, idling, facing out', () => {
    const { models, ring } = showcaseModels([jadEncounter.info, info('zuk', 7706)], (id) => def(id === 7706 ? 7 : 5), () => ({ radius: 300, top: 500 }));
    expect(models.map((m) => m.info.id)).toEqual(['jad', 'zuk']);
    models.forEach((m, i) => {
      const s = ring.slots[i]!;
      expect(m.spawn).toMatchObject({ size: i ? 7 : 5, standSeq: i ? 107 : 105, orientation: s.orientation, boss: false, combatLevel: 7 });
      expect(m.spawn.tile).toEqual({ x: s.tile.x, y: s.tile.y, plane: 0 });
    });
    expect(models[0]!.tint).toEqual(LOBBY_GROUPS.find((g) => g.ids.includes('jad'))!.tint);
    // No extent: the cylinder round its footprint.
    expect(showcaseModels([jadEncounter.info], () => def(3)).models[0]!.extent).toEqual(footprintExtent(3));
    expect(footprintExtent(3).radius).toBeCloseTo(Math.hypot(192, 192), 9);
  });

  it('lists the registered bosses in group order, each in its group', () => {
    const { models } = registered();
    expect(models.map((m) => m.info.id)).toEqual(LOBBY_ORDER.filter((id) => ENCOUNTERS.some((e) => e.info.id === id)));
    for (const m of models) {
      expect(LOBBY_GROUPS.find((g) => g.ids.includes(m.info.id))?.name).toBe(m.group);
      expect(m.spawn.size, m.info.id).toBe(SIZE[m.info.lobbyNpcId]);
    }
  });

  it('never scales a model: the renderer draws every npc at its def scale and the camera does the fitting', () => {
    const src = import.meta.glob<string>(['../render/renderer.ts', './lobby.ts', './ring.ts'], { query: '?raw', import: 'default', eager: true });
    // Only a stage embed scene's own props carry a scale (ActorView.scale); ring bosses only while they spawn or despawn (main.ts).
    expect(src['../render/renderer.ts']).toContain('scaleXZ: ((def?.widthScale ?? 128) * (a.scale ?? 128)) / 128, scaleY: ((def?.heightScale ?? 128) * (a.scale ?? 128)) / 128');
    expect(src['./lobby.ts']).not.toMatch(/scaleXZ|scaleY|heightScale|scale:/);
    expect(src['./ring.ts']).not.toMatch(/scaleXZ|scaleY|heightScale/);
  });

  it('draws the Great Olm as its head loc over the pick box npc, turned with it, and measures it from the npc axis', () => {
    const olm = ENCOUNTERS.find((e) => e.info.id === 'olm')!.info;
    expect([olm.lobbyNpcId, olm.lobbyLocId]).toEqual([7554, 29881]);
    const m = registered().models.find((x) => x.info.id === 'olm')!;
    const loc = lobbyLoc(m.spawn, 29881, { sizeX: 5, sizeY: 8 });
    expect(loc).toMatchObject({ id: 29881, shape: 10, rotation: 0, orientation: m.spawn.orientation });
    expect(Math.abs(loc.tile.x + 2.5 - (m.spawn.tile.x + 2.5))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(loc.tile.y + 4 - (m.spawn.tile.y + 2.5))).toBeLessThanOrEqual(0.5);
    // Rounding to whole tiles puts the 5x8 loc half a tile north of the npc's centre.
    expect(lobbyLocOffset(m.spawn, { sizeX: 5, sizeY: 8 })).toEqual({ x: 0, z: 64 });
    expect(lobbyLocOffset(m.spawn, { sizeX: 5, sizeY: 5 })).toEqual({ x: 0, z: 0 });
  });

  it('a boss drawn as a loc fires from where it is drawn; every other boss from its centre', () => {
    const models = registered().models;
    const olm = models.find((x) => x.info.id === 'olm')!;
    // The Olm's head sits half a tile north of its npc's centre: its shots leave from there.
    expect(lobbyShotShift(olm.spawn, { sizeX: 5, sizeY: 8 })).toEqual({ x: 0, z: 64 });
    // A loc centred on its npc, and a boss with no loc, shift nothing.
    expect(lobbyShotShift(olm.spawn, { sizeX: 5, sizeY: 5 })).toBeUndefined();
    for (const m of models.filter((x) => x.info.lobbyLocId === undefined)) expect(lobbyShotShift(m.spawn, undefined), m.info.id).toBeUndefined();
    // Size 1, 3 and 5 npcs with a loc of their own size.
    for (const size of [1, 3, 5]) expect(lobbyShotShift({ ...olm.spawn, size }, { sizeX: size, sizeY: size })).toBeUndefined();
    // The renderer starts a projectile at that point when the actor has one, else at the actor's centre as before.
    const renderer = import.meta.glob<string>(['../render/renderer.ts'], { query: '?raw', import: 'default', eager: true })['../render/renderer.ts']!;
    expect(renderer).toContain('(shotPoints.get(pr.source) ?? points.get(pr.source))');
  });
});

describe('the stage encounter', () => {
  type Call = [string, ...unknown[]];
  const stage = (driver: ShowcaseDriver | undefined, locDef?: { sizeX: number; sizeY: number; anim: number }) => {
    // Group order: the Olm (Chambers of Xeric) is model 0, Jad model 1.
    const { models } = showcaseModels([jadEncounter.info, ENCOUNTERS.find((e) => e.info.id === 'olm')!.info], () => def(5));
    const calls: Call[] = [];
    const ctx = {
      placePlayer: (t: unknown) => void calls.push(['placePlayer', t]),
      spawnNpc: (s: unknown) => (calls.push(['spawnNpc', s]), {}),
      addLoc: (l: unknown) => void calls.push(['addLoc', l]),
      assets: { loc: (id: number) => (id === 29881 ? locDef : undefined) },
      playSeq: (a: unknown, s: number) => void calls.push(['playSeq', a, s]),
      locAnim: (t: unknown, s: number) => void calls.push(['locAnim', t, s]),
    };
    const inst = showcaseEncounter(models, driver).create(ctx as never);
    return { models, calls, inst, at: (now: number) => inst.onTickStart?.({ ...ctx, now } as never) };
  };

  it('spawns every model in order (npc index = model index), its lobby loc over it, and the never-drawn player', () => {
    const { models, calls } = stage(undefined, { sizeX: 5, sizeY: 8, anim: 7336 });
    expect(calls[0]).toEqual(['placePlayer', LOBBY_START]);
    expect(calls.filter((c) => c[0] === 'spawnNpc').map((c) => c[1])).toEqual(models.map((m) => m.spawn));
    const locs = calls.filter((c) => c[0] === 'addLoc');
    expect(locs).toHaveLength(1);
    expect(locs[0]![1]).toMatchObject({ id: 29881, orientation: models[0]!.spawn.orientation });
    expect(showcaseEncounter([]).assets({})).toEqual({ npcs: [], regions: [] });
  });

  it('plays the driver\'s seqs on the front npc only, on its own timeline (tick * 600 ms)', () => {
    const cues = [CUE_NONE, 2656, CUE_NONE, CUE_IDLE];
    const asked: number[] = [];
    const { calls, at } = stage({ focus: 1, cue: (t) => (asked.push(t), cues.shift() ?? CUE_NONE) });
    const before = calls.length;
    for (const n of [1, 2, 3, 4]) at(n);
    expect(asked).toEqual([600, 1200, 1800, 2400]);
    // An npc returns to its stand seq by itself: CUE_IDLE sends nothing.
    expect(calls.slice(before)).toEqual([['playSeq', { kind: 'npc', index: 1 }, 2656]]);
  });

  it('plays a lobby loc\'s seqs on the loc and re-sends its idle when one ends or the front moves on', () => {
    let focus = 0;
    const cues = [7345, CUE_IDLE, 7371, CUE_NONE];
    const { calls, at } = stage({ get focus() { return focus; }, cue: () => cues.shift() ?? CUE_NONE }, { sizeX: 5, sizeY: 8, anim: 7336 });
    const tile = (calls.find((c) => c[0] === 'addLoc')![1] as { tile: unknown }).tile;
    const before = calls.length;
    at(1), at(2), at(3);
    focus = -1;
    at(4), at(5);
    expect(calls.slice(before)).toEqual([['locAnim', tile, 7345], ['locAnim', tile, 7336], ['locAnim', tile, 7371], ['locAnim', tile, 7336]]);
  });

  it('plays nothing without a driver', () => {
    const { inst } = stage(undefined);
    expect(inst.onTickStart).toBeUndefined();
  });
});

describe('the stage scene', () => {
  it('has no map, a square big enough for the ring, and a stand per boss on its axis in its group tint, a floor over the whole square', () => {
    const { models } = registered();
    const spec = showcaseScene(models);
    expect(spec.regions).toEqual([]);
    expect([spec.baseX, spec.baseY, spec.size]).toEqual([LOBBY_BASE.x, LOBBY_BASE.y, LOBBY_SIZE]);
    expect([RING_CENTRE.x, RING_CENTRE.y]).toEqual([LOBBY_BASE.x + LOBBY_SIZE / 2, LOBBY_BASE.y + LOBBY_SIZE / 2]);
    const st = spec.lobby!;
    expect(st.side).toBe(LOBBY_SIZE * 128);
    expect(st.stands).toHaveLength(models.length);
    models.forEach((m, i) => {
      const d = st.stands[i]!;
      expect(d.x).toBe((m.spawn.tile.x - LOBBY_BASE.x) * 128 + m.spawn.size * 64);
      expect(d.z).toBe((m.spawn.tile.y - LOBBY_BASE.y) * 128 + m.spawn.size * 64);
      expect(d.radius).toBe(m.extent.radius);
      expect(d.top).toBe(m.extent.top);
      expect(d.tint).toEqual(m.tint);
    });
    expect(buildLobbyFx(st).ranges.floor[1]).toBe(6);
  });
});
