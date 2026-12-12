// Boot downloads the bosses shown on the boss select screen before it appears (selectManifest); the player's kits,
// every item, the standard book's spell sprites and the engine's player assets (every weapon's seqs, shots and
// sounds; engine playerAssets()) follow in the background (bootManifest) and are awaited by setup and fight start.
// Each encounter's own arena, npcs, seqs and sounds, and the loadout's spellbook sprites, load when its fight
// starts (fightManifest), so four arenas never download up front.

import { SPELLBOOK_ROWS, type AssetManifest, type Assets, type Encounter, type EncounterOptions, type Loadout, type PlayerAppearance, type Spellbook } from '../shared';
import { weaponAssets, type PlayerAssets } from '../engine';

export function loadoutObjs(l: Loadout): number[] {
  return [...Object.values(l.equipment), ...l.inventory].flatMap((s) => (s ? [s.id] : []));
}

/** The loadout's weapons' seqs, shots and sounds (any worn or carried item, with its worn ammo). */
export function loadoutWeaponAssets(l: Loadout): PlayerAssets {
  const ammo = [l.equipment.ammo, l.equipment.quiver].flatMap((s) => (s ? [s.id] : []));
  return weaponAssets(loadoutObjs(l), ammo);
}

/** A book's on and off spell sprites: loaded with the fight so the Magic tab draws whole on its first open. */
export const spellbookSprites = (book: Spellbook): number[] => SPELLBOOK_ROWS[book].flatMap((r) => [r.sprite, r.spriteOff]);

const uniq = (xs: readonly number[]): number[] => [...new Set(xs)].filter((x) => x >= 0);

export interface BootInputs {
  readonly encounters: readonly Encounter[];
  readonly player: PlayerAppearance;
  /** The engine's playerAssets(): every seq, spotanim and sound it can put on the player. */
  readonly playerAssets: PlayerAssets;
  readonly itemIds: readonly number[];
}

/** A boss's lobby loc and the locs drawn beside it. */
const lobbyLocIds = (i: Encounter['info']): number[] => (i.lobbyLocId === undefined ? [] : [i.lobbyLocId, ...(i.lobbyLocsBeside ?? []).map((b) => b.id)]);

/** The boss select screen alone: each boss's npc and lobby loc. */
export function selectManifest(encounters: readonly Encounter[]): AssetManifest {
  return {
    npcs: uniq(encounters.map((e) => e.info.lobbyNpcId)),
    locs: uniq(encounters.flatMap((e) => lobbyLocIds(e.info))),
  };
}

export function bootManifest(b: BootInputs): AssetManifest {
  const p = b.player;
  const presets = b.encounters.flatMap((e) => e.info.presets.map(loadoutWeaponAssets));
  const pa: PlayerAssets = {
    npcs: b.playerAssets.npcs,
    seqs: [...b.playerAssets.seqs, ...presets.flatMap((x) => x.seqs)],
    spotAnims: [...b.playerAssets.spotAnims, ...presets.flatMap((x) => x.spotAnims)],
    sounds: [...b.playerAssets.sounds, ...presets.flatMap((x) => x.sounds)],
  };
  return {
    npcs: uniq([...b.encounters.map((e) => e.info.lobbyNpcId), ...pa.npcs]),
    locs: uniq(b.encounters.flatMap((e) => lobbyLocIds(e.info))),
    seqs: uniq([p.standSeq, p.walkSeq, p.runSeq, ...pa.seqs]),
    spotAnims: uniq([...pa.spotAnims]),
    regions: [],
    kits: p.kits.filter((k) => k >= 0),
    objs: uniq([...b.itemIds, ...b.encounters.flatMap((e) => e.info.presets.flatMap(loadoutObjs))]),
    sounds: uniq([...pa.sounds]),
    sprites: uniq(spellbookSprites('standard')),
  };
}

/**
 * Every sound a loaded manifest can play: its own sounds plus the frame sounds of its seqs and of the npcs',
 * spotanims' and locs' def seqs (the set Assets.require loads). Synthesized before the fight starts.
 */
export function manifestSounds(m: AssetManifest, a: Pick<Assets, 'seq' | 'npc' | 'spotAnim' | 'loc'>): number[] {
  const seqs = new Set<number>(m.seqs ?? []);
  for (const id of m.npcs ?? []) {
    const n = a.npc(id);
    if (n) [n.standSeq, n.walkSeq, n.walkBackSeq, n.walkLeftSeq, n.walkRightSeq, n.runSeq, n.idleRotateLeftSeq, n.idleRotateRightSeq].forEach((s) => seqs.add(s));
  }
  for (const id of m.spotAnims ?? []) seqs.add(a.spotAnim(id)?.seq ?? -1);
  for (const id of m.locs ?? []) seqs.add(a.loc(id)?.anim ?? -1);
  const out = new Set<number>(m.sounds ?? []);
  for (const s of seqs) for (const x of (s >= 0 ? a.seq(s)?.sounds : undefined) ?? []) out.add(x.soundId);
  return uniq([...out]);
}

/** One fight: the encounter's assets for these options, the loadout's items and spellbook sprites, the add-on's sprites. */
export function fightManifest(enc: Encounter, options: EncounterOptions, loadout: Loadout, extraSprites: readonly number[] = []): AssetManifest {
  const a = enc.assets(options);
  const w = loadoutWeaponAssets(loadout);
  return {
    ...a,
    seqs: uniq([...(a.seqs ?? []), ...w.seqs]),
    spotAnims: uniq([...(a.spotAnims ?? []), ...w.spotAnims]),
    sounds: uniq([...(a.sounds ?? []), ...w.sounds]),
    objs: uniq([...(a.objs ?? []), ...loadoutObjs(loadout)]),
    sprites: uniq([...(a.sprites ?? []), ...spellbookSprites(loadout.spellbook ?? 'standard'), ...extraSprites]),
  };
}
