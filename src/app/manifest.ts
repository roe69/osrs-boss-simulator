// What loads when, so a cold page asks OpenRS2 only for what is drawn:
// - boot: the bosses shown on the boss select screen (selectManifest) and their stand seqs; a boss's showcase seqs
//   and its two neighbours' when it comes to the front (main.ts warmNear).
// - a boss's setup: its presets' item icons, the spell sprites the Magic tab draws and the ui sprites
//   (setupManifest); any other item's icon loads when its cell is drawn.
// - a fight: the encounter's arena, npcs, seqs and sounds, the player's kits and movement, what any fight puts on
//   the player (engine coreAssets, for the loadout's spellbook), the loadout's weapons and items, the ui sprites
//   (fightManifest).

import { SPELLBOOK_ROWS, type AssetManifest, type Assets, type Encounter, type EncounterInfo, type EncounterOptions, type Loadout, type PlayerAppearance, type Spellbook } from '../shared';
import { coreAssets, weaponAssets, type PlayerAssets } from '../engine';
import { METRONOME_SOUNDS } from '../ui/hud/metronome';

export function loadoutObjs(l: Loadout): number[] {
  return [...Object.values(l.equipment), ...l.inventory].flatMap((s) => (s ? [s.id] : []));
}

/** The loadout's weapons' seqs, shots and sounds (any worn or carried item; shots for any carried ammo). */
export function loadoutWeaponAssets(l: Loadout): PlayerAssets {
  const objs = loadoutObjs(l);
  return weaponAssets(objs, objs);
}

/** A book's on and off spell sprites: loaded with the fight so the Magic tab draws whole on its first open. */
export const spellbookSprites = (book: Spellbook): number[] => SPELLBOOK_ROWS[book].flatMap((r) => [r.sprite, r.spriteOff]);

const uniq = (xs: readonly number[]): number[] => [...new Set(xs)].filter((x) => x >= 0);

/** A boss's lobby loc and the locs drawn beside it. */
const lobbyLocIds = (i: Encounter['info']): number[] => (i.lobbyLocId === undefined ? [] : [i.lobbyLocId, ...(i.lobbyLocsBeside ?? []).map((b) => b.id)]);

/** The boss select screen alone: each boss's npc and lobby loc. */
export function selectManifest(encounters: readonly Encounter[]): AssetManifest {
  return {
    npcs: uniq(encounters.map((e) => e.info.lobbyNpcId)),
    locs: uniq(encounters.flatMap((e) => lobbyLocIds(e.info))),
  };
}

/**
 * One boss's setup screen: its presets' icons (def + inventory model), the spell sprites of the standard and its
 * presets' books, and the ui's sprites (`extraSprites`).
 */
export function setupManifest(info: EncounterInfo, extraSprites: readonly number[] = []): AssetManifest {
  const books = new Set<Spellbook>(['standard', ...info.presets.map((p) => p.spellbook ?? 'standard')]);
  return {
    icons: uniq(info.presets.flatMap(loadoutObjs)),
    sprites: uniq([...[...books].flatMap(spellbookSprites), ...extraSprites]),
  };
}

/**
 * One fight: the encounter's assets for these options, the loadout's items, weapons and spellbook sprites, the
 * add-on's sprites, and with `player` its kits, movement seqs and coreAssets.
 */
export function fightManifest(enc: Encounter, options: EncounterOptions, loadout: Loadout, extraSprites: readonly number[] = [], player?: PlayerAppearance): AssetManifest {
  const a = enc.assets(options);
  const book = loadout.spellbook ?? 'standard';
  const w = loadoutWeaponAssets(loadout);
  const c = player ? coreAssets(book) : { npcs: [], seqs: [], spotAnims: [], sounds: [] };
  const p = player ? [player.standSeq, player.walkSeq, player.runSeq] : [];
  return {
    ...a,
    npcs: uniq([...(a.npcs ?? []), ...c.npcs]),
    seqs: uniq([...(a.seqs ?? []), ...w.seqs, ...c.seqs, ...p]),
    spotAnims: uniq([...(a.spotAnims ?? []), ...w.spotAnims, ...c.spotAnims]),
    // The Metronome's two synths ride with every fight so a plugin switched on mid-fight finds them ready.
    sounds: uniq([...(a.sounds ?? []), ...w.sounds, ...c.sounds, ...(player ? METRONOME_SOUNDS : [])]),
    objs: uniq([...(a.objs ?? []), ...loadoutObjs(loadout)]),
    ...(player ? { kits: uniq([...(a.kits ?? []), ...player.kits]) } : {}),
    sprites: uniq([...(a.sprites ?? []), ...spellbookSprites(book), ...extraSprites]),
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
