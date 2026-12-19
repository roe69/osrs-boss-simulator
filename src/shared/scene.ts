// The engine's per-tick output (WorldSnapshot), read by render and ui. Plain data, rebuilt every tick;
// times are absolute client cycles so the renderer can evaluate any frame without engine state.

import type { Autocast, EquipSlot, ItemStack, OverheadIcon, Prayer, Skill, SkillLevels } from './game';
import type { Spellbook } from './spells';
import type { ActorKey, Cycle, TickNo, Tile } from './types';

/** A seq playing on an actor or spotanim, started at an absolute cycle. */
export interface SeqPlay {
  readonly seqId: number;
  readonly startCycle: Cycle;
  /**
   * One pass only: a seq with a frameStep and maxLoops repeats its tail (the Olm's attacks hold their last frame 99
   * times) where the server would send the next anim. A stage scene sets it on its boss's seqs.
   */
  readonly once?: boolean;
}

/** Equipment wear position each body part's kit sits in (hair 8, jaw 11, torso 4, arms 6, hands 9, legs 7, feet 10). */
export const KIT_WEARPOS = [8, 11, 4, 6, 9, 7, 10];

/** What a player looks like (kits + worn items + colours). */
export interface PlayerAppearance {
  readonly female: boolean;
  /** Identkit ids per body part (hair, jaw, torso, arms, hands, legs, feet; -1 = none), hidden where an item covers it. */
  readonly kits: readonly number[];
  /** Worn obj ids by slot. */
  readonly worn: { readonly [K in EquipSlot]?: number };
  /** Body colour indices (hair, torso, legs, feet, skin). */
  readonly colors: readonly number[];
  readonly standSeq: number;
  readonly walkSeq: number;
  readonly runSeq: number;
  /** Rest of the weapon's BAS (turn on the spot, walk back / left / right); absent = walkSeq. */
  readonly turnSeq?: number;
  readonly walkBackSeq?: number;
  readonly walkLeftSeq?: number;
  readonly walkRightSeq?: number;
}

/** A spotanim attached to an actor. */
export interface ActorSpotAnim {
  readonly spotAnimId: number;
  /** Height above the actor's ground, local units. */
  readonly height: number;
  readonly startCycle: Cycle;
  /** Loops its seq until this cycle (a channel, a burning ground); absent = plays once. */
  readonly endCycle?: Cycle;
}

/**
 * Whole-model transparency, 0 opaque .. 255 invisible: `from` until startCycle, then linear to `to` at endCycle,
 * held after. The renderer combines it with each face's own alpha as the client's model transparency.
 */
export interface TransparencyFade {
  readonly from: number;
  readonly to: number;
  readonly startCycle: Cycle;
  readonly endCycle: Cycle;
}

/** Model transparency of a fade at a (fractional) cycle, rounded into 0..255. */
export function transparencyAt(f: TransparencyFade, cycle: number): number {
  const span = f.endCycle - f.startCycle;
  const k = span <= 0 ? (cycle >= f.endCycle ? 1 : 0) : Math.min(1, Math.max(0, (cycle - f.startCycle) / span));
  return Math.max(0, Math.min(255, Math.round(f.from + (f.to - f.from) * k)));
}

/**
 * Forced movement (the game's exact move): the actor's SW tile slides in a straight line from `from` to its `tile`,
 * standing at `from` until startCycle and arriving at endCycle; the engine's tile is already the end tile.
 */
export interface ForceMove {
  readonly from: Tile;
  readonly startCycle: Cycle;
  readonly endCycle: Cycle;
}

/** Share of a forced movement done at a (fractional) cycle, 0..1. */
export function forceMoveAt(f: ForceMove, cycle: number): number {
  const span = f.endCycle - f.startCycle;
  return span <= 0 ? (cycle >= f.endCycle ? 1 : 0) : Math.min(1, Math.max(0, (cycle - f.startCycle) / span));
}

