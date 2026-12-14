// The boss select screen's 3D stage (docs/ux.md 2): every boss on one ring, facing outward, standing on black
// glass in low fog tinted by the front boss's group (the renderer's fx stage, LobbyStage). A boss is its npc def
// as in the fight (size, and the renderer's def scale): the stage never scales a model; ring.ts fits the camera
// to each boss's posed bounding cylinder instead.

import {
  INVENTORY_SIZE, REGION_SIZE, TICK_MS, TILE_UNITS, regionIdOf,
  type DynamicLoc, type Encounter, type EncounterInfo, type Loadout, type LocDef, type NpcCombat,
  type NpcDef, type NpcSpawn, type Tile,
} from '../shared';
import type { LobbyStand, SimSceneSpec } from '../render';
import { CUE_IDLE } from './showcaseSeq';
import { ringLayout, ringPitch, type RingLayout } from './ring';

/** SW tile of the stage's square: off the game map, so no cache region exists there. */
export const LOBBY_BASE = { x: 6400, y: 6400 } as const;
/** Side of that square in tiles: four map squares each way, room for the ring (~70 bosses: radius ~80 tiles). */
export const LOBBY_SIZE = 4 * REGION_SIZE;
/** Region ids of that square. */
const SQUARES = [0, 1, 2, 3];
export const LOBBY_REGIONS: readonly number[] = SQUARES.flatMap((i) => SQUARES.map((j) => regionIdOf(LOBBY_BASE.x + i * REGION_SIZE, LOBBY_BASE.y + j * REGION_SIZE)));
/** The ring's centre, world tiles. */
export const RING_CENTRE = { x: LOBBY_BASE.x + LOBBY_SIZE / 2, y: LOBBY_BASE.y + LOBBY_SIZE / 2 } as const;

/** An rgb colour, 0..1. */
export type Rgb = readonly [number, number, number];

/** A group of the boss select index and ring: its name, its bosses in order, and the stage's tint for them (muted). */
export interface LobbyGroup {
  readonly name: string;
  readonly ids: readonly string[];
  readonly tint: Rgb;
}
/**
 * The groups, in order: the single source of grouping. An encounter in no group goes in MORE, last. A raid's
 * bosses are in the order its rooms come (Chambers of Xeric: the usual scouted order, the Olm last; the Fractured
 * Archive: guardian, then Bork or Ezekiel, Dreadnoth or Moia, Xarth or the Dagon'hai, Ocellus, from the
 * recordings); every other group runs from the lowest combat level (lobby npc def) up.
 */
export const LOBBY_GROUPS: readonly LobbyGroup[] = [
  {
    name: 'Chambers of Xeric',
    ids: ['tekton', 'vasa', 'vanguards', 'muttadiles', 'vespula', 'skeletal-mystics', 'lizardman-shamans', 'stone-guardians', 'olm'],
    tint: [0.36, 0.56, 0.36],
  },
  { name: 'Theatre of Blood', ids: ['maiden', 'bloat', 'nylocas', 'sotetseg', 'xarpus', 'verzik'], tint: [0.66, 0.24, 0.22] },
  { name: 'Tombs of Amascut', ids: ['akkha', 'baba', 'kephri', 'zebak', 'wardens'], tint: [0.72, 0.58, 0.32] },
  {
    name: 'The Fractured Archive', ids: ['archive-guardian', 'bork', 'ezekiel', 'dreadnoth', 'moia', 'xarth', 'dagonhai', 'ocellus'],
    tint: [0.42, 0.44, 0.72],
  },
  { name: 'God Wars Dungeon', ids: ['kree-arra', 'zilyana', 'graardor', 'kril', 'nex'], tint: [0.5, 0.52, 0.6] },
  { name: 'Desert Treasure II', ids: ['duke', 'vardorvis', 'whisperer', 'leviathan'], tint: [0.56, 0.36, 0.66] },
  { name: 'Inferno and Fight Caves', ids: ['jad', 'zuk'], tint: [0.8, 0.42, 0.2] },
  { name: 'Fortis Colosseum', ids: ['colosseum', 'sol'], tint: [0.74, 0.52, 0.3] },
  {
    name: 'Slayer bosses',
    ids: [
      'shellbane-gryphon', 'grotesque-guardians', 'demonic-gorillas', 'kraken', 'smoke-devil', 'cerberus', 'abyssal-sire',
      'tormented-demons', 'araxxor',
    ],
    tint: [0.3, 0.58, 0.56],
  },
  { name: 'Kourend and Kebos', ids: ['hespori', 'sarachnis', 'skotizo', 'hydra', 'yama'], tint: [0.46, 0.5, 0.32] },
  { name: 'Varlamore', ids: ['gemstone-crab', 'amoxliatl', 'moons', 'doom', 'hueycoatl'], tint: [0.7, 0.46, 0.4] },
  {
    name: 'World bosses',
    ids: [
      'giant-mole', 'deranged-archaeologist', 'dagannoth-kings', 'kalphite-queen', 'royal-titans', 'zulrah', 'maggot-king',
      'corporeal-beast', 'nightmare', 'phosani',
    ],
    tint: [0.6, 0.55, 0.46],
  },
  {
    name: 'Wilderness bosses',
    ids: [
      'chaos-fanatic', 'crazy-archaeologist', 'scorpia', 'kbd', 'chaos-elemental', 'revenant-maledictus', 'vetion', 'venenatis',
      'callisto',
    ],
    tint: [0.58, 0.32, 0.3],
  },
  { name: 'Quest bosses', ids: ['mage-arena-ii', 'wyrd', 'mad-angel', 'vorkath', 'phantom-muspah', 'drakan'], tint: [0.62, 0.48, 0.6] },
  { name: 'Minigames', ids: ['barrows', 'mimic', 'zalcano', 'crystalline-hunllef', 'hunllef'], tint: [0.36, 0.48, 0.62] },
  { name: 'Free-to-play bosses', ids: ['brutus', 'obor', 'bryophyta', 'scurrius'], tint: [0.5, 0.6, 0.4] },
  { name: 'Practice', ids: ['sandbox'], tint: [0.52, 0.5, 0.48] },
];
/** Name and tint of the group holding encounters in no group. */
export const MORE = 'More bosses';
export const MORE_TINT: Rgb = [0.68, 0.58, 0.44];
/** Every grouped encounter, in order. */
export const LOBBY_ORDER: readonly string[] = LOBBY_GROUPS.flatMap((g) => g.ids);

