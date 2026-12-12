import { describe, expect, it } from 'vitest';
import { COMBAT_SPELLS, SPELLBOOK_ROWS, SPELLBOOKS, type PlayerAppearance } from '../shared';
import { ENCOUNTERS } from '../content';
import { exampleEncounter } from '../content/_example';
import { coreAssets, playerAssets } from '../engine';
import { shotFor, weaponExtra } from '../engine/items/table';
import { THRALLS } from '../engine/thrall';
import { fightManifest, loadoutObjs, manifestSounds, selectManifest, setupManifest, spellbookSprites } from './manifest';

const me: PlayerAppearance = { female: false, kits: [1, -1, 2], worn: {}, colors: [], standSeq: 808, walkSeq: 819, runSeq: 824 };

describe('selectManifest', () => {
  it('loads only the lobby npc and lobby locs of every encounter: no player, items, weapons or sounds', () => {
    const m = selectManifest(ENCOUNTERS);
    for (const e of ENCOUNTERS) expect(m.npcs).toContain(e.info.lobbyNpcId);
    // Lobby locs (the Great Olm's head and claws) load with their models and anim at boot.
    expect(m.locs).toEqual(ENCOUNTERS.flatMap((e) => (e.info.lobbyLocId === undefined ? [] : [e.info.lobbyLocId, ...(e.info.lobbyLocsBeside ?? []).map((b) => b.id)])));
    expect(m.locs).toContain(29881);
    expect(Object.keys(m).sort()).toEqual(['locs', 'npcs']);
  });
});

describe('setupManifest', () => {
  it('loads one boss its preset icons (no worn models) and the spell sprites of the standard and its presets books', () => {
    for (const e of ENCOUNTERS) {
      const m = setupManifest(e.info);
      expect(m.objs).toBeUndefined();
      for (const p of e.info.presets) {
        expect(m.icons).toEqual(expect.arrayContaining(loadoutObjs(p)));
        expect(m.sprites).toEqual(expect.arrayContaining(spellbookSprites(p.spellbook ?? 'standard')));
      }
      expect(m.sprites).toEqual(expect.arrayContaining(spellbookSprites('standard')));
      expect(m.seqs ?? []).toEqual([]);
      expect(m.sounds ?? []).toEqual([]);
    }
  });
});

describe('coreAssets', () => {
  it('holds the player sounds every fight plays, the unarmed attack and only its own book spells and thralls', () => {
    const all = playerAssets();
    for (const book of SPELLBOOKS) {
      const c = coreAssets(book);
      for (const x of [...c.seqs, ...c.spotAnims]) expect([...all.seqs, ...all.spotAnims]).toContain(x);
      for (const x of c.sounds) expect(all.sounds).toContain(x);
      expect(c.seqs).toContain(weaponExtra(undefined).attackSeq);
      for (const s of COMBAT_SPELLS.values()) if (s.book === book) expect(c.seqs).toContain(s.seq);
      for (const t of THRALLS.values()) expect(c.npcs.includes(t.npcId)).toBe(book === 'arceuus');
    }
    expect(coreAssets('standard').seqs.length).toBeLessThan(all.seqs.length / 2);
  });
});

describe('spellbook sprites', () => {
  // The Magic tab draws from loaded sprites only: a book missing from the awaited manifests drew text stubs.
  it('a fight loads every sprite of its loadout book', () => {
    for (const e of ENCOUNTERS) {
      for (const p of e.info.presets) {
        const m = fightManifest(e, {}, p);
        for (const r of SPELLBOOK_ROWS[p.spellbook ?? 'standard']) expect(m.sprites).toEqual(expect.arrayContaining([r.sprite, r.spriteOff]));
      }
    }
    for (const book of SPELLBOOKS) {
      const m = fightManifest(ENCOUNTERS[0]!, {}, { ...ENCOUNTERS[0]!.info.presets[0]!, spellbook: book });
      expect(m.sprites).toEqual(expect.arrayContaining(spellbookSprites(book)));
      expect(spellbookSprites(book).length).toBe(SPELLBOOK_ROWS[book].length * 2);
    }
  });
});

describe('fightManifest with the player', () => {
  it('loads the player kits, movement and core assets and every preset weapon: attack seq, attack sound and shot gfx', () => {
    for (const e of ENCOUNTERS) {
      for (const p of e.info.presets) {
        const m = fightManifest(e, {}, p, [], me);
        const c = coreAssets(p.spellbook ?? 'standard');
        expect(m.kits).toEqual([1, 2]);
        expect(m.seqs).toEqual(expect.arrayContaining([808, 819, 824, ...c.seqs]));
        expect(m.sounds).toEqual(expect.arrayContaining([...c.sounds]));
        expect(new Set(m.sounds).size).toBe(m.sounds!.length);
        const x = weaponExtra(p.equipment.weapon?.id);
        expect(m.seqs).toContain(x.attackSeq);
        expect(m.sounds).toContain(x.attackSound.id);
        const shot = shotFor(x, p.equipment.ammo?.id);
        if (shot) expect(m.spotAnims).toContain(shot.projectile);
        if (shot?.launch) expect(m.spotAnims).toContain(shot.launch.id);
        if (shot?.impact) expect(m.spotAnims).toContain(shot.impact.id);
      }
    }
  });
});

describe('fightManifest', () => {
  // Encounters may share an arena (the example reuses Jad's Fight Caves): each fight lists its map squares once,
  // and the same squares make the same list, so main's arena cache (keyed by that list) builds a shared arena once.
  it('loads each encounter its arena once, its sounds and the loadout items, even when arenas are shared', () => {
    for (const e of [...ENCOUNTERS, exampleEncounter]) {
      const l = e.info.presets[0]!;
      const m = fightManifest(e, {}, l);
      expect(m.regions).toEqual(e.assets({}).regions);
      expect(m.regions).toEqual(e.regions({}));
      expect(new Set(m.regions).size).toBe(m.regions!.length);
      for (const id of e.assets({}).sounds ?? []) expect(m.sounds).toContain(id);
      expect(m.objs).toContain(l.equipment.weapon!.id);
    }
  });
});

describe('manifestSounds', () => {
  it('lists the manifest sounds plus the frame sounds of its seqs and of npc, spotanim and loc def seqs, once each', () => {
    const seq = (...ids: number[]) => ({ sounds: ids.map((soundId) => ({ soundId })) });
    const seqs: Record<number, unknown> = { 1: seq(10, 11), 2: seq(20), 3: seq(30), 4: seq(40), 5: seq(10), 9: seq(90) };
    const a = {
      seq: (id: number) => seqs[id],
      npc: (id: number) => (id === 100 ? { standSeq: 2, walkSeq: -1 } : undefined),
      spotAnim: (id: number) => (id === 200 ? { seq: 3 } : undefined),
      loc: (id: number) => (id === 300 ? { anim: 4 } : undefined),
    } as unknown as Parameters<typeof manifestSounds>[1];
    const got = manifestSounds({ seqs: [1, 5], npcs: [100, 101], spotAnims: [200], locs: [300], sounds: [7, 11] }, a);
    expect(got.sort((x, y) => x - y)).toEqual([7, 10, 11, 20, 30, 40]);
  });
});