/** One actor as the renderer and ui see it this tick. */
export interface ActorView {
  readonly key: ActorKey;
  readonly kind: 'player' | 'npc';
  /** npc def id (npcs only). */
  readonly npcId?: number;
  /** Player model for the local player or an encounter-controlled actor. */
  readonly appearance?: PlayerAppearance;
  readonly name: string;
  readonly combatLevel: number;
  readonly size: number;
  /** SW tile at the end of the previous tick and of this tick; the renderer lerps between them. */
  readonly prevTile: Tile;
  readonly tile: Tile;
  /** 'teleport' = snap, no lerp. */
  readonly moveMode: 'none' | 'walk' | 'run' | 'teleport';
  /**
   * Target orientation JAU11 (0 = south, 512 west, 1024 north, 1536 east); the renderer turns toward it when
   * `facing` is null. The last step's direction, or after an interaction ends the angle to where the target
   * stood (the server's face angle); it holds while the actor stands (docs/facing.md 2, 5).
   */
  readonly orientation: number;
  /** Key of the actor it faces, if any (renderer recomputes orientation per frame). */
  readonly facing: ActorKey | null;
  /**
   * Tiles walked this tick in order (SW tiles; the last equals `tile`); absent or empty = no step. A run tick
   * has two: the client walks to each in turn and, with no entity facing, turns to each step's direction
   * (docs/facing.md 4); `stepOrientation(from, to)` gives it.
   */
  readonly steps?: readonly Tile[];
  /** Snap the drawn orientation to the target this tick, no turn (npc spawn; docs/facing.md 1). */
  readonly instantTurn?: boolean;
  /** Movement seq chosen by the engine (stand / walk / run ids from the def or appearance). */
  readonly baseSeq: number;
  /** Client cycles added to the base seq's clock (a scene actor's `seqPhase`), absent = 0: actors on one loop out of step. */
  readonly basePhase?: number;
  /** Action seq (attack, block, death), null = none. */
  readonly actionSeq: SeqPlay | null;
  readonly spotAnims: readonly ActorSpotAnim[];
  /** 0..1, null = no health bar shown. */
  readonly health: number | null;
  /** Health bar hides after this cycle. */
  readonly healthUntil: Cycle;
  /** Npcs: hitpoints 0..1 now, for the always-shown health bar setting (the bar before any hit). */
  readonly hpRatio?: number;
  /** Npcs: Defence level now and at spawn, present only while a drain holds it below the spawn level. */
  readonly defence?: { readonly base: number; readonly current: number };
  readonly overhead: OverheadIcon | null;
  readonly dead: boolean;
  /** Npcs the encounter marks as its boss (the DPS Counter's boss damage); absent = not. */
  readonly boss?: true;
  /** HSL tint (docs/render.md 3.5), null = none. */
  readonly tint: { readonly h: number; readonly s: number; readonly l: number; readonly amount: number } | null;
  /** Model transparency fade (npc teleports), absent = opaque. */
  readonly transparency?: TransparencyFade;
  /** Forced movement still running (forceMoveNpc), absent = none. */
  readonly forceMove?: ForceMove;
  /**
   * Where its projectiles leave from, as local units off its centre (x east, z north), for a boss drawn as a loc whose
   * model is not centred on the npc (the Great Olm's head); absent = from its centre.
   */
  readonly shotShift?: { readonly x: number; readonly z: number };
  /** Overhead text (npc say), absent = none. */
  readonly overheadText?: string;
  /** False for npcs the player cannot attack (the glyph, some adds); absent = attackable. */
  readonly attackable?: boolean;
  /** Drawn size of its model and spotanims about its feet, 128 = 1x (stage embed scenes and spawn / despawn only, never the engine's); absent = 128. */
  readonly scale?: number;
}

/** Hitsplat kinds by look (cache HITSPLAT configs map to these). */
export type HitsplatKind = 'damage' | 'block' | 'heal' | 'poison' | 'venom' | 'burn' | 'bleed';

/** A hitsplat shown over an actor. */
export interface HitsplatView {
  readonly target: ActorKey;
  readonly kind: HitsplatKind;
  readonly value: number;
  /** True for hits the local player dealt or took (tinted vs others' splats). */
  readonly mine: boolean;
  readonly startCycle: Cycle;
}

