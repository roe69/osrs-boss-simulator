// Every seq, spotanim and synth the engine can put on the player, and the npcs it spawns for the player (thralls):
// fight manifest input for the app.

import { SEQ_DEATH, SEQ_EAT, SOUND_BLOCKED, SOUND_DRINK, SOUND_EAT, SOUNDS_HIT } from './engine';
import { allWeaponData, shotFor, weaponExtra, type Shot } from './items/table';
import { PRAYER_SOUND, SOUND_PRAYER_OFF, SOUND_PRAYER_OUT } from './prayer';
import { HOME_TELE_SEQS, HOME_TELE_SPOTS } from './hometele';
import { COMBAT_SPELLS, SPLASH, type Spellbook } from '../shared';
import { THRALL_CAST_SEQ, THRALLS } from './thrall';

export interface PlayerAssets {
  readonly npcs: readonly number[];
  readonly seqs: readonly number[];
  readonly spotAnims: readonly number[];
  readonly sounds: readonly number[];
}

const uniq = (xs: readonly number[]): number[] => [...new Set(xs)].filter((x) => x >= 0);
const shotGfx = (s: Shot | undefined | null): number[] => (s ? [s.projectile, s.launch?.id ?? -1, s.impact?.id ?? -1] : []);

/**
 * Seqs, spotanims and sounds of these items' weapon extras (attack per style, block, movement, spec, shots with
 * the given ammo): what a loadout needs beyond playerAssets(), loaded with the fight that wears it.
 */
export function weaponAssets(itemIds: readonly number[], ammoIds: readonly number[] = []): PlayerAssets {
  const seqs: number[] = [];
  const spotAnims: number[] = [];
  const sounds: number[] = [];
  for (const id of itemIds) {
    const x = weaponExtra(id);
    const s = x.spec;
    seqs.push(x.attackSeq, ...(x.styleSeqs ?? []), x.altSeq ?? -1, x.blockSeq, ...Object.values(x.bas), s?.anim?.seq ?? -1);
    spotAnims.push(...shotGfx(x.shot), ...shotGfx(s?.shot), s?.gfx?.id ?? -1, s?.targetGfx?.id ?? -1);
    for (const a of [undefined, ...ammoIds]) spotAnims.push(...shotGfx(shotFor(x, a)));
    sounds.push(x.attackSound.id, ...(s?.sounds ?? []).map((d) => d.id), x.impactSound ?? -1);
  }
  return { npcs: [], seqs: uniq(seqs), spotAnims: uniq(spotAnims), sounds: uniq(sounds) };
}

/**
 * What any fight can put on the player whatever it wears: eat / death / shield blocks / home teleport, bolt
 * effects, hit and prayer sounds, unarmed, and the combat spells and thralls of its spellbook (fixed for a fight).
 * The loadout's weapons are weaponAssets().
 */
export function coreAssets(book: Spellbook = 'standard'): PlayerAssets {
  const { boltSpots, shieldBlocks } = allWeaponData();
  const x = weaponExtra(undefined);
  const seqs = [SEQ_EAT, SEQ_DEATH, ...shieldBlocks, ...HOME_TELE_SEQS, x.attackSeq, x.blockSeq, ...Object.values(x.bas)];
  const spotAnims = [...boltSpots, ...HOME_TELE_SPOTS, SPLASH.spot];
  const sounds = [SOUND_EAT, SOUND_DRINK, SOUND_BLOCKED, ...SOUNDS_HIT, SOUND_PRAYER_OFF, SOUND_PRAYER_OUT, ...Object.values(PRAYER_SOUND), SPLASH.sound, x.attackSound.id];
  for (const c of COMBAT_SPELLS.values()) {
    if (c.book !== book) continue;
    seqs.push(c.seq);
    spotAnims.push(c.castGfx?.id ?? -1, c.projectile?.id ?? -1, c.impact.id);
    sounds.push(c.castSound, c.impactSound ?? -1);
  }
  const npcs: number[] = [];
  if (book === 'arceuus') {
    seqs.push(THRALL_CAST_SEQ);
    for (const t of THRALLS.values()) {
      npcs.push(t.npcId);
      seqs.push(t.spawnSeq, t.attackSeq);
      spotAnims.push(t.castGfx, t.spawnGfx, t.projectile?.id ?? -1);
    }
  }
  return { npcs: uniq(npcs), seqs: uniq(seqs), spotAnims: uniq(spotAnims), sounds: uniq(sounds) };
}

/** Every weapon and every spellbook: the superset coreAssets() + weaponAssets() draw from (tests check coverage). */
export function playerAssets(): PlayerAssets {
  const { extras, shots, boltSpots, shieldBlocks } = allWeaponData();
  const seqs = [SEQ_EAT, SEQ_DEATH, ...shieldBlocks, ...HOME_TELE_SEQS];
  const spotAnims = [...boltSpots, ...shots.flatMap(shotGfx), ...HOME_TELE_SPOTS];
  const sounds = [SOUND_EAT, SOUND_DRINK, SOUND_BLOCKED, ...SOUNDS_HIT, SOUND_PRAYER_OFF, SOUND_PRAYER_OUT, ...Object.values(PRAYER_SOUND)];
  for (const x of extras) {
    const s = x.spec;
    seqs.push(x.attackSeq, x.blockSeq, ...Object.values(x.bas), s?.anim?.seq ?? -1);
    spotAnims.push(...shotGfx(x.shot), ...shotGfx(s?.shot), s?.gfx?.id ?? -1, s?.targetGfx?.id ?? -1);
    sounds.push(x.attackSound.id, ...(s?.sounds ?? []).map((d) => d.id), x.impactSound ?? -1);
  }
  // Every combat spell: cast seq and gfx, projectile, impact, splash and their sounds.
  spotAnims.push(SPLASH.spot);
  sounds.push(SPLASH.sound);
  for (const c of COMBAT_SPELLS.values()) {
    seqs.push(c.seq);
    spotAnims.push(c.castGfx?.id ?? -1, c.projectile?.id ?? -1, c.impact.id);
    sounds.push(c.castSound, c.impactSound ?? -1);
  }
  const npcs: number[] = [];
  seqs.push(THRALL_CAST_SEQ);
  for (const t of THRALLS.values()) {
    npcs.push(t.npcId);
    seqs.push(t.spawnSeq, t.attackSeq);
    spotAnims.push(t.castGfx, t.spawnGfx, t.projectile?.id ?? -1);
  }
  return { npcs: uniq(npcs), seqs: uniq(seqs), spotAnims: uniq(spotAnims), sounds: uniq(sounds) };
}