export const LOBBY_LOADOUT: Loadout = {
  name: 'Lobby',
  equipment: {},
  inventory: new Array(INVENTORY_SIZE).fill(null),
  stats: { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 },
  unlocks: { deadeyeMysticVigour: false },
};

/** Stage bosses never fight; the engine still wants numbers. */
const IDLE_COMBAT: NpcCombat = {
  hitpoints: 1, attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1,
  defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 4,
};

/**
 * A posed boss's bounding cylinder about its vertical axis through the footprint centre (render standingExtent):
 * radius to the farthest drawn vertex and top above the feet, units.
 */
export interface LobbyExtent {
  readonly radius: number;
  readonly top: number;
}

/** The cylinder round a footprint `size` tiles wide and as tall: the fallback when the model is not measured. */
export const footprintExtent = (size: number): LobbyExtent => ({ radius: size * 64 * Math.SQRT2, top: size * TILE_UNITS });

/** A screen rectangle, CSS px. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** One selectable boss: its encounter, group and tint, the npc stood on its ring slot, its posed extent and pitch. */
export interface ShowcaseModel {
  readonly info: EncounterInfo;
  readonly group: string;
  readonly tint: Rgb;
  readonly spawn: NpcSpawn;
  /** Posed on its stand seq (the camera fit also covers the showcase seqs once they are loaded). */
  readonly extent: LobbyExtent;
  /** Camera pitch on it, JAU14 (ringPitch). */
  readonly pitch: number;
}

/**
 * The groups for these encounters: LOBBY_GROUPS order, empty groups dropped, ungrouped ones in MORE. With `order`
 * (stage embed): only those ids, in that order, each run of one group's ids a group.
 */
export function selectGroups<T extends { readonly id: string }>(infos: readonly T[], order?: readonly string[]): { name: string; tint: Rgb; items: T[] }[] {
  const byId = new Map(infos.map((i) => [i.id, i]));
  if (order) {
    const runs: { name: string; tint: Rgb; items: T[] }[] = [];
    for (const id of order) {
      const item = byId.get(id);
      if (!item) continue;
      const g = LOBBY_GROUPS.find((x) => x.ids.includes(id));
      const name = g?.name ?? MORE, last = runs.at(-1);
      if (last?.name === name) last.items.push(item);
      else runs.push({ name, tint: g?.tint ?? MORE_TINT, items: [item] });
    }
    return runs;
  }
  const out = LOBBY_GROUPS.map((g) => ({ name: g.name, tint: g.tint, items: g.ids.flatMap((id) => byId.get(id) ?? []) })).filter((g) => g.items.length);
  const extra = infos.filter((i) => !LOBBY_ORDER.includes(i.id));
  if (extra.length) out.push({ name: MORE, tint: MORE_TINT, items: extra });
  return out;
}

/** The stage's models and the ring they stand on. */
export interface Showcase {
  readonly models: readonly ShowcaseModel[];
  readonly ring: RingLayout;
}