/** A projectile in flight (docs/render.md 10.5). Positions resolve per frame from the source/target actors. */
export interface ProjectileView {
  readonly id: number;
  readonly spotAnimId: number;
  readonly source: ActorKey | null;
  readonly sourceTile: Tile;
  readonly target: ActorKey | null;
  readonly targetTile: Tile;
  readonly startCycle: Cycle;
  readonly endCycle: Cycle;
  /** Heights in full local units (V2 packet units). */
  readonly startHeight: number;
  readonly endHeight: number;
  /** Arc angle. */
  readonly slope: number;
  /** Start offset toward the target, 128 = one tile. */
  readonly progress: number;
  /** Drawn size, 128 = 1x (stage embed scenes only); absent = 128. */
  readonly scale?: number;
}

/** A spotanim placed on a tile (mapanim). */
export interface MapAnimView {
  readonly id: number;
  readonly spotAnimId: number;
  readonly tile: Tile;
  readonly height: number;
  readonly startCycle: Cycle;
  /** Drawn size, 128 = 1x (stage embed scenes only); absent = 128. */
  readonly scale?: number;
  /** Loops its seq until this cycle; absent = plays once. */
  readonly endCycle?: Cycle;
  /** Quarter turns on top of the spotanim's own (a stage scene's, turned with its slot as its locs are); absent = 0. */
  readonly turns?: number;
}

/** One special attack hit landing on an npc: the weapon's item id and the damage it dealt (0 = a miss). */
export interface SpecHitView {
  readonly target: ActorKey;
  readonly weapon: number;
  readonly damage: number;
}

/** A synth sound to play. */
export interface SoundView {
  readonly soundId: number;
  readonly startCycle: Cycle;
  readonly loops: number;
  /** Area sound origin, null = local. */
  readonly tile: Tile | null;
  /** Area sound reach in tiles (silent beyond it); absent with a tile = audible everywhere. */
  readonly range?: number;
}

/** A loc an encounter added at runtime (walls, sand, throne). Drawn per frame, not in the static scene. */
export interface LocView {
  readonly id: number;
  readonly tile: Tile;
  readonly shape: number;
  readonly rotation: number;
  /** DynamicLoc.orientation. */
  readonly orientation?: number;
  /** DynamicLoc.pivot. */
  readonly pivot?: { readonly x: number; readonly y: number };
  /** Loc anim (locAnim), null = the def's own anim if any. */
  readonly seq: SeqPlay | null;
  /** Whole-model transparency 0 opaque .. 255 invisible (the boss select ring's fade), absent = opaque. */
  readonly transparency?: number;
  /** Drawn size, 128 = 1x (stage embed scenes and spawn / despawn only); absent = 128. */
  readonly scale?: number;
  /** HSL tint as ActorView.tint (stage embed spawn / despawn only); absent = none. */
  readonly tint?: ActorView['tint'];
}

/**
 * A crowd of players (stage embed scene `crowd`, docs/embed.md "Crowd"): drawn instanced from a few shared posed
 * models, one entry per player in the typed arrays. Render only, never picked; the same object every tick.
 */
export interface CrowdView {
  readonly count: number;
  /** Each player's centre, world tiles (fractional); the plane is shared. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly plane: number;
  /** Each player's facing, JAU11. */
  readonly orientation: Int16Array;
  /** Each player's index into `looks`. */
  readonly look: Uint8Array;
  /** Each player's own seed for which emote it plays in which round (hashed with the round, an index into `emotes`). */
  readonly emote: Uint8Array;
  /** Each player's own speed, 0.8..1.25 (1 = the scene clock). */
  readonly rate: Float32Array;
  /** Of 256 rounds, how many a player just stands. */
  readonly rest: number;
  /** How many of `looks` (from the first) animate; the other players hold a stand frame (all of them = everyone animates). */
  readonly live: number;
  /** Players show nearest first (the arrays are ordered so) as a camera move pulls out: absolute cycle it starts and cycles it lasts; absent = all shown. */
  readonly grow?: { readonly from: number; readonly cycles: number };
  /** Client cycles after `start` each player's first round begins (a cheer sweeping through the crowd). */
  readonly phase: Float32Array;
  readonly looks: readonly PlayerAppearance[];
  readonly emotes: readonly number[];
  /** Client cycles of one round: an emote, then standing. */
  readonly period: number;
  /** Absolute client cycle the rounds count from. */
  readonly start: number;
  /** Drawn size, 128 = 1x. */
  readonly scale: number;
}

/**
 * A flat picture standing on the ground (stage embed scene `screens`, docs/embed.md), turned each frame to face the
 * camera and depth tested, so actors nearer the camera cover it; render only, never picked.
 */
export interface ScreenView {
  /** Its bottom edge's middle, world tiles (fractional). */
  readonly x: number;
  readonly y: number;
  readonly plane: number;
  /** Width, height, bottom edge above the ground and the dark band inside its edge, local units at scale 128. */
  readonly width: number;
  readonly height: number;
  readonly lift: number;
  readonly border: number;
  /** Image URL (same origin, or served with CORS). */
  readonly image: string;
  /** 128 = 1x, sized about its bottom middle (spawn / despawn). */
  readonly scale: number;
}

/** An item's model floating over a tile and turning (stage embed scenes, docs/embed.md); render only. */
export interface ObjView {
  /** Obj id: its inventory model, recolours and resize. */
  readonly item: number;
  /** Drawn as this npc's model (its def models and recolours, idling on its stand seq) instead of the obj's: a pet as the creature, not its inventory picture. */
  readonly npc?: number;
  readonly tile: Tile;
  /** Above the ground, units. */
  readonly height: number;
  /** Turn, JAU11 per client cycle (orientation = spin x cycle). */
  readonly spin: number;
  /** 128 = the cache size. */
  readonly scale: number;
  /** Lies flat as the game draws an item on the ground; absent = tilted as its inventory icon (xan2d). */
  readonly flat?: boolean;
  /** Client cycle it appeared: it scales in from there (render/loot.ts LOOT.pop). */
  readonly since?: number;
  /** Circles a point instead of standing on `tile`: centre and radius in world tiles, period in cycles (signed), start in turns. */
  readonly orbit?: {
    readonly x: number; readonly y: number; readonly radius: number; readonly period: number; readonly phase: number;
    /** The centre slides here from (x, y) of the glide between its client cycles `from` and `to` (a moving boss). */
    readonly glide?: { readonly x: number; readonly y: number; readonly from: number; readonly to: number };
  };
  /** Bobs up and down: units, cycles per bob, start in turns. */
  readonly bob?: { readonly amp: number; readonly period: number; readonly phase: number };
  /** Thrown from a point (world tiles, height units) at a client cycle onto `tile`; absent before it. */
  readonly drop?: { readonly x: number; readonly y: number; readonly height: number; readonly start: number };
  /** Rolls in place about its own centre on a fixed unit axis, JAU11 per client cycle; replaces `spin`. */
  readonly tumble?: { readonly x: number; readonly y: number; readonly z: number; readonly speed: number; readonly wobble?: number };
  /** Rarity colour: rgb 0..255, the scene's scale, client cycle its rim and motes swell in from, motes (render/loot.ts MOTE, RIM). */
  readonly beam?: { readonly rgb: readonly [number, number, number]; readonly k: number; readonly from: number; readonly glints: number };
  /** 0..1 size of the scene about its feet while it spawns / despawns (scales the motes and rim); absent = 1. */
  readonly grow?: number;
}

/**
 * A patch of a map square's floor drawn flat round a point (stage embed scene `ground`, docs/embed.md): the tiles
 * `w` x `h` from SW tile `from` of the cache map, turned and scaled about the patch centre, fading out at its edge.
 */