/**
 * One model per encounter in group order, on the ring round RING_CENTRE (ringLayout, spaced by each one's
 * cylinder): its lobbyNpcId at the def's size and stand seq, facing outward. `extent` is the posed model and any
 * lobby loc over it (render standingExtent, given the npc's spawn at the origin); left out, the footprint's
 * cylinder. Missing defs fall back to size 1. `order`: only those ids, in that order (selectGroups).
 */
export function showcaseModels(
  infos: readonly EncounterInfo[], npc: (id: number) => NpcDef | undefined,
  extent?: (info: EncounterInfo, spawn: NpcSpawn) => LobbyExtent | undefined, order?: readonly string[],
): Showcase {
  const base = selectGroups(infos, order).flatMap((g) => g.items.map((info) => {
    const def = npc(info.lobbyNpcId);
    const size = Math.max(1, info.lobbyStand?.size ?? def?.size ?? 1);
    const spawn: NpcSpawn = {
      npcId: info.lobbyNpcId, name: def?.name ?? info.name, combatLevel: def?.combatLevel ?? 0,
      tile: { x: RING_CENTRE.x, y: RING_CENTRE.y, plane: 0 }, size,
      standSeq: info.lobbyStand?.standSeq ?? def?.standSeq ?? -1, walkSeq: def?.walkSeq ?? -1, orientation: 0, combat: IDLE_COMBAT, boss: false,
    };
    const e = extent?.(info, spawn) ?? footprintExtent(size);
    return { info, group: g.name, tint: g.tint, spawn, extent: e };
  }));
  const ring = ringLayout(base.map((m) => ({ id: m.info.id, group: m.group, size: m.spawn.size, radius: m.extent.radius })), RING_CENTRE.x, RING_CENTRE.y);
  const models = base.map((m, i) => {
    const s = ring.slots[i]!;
    const spawn: NpcSpawn = { ...m.spawn, tile: { x: s.tile.x, y: s.tile.y, plane: 0 }, orientation: s.orientation };
    return { ...m, spawn, pitch: ringPitch(m.extent, m.info.showcase?.pitch) };
  });
  return { models, ring };
}

const local = (world: number, base: number): number => (world - base) * TILE_UNITS;

/** One boss on the stage: its axis, cylinder and group tint. */
export function standOf(m: ShowcaseModel): LobbyStand {
  const s = m.spawn;
  return {
    x: local(s.tile.x, LOBBY_BASE.x) + (s.size * TILE_UNITS) / 2,
    z: local(s.tile.y, LOBBY_BASE.y) + (s.size * TILE_UNITS) / 2,
    radius: m.extent.radius,
    top: m.extent.top,
    tint: m.tint,
  };
}

/** The ring scene: no map (the renderer's flat empty grid), every boss's stand, the floor over the whole square. */
export function showcaseScene(models: readonly ShowcaseModel[]): SimSceneSpec {
  return {
    regions: [], planes: [0], baseX: LOBBY_BASE.x, baseY: LOBBY_BASE.y, terrainPaint: null, size: LOBBY_SIZE,
    lobby: { stands: models.map(standOf), side: LOBBY_SIZE * TILE_UNITS },
  };
}

/**
 * A lobby loc (EncounterInfo.lobbyLocId) over its npc: shape 10, rotation 0, turned to the npc's orientation
 * about its own centre, its footprint centred on the npc's (to whole tiles).
 */
export function lobbyLoc(spawn: NpcSpawn, id: number, def: Pick<LocDef, 'sizeX' | 'sizeY'>): DynamicLoc {
  const cx = spawn.tile.x + spawn.size / 2, cy = spawn.tile.y + spawn.size / 2;
  return {
    id, tile: { x: Math.round(cx - def.sizeX / 2), y: Math.round(cy - def.sizeY / 2), plane: spawn.tile.plane }, shape: 10, rotation: 0,
    orientation: spawn.orientation,
  };
}

/**
 * The locs beside a lobby loc (EncounterInfo.lobbyLocsBeside): `dx`, `dy` tiles from its SW tile, turned with it about
 * its centre (`pivot`). `def` is a loc def by id; a part with no def is left out.
 */
export function lobbyBesideLocs(spawn: NpcSpawn, info: EncounterInfo, def: (id: number) => Pick<LocDef, 'sizeX' | 'sizeY'> | undefined): DynamicLoc[] {
  const head = info.lobbyLocId === undefined ? undefined : def(info.lobbyLocId);
  if (info.lobbyLocId === undefined || !head) return [];
  const base = lobbyLoc(spawn, info.lobbyLocId, head);
  const pivot = { x: base.tile.x + head.sizeX / 2, y: base.tile.y + head.sizeY / 2 };
  return (info.lobbyLocsBeside ?? []).flatMap((b) => (def(b.id) ? [{ ...base, id: b.id, tile: { ...base.tile, x: base.tile.x + b.dx, y: base.tile.y + b.dy }, pivot }] : []));
}