export interface GroundView {
  readonly from: Tile;
  readonly w: number;
  readonly h: number;
  /** World tile point (fractional) the patch centre sits on. */
  readonly x: number;
  readonly y: number;
  readonly plane: number;
  /** JAU11: the patch's east runs to the viewer's right of a slot facing this way, its north away from the viewer. */
  readonly orientation: number;
  /** World tiles per patch tile. */
  readonly scale: number;
  /** Width of the soft edge, patch tiles. */
  readonly fade: number;
  /**
   * A real place: the map's locs inside the patch are drawn too (walls, wall decoration, objects; roofs left out),
   * from `planes` (default the plane of `from`), lying flat like the floor.
   */
  readonly locs?: boolean;
  readonly planes?: readonly number[];
  /** Map locs left out of the patch (a scene draws its own copy): its id and a map tile its footprint covers; an object (shapes 10, 11) on that tile goes whatever its id. */
  readonly omit?: readonly { readonly id: number; readonly x: number; readonly y: number }[];
  /**
   * A cutaway: walls and wall decoration (shapes 0..9; with `objects` every loc but ground decoration) on map tiles
   * nearer the viewer than tile (x, y)'s row are left out, the viewer on side `view` (0 south, 1 west, 2 north, 3 east);
   * with `half` an object goes only if its centre is within `half` tiles of tile (x, y) across the view (in front of
   * the boss, not off to its sides); loc ids in `keep` (a floor laid as objects) always stay.
   */
  readonly cut?: { readonly x: number; readonly y: number; readonly view: number; readonly objects?: boolean; readonly half?: number; readonly keep?: readonly number[] };
  /**
   * Keep the map's heights (a raised bank, a pool's floor) instead of drawing it flat: the ground under world point
   * (x, y) on `plane` (tile units, fractional) lies at the stage floor, the rest stands up or sinks from it.
   */
  readonly relief?: { readonly x: number; readonly y: number; readonly plane: number };
  /** A real place's animated objects of loc `id` play `seq` instead of their def anim (a scene's `arenaLocs`). */
  readonly liveSeqs?: readonly { readonly id: number; readonly seq: SeqPlay }[];
  /**
   * The stage draws what lies under its floor while this patch is up (it clips that away for a boss rising out of the
   * glass floor, never in the mirror pass): the game shows it through tiles it draws no floor on (a magenta overlay),
   * as the Inferno's lava pit 148 units under Zuk's room and the Jal-MejJak standing in it.
   */
  readonly sunk?: boolean;
}

/**
 * Overlay item kinds, added by an add-on through declaration merging
 * (`interface AddonOverlayItems { name: { kind: 'name'; ... } }`). None in this repository.
 */
export interface AddonOverlayItems {}

/** One item of WorldSnapshot.overlay: the add-on's (docs/addons.md), drawn by its drawOverlay hook. */
export type OverlayItem = AddonOverlayItems[keyof AddonOverlayItems];

/** A chatbox line. */
export interface ChatLine {
  readonly kind: 'game' | 'npc' | 'system';
  readonly speaker?: string;
  readonly text: string;
  readonly tick: TickNo;
}

/** The timers the Timers & Buffs plugin can show (the ones the engine models). */
export type HudTimerId =
  | 'stamina' | 'overload' | 'prayerEnhance' | 'surge' | 'antipoison' | 'antivenom'
  | 'deathCharge' | 'deathChargeCooldown' | 'thrall' | 'thrallCooldown';

export interface HudTimer {
  readonly id: HudTimerId;
  /** Game ticks left, at least 1. */
  readonly ticksLeft: number;
}

/** Everything the side panel, orbs and infoboxes show for the local player. */
export interface PlayerHud {
  readonly skills: SkillLevels;
  readonly prayerPoints: number;
  readonly activePrayers: readonly Prayer[];
  readonly quickPrayers: readonly Prayer[];
  readonly quickPrayersOn: boolean;
  /** 0..10000. */
  readonly runEnergy: number;
  readonly running: boolean;
  /** 0..1000 (100.0%). */
  readonly specEnergy: number;
  readonly inventory: readonly (ItemStack | null)[];
  readonly equipment: { readonly [K in EquipSlot]?: ItemStack };
  readonly weaponName: string;
  readonly combatLevel: number;
  /** Combat style button names of the current weapon (WeaponStyle.name), indexed by styleIndex. */
  readonly styles: readonly string[];
  /** Spec cost of the weapon in percent (0..100); absent = no spec. */
  readonly specCost?: number;
  readonly styleIndex: number;
  readonly autoRetaliate: boolean;
  /** Ticks until the next attack is allowed (attack timer infobox). */
  readonly attackTimer: number;
  /** Skill -> whole xp gained this tick (the game keeps xp in tenths; a drop is the change in whole xp). */
  readonly xpDrops: { readonly [K in Skill]?: number };
  /** Skill -> whole total xp (XP counter); absent = not reported. */
  readonly xpTotals?: { readonly [K in Skill]?: number };
  /** Special attack bar armed (live varp 301); absent = false. */
  readonly specArmed?: boolean;
  /** Running timers (stamina, overload, ...) with the ticks left; absent = none. Display only. */
  readonly timers?: readonly HudTimer[];
  /** Ticks until the next stat step back toward base levels; absent = not reported. Display only. */
  readonly nextStatChange?: number;
  /** Poison or venom running on the player (venom wins); absent = none. Display only, never hashed. */
  readonly affliction?: 'poison' | 'venom';
  /** Predicted hit shown beside xp drops, null = none. */
  readonly predictedHit: number | null;
  /** Loadout unlocks (Deadeye / Mystic Vigour take the Eagle Eye / Mystic Might slots). */
  readonly unlocks: { readonly deadeyeMysticVigour: boolean };
  /** Deaths the Invincible option avoided this run; absent = 0. */
  readonly deathsAvoided?: number;
  /** Spellbook in use; absent = standard. */
  readonly spellbook?: Spellbook;
  /** Autocast selection; absent = none. */
  readonly autocast?: Autocast;
  /** Runes in the rune pouch; absent = none. */
  readonly runePouch?: readonly ItemStack[];
}

/** Boss bar state. */
export interface BossBar {
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
  /** A second bar (Ocellus' charge meter); absent = none. */
  readonly extra?: { readonly value: number; readonly max: number };
}

export interface PracticeCue {
  readonly tile: Tile;
  readonly text: string;
  readonly ready?: boolean;
  readonly clock?: { readonly actor: ActorKey; readonly action: string; readonly ticks: number; readonly special: boolean };
}

/** One engine tick's complete output. */
export interface WorldSnapshot {
  readonly tick: TickNo;
  /** tick * 30. */
  readonly cycleBase: Cycle;
  /** Scene base (world SW tile of the loaded regions) for local coords. */
  readonly baseX: number;
  readonly baseY: number;
  readonly localPlayer: ActorKey;
  readonly actors: readonly ActorView[];
  readonly projectiles: readonly ProjectileView[];
  readonly mapAnims: readonly MapAnimView[];
  /** Splats added this tick (the ui keeps them alive for their duration). */
  readonly hitsplats: readonly HitsplatView[];
  /** Sounds started this tick. */
  readonly sounds: readonly SoundView[];
  /** The player's special attack hits that landed this tick, for the Special Attack Counter plugin; absent = none. Display only. */
  readonly specHits?: readonly SpecHitView[];
  /** Lines added this tick. */
  readonly chat: readonly ChatLine[];
  /** Server map flag (destination tile), null = none. */
  readonly destination: Tile | null;
  readonly hud: PlayerHud;
  readonly bossBar: BossBar | null;
  readonly practiceCue?: PracticeCue;
  /** Target opacity (1..255) of the black over the 3D view (EncounterContext.setScreenDarkness); absent = none. */
  readonly screenDarkness?: number;
  /** Client cycles a linear fade to screenDarkness takes (0 = at once); absent = the 1-per-cycle step. */
  readonly screenFade?: number;
  /** Overlay items for this tick (the add-on's, docs/addons.md); absent = none. */
  readonly overlay?: readonly OverlayItem[];
  /** Locs added at runtime; absent = none. */
  readonly locs?: readonly LocView[];
  /** Floating item models (stage embed scenes only, never the engine's); absent = none. */
  readonly objs?: readonly ObjView[];
  /** Ground patches copied from the map (stage embed scenes only); absent = none. */
  readonly grounds?: readonly GroundView[];
  /** A crowd of instanced players (stage embed scenes only); absent = none. */
  readonly crowd?: CrowdView;
  /** Flat pictures standing in the world (stage embed scenes only); absent = none. */
  readonly screens?: readonly ScreenView[];
  /** Static map locs removed at runtime, as locKey(tile, shape); absent = none. */
  readonly removedLocs?: readonly string[];
  /** Locs the encounter made clickable (EncounterContext.setLocClickable): their def ops go in the world menu. */
  readonly opLocs?: readonly OpLocView[];
}

/** A clickable loc: its footprint from its SW tile (sizes after rotation). */
export interface OpLocView {
  readonly id: number;
  readonly tile: Tile;
  readonly sizeX: number;
  readonly sizeY: number;
}

/** Key of a map loc slot: one loc per (tile, shape). */
export const locKey = (t: Tile, shape: number): string => `${t.x},${t.y},${t.plane},${shape}`;