/**
 * Where each beside loc's centre sits from the npc's (units, x east, z north) facing south, with its loc id: what
 * standingExtent joins to the lobby loc.
 */
export function lobbyBesideOffsets(spawn: NpcSpawn, info: EncounterInfo, def: (id: number) => Pick<LocDef, 'sizeX' | 'sizeY'> | undefined): { id: number; x: number; z: number }[] {
  return lobbyBesideLocs(spawn, info, def).map((l) => {
    const d = def(l.id)!;
    return {
      id: l.id,
      x: (l.tile.x + d.sizeX / 2 - (spawn.tile.x + spawn.size / 2)) * TILE_UNITS,
      z: (l.tile.y + d.sizeY / 2 - (spawn.tile.y + spawn.size / 2)) * TILE_UNITS,
    };
  });
}

/**
 * Where a boss drawn as a lobby loc fires from, off its npc's centre (ActorView.shotShift): the loc's centre, as the
 * model is drawn. Undefined for a loc centred on the npc (and for every boss with no loc).
 */
export function lobbyShotShift(spawn: NpcSpawn, def: Pick<LocDef, 'sizeX' | 'sizeY'> | undefined): { x: number; z: number } | undefined {
  if (!def) return undefined;
  const o = lobbyLocOffset(spawn, def);
  return o.x === 0 && o.z === 0 ? undefined : o;
}

/** How far the lobby loc's centre sits from its npc's (units, x east, z north) facing south: rounding to whole tiles. */
export function lobbyLocOffset(spawn: NpcSpawn, def: Pick<LocDef, 'sizeX' | 'sizeY'>): { x: number; z: number } {
  const l = lobbyLoc(spawn, 0, def);
  return {
    x: (l.tile.x + def.sizeX / 2 - (spawn.tile.x + spawn.size / 2)) * TILE_UNITS,
    z: (l.tile.y + def.sizeY / 2 - (spawn.tile.y + spawn.size / 2)) * TILE_UNITS,
  };
}

/** Where the engine's player stands: the ring's centre, never drawn. */
export const LOBBY_START: Tile = { x: RING_CENTRE.x, y: RING_CENTRE.y, plane: 0 };

/**
 * What the front boss plays (showcaseSeq.ts): `focus` is the model index it is on (-1 = none), `cue` is asked
 * once a tick with the run's time (ms): a seq id, CUE_IDLE or CUE_NONE.
 */
export interface ShowcaseDriver {
  readonly focus: number;
  cue(nowMs: number): number;
}

/**
 * An encounter with no controllers: every model idles on its slot, npc index = model index. With a driver the
 * front model plays the driver's seqs, on its lobby loc when it has one (whose idle, its def's anim, is re-sent
 * when a seq ends or the front moves on: a loc seq that ends leaves the loc unposed).
 */
export function showcaseEncounter(models: readonly ShowcaseModel[], driver?: ShowcaseDriver): Encounter {
  return {
    info: { id: 'lobby', name: 'Boss select', subtitle: '', wikiUrl: '', tags: [], lobbyNpcId: -1, options: [], presets: [], practice: [] },
    regions: () => [...LOBBY_REGIONS],
    assets: () => ({ npcs: models.map((m) => m.spawn.npcId), regions: [] }),
    create(ctx) {
      ctx.placePlayer(LOBBY_START);
      const locs: ({ loc: DynamicLoc; idle: number } | null)[] = models.map((m) => {
        ctx.spawnNpc(m.spawn);
        const id = m.info.lobbyLocId;
        const def = id === undefined ? undefined : ctx.assets.loc(id);
        if (id === undefined || !def) return null;
        // The loc plays its def's anim (the renderer loops a runtime loc's def anim when no locAnim is set).
        const loc = lobbyLoc(m.spawn, id, def);
        ctx.addLoc(loc);
        for (const b of lobbyBesideLocs(m.spawn, m.info, (i) => ctx.assets.loc(i))) ctx.addLoc(b);
        return { loc, idle: def.anim };
      });
      if (!driver) return { controller: () => undefined, status: () => 'running' };
      // The loc whose seq is playing, so it gets its idle back.
      let busy = -1;
      return {
        onTickStart(c) {
          const f = driver.focus;
          const s = driver.cue(c.now * TICK_MS);
          if (busy >= 0 && (busy !== f || s === CUE_IDLE)) {
            const l = locs[busy];
            if (l && l.idle >= 0) c.locAnim(l.loc.tile, l.idle);
            busy = -1;
          }
          if (f < 0 || s < 0) return;
          const l = locs[f];
          if (l) {
            c.locAnim(l.loc.tile, s);
            busy = f;
          } else c.playSeq({ kind: 'npc', index: f }, s);
        },
        controller: () => undefined,
        status: () => 'running',
      };
    },
  };
}
