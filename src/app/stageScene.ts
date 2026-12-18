// Stage embed scenes (docs/embed.md "Scenes"): a host page's small JSON play shown in front of the ring's front
// slot - players in plain cache outfits, npcs, floating item models, locs, sprites - on a looping tick timeline.
// Render only: no combat, no input; the output is snapshot data the stage's renderer already draws. Pure: parse
// and validate, the asset list, and a player that turns an engine tick into that tick's scene views.

import {
  CYCLES_PER_TICK, regionsUnder, stepDirection,
  type ActorKey, type ActorSpotAnim, type ActorView, type AssetManifest, type CrowdView, type ForceMove, type GroundView, type HitsplatKind, type LocView, type MapAnimView,
  type ObjDef, type ObjView, type OverheadIcon, type PlayerAppearance, type ProjectileView, type ScreenView, type SeqPlay, type Tile, type TransparencyFade,
} from '../shared';
import { MOTE, landedAt } from '../render/loot';
import { PITCH_MAX_EXPANDED, PITCH_MIN_EXPANDED } from '../render/camera';
import { cameraError, crowdCorners, crowdError, crowdLayout, type SceneCamera, type SceneCrowd } from './stageCrowd';
import { followError, type SceneFollow } from './sceneFollow';
import { CROSS, FONT, HEADICONS_PRAYER, HITMARK, OVERHEAD_FRAME } from '../ui/draw/ids';

export type { SceneCamera, SceneCrowd } from './stageCrowd';
export type { SceneFollow } from './sceneFollow';

/** A tile offset from the scene origin: x tiles to the viewer's right, y tiles toward the viewer. */
export type SceneAt = readonly [number, number];
const centre = (ts: readonly SceneAt[]): SceneAt => [ts.reduce((n, t) => n + t[0], 0) / ts.length, ts.reduce((n, t) => n + t[1], 0) / ts.length];

export interface SceneSpot {
  readonly id: number;
  /** Above the ground, units (128 = one tile). */
  readonly height: number;
  /**
   * Client cycles after the step's tick it starts (0..SCENE_LIMITS.spotDelay; default 0): the game sends an attack's
   * impact spotanim on the attack tick with delay = the projectile's end, so it pops as the shot arrives.
   */
  readonly delay?: number;
}

export interface SceneActor {
  readonly id: string;
  /** A player wearing these item ids (cache objs, each in its own wear slot), or an npc by cache id. */
  readonly player?: readonly number[];
  readonly npc?: number;
  readonly at: SceneAt;
  /** 'viewer' (default), 'boss', another actor's id, or an orientation JAU11 (0 south, 512 west...). */
  readonly face?: string | number;
  /** Seq looped while it stands (a player's stand seq, an npc's base seq); a player's default is his weapon's ready seq. */
  readonly seq?: number;
  /** Spotanim played on it at every loop start. */
  readonly spot?: SceneSpot;
  /** Walks this tile loop one tile a tick (neighbouring tiles, the last next to the first); `at` is ignored. */
  readonly path?: readonly SceneAt[];
  /**
   * A loc or another actor (an npc) this one works on: it stands on the tile next to that prop's footprint, on the
   * side toward its own `at`, facing it unless `face` is set. Not with `path`. 'boss': next to the front boss
   * (melee distance), moved when a fixed scene's boss changes size.
   */
  readonly beside?: string;
  /** Overhead prayer icon over its head from each loop start; a step's `overhead` changes it. */
  readonly overhead?: SceneOverhead;
  /**
   * Hitpoints (1..9999), players only: from its first hitsplat of the loop it wears the game's health bar over its head,
   * emptying by each splat's amount (0 at the death) and hiding 10 ticks after the last one.
   */
  readonly hp?: number;
  /** A player's body (see SceneLook); default the male default look. */
  readonly look?: SceneLook;
  readonly hidden?: boolean;
  /**
   * The scene tick it first shows on, counted from the scene's first tick and never restarted by its loop (as a
   * camera move): hidden until then, whatever its steps say. Default 0.
   */
  readonly arrive?: number;
  /**
   * Client cycles (0..`SCENE_LIMITS.phase`) its looping stand / walk seq runs ahead of the shared clock, so actors
   * looping one seq are not in step. Default 0. One-shot step seqs keep their tick.
   */
  readonly seqPhase?: number;
  /** false: left out of the camera fit, its walks too (a pet beside a player): the scene frames as without it. */
  readonly fit?: boolean;
  /** true: stands on its own tile even where the arena floor has none (an npc in lava or water), not moved to the floor. */
  readonly anyTile?: boolean;
  /**
   * Units (0..`SCENE_LIMITS.lift`, scaled with the scene) its model is drawn raised: the game draws a model posed under
   * its tile's ground (an Inferno healer stands on the lava 148 units under its tile), the stage draws nothing under
   * its floor. Only the model: its projectiles, spotanims and splats keep their own heights. Default 0.
   */
  readonly lift?: number;
  /**
   * Another actor's id: this one walks after it as the game's follower (a pet) does (`followerWalk`), worked out on
   * the laid-out tiles, so the floor, the boss's footprint and every other actor's real tiles count. It never stands
   * on a tile another actor holds, leaves, steps through or is about to step on; `at` is only where it is tried
   * first, and a follower that finds no such walk is not shown. No `path`, `beside` or `move` steps of its own.
   */
  readonly follows?: string;
  /** Scene tiles a follower may stand on (a real place has no floor test): absent = any the floor allows. */
  readonly followTiles?: readonly SceneAt[];
}

/**
 * A player's body: `female` the female body kits; `skin` 0..13, `hair` 0..29 the game's colour palette indices (0 =
 * the default); `style` a hair style (male 0..9, female 0..10); `beard` the jaw, male 0..14 (omit = the default one,
 * -1 = clean shaven) or female 0..14 (omit = 4, the skin-only jaw; -1 = none). Everyday clothes are the game's body kits, worn where no
 * item covers them: `torso` (0..19), `arms` (0..16), `hands` (0..1), `legs` (0..21), `feet` (0..1); their colours `torsoColor` / `legsColor` 0..28 and `feetColor` 0..5 are the character
 * creator's palettes (0 = the default).
 */
export interface SceneLook {
  readonly female?: boolean;
  readonly skin?: number;
  readonly hair?: number;
  readonly style?: number;
  readonly beard?: number;
  readonly torso?: number;
  readonly arms?: number;
  readonly hands?: number;
  readonly legs?: number;
  readonly feet?: number;
  readonly torsoColor?: number;
  readonly legsColor?: number;
  readonly feetColor?: number;
}

/** An overhead prayer icon: the game's headicon names, 'missiles' for Protect from Missiles (= 'ranged'). */
export type SceneOverhead = OverheadIcon | 'missiles';

export interface SceneItem {
  readonly id: string;
  readonly item: number;
  /**
   * Draw this npc's model in place of the item's (a pet as its follower creature): moved, spun, rolled, sized and lit
   * exactly like any other item, idling on its stand seq. `item` stays the fallback when the npc has no model.
   */
  readonly npc?: number;
  readonly at: SceneAt;
  /** Above the ground, units; default 96. */
  readonly height?: number;
  /** Turn speed, JAU11 per tick (2048 = a whole turn); default 32. */
  readonly spin?: number;
  /** Model scale, 128 = the cache size, as the game draws it on the ground; default 128. */
  readonly scale?: number;
  /** Lies flat as an item on the ground (no inventory icon tilt); default false. */
  readonly flat?: boolean;
  /** Tick of the loop it appears on (scaling in), as a show step; default: with the scene. */
  readonly appear?: number;
  /** Rarity colour 0..255: a slight tint, a soft rim and a few motes off the item, swelling in as it appears or lands. */
  readonly beam?: readonly [number, number, number];
  /** Motes off a `beam` item, 0..8; default 4 (MOTE.count). */
  readonly glints?: number;
  /** Circles `around` (an actor id, 'boss' or a scene tile) at its `height`; `at` is then unused for position. */
  readonly orbit?: { readonly around: string | SceneAt; readonly radius: number; readonly periodTicks: number; readonly phase?: number };
  /** Rolls in place about its own centre on `axis` (any non-zero vector, normalised here), `speed` JAU11 a tick; replaces `spin`. */
  readonly tumble?: { readonly axis: readonly [number, number, number]; readonly speed: number };
  /** Bobs up and down; true = the defaults (amp 10 units, a bob every 5 ticks). */
  readonly hover?: true | { readonly amp?: number; readonly periodTicks?: number };
  /** Thrown out of an actor ('boss' or an id) on `tick` of the loop onto its tile `at`; lands, then its glow swells. */
  readonly drop?: { readonly from: string; readonly tick: number };
  readonly hidden?: boolean;
}

export interface SceneLoc {
  readonly id: string;
  readonly loc: number;
  readonly at: SceneAt;
  /** 0..3 quarter turns; default 0. */
  readonly rotation?: number;
  /** 22: a ground decoration (a floor tile loc such as the Gauntlet's warning tiles, drawn by its shape-22 models); default 10. */
  readonly shape?: 10 | 22;
  /** false: left out of the camera fit (floor tiles that come and go): the scene frames as without it. */
  readonly fit?: boolean;
  readonly hidden?: boolean;
  /**
   * The loc's own cycle of seqs, each for `ticks` ticks, over and over on the scene's clock (first entry on tick
   * `animStart`, default 0). A loc seq plays once, so the game sends it again every tick: so does the scene, except
   * for an entry with `once` (sent on its first tick only and played through: a seq longer than a tick that the server
   * sends once, such as the Hydra's vents). Without it the loc loops its def's own anim.
   */
  readonly anims?: readonly SceneLocAnim[];
  readonly animStart?: number;
}

export interface SceneLocAnim {
  /** -1 = at rest. */
  readonly seq: number;
  readonly ticks: number;
  readonly once?: boolean;
}

/** An animated object of the boss's arena (arena=1) played on the scene's clock: every one of loc id `loc` in it. */
export interface SceneArenaLoc {
  readonly loc: number;
  readonly anims: readonly SceneLocAnim[];
  readonly animStart?: number;
}

export interface SceneSprite {
  readonly id: string;
  readonly sprite: number;
  /** Frames shown in turn (frameMs each) from when it is shown; default [0]. */
  readonly frames?: readonly number[];
  readonly frameMs?: number;
  /** Plays its frames once from each show, then draws nothing until shown again. */
  readonly once?: boolean;
  /** On the floor at a tile, or over an actor's head. */
  readonly at?: SceneAt;
  readonly on?: string;
  readonly hidden?: boolean;
}

export interface SceneStep {
  /** Tick in the loop, 0 .. loop - 1. */
  readonly at: number;
  /** Who acts: an actor id or 'boss' (the front ring slot). */
  readonly actor?: string;
  /**
   * The scene actor whose attack this step shows (a hitsplat or impact on the boss): left out, as the actor's own
   * seqs, spotanims, projectiles and hits are, while that actor walks to a new spot (`beside: 'boss'` re-placed),
   * until its first seq after it arrives.
   */
  readonly by?: string;
  /** A seq played once; 'attack' = the front boss's first showcase seq, 'death' = its despawn (death) seq. */
  readonly seq?: number | 'attack' | 'death';
  readonly spot?: SceneSpot;
  /** Turn the actor ('viewer', 'boss', an actor id or JAU11). */
  readonly face?: string | number;
  /**
   * A projectile from the actor (or, with no actor, from the scene tile `from`) to `to` (an actor id, 'boss' or a
   * scene tile), landing `ticks` later.
   */
  readonly projectile?: {
    readonly id: number; readonly to: string | SceneAt; readonly from?: SceneAt; readonly ticks: number;
    readonly startHeight?: number; readonly endHeight?: number; readonly slope?: number;
    /** Client cycles after the step's tick it sets off (the game's projectile delay); default 0. */
    readonly delay?: number;
    /** Client cycles after the step's tick it lands (the game's end time), over `delay`, up to `ticks` x 30; default `ticks` x 30. */
    readonly cycles?: number;
    /** Units it sets off from its source toward its target (the game's progress); default 64. */
    readonly progress?: number;
  };
  /** A player actor's worn items from this tick to the end of the loop (a gear switch, all at once), as `player`. */
  readonly wear?: readonly number[];
  /** A hitsplat on the actor from this tick: `amount` on the game's splat (`kind` default: block for 0, else damage). */
  readonly hit?: { readonly amount: number; readonly kind?: HitsplatKind };
  /**
   * The actor walks (runs with `run`, or when the scene is scaled) from where it stands to this scene tile, the
   * game's yellow walk click cross playing on that tile as it sets off (`click: false` = no cross). `exact` = the
   * game's exact move instead: it slides there in a straight line over that many client cycles, still facing what
   * it faced and playing its seq (a dodge hop), with no cross. For 'boss' (not in a fixed scene) `to` is an offset
   * from where the boss stands (scene tiles: x to the viewer's right, y toward the viewer; [0, 0] = home), walked on
   * its own walk seq one world tile a tick (two with `run`), with no cross; a loop starts it back home.
   */
  readonly move?: { readonly to: SceneAt; readonly run?: boolean; readonly click?: boolean; readonly exact?: number };
  /** The actor's overhead prayer icon from this tick to the end of the loop; null = none. */
  readonly overhead?: SceneOverhead | null;
  /**
   * Tile markers with a countdown: each scene tile outlined and filled in `colour` (default orange-red) for `ticks`
   * ticks from this one, its number counting the ticks left (`ticks` on the first, 1 on the last), then gone.
   */
  readonly marks?: { readonly tiles: readonly SceneAt[]; readonly ticks: number; readonly colour?: readonly [number, number, number] };
  /** A spotanim on a tile, `delay` client cycles after the step's tick (the game's map anim delay; default 0). */
  readonly mapAnim?: { readonly id: number; readonly at: SceneAt; readonly height?: number; readonly delay?: number };
  /** Prop ids (actors, items, locs, sprites, or 'boss') shown or hidden from this tick to the end of the loop. */
  readonly show?: readonly string[];
  readonly hide?: readonly string[];
  /** The actor fades from `from` (default 0) to this model transparency (0 opaque .. 255 gone) over `ticks`. */
  readonly fade?: { readonly from?: number; readonly to: number; readonly ticks: number };
  /**
   * 'boss' only: from this tick it is drawn as this npc (its models and stand seq, its size about the same middle), as
   * the game's transform: a seq started before it stops. It holds into the next loop until that loop's first `form`.
   */
  readonly form?: number;
}

export interface StageScene {
  /** Loop length in ticks (with `once`: the length of the one play, up to SCENE_LIMITS.once). */
  readonly loop: number;
  /** Tick of the loop it opens on; default 0. With `once`: ticks already elapsed, 0 or more (past the end = the held end). */
  readonly start?: number;
  /**
   * Plays through once, then holds the state of its last tick: no restart; what its steps hid stays hidden, what they
   * showed stays. The host resumes it mid-way with `start`.
   */
  readonly once?: boolean;
  /** Scene tiles the camera frames instead of the extents of the props (a line that walks out of view must not zoom the stage out). */
  readonly frame?: readonly SceneAt[];
  /** On a tall stage (fit=front; main.ts TALL_ASPECT or sim:tall): the tiles framed in place of `frame` or the props. */
  readonly frameTall?: readonly SceneAt[];
  /** World tiles per scene tile, 1..6: positions, models, spotanims and heights grow with it; default the stage's own (sceneScale). */
  readonly scale?: number;
  /**
   * Camera pitch (JAU14) with `fit=front`, within the client's expanded limits: on an empty stage in place of the
   * stand-in's (EMPTY_PITCH in main.ts; low, about 600, looks over the front rows' shoulders), with a boss up in place
   * of its slot's own (higher looks down onto the players in front of a tall boss).
   */
  readonly pitch?: number;
  /**
   * Stays in front of the stage while the ring turns behind it: placed once round the stage front (clear of the
   * biggest ring slot), moved with the camera, never hidden or restarted by a turn; 'boss' is whichever boss is at
   * the front. Default false: in front of the front slot, hidden during a turn, restarted on each rest.
   */
  readonly fixed?: boolean;
  /**
   * Takes over from the shown scene in place when both stand on the same ground (`carriesOver`): no despawn and no
   * grow-in, the new scene plays from the next tick (docs/embed.md "Carry over").
   */
  readonly carry?: boolean;
  readonly actors?: readonly SceneActor[];
  readonly items?: readonly SceneItem[];
  readonly locs?: readonly SceneLoc[];
  readonly sprites?: readonly SceneSprite[];
  readonly steps?: readonly SceneStep[];
  /** A patch of real floor from the cache map under the scene, fading into the stage at its edge. */
  readonly ground?: SceneGround;
  /** Locs round the scene that set it (trees, pillars): drawn like `locs`, never named, left out of the camera fit. */
  readonly decor?: readonly SceneDecor[];
  /** Flat pictures standing in the scene (a screen the actors watch), left out of the camera fit (docs/embed.md "Screens"). */
  readonly screens?: readonly SceneScreen[];
  /** A crowd of up to SCENE_LIMITS.crowd players drawn instanced (docs/embed.md "Crowd"); not for a fixed scene. */
  readonly crowd?: SceneCrowd;
  /** The camera pulls from one framing to another over the scene's first ticks (docs/embed.md "Camera move"). */
  readonly camera?: SceneCamera;
  /** On an empty stage the camera tracks these actors (docs/embed.md "Follow camera"); `frame` / `camera` until they play. */
  readonly follow?: SceneFollow;
  /**
   * The boss arena's (arena=1) animated objects (those with a def anim, posed per frame) play these seqs instead of
   * their def anim, on the scene's clock like a loc's `anims` (docs/embed.md "Scenery"); ignored with a `ground`.
   */
  readonly arenaLocs?: readonly SceneArenaLoc[];
}

export interface SceneGround {
  /** The map's SW tile of the patch: world x, y and plane. */
  readonly from: readonly [number, number, number];
  /** Tiles east and north from `from` (2..96 each), drawn at the scene's scale. */
  readonly size: readonly [number, number];
  /** Scene tile the patch's centre sits on; default [0, 0]. */
  readonly at?: SceneAt;
  /** Width of its soft edge in tiles; default 3. */
  readonly fade?: number;
  /**
   * A real place: the map tile (x, y on the plane of `from`) scene tile [0, 0] stands on. The patch then draws the
   * map's locs as well (walls, objects; roofs left out) and the scene lies on the map's grid (`placeAt`): loc
   * rotations and numeric faces are the map's, `at` is not used. Not for a fixed scene.
   */
  readonly place?: readonly [number, number];
  /** A place's side the viewer looks from: 0 south (default, the map's north away), 1 west, 2 north, 3 east. */
  readonly view?: number;
  /** An indoor place as a cutaway: walls and wall decoration nearer the viewer than the `place` tile's row are left out. */
  readonly open?: boolean;
}

/** The scene tile of map tile (x, y) in a place scene seen from side `view` (SceneGround.place / view). */
export function placeAt(place: readonly [number, number], view: number, [x, y]: readonly [number, number]): SceneAt {
  const dx = x - place[0], dy = y - place[1];
  const v = view & 3;
  const [a, b] = v === 0 ? [dx, -dy] : v === 1 ? [-dy, -dx] : v === 2 ? [-dx, dy] : [dy, dx];
  return [a + 0, b + 0];
}

const sameList = (a: readonly number[] | undefined, b: readonly number[] | undefined): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
/**
 * Whether `next` takes over from the shown scene in place (its `carry`): neither fixed, the same scale and pitch,
 * and the same ground patch, so the floor and the camera's ground stay where they are.
 */
export function carriesOver(shown: StageScene | null, next: StageScene | null): boolean {
  if (!shown || !next || next.carry !== true || shown.fixed || next.fixed) return false;
  if (shown.scale !== next.scale || shown.pitch !== next.pitch) return false;
  const a = shown.ground, b = next.ground;
  return !!a && !!b && sameList(a.from, b.from) && sameList(a.size, b.size) && sameList(a.at, b.at) && a.fade === b.fade
    && sameList(a.place, b.place) && (a.view ?? 0) === (b.view ?? 0) && !!a.open === !!b.open;
}

/** The cardinal orientation (JAU11) nearest `o`: a non-fixed scene is laid out facing it (docs/embed.md "Scenes"). */
export const placeOrientation = (o: number): number => (Math.round((o & 2047) / 512) * 512) & 2047;
/** What the frame turns a non-fixed scene by about its slot's centre, JAU11 in -256..255: `o` less placeOrientation(o). */
export const sceneTurn = (o: number): number => ((((o & 2047) - placeOrientation(o) + 1024) & 2047) - 1024);

export interface SceneDecor {
  readonly loc: number;
  readonly at: SceneAt;
  /** 0..3 quarter turns; default 0. */
  readonly rotation?: number;
  /** Model scale, 128 = the cache size (times the scene's); default 128. */
  readonly scale?: number;
}

/**
 * A flat picture on the ground, turned each frame to face the camera; depth tested, so actors nearer the camera
 * cover it. Sizes are times the scene's scale.
 */
export interface SceneScreen {
  readonly id: string;
  /** Scene tile its bottom edge's middle stands on. */
  readonly at: SceneAt;
  /** Width and height in tiles, 0.25..16. */
  readonly width: number;
  readonly height: number;
  /** Its bottom edge above the ground, units 0..2048; default 0. */
  readonly lift?: number;
  /** A dark band inside its edge, units 0..64; default 0. */
  readonly border?: number;
  /** Image URL: a path on the page's origin (`/img/x.jpg`) or an http(s) URL served with CORS; stretched to the size. */
  readonly image: string;
  readonly hidden?: boolean;
}

export const SCENE_LIMITS = {
  loop: 300, once: 1500, reach: 16, actors: 32, items: 128, locs: 320, sprites: 48, steps: 3000, path: 64, marks: 16, scale: 6, id: 1 << 20,
  decor: 96, ground: 96, crowd: 1500, crowdLooks: 32, crowdEmotes: 6, exact: 60, screens: 4, phase: 6000, followTiles: 256, spotDelay: 600,
  lift: 512,
} as const;
/** A screen's image: a root-relative path or an http(s) URL, no quotes, spaces or backslashes. */
const SCREEN_IMAGE = /^(\/(?!\/)|https?:\/\/)[^\s"'<>\\]{0,500}$/;
/** An exact move covers its whole line on its own tick. */
const EXACT_STRIDE = 64;

/** A dropped item's resting height (units per scene scale) when it sets none; its beam starts this many cycles after it appears. */
const DROP_REST = 24, BEAM_LAG = 6;
/** Share of a tumble's speed the second, square-axis roll turns at (loot.ts `tumbleAt`). */
const TUMBLE_WOBBLE = 0.41;
/**
 * Identity kits of the cache (identkit config): male hair, beards 10-17; female hair; the female body parts (torso 56,
 * arms 61, hands 67, legs 70, feet 79; no jaw by default). The colour counts are the game's palettes.
 * Hair styles: the original kits first (male 0-9, female 0-10), then every later one of the game's hairstyle table
 * (cache dbrows: name, body type A kit, body type B kit) in its makeover order; names in docs/embed.md. New styles go
 * at the end: a style index never changes its look.
 */
const MALE_HAIR = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 129, 130, 131, 132, 133, 134, 151, 144, 145, 146, 147, 148, 149, 150, 221, 222, 223,
  224, 225, 226, 227, 228, 229, 230, 231, 232, 233, 201, 202, 216, 217, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212,
  213, 214, 215, 218, 219, 220,
];
/** Selectable jaw kits (male body part 1, female 8); a jaw carries the hair colour. Kit 153 repeats 117's model. */
const MALE_BEARD = [10, 11, 12, 13, 14, 15, 16, 17, 111, 112, 113, 114, 115, 116, 117];
const FEMALE_JAW = [292, 293, 294, 295, 296, 297, 298, 299, 300, 301, 302, 303, 304, 305, 306];
const FEMALE_HAIR = [
  45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 174, 175, 120, 176, 177, 178, 128, 179, 152, 180, 181, 182, 183, 184, 185,
  186, 118, 119, 121, 122, 123, 124, 125, 126, 127, 143, 154, 155, 169, 170, 156, 157, 158, 159, 160, 161, 162, 163,
  164, 165, 166, 167, 168, 171, 172, 173,
];
/** Original hair styles, loaded for every look; a later style's kit is loaded only by a scene that names it. */
const BASE_HAIR = { male: 10, female: 11 } as const;
const hairKit = (l: SceneLook): number => (l.female ? FEMALE_HAIR : MALE_HAIR)[l.style ?? 0]!;
const FEMALE_BODY = [-1, 56, 61, 67, 70, 79];
/**
 * Body kits by part (torso, arms, hands, legs, feet): every selectable identity kit, the original ones first (their
 * count in BASE_PARTS), later ones appended in id order. Never renumber: append.
 */
const MALE_PARTS = [
  [18, 19, 20, 21, 22, 23, 24, 25, 105, 106, 107, 108, 109, 110, 254, 255, 256, 257, 258, 259],
  [26, 27, 28, 29, 30, 31, 32, 84, 85, 86, 87, 88, 260, 261, 262, 263, 264],
  [33, 34],
  [36, 37, 38, 39, 40, 41, 100, 101, 102, 103, 104, 281, 282, 283, 284, 285, 286, 287, 288, 289, 290, 291],
  [42, 43],
] as const;
const FEMALE_PARTS = [
  [56, 57, 58, 59, 60, 89, 90, 91, 92, 93, 94, 265, 266, 267, 268, 269, 270, 271, 272, 273],
  [61, 62, 63, 64, 65, 66, 95, 96, 97, 98, 99, 248, 249, 250, 251, 252, 253],
  [67, 68],
  [70, 71, 72, 73, 74, 75, 76, 77, 78, 135, 136, 137, 138, 139, 140, 274, 275, 276, 277, 278, 279, 280],
  [79, 80],
] as const;
/** Original kits, loaded for every look; a later beard, jaw or part kit is loaded only by a scene that names it. */
const BASE_PARTS = { beard: 8, male: [8, 7, 2, 6, 2], female: [5, 6, 2, 9, 1] } as const;
const PART_FIELDS = ['torso', 'arms', 'hands', 'legs', 'feet'] as const;
const LOOK_LIMITS = { skin: 13, hair: 29, torsoColor: 28, legsColor: 28, feetColor: 5 } as const;
/** The kits every look may need (for the manifest); a look's own later kits are added per scene (`lookKits`). */
const LOOK_KITS = [
  ...MALE_HAIR.slice(0, BASE_HAIR.male), ...MALE_BEARD.slice(0, BASE_PARTS.beard), ...FEMALE_HAIR.slice(0, BASE_HAIR.female),
  ...FEMALE_BODY.filter((k) => k >= 0), ...MALE_PARTS.flatMap((p, i) => p.slice(0, BASE_PARTS.male[i])),
  ...FEMALE_PARTS.flatMap((p, i) => p.slice(0, BASE_PARTS.female[i])),
];
/**
 * A look's jaw kit: undefined = the male default, -1 = none. A female's default is kit 296, the only skin-only female
 * jaw and the one every recorded female player wears: her hair kit's head is open from nose to chin and the jaw
 * closes it (the other female jaws are beards in the hair colour).
 */
const FEMALE_PLAIN_JAW = 4;
const jawKit = (l: SceneLook): number | undefined =>
  l.beard === undefined ? (l.female ? FEMALE_JAW[FEMALE_PLAIN_JAW] : undefined) : l.beard < 0 ? -1 : (l.female ? FEMALE_JAW : MALE_BEARD)[l.beard]!;
/** The kits a look names itself (hair, jaw, parts), for the manifest. */
const lookKits = (l: SceneLook): number[] => {
  const parts = l.female ? FEMALE_PARTS : MALE_PARTS;
  const named = PART_FIELDS.flatMap((f, i) => (l[f] !== undefined ? [parts[i]![l[f]!]!] : []));
  return [hairKit(l), jawKit(l) ?? -1, ...named].filter((k) => k >= 0);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SCENE_LIMITS.id;
const isAt = (v: unknown): v is SceneAt =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && Math.abs(n as number) <= SCENE_LIMITS.reach);
const NAME = /^[A-Za-z0-9_-]{1,32}$/;
const isOverhead = (v: unknown): v is SceneOverhead => v === 'missiles' || (typeof v === 'string' && Object.hasOwn(OVERHEAD_FRAME, v));
/** The headicon sprite frame of an overhead (sprite HEADICONS_PRAYER). */
export const overheadFrame = (o: SceneOverhead): number => OVERHEAD_FRAME[o === 'missiles' ? 'ranged' : o];
/** A step hit's splat: its kind, else block for 0 and damage for more. */
export const hitKind = (h: NonNullable<SceneStep['hit']>): HitsplatKind => h.kind ?? (h.amount === 0 ? 'block' : 'damage');
/**
 * Client cycles a scene hitsplat shows: the local player's block and damage splats (hitsplat configs 26 / 28, which
 * 12 / 16 resolve to) last 50 cycles with no fade and no scroll (cache).
 */
export const SCENE_SPLAT_CYCLES = 50;
/** The splat's number font (the fights' splats use the same). */
export const SPLAT_FONT = FONT.p11;

/** A loc's `anims` / `animStart` (SceneLoc, SceneArenaLoc): the problem, or null. */
const animsError = (l: Record<string, unknown>, w: string): string | null => {
  if (l.anims !== undefined && !(Array.isArray(l.anims) && l.anims.length >= 1 && l.anims.length <= 16
    && l.anims.every((a) => isObj(a) && (isId(a.seq) || a.seq === -1) && Number.isInteger(a.ticks) && (a.ticks as number) >= 1
      && (a.ticks as number) <= SCENE_LIMITS.loop && (a.once === undefined || typeof a.once === 'boolean')))) {
    return `${w}: anims is 1..16 of { seq (-1 = at rest), ticks 1..${SCENE_LIMITS.loop}, once? }`;
  }
  if (l.animStart !== undefined && !(Number.isInteger(l.animStart) && (l.animStart as number) >= 0 && (l.animStart as number) <= SCENE_LIMITS.loop && l.anims !== undefined)) return `${w}: animStart is a tick, with anims`;
  return null;
};

/**
 * Validate a scene from a message (any JSON). Returns the scene (the same object) or the first problem found. Ids are
 * checked for shape only; a cache id with no def draws nothing.
 */
export function parseScene(data: unknown): { scene: StageScene } | { error: string } {
  const err = (e: string): { error: string } => ({ error: e });
  if (!isObj(data)) return err('scene: not an object');
  const loop = data.loop;
  if (data.once !== undefined && typeof data.once !== 'boolean') return err('once: a boolean');
  const once = data.once === true, maxLoop = once ? SCENE_LIMITS.once : SCENE_LIMITS.loop;
  if (!Number.isInteger(loop) || (loop as number) < 1 || (loop as number) > maxLoop) return err(`loop: 1..${maxLoop} ticks`);
  const L = loop as number;
  if (data.start !== undefined && !(Number.isInteger(data.start) && (data.start as number) >= 0 && (once || (data.start as number) < L))) return err(once ? 'start: 0 or more ticks' : 'start: 0..loop-1');
  if (data.frame !== undefined && !(Array.isArray(data.frame) && data.frame.length >= 1 && data.frame.length <= 8 && data.frame.every(isAt))) return err('frame: 1..8 [x, y] tiles');
  if (data.frameTall !== undefined && !(Array.isArray(data.frameTall) && data.frameTall.length >= 1 && data.frameTall.length <= 8 && data.frameTall.every(isAt))) return err('frameTall: 1..8 [x, y] tiles');
  if (data.scale !== undefined && !(Number.isInteger(data.scale) && (data.scale as number) >= 1 && (data.scale as number) <= SCENE_LIMITS.scale)) return err(`scale: 1..${SCENE_LIMITS.scale}`);
  if (data.pitch !== undefined && !(Number.isInteger(data.pitch) && (data.pitch as number) >= PITCH_MIN_EXPANDED && (data.pitch as number) <= PITCH_MAX_EXPANDED)) return err(`pitch: ${PITCH_MIN_EXPANDED}..${PITCH_MAX_EXPANDED}`);
  if (data.fixed !== undefined && typeof data.fixed !== 'boolean') return err('fixed: a boolean');
  if (data.carry !== undefined && typeof data.carry !== 'boolean') return err('carry: a boolean');
  const list = (key: string, max: number): unknown[] | string => {
    const v = data[key];
    if (v === undefined) return [];
    if (!Array.isArray(v)) return `${key}: not a list`;
    if (v.length > max) return `${key}: at most ${max}`;
    return v;
  };
  const ids = new Map<string, 'actor' | 'item' | 'loc' | 'sprite' | 'screen'>();
  const named = (kind: 'actor' | 'item' | 'loc' | 'sprite' | 'screen', p: Record<string, unknown>, where: string): string | null => {
    if (typeof p.id !== 'string' || !NAME.test(p.id) || p.id === 'boss' || p.id === 'viewer') return `${where}: id must be 1-32 of [A-Za-z0-9_-], not boss or viewer`;
    if (ids.has(p.id)) return `${where}: id ${p.id} repeated`;
    ids.set(p.id, kind);
    if (p.hidden !== undefined && typeof p.hidden !== 'boolean') return `${where}: hidden is a boolean`;
    return null;
  };
  const actors = list('actors', SCENE_LIMITS.actors), items = list('items', SCENE_LIMITS.items);
  const locs = list('locs', SCENE_LIMITS.locs), sprites = list('sprites', SCENE_LIMITS.sprites), steps = list('steps', SCENE_LIMITS.steps);
  for (const l of [actors, items, locs, sprites, steps]) if (typeof l === 'string') return err(l);
  const spotOk = (s: unknown): boolean => isObj(s) && isId(s.id) && Number.isInteger(s.height) && Math.abs(s.height as number) <= 2048
    && (s.delay === undefined || (Number.isInteger(s.delay) && (s.delay as number) >= 0 && (s.delay as number) <= SCENE_LIMITS.spotDelay));
  for (const [i, a] of (actors as unknown[]).entries()) {
    const w = `actors[${i}]`;
    if (!isObj(a)) return err(`${w}: not an object`);
    const e = named('actor', a, w);
    if (e) return err(e);
    const isPlayer = a.player !== undefined, isNpc = a.npc !== undefined;
    if (isPlayer === isNpc) return err(`${w}: exactly one of player or npc`);
    if (isPlayer && !(Array.isArray(a.player) && a.player.length <= 12 && a.player.every(isId))) return err(`${w}: player is up to 12 item ids`);
    if (isNpc && !isId(a.npc)) return err(`${w}: npc is an npc id`);
    if (!isAt(a.at)) return err(`${w}: at is [x, y] whole tiles within ${SCENE_LIMITS.reach}`);
    if (a.seq !== undefined && !isId(a.seq)) return err(`${w}: seq is a seq id`);
    if (a.spot !== undefined && !spotOk(a.spot)) return err(`${w}: spot is { id, height, delay? 0..${SCENE_LIMITS.spotDelay} }`);
    if (a.overhead !== undefined && !isOverhead(a.overhead)) return err(`${w}: overhead is a headicon name`);
    if (a.hp !== undefined && !(typeof a.hp === 'number' && Number.isInteger(a.hp) && a.hp >= 1 && a.hp <= 9999 && isPlayer)) return err(`${w}: hp is a player's hitpoints, 1..9999`);
    if (a.arrive !== undefined && !(Number.isInteger(a.arrive) && (a.arrive as number) >= 0 && (a.arrive as number) <= SCENE_LIMITS.once)) return err(`${w}: arrive is a scene tick, 0..${SCENE_LIMITS.once}`);
    if (a.seqPhase !== undefined && !(Number.isInteger(a.seqPhase) && (a.seqPhase as number) >= 0 && (a.seqPhase as number) <= SCENE_LIMITS.phase)) return err(`${w}: seqPhase is client cycles, 0..${SCENE_LIMITS.phase}`);
    if (a.fit !== undefined && typeof a.fit !== 'boolean') return err(`${w}: fit is a boolean`);
    if (a.anyTile !== undefined && typeof a.anyTile !== 'boolean') return err(`${w}: anyTile is a boolean`);
    if (a.lift !== undefined && !(Number.isInteger(a.lift) && (a.lift as number) >= 0 && (a.lift as number) <= SCENE_LIMITS.lift)) return err(`${w}: lift is units, 0..${SCENE_LIMITS.lift}`);
    if (a.look !== undefined) {
      const l = a.look;
      const bad = isObj(l) ? Object.keys(l).find((k) => !['female', 'skin', 'hair', 'style', 'beard', ...PART_FIELDS, 'torsoColor', 'legsColor', 'feetColor'].includes(k)) : 'look';
      if (!isPlayer || !isObj(l) || bad) return err(`${w}: look is { female?, skin?, hair?, style?, beard?, torso?, arms?, hands?, legs?, feet?, torsoColor?, legsColor?, feetColor? } on a player`);
      const whole = (v: unknown, lo: number, hi: number): boolean => v === undefined || (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi);
      if (l.female !== undefined && typeof l.female !== 'boolean') return err(`${w}: look.female is a boolean`);
      if (!whole(l.skin, 0, LOOK_LIMITS.skin) || !whole(l.hair, 0, LOOK_LIMITS.hair)) return err(`${w}: look.skin is 0..${LOOK_LIMITS.skin}, look.hair 0..${LOOK_LIMITS.hair}`);
      if (!whole(l.style, 0, l.female ? FEMALE_HAIR.length - 1 : MALE_HAIR.length - 1)) return err(`${w}: look.style is a hair style, 0..${(l.female ? FEMALE_HAIR : MALE_HAIR).length - 1}`);
      const jaws = l.female ? FEMALE_JAW : MALE_BEARD;
      if (!whole(l.beard, -1, jaws.length - 1)) return err(`${w}: look.beard is a jaw, -1..${jaws.length - 1}`);
      const parts = l.female ? FEMALE_PARTS : MALE_PARTS;
      for (const [n, f] of PART_FIELDS.entries()) if (!whole(l[f], 0, parts[n]!.length - 1)) return err(`${w}: look.${f} is 0..${parts[n]!.length - 1}`);
      for (const f of ['torsoColor', 'legsColor', 'feetColor'] as const) if (!whole(l[f], 0, LOOK_LIMITS[f])) return err(`${w}: look.${f} is 0..${LOOK_LIMITS[f]}`);
    }
    if (a.path !== undefined) {
      const p = a.path;
      if (!Array.isArray(p) || p.length < 2 || p.length > SCENE_LIMITS.path || !p.every(isAt)) return err(`${w}: path is 2..${SCENE_LIMITS.path} tiles`);
      for (let k = 0; k < p.length; k++) {
        const s = p[k] as SceneAt, t = p[(k + 1) % p.length] as SceneAt;
        const d = Math.max(Math.abs(s[0] - t[0]), Math.abs(s[1] - t[1]));
        if (d !== 1) return err(`${w}: path tile ${k} is not next to the one after it`);
      }
    }
  }
  for (const [i, it] of (items as unknown[]).entries()) {
    const w = `items[${i}]`;
    if (!isObj(it)) return err(`${w}: not an object`);
    const e = named('item', it, w);
    if (e) return err(e);
    if (!isId(it.item) || !isAt(it.at)) return err(`${w}: item id and at are required`);
    if (it.npc !== undefined && !isId(it.npc)) return err(`${w}: npc is an npc id`);
    for (const k of ['height', 'spin', 'scale'] as const) {
      if (it[k] !== undefined && !(Number.isInteger(it[k]) && Math.abs(it[k] as number) <= 2048)) return err(`${w}: ${k} is a whole number`);
    }
    if (it.scale !== undefined && (it.scale as number) <= 0) return err(`${w}: scale is above 0`);
    if (it.flat !== undefined && typeof it.flat !== 'boolean') return err(`${w}: flat is a boolean`);
    if (it.appear !== undefined && !(Number.isInteger(it.appear) && (it.appear as number) >= 0 && (it.appear as number) < L)) return err(`${w}: appear is a tick 0..loop-1`);
    if (it.beam !== undefined && !(Array.isArray(it.beam) && it.beam.length === 3 && it.beam.every((c) => Number.isInteger(c) && c >= 0 && c <= 255))) return err(`${w}: beam is [r, g, b] 0..255`);
    if (it.glints !== undefined && !(Number.isInteger(it.glints) && (it.glints as number) >= 0 && (it.glints as number) <= MOTE.max)) return err(`${w}: glints is 0..${MOTE.max}`);
    // The new sub-objects refuse a key they do not know (a misspelt option would otherwise do nothing).
    const only = (o: unknown, keys: string[], what: string): string | null => {
      if (!isObj(o)) return `${w}: ${what} is an object`;
      const bad = Object.keys(o).find((k) => !keys.includes(k));
      return bad ? `${w}: ${what} has no ${bad}` : null;
    };
    const num = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
    if (it.orbit !== undefined) {
      const o = it.orbit as Record<string, unknown>;
      const e2 = only(o, ['around', 'radius', 'periodTicks', 'phase'], 'orbit');
      if (e2) return err(e2);
      if (!(isAt(o.around) || (typeof o.around === 'string' && (o.around === 'boss' || ids.get(o.around) === 'actor')))) return err(`${w}: orbit.around is an actor id, boss or [x, y]`);
      if (!num(o.radius, 0.25, SCENE_LIMITS.reach)) return err(`${w}: orbit.radius is 0.25..${SCENE_LIMITS.reach} tiles`);
      if (!(Number.isInteger(o.periodTicks) && Math.abs(o.periodTicks as number) >= 2 && Math.abs(o.periodTicks as number) <= SCENE_LIMITS.loop)) return err(`${w}: orbit.periodTicks is a whole number, 2..${SCENE_LIMITS.loop} (negative turns the other way)`);
      if (o.phase !== undefined && !num(o.phase, 0, 1)) return err(`${w}: orbit.phase is 0..1 turns`);
    }
    if (it.tumble !== undefined) {
      const t = it.tumble as Record<string, unknown>;
      const e2 = only(t, ['axis', 'speed'], 'tumble');
      if (e2) return err(e2);
      const ax = t.axis;
      if (!(Array.isArray(ax) && ax.length === 3 && ax.every((c) => num(c, -1000, 1000)) && ax.some((c) => c !== 0))) return err(`${w}: tumble.axis is [x, y, z], not all 0`);
      if (!(Number.isInteger(t.speed) && Math.abs(t.speed as number) <= 2048)) return err(`${w}: tumble.speed is a whole number, -2048..2048 JAU11 a tick`);
    }
    if (it.hover !== undefined && it.hover !== true) {
      const h = it.hover as Record<string, unknown>;
      const e2 = only(h, ['amp', 'periodTicks'], 'hover');
      if (e2) return err(e2);
      if (h.amp !== undefined && !num(h.amp, 0, 256)) return err(`${w}: hover.amp is 0..256 units`);
      if (h.periodTicks !== undefined && !(Number.isInteger(h.periodTicks) && (h.periodTicks as number) >= 2 && (h.periodTicks as number) <= SCENE_LIMITS.loop)) return err(`${w}: hover.periodTicks is 2..${SCENE_LIMITS.loop}`);
    }
    if (it.drop !== undefined) {
      const d = it.drop as Record<string, unknown>;
      const e2 = only(d, ['from', 'tick'], 'drop');
      if (e2) return err(e2);
      if (!(typeof d.from === 'string' && (d.from === 'boss' || ids.get(d.from) === 'actor'))) return err(`${w}: drop.from is an actor id or boss`);
      if (!(Number.isInteger(d.tick) && (d.tick as number) >= 0 && (d.tick as number) < L)) return err(`${w}: drop.tick is a tick 0..loop-1`);
      if (it.orbit !== undefined || it.appear !== undefined) return err(`${w}: a drop is neither an orbit nor an appear (its tick is when it appears)`);
    }
  }
  for (const [i, l] of (locs as unknown[]).entries()) {
    const w = `locs[${i}]`;
    if (!isObj(l)) return err(`${w}: not an object`);
    const e = named('loc', l, w);
    if (e) return err(e);
    if (!isId(l.loc) || !isAt(l.at)) return err(`${w}: loc id and at are required`);
    if (l.rotation !== undefined && !(Number.isInteger(l.rotation) && (l.rotation as number) >= 0 && (l.rotation as number) <= 3)) return err(`${w}: rotation is 0..3`);
    if (l.shape !== undefined && l.shape !== 10 && l.shape !== 22) return err(`${w}: shape is 10 or 22`);
    if (l.fit !== undefined && typeof l.fit !== 'boolean') return err(`${w}: fit is a boolean`);
    const ea = animsError(l, w);
    if (ea) return err(ea);
  }
  const arenaLocs = list('arenaLocs', 16);
  if (typeof arenaLocs === 'string') return err(arenaLocs);
  for (const [i, l] of arenaLocs.entries()) {
    const w = `arenaLocs[${i}]`;
    if (!isObj(l) || !isId(l.loc) || l.anims === undefined) return err(`${w}: loc id and anims are required`);
    const ea = animsError(l, w);
    if (ea) return err(ea);
  }
  const decor = list('decor', SCENE_LIMITS.decor);
  if (typeof decor === 'string') return err(decor);
  for (const [i, d] of decor.entries()) {
    const w = `decor[${i}]`;
    if (!isObj(d) || !isId(d.loc) || !isAt(d.at)) return err(`${w}: loc id and at are required`);
    if (d.rotation !== undefined && !(Number.isInteger(d.rotation) && (d.rotation as number) >= 0 && (d.rotation as number) <= 3)) return err(`${w}: rotation is 0..3`);
    if (d.scale !== undefined && !(Number.isInteger(d.scale) && (d.scale as number) > 0 && (d.scale as number) <= 1024)) return err(`${w}: scale is 1..1024`);
  }
  const screens = list('screens', SCENE_LIMITS.screens);
  if (typeof screens === 'string') return err(screens);
  for (const [i, s] of screens.entries()) {
    const w = `screens[${i}]`;
    if (!isObj(s)) return err(`${w}: not an object`);
    const e = named('screen', s, w);
    if (e) return err(e);
    if (!isAt(s.at)) return err(`${w}: at is [x, y] whole tiles within ${SCENE_LIMITS.reach}`);
    const size = (v: unknown): boolean => typeof v === 'number' && v >= 0.25 && v <= 16;
    if (!size(s.width) || !size(s.height)) return err(`${w}: width and height are 0.25..16 tiles`);
    if (s.lift !== undefined && !(typeof s.lift === 'number' && s.lift >= 0 && s.lift <= 2048)) return err(`${w}: lift is 0..2048 units`);
    if (s.border !== undefined && !(typeof s.border === 'number' && s.border >= 0 && s.border <= 64)) return err(`${w}: border is 0..64 units`);
    if (typeof s.image !== 'string' || !SCREEN_IMAGE.test(s.image)) return err(`${w}: image is a /path or an http(s) URL`);
  }
  if (data.ground !== undefined) {
    const g = data.ground;
    const whole = (v: unknown, lo: number, hi: number): boolean => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
    if (!isObj(g) || !Array.isArray(g.from) || g.from.length !== 3 || !whole(g.from[0], 0, 16383) || !whole(g.from[1], 0, 16383) || !whole(g.from[2], 0, 3)) return err('ground: from is [x, y, plane]');
    if (!Array.isArray(g.size) || g.size.length !== 2 || !g.size.every((v) => whole(v, 2, SCENE_LIMITS.ground))) return err(`ground: size is [w, h], 2..${SCENE_LIMITS.ground} each`);
    if (g.at !== undefined && !isAt(g.at)) return err('ground: at is [x, y]');
    if (g.fade !== undefined && !whole(g.fade, 0, SCENE_LIMITS.ground)) return err('ground: fade is whole tiles');
    if (g.place !== undefined) {
      if (!Array.isArray(g.place) || g.place.length !== 2 || !whole(g.place[0], 0, 16383) || !whole(g.place[1], 0, 16383)) return err('ground: place is a map tile [x, y]');
      if (data.fixed) return err('ground: place is not for a fixed scene');
    }
    if (g.view !== undefined && !(whole(g.view, 0, 3) && g.place !== undefined)) return err('ground: view is 0..3, with place');
    if (g.open !== undefined && !(typeof g.open === 'boolean' && g.place !== undefined)) return err('ground: open is a boolean, with place');
  }
  if (data.crowd !== undefined) {
    // A deck entry is checked as an actor's player + look.
    const lookCheck = (player: unknown, look: unknown): string | null => {
      const r = parseScene({ loop: 1, actors: [{ id: 'c', player, at: [0, 0], ...(look !== undefined ? { look } : {}) }] });
      return 'error' in r ? r.error : null;
    };
    const e = crowdError(data.crowd, data.fixed === true, lookCheck);
    if (e) return err(e);
  }
  if (data.camera !== undefined) {
    const e = cameraError(data.camera);
    if (e) return err(e);
  }
  if ((data.crowd as { grow?: unknown } | undefined)?.grow === true && data.camera === undefined) return err('crowd: grow needs a camera');
  for (const [i, s] of (sprites as unknown[]).entries()) {
    const w = `sprites[${i}]`;
    if (!isObj(s)) return err(`${w}: not an object`);
    const e = named('sprite', s, w);
    if (e) return err(e);
    if (!isId(s.sprite)) return err(`${w}: sprite is a sprite id`);
    if (s.frames !== undefined && !(Array.isArray(s.frames) && s.frames.length >= 1 && s.frames.length <= 32 && s.frames.every(isId))) return err(`${w}: frames is 1..32 frame indices`);
    if (s.frameMs !== undefined && !(Number.isInteger(s.frameMs) && (s.frameMs as number) >= 20 && (s.frameMs as number) <= 10000)) return err(`${w}: frameMs is 20..10000`);
    if (s.once !== undefined && typeof s.once !== 'boolean') return err(`${w}: once is a boolean`);
    if ((s.at === undefined) === (s.on === undefined)) return err(`${w}: exactly one of at or on`);
    if (s.at !== undefined && !isAt(s.at)) return err(`${w}: at is [x, y]`);
  }
  // References last: every prop is named by now.
  const isActor = (v: unknown, boss: boolean): boolean => typeof v === 'string' && ((boss && v === 'boss') || ids.get(v) === 'actor');
  const faceOk = (f: unknown): boolean => f === undefined || f === 'viewer' || isActor(f, true) || (Number.isInteger(f) && (f as number) >= 0 && (f as number) < 2048);
  for (const [i, a] of (actors as Record<string, unknown>[]).entries()) if (!faceOk(a.face) || a.face === a.id) return err(`actors[${i}]: face is viewer, boss, another actor or 0..2047`);
  const besideOf = new Map((actors as Record<string, unknown>[]).map((a) => [a.id, a.beside]));
  for (const [i, a] of (actors as Record<string, unknown>[]).entries()) {
    if (a.beside === undefined) continue;
    const kind = typeof a.beside === 'string' ? ids.get(a.beside) : undefined;
    if (a.beside !== 'boss' && ((kind !== 'loc' && kind !== 'actor') || a.beside === a.id || besideOf.get(a.beside) !== undefined)) return err(`actors[${i}]: beside names boss, a loc or another actor that stands on its own`);
    if (a.path !== undefined) return err(`actors[${i}]: beside and path do not mix`);
  }
  const followers = new Set<string>();
  for (const [i, a] of (actors as Record<string, unknown>[]).entries()) {
    if (a.followTiles !== undefined && !(Array.isArray(a.followTiles) && a.followTiles.length <= SCENE_LIMITS.followTiles && a.followTiles.every(isAt) && a.follows !== undefined)) {
      return err(`actors[${i}]: followTiles is up to ${SCENE_LIMITS.followTiles} [x, y] of a follower`);
    }
    if (a.follows === undefined) continue;
    if (!isActor(a.follows, false) || a.follows === a.id || (actors as Record<string, unknown>[]).some((b) => b.id === a.follows && b.follows !== undefined)) {
      return err(`actors[${i}]: follows names another actor that is no follower`);
    }
    if (a.path !== undefined || a.beside !== undefined || data.fixed === true) return err(`actors[${i}]: a follower has no path or beside, in no fixed scene`);
    followers.add(a.id as string);
  }
  for (const [i, s] of (sprites as Record<string, unknown>[]).entries()) if (s.on !== undefined && !isActor(s.on, true)) return err(`sprites[${i}]: on names no actor`);
  if (data.follow !== undefined) {
    const e = followError(data.follow, data.fixed === true, (id) => isActor(id, false));
    if (e) return err(e);
  }
  const pathed = new Set((actors as Record<string, unknown>[]).filter((a) => a.path !== undefined).map((a) => a.id as string));
  const players = new Set((actors as Record<string, unknown>[]).filter((a) => a.player !== undefined).map((a) => a.id as string));
  for (const [i, s] of (steps as unknown[]).entries()) {
    const w = `steps[${i}]`;
    if (!isObj(s)) return err(`${w}: not an object`);
    if (!Number.isInteger(s.at) || (s.at as number) < 0 || (s.at as number) >= L) return err(`${w}: at is 0..loop-1`);
    if (s.actor !== undefined && !isActor(s.actor, true)) return err(`${w}: actor names no actor`);
    if (s.by !== undefined && !isActor(s.by, false)) return err(`${w}: by names no scene actor`);
    const needsActor = s.seq !== undefined || s.spot !== undefined || s.face !== undefined || s.fade !== undefined || s.move !== undefined || s.overhead !== undefined
      || s.wear !== undefined || s.hit !== undefined;
    if (needsActor && s.actor === undefined) return err(`${w}: seq, spot, face, fade, move, overhead, wear and hit need an actor`);
    if (s.move !== undefined && followers.has(s.actor as string)) return err(`${w}: a follower takes no move`);
    if (s.wear !== undefined) {
      if (!(Array.isArray(s.wear) && s.wear.length <= 12 && s.wear.every(isId))) return err(`${w}: wear is up to 12 item ids`);
      if (!players.has(s.actor as string)) return err(`${w}: wear is for a player actor`);
    }
    if (s.hit !== undefined) {
      const h = s.hit;
      if (!isObj(h) || !(Number.isInteger(h.amount) && (h.amount as number) >= 0 && (h.amount as number) <= 999) || (h.kind !== undefined && !(typeof h.kind === 'string' && Object.hasOwn(HITMARK, h.kind)))) {
        return err(`${w}: hit is { amount 0..999, kind? ${Object.keys(HITMARK).join(' | ')} }`);
      }
    }
    if (s.overhead !== undefined && !(s.overhead === null || isOverhead(s.overhead))) return err(`${w}: overhead is a headicon name or null`);
    if (s.overhead !== undefined && s.actor === 'boss') return err(`${w}: the boss takes no overhead`);
    if (s.form !== undefined && !(isId(s.form) && s.actor === 'boss')) return err(`${w}: form is an npc id on the boss`);
    if (s.seq !== undefined && !(isId(s.seq) || s.seq === 'attack' || s.seq === 'death')) return err(`${w}: seq is a seq id, 'attack' or 'death'`);
    if (s.spot !== undefined && !spotOk(s.spot)) return err(`${w}: spot is { id, height, delay? 0..${SCENE_LIMITS.spotDelay} }`);
    if (!faceOk(s.face)) return err(`${w}: face is viewer, boss, an actor or 0..2047`);
    if (s.projectile !== undefined) {
      const p = s.projectile;
      if (!isObj(p) || !isId(p.id) || !(isActor(p.to, true) || isAt(p.to)) || !(Number.isInteger(p.ticks) && (p.ticks as number) >= 1 && (p.ticks as number) <= 20)) return err(`${w}: projectile is { id, to, ticks 1..20 }`);
      if ((s.actor === undefined) === (p.from === undefined) || (p.from !== undefined && !isAt(p.from))) return err(`${w}: projectile flies from the step's actor or from a tile, one of the two`);
      for (const k of ['startHeight', 'endHeight', 'slope'] as const) if (p[k] !== undefined && !(Number.isInteger(p[k]) && Math.abs(p[k] as number) <= 2048)) return err(`${w}: projectile ${k} is a whole number`);
      if (p.delay !== undefined && !(Number.isInteger(p.delay) && (p.delay as number) >= 0 && (p.delay as number) < (p.ticks as number) * CYCLES_PER_TICK)) return err(`${w}: projectile delay is 0..ticks x ${CYCLES_PER_TICK} - 1 client cycles`);
      if (p.cycles !== undefined && !(Number.isInteger(p.cycles) && (p.cycles as number) > ((p.delay as number | undefined) ?? 0) && (p.cycles as number) <= (p.ticks as number) * CYCLES_PER_TICK)) return err(`${w}: projectile cycles is over its delay, up to ticks x ${CYCLES_PER_TICK}`);
      if (p.progress !== undefined && !(Number.isInteger(p.progress) && (p.progress as number) >= 0 && (p.progress as number) <= 2048)) return err(`${w}: projectile progress is 0..2048`);
    }
    if (s.mapAnim !== undefined) {
      const m = s.mapAnim;
      if (!isObj(m) || !isId(m.id) || !isAt(m.at) || (m.height !== undefined && !Number.isInteger(m.height))
        || (m.delay !== undefined && !(Number.isInteger(m.delay) && (m.delay as number) >= 0 && (m.delay as number) <= 600))) return err(`${w}: mapAnim is { id, at, height?, delay? 0..600 }`);
    }
    if (s.move !== undefined) {
      const m = s.move;
      if (!isObj(m) || !isAt(m.to) || (m.run !== undefined && typeof m.run !== 'boolean') || (m.click !== undefined && typeof m.click !== 'boolean')
        || (m.exact !== undefined && (!Number.isInteger(m.exact) || (m.exact as number) < 1 || (m.exact as number) > SCENE_LIMITS.exact))) return err(`${w}: move is { to: [x, y], run?, click?, exact? }`);
      if (pathed.has(s.actor as string)) return err(`${w}: move is for a scene actor with no path, or the boss`);
      if (s.actor === 'boss' && data.fixed) return err(`${w}: the boss cannot move in a fixed scene`);
    }
    if (s.marks !== undefined) {
      const m = s.marks;
      const rgb = (c: unknown): boolean => Array.isArray(c) && c.length === 3 && c.every((v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 255);
      if (!isObj(m) || !Array.isArray(m.tiles) || m.tiles.length < 1 || m.tiles.length > SCENE_LIMITS.marks || !m.tiles.every(isAt)
        || !(Number.isInteger(m.ticks) && (m.ticks as number) >= 1 && (m.ticks as number) <= 20) || (m.colour !== undefined && !rgb(m.colour))) {
        return err(`${w}: marks is { tiles: 1..${SCENE_LIMITS.marks} [x, y], ticks 1..20, colour? [r, g, b] }`);
      }
    }
    for (const k of ['show', 'hide'] as const) {
      const v = s[k];
      if (v !== undefined && !(Array.isArray(v) && v.every((x) => typeof x === 'string' && (ids.has(x) || x === 'boss')))) return err(`${w}: ${k} names no prop`);
    }
    if (s.fade !== undefined) {
      const f = s.fade;
      const alpha = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 255;
      if (!isObj(f) || !alpha(f.to) || (f.from !== undefined && !alpha(f.from)) || !(Number.isInteger(f.ticks) && (f.ticks as number) >= 0 && (f.ticks as number) <= SCENE_LIMITS.loop)) return err(`${w}: fade is { from? 0..255, to 0..255, ticks }`);
      if (s.actor === 'boss') return err(`${w}: the boss cannot fade`);
    }
  }
  return { scene: data as unknown as StageScene };
}

/** Default player movement seqs: human_ready 808, walk 819 / 820 back / 821 left / 822 right, run 824, turn 823. */
export const PLAYER_SEQS = { stand: 808, walk: 819, back: 820, left: 821, right: 822, run: 824, turn: 823 } as const;

/** What the scene needs loaded: npcs, item objs, locs, seqs, spotanims, sprites (the default kits come from the caller). */
export function sceneManifest(s: StageScene, kits: readonly number[], bas?: (weapon: number) => SceneBas | undefined): AssetManifest {
  const npcs = new Set<number>(), objs = new Set<number>(), seqs = new Set<number>(Object.values(PLAYER_SEQS)), spots = new Set<number>();
  for (const a of s.actors ?? []) {
    if (a.npc !== undefined) npcs.add(a.npc);
    for (const o of a.player ?? []) objs.add(o);
    if (a.seq !== undefined) seqs.add(a.seq);
    if (a.spot) spots.add(a.spot.id);
  }
  for (const l of s.crowd?.looks ?? []) for (const o of l.player ?? []) objs.add(o);
  for (const q of s.crowd?.emotes ?? []) seqs.add(q);
  for (const i of s.items ?? []) {
    objs.add(i.item);
    if (i.npc !== undefined) npcs.add(i.npc);
  }
  for (const l of [...(s.locs ?? []), ...(s.arenaLocs ?? [])]) for (const a of l.anims ?? []) if (a.seq >= 0) seqs.add(a.seq);
  const sprites = new Set((s.sprites ?? []).map((p) => p.sprite));
  if ((s.actors ?? []).some((a) => a.overhead)) sprites.add(HEADICONS_PRAYER);
  for (const st of s.steps ?? []) {
    if (typeof st.seq === 'number') seqs.add(st.seq);
    if (st.spot) spots.add(st.spot.id);
    if (st.projectile) spots.add(st.projectile.id);
    if (st.mapAnim) spots.add(st.mapAnim.id);
    if (st.move && st.move.click !== false && !st.move.exact && st.actor !== 'boss') sprites.add(CROSS);
    if (st.overhead) sprites.add(HEADICONS_PRAYER);
    for (const o of st.wear ?? []) objs.add(o);
    if (st.hit) sprites.add(HITMARK[hitKind(st.hit)]);
    if (st.form !== undefined) npcs.add(st.form);
  }
  // Every worn item's movement seqs (wear positions are unknown before the objs load; a non-weapon gives the defaults).
  if (bas) {
    for (const o of objs) {
      const b = bas(o);
      if (b) for (const q of [b.ready ?? -1, b.turn, b.walk, b.walkBack, b.walkLeft, b.walkRight, b.run]) if (q >= 0) seqs.add(q);
    }
  }
  const g = s.ground;
  const hits = (s.steps ?? []).some((st) => st.hit);
  const bodies = [...(s.actors ?? []), ...(s.crowd?.looks ?? [])].flatMap((a) => (a.look ? [a.look] : []));
  return {
    npcs: [...npcs], objs: [...objs], seqs: [...seqs], spotAnims: [...spots],
    kits: [...new Set([...kits, ...(bodies.length ? [...LOOK_KITS, ...bodies.flatMap(lookKits)] : [])])], ...(hits ? { fonts: [SPLAT_FONT] } : {}),
    locs: [...new Set([...(s.locs ?? []), ...(s.decor ?? [])].map((l) => l.loc))], sprites: [...sprites],
    ...(g && !g.place ? { floors: regionsUnder({ x: g.from[0], y: g.from[1] }, g.size[0], g.size[1]) } : {}),
    ...(g?.place ? { places: [{ from: { x: g.from[0], y: g.from[1], plane: g.from[2] }, w: g.size[0], h: g.size[1] }] } : {}),
  };
}

/** The front ring slot a scene plays in front of. */
export interface SceneAnchor {
  /** Its SW tile, size in tiles and orientation (JAU11, facing out of the ring toward the camera). */
  readonly tile: Tile;
  readonly size: number;
  readonly orientation: number;
  /** Its actor key in the stage snapshot. */
  readonly key: ActorKey;
  /** Its first showcase seq (step seq 'attack'), -1 = none. */
  readonly attackSeq: number;
  /** Every attack seq it has (step seq 'attack' draws one per attack, seeded); absent = only `attackSeq`. */
  readonly attackSeqs?: readonly number[];
  /** Its despawn (death) seq (step seq 'death'), -1 or absent = none. */
  readonly deathSeq?: number;
  /**
   * Whether a world tile of the boss's arena can be walked on (no wall, rock or pool there); absent = every tile.
   * An actor placed or sent to a tile that is not stands on the nearest one that is (`standable`).
   */
  readonly floor?: (x: number, y: number) => boolean;
  /** World tiles per scene tile when the scene sets no scale: the stage's own (sceneScale). */
  readonly scale: number;
  /** Footprint size (tiles) row 0 stands clear of, about the slot's centre; default `size` (a fixed scene: the biggest slot's). */
  readonly clear?: number;
}

/**
 * The stage's scene scale: whole tiles per scene tile so a player (about PLAYER_TOP units tall) stands about half
 * the tallest ring boss's height (own value, by eye); 1..SCENE_LIMITS.scale. The ring's one camera is framed on its tallest
 * boss, so at 1x a player beside a big boss is a few pixels tall.
 */
export function sceneScale(tallest: number, share = 0.5): number {
  return Math.max(1, Math.min(SCENE_LIMITS.scale, Math.round((tallest * share) / PLAYER_TOP)));
}
/**
 * Embed `fit=front`: the camera is fitted to the front slot itself, so a scene there is scaled against that slot
 * alone: a real-size player (1x) until it would stand under about this share of the slot's height. Own value, by eye.
 */
export const FRONT_SCENE_SHARE = 0.35;

/** A scene prop's standing cylinder, units from the slot's axis: x to the viewer's right, z toward the viewer. */
export interface ScenePropExtent {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly top: number;
  /** A move's target tile: an actor only passes through, so a camera keeps it in view without centring on it. */
  readonly loose?: boolean;
  /** A player actor's own tile. */
  readonly actor?: boolean;
  /** A tile a `marks` step marks. */
  readonly mark?: boolean;
  /** A `frame` / `frameTall` tile (sceneProps `tall`). */
  readonly frame?: boolean;
  /** A prop of a framed scene, centred on but not fitted (sceneProps `aim`). */
  readonly aim?: boolean;
}

/**
 * Where a scene's props stand round a slot `size` tiles wide at `k` world tiles per scene tile (sceneTile's
 * offsets, before its whole-tile rounding), as cylinders a camera fit can cover. Hidden props count too (they show
 * later in the loop), as does every tile of a walk path. Npc heights are not known here: a player's at the npc's
 * size. A loc is its posed model (`locExtent`, at least a player) once loaded. Sprites are flat overlay art and are left out.
 * Marked tiles come flagged `mark` (frontView fits them only on a tall stage). `tall`: `frameTall` before `frame`,
 * its tiles flagged `frame`, and with `aim` the props after them flagged `aim` (centred on, not fitted).
 */
export function sceneProps(
  s: StageScene, size: number, k: number, npcSize: (id: number) => number = () => 1, locExtent: (id: number) => { radius: number; top: number } | undefined = () => undefined,
  snap: { x: number; z: number } = { x: 0, z: 0 }, tall = false, aim = false,
): ScenePropExtent[] {
  const T = 128, out: ScenePropExtent[] = [];
  const at = (a: SceneAt, radius: number, top: number, loose = false, actor = false, mark = false): void => {
    out.push({ x: a[0] * k * T + snap.x, z: (size / 2 + k / 2 + a[1] * k) * T + snap.z, radius, top, ...(loose ? { loose } : {}), ...(actor ? { actor } : {}), ...(mark ? { mark } : {}) });
  };
  const frame = (tall && s.frameTall) || s.frame;
  if (frame) {
    for (const a of frame) at(a, 64 * k, PLAYER_TOP * k);
    if (!tall) return out;
    const framed = out.map((p) => ({ ...p, frame: true }));
    if (!aim) return framed;
    const props = sceneProps({ ...s, frame: undefined, frameTall: undefined }, size, k, npcSize, locExtent, snap);
    return [...framed, ...props.filter((p) => !p.loose).map((p) => ({ ...p, aim: true }))];
  }
  for (const st of s.steps ?? []) for (const a of st.marks?.tiles ?? []) at(a, 64 * k, 0, false, false, true);
  const unfit = new Set((s.actors ?? []).filter((a) => a.fit === false).map((a) => a.id));
  for (const a of s.actors ?? []) {
    if (unfit.has(a.id)) continue;
    const n = a.npc === undefined ? 1 : Math.max(1, npcSize(a.npc));
    for (const p of a.path?.length ? a.path : [a.at]) at(p, n * 64 * k, Math.max(PLAYER_TOP, n * T) * k, false, a.player !== undefined);
  }
  // A boss move's `to` is an offset from its home, not a scene tile.
  for (const st of s.steps ?? []) if (st.move && st.actor !== 'boss' && !unfit.has(st.actor ?? '')) at(st.move.to, 64 * k, PLAYER_TOP * k, true);
  for (const it of s.items ?? []) {
    const top = ((it.height ?? 96) + 64) * k, r = 32 * k * ((it.scale ?? 128) / 128);
    const o = it.orbit;
    if (!o) {
      at(it.at, r, top);
      continue;
    }
    // An orbit fills its circle round the actor, scene tile or (around the boss) the slot's middle.
    const ar = o.around;
    const c: SceneAt | null = typeof ar !== 'string' ? ar : ar === 'boss' ? null : (s.actors ?? []).find((a) => a.id === ar)?.at ?? it.at;
    if (c) at(c, o.radius * k * T + r, top);
    else out.push({ x: 0, z: 0, radius: o.radius * k * T + r, top });
  }
  for (const l of s.locs ?? []) {
    if (l.fit === false) continue;
    const e = locExtent(l.loc);
    at(l.at, Math.max(64, e?.radius ?? 0) * k, Math.max(PLAYER_TOP, e?.top ?? 0) * k);
  }
  if (s.crowd) for (const a of crowdCorners(s.crowd)) at(a, 64 * k, PLAYER_TOP * k);
  return out;
}
/** A player's model height, units (human_ready pose, about 1.6 tiles). */
export const PLAYER_TOP = 200;

/**
 * World tile of a scene offset at `k` world tiles per scene tile: x to the viewer's right, y toward the viewer,
 * y 0 = the row just in front of the slot.
 */
export function sceneTile(a: Pick<SceneAnchor, 'tile' | 'size' | 'orientation' | 'clear'>, at: SceneAt, k = 1, w = 1, h = w): Tile {
  const ang = (a.orientation * Math.PI) / 1024;
  // Facing vector (0 = south) and the viewer's right, who looks back along it.
  const fx = -Math.sin(ang), fy = -Math.cos(ang);
  const rx = -fy, ry = fx;
  const cx = a.tile.x + a.size / 2, cy = a.tile.y + a.size / 2;
  const d = (a.clear ?? a.size) / 2 + k / 2 + at[1] * k;
  const x = at[0] * k;
  // The SW tile of a w x h footprint whose centre is nearest the point (size 1: the tile under it).
  return { x: Math.floor(cx + fx * d + rx * x - w / 2 + 0.5), y: Math.floor(cy + fy * d + ry * x - h / 2 + 0.5), plane: a.tile.plane };
}

/** The exact world point (fractional tiles) of a scene offset, as sceneTile before its rounding. */
/**
 * Where the scene's tiles are drawn against the exact offsets `sceneProps` fits (units, x to the viewer's right, z
 * toward the viewer): an actor stands in the middle of the world tile `sceneTile` rounds to, so beside a slot of even
 * size every tile is half a tile off its exact point, the same for all of them. The fit adds it, so the camera
 * centres what is drawn.
 */
export function sceneSnap(a: Pick<SceneAnchor, 'tile' | 'size' | 'orientation' | 'clear'>, k = 1): { x: number; z: number } {
  const t = sceneTile(a, [0, 0], k), p = scenePoint(a, [0, 0], k);
  const ang = (a.orientation * Math.PI) / 1024;
  const fx = -Math.sin(ang), fy = -Math.cos(ang);
  const dx = t.x + 0.5 - p.x, dy = t.y + 0.5 - p.y;
  return { x: (dx * -fy + dy * fx) * 128, z: (dx * fx + dy * fy) * 128 };
}

export function scenePoint(a: Pick<SceneAnchor, 'tile' | 'size' | 'orientation' | 'clear'>, at: SceneAt, k = 1): { x: number; y: number } {
  const ang = (a.orientation * Math.PI) / 1024;
  const fx = -Math.sin(ang), fy = -Math.cos(ang);
  const d = (a.clear ?? a.size) / 2 + k / 2 + at[1] * k, x = at[0] * k;
  return { x: a.tile.x + a.size / 2 + fx * d - fy * x, y: a.tile.y + a.size / 2 + fy * d + fx * x };
}

/**
 * Where an actor stands to work on a footprint (SW `foot`, `w` x `h` world tiles, drawn `k` times bigger about its
 * centre) as in the game: on the tile next to its edge, on the side toward `want` (the actor's own tile), and the
 * orientation (JAU11) facing the footprint's centre.
 */
export function besideTile(foot: Tile, w: number, h: number, k: number, want: Tile): { tile: Tile; orientation: number } {
  const cx = foot.x + w / 2, cy = foot.y + h / 2;
  const hx = (w * k) / 2, hy = (h * k) / 2;
  const px = want.x + 0.5, py = want.y + 0.5;
  const dx = px - cx, dy = py - cy;
  const clamp = (v: number, c: number, half: number): number => Math.min(c + Math.max(0, half - k / 2), Math.max(c - Math.max(0, half - k / 2), v));
  // The side the actor's own tile is furthest out on, edge distances scaled by the footprint's half sizes.
  const onX = Math.abs(dx) / hx >= Math.abs(dy) / hy;
  const x = onX ? cx + Math.sign(dx || -1) * (hx + k / 2) : clamp(px, cx, hx);
  const y = onX ? clamp(py, cy, hy) : cy + Math.sign(dy || -1) * (hy + k / 2);
  const tile = { x: Math.floor(x), y: Math.floor(y), plane: foot.plane };
  // JAU11: 0 south, 512 west, 1024 north, 1536 east.
  const orientation = Math.round((Math.atan2(-(cx - tile.x - 0.5), -(cy - tile.y - 0.5)) * 1024) / Math.PI) & 2047;
  return { tile, orientation };
}

/**
 * How close two scene actors may stand before one draws over the other, in tiles (times the scene's scale): across
 * the view (viewer's right) and along it (toward the viewer). Own values, by geometry: a player is about 1.6 tiles
 * tall and the stage pitch is 25 degrees or more, so a player under 3.5 tiles behind another in the same column
 * shows behind him.
 */
export const SCENE_CLASH = { lateral: 0.7, depth: 3.5 } as const;

/** Unit vectors of a slot's facing (toward the viewer) and the viewer's right, in world tiles. */
function viewAxes(orientation: number): { fx: number; fy: number; rx: number; ry: number } {
  const ang = (orientation * Math.PI) / 1024;
  const fx = -Math.sin(ang), fy = -Math.cos(ang);
  return { fx, fy, rx: -fy, ry: fx };
}

/** Two actors' tiles share a tile or stand so that one hides part of the other, seen from a slot facing `orientation`. */
export function sceneClash(a: Tile, b: Tile, orientation: number, k = 1): boolean {
  if (a.x === b.x && a.y === b.y) return true;
  const v = viewAxes(orientation), dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs(dx * v.rx + dy * v.ry) < SCENE_CLASH.lateral * k && Math.abs(dx * v.fx + dy * v.fy) < SCENE_CLASH.depth * k;
}

/**
 * The tile itself when `floor` allows it, else the nearest tile that does (searched ring by ring, up to 6 away) not
 * clashing with `taken`; the tile itself when nothing near qualifies.
 */
export function standable(
  t: Tile, floor: (x: number, y: number) => boolean, taken: readonly Tile[] = [], orientation = 0, k = 1,
): Tile {
  const free = (c: Tile): boolean => floor(c.x, c.y) && !taken.some((p) => sceneClash(p, c, orientation, k));
  if (free(t)) return t;
  for (let r = 1; r <= 6; r++) {
    let best: Tile | null = null, score = Infinity;
    for (let x = t.x - r; x <= t.x + r; x++) {
      for (let y = t.y - r; y <= t.y + r; y++) {
        if (Math.max(Math.abs(x - t.x), Math.abs(y - t.y)) !== r) continue;
        const c = { x, y, plane: t.plane };
        const d = (x - t.x) ** 2 + (y - t.y) ** 2;
        if (d < score && free(c)) (best = c), (score = d);
      }
    }
    if (best) return best;
  }
  return t;
}

/** Rings of tiles round a footprint searched for a free melee spot (1 = touching it). */
const BESIDE_RINGS = 4;

/**
 * Tiles for the actors standing beside the boss (SW `foot`, `size` tiles a side), one each in `wants` order (each
 * actor's own tile picks the side), none clashing with another or with `taken` (the other actors' tiles): first the
 * side tiles (melee distance; the far side is hidden behind the boss and left out, and so is the near side of a boss
 * under 3 tiles, which a player there would hide), then the corners, then tiles
 * further out, nearest the actor's own tile first. Each faces the footprint's centre.
 */
export function besideBossTiles(
  foot: Tile, size: number, orientation: number, wants: readonly Tile[], taken: readonly Tile[], k = 1,
  floor?: (x: number, y: number) => boolean,
): { tile: Tile; orientation: number }[] {
  const v = viewAxes(orientation);
  const cx = foot.x + size / 2, cy = foot.y + size / 2;
  const cands: { tile: Tile; tier: number }[] = [];
  for (let r = 1; r <= BESIDE_RINGS; r++) {
    for (let x = foot.x - r; x < foot.x + size + r; x++) {
      for (let y = foot.y - r; y < foot.y + size + r; y++) {
        const ox = x < foot.x ? foot.x - x : x >= foot.x + size ? x - foot.x - size + 1 : 0;
        const oy = y < foot.y ? foot.y - y : y >= foot.y + size ? y - foot.y - size + 1 : 0;
        if (Math.max(ox, oy) !== r) continue;
        // Depth from the boss's centre toward the viewer: nothing past the footprint's back row.
        if (floor && !floor(x, y)) continue;
        const depth = (x + 0.5 - cx) * v.fx + (y + 0.5 - cy) * v.fy;
        if (depth < -(size - 1) / 2 - 0.01) continue;
        // A boss under 3 tiles is about a player's height: nobody stands right in front of it, hiding it.
        const lateral = (x + 0.5 - cx) * v.rx + (y + 0.5 - cy) * v.ry;
        if (size < 3 && depth > 0 && Math.abs(lateral) < size / 2 + SCENE_CLASH.lateral - 0.5) continue;
        cands.push({ tile: { x, y, plane: foot.plane }, tier: r === 1 && Math.min(ox, oy) === 0 ? 0 : r });
      }
    }
  }
  const placed = [...taken];
  return wants.map((want) => {
    let best: Tile | null = null, score = Infinity;
    for (const c of cands) {
      const d2 = (c.tile.x - want.x) ** 2 + (c.tile.y - want.y) ** 2;
      const s = c.tier * 1e6 + d2;
      if (s >= score || placed.some((p) => sceneClash(p, c.tile, orientation, k))) continue;
      best = c.tile;
      score = s;
    }
    const tile = best ?? besideTile(foot, size, size, 1, want).tile;
    placed.push(tile);
    return { tile, orientation: Math.round((Math.atan2(-(cx - tile.x - 0.5), -(cy - tile.y - 0.5)) * 1024) / Math.PI) & 2047 };
  });
}

/** A sprite to draw this frame: over an actor's head or centred on a tile, frames timed from `startCycle`. */
export interface SceneSpriteView {
  readonly sprite: number;
  readonly frames: readonly number[];
  readonly frameMs: number;
  readonly once: boolean;
  readonly startCycle: number;
  readonly tile: Tile | null;
  readonly on: ActorKey | null;
  /** Drawn size, 1 = the sprite's own pixels (the scene's scale). */
  readonly scale: number;
}

/** A hitsplat over an actor (step `hit`), at the model's mid height as the game's. */
export interface SceneSplatView {
  readonly on: ActorKey;
  readonly kind: HitsplatKind;
  readonly value: number;
  readonly startCycle: number;
  /** Drawn size, 1 = the sprite's own pixels (the scene's scale; 1 on the boss). */
  readonly scale: number;
}

/** A health bar over an actor (actor `hp`), the share of its hitpoints left. */
export interface SceneBarView {
  readonly on: ActorKey;
  readonly ratio: number;
  /** Drawn size, 1 = the game's 30 x 5 px bar (the scene's scale). */
  readonly scale: number;
}

/** Ticks a health bar stays up after the last hit (the game's 6 s). */
export const SCENE_BAR_TICKS = 10;

/** One tick of the scene: views to add to the stage snapshot, and what the front boss does. */
export interface SceneFrame {
  readonly tick: number;
  readonly actors: readonly ActorView[];
  readonly projectiles: readonly ProjectileView[];
  readonly mapAnims: readonly MapAnimView[];
  readonly locs: readonly LocView[];
  readonly objs: readonly ObjView[];
  readonly sprites: readonly SceneSpriteView[];
  readonly marks: readonly SceneMarkView[];
  /** Hitsplats still showing this tick (a frame draws those under SCENE_SPLAT_CYCLES old), oldest first. */
  readonly splats: readonly SceneSplatView[];
  /** Health bars showing this tick. */
  readonly bars: readonly SceneBarView[];
  /** The scene's ground patch (the same object every tick), null = none. */
  readonly ground: GroundView | null;
  /** The scene's crowd (the same object every tick), null = none. */
  readonly crowd: CrowdView | null;
  /** Its screens shown this tick (the same objects every tick); absent = none. */
  readonly screens?: readonly ScreenView[];
  /** The arena's animated objects' seqs this tick (`arenaLocs`, at rest ones left out); absent = none. */
  readonly arenaLocs?: GroundView['liveSeqs'];
  readonly boss: {
    readonly actionSeq: SeqPlay | null; readonly spotAnims: readonly ActorSpotAnim[]; readonly facing: ActorKey | null;
    /** Where its `move` steps have it this tick (null = it stands at home): drawn over the ring's own placement. */
    readonly move: Pick<ActorView, 'tile' | 'prevTile' | 'moveMode' | 'steps' | 'forceMove'> & { readonly orientation?: number } | null;
    /** The npc it is drawn as this tick (`form` steps), null = its own. */
    readonly form: number | null;
    /** Hidden by a `hide` step: not drawn. */
    readonly hidden: boolean;
  };
}

/** Cache lookups the scene player needs: an obj's wear positions, an npc's size and stand seq. */
export interface SceneDefs {
  obj(id: number): Pick<ObjDef, 'wearPos1' | 'wearPos2' | 'wearPos3'> | undefined;
  npc(id: number): { readonly size: number; readonly standSeq: number; readonly name: string } | undefined;
  /** A loc's footprint in tiles; absent or unknown = 1 x 1. */
  loc?(id: number): { readonly sizeX: number; readonly sizeY: number } | undefined;
  /** Default kits by body part and the wear position each sits under (the engine's). */
  readonly kits: readonly number[];
  readonly kitWearPos: readonly number[];
  /** A weapon's movement seqs (the sim's weapon data); absent = the default human ones. */
  bas?(weapon: number): SceneBas | undefined;
  /** A seq's movement rules (seq def ops 9 / 10 and its interleave / bone mask); absent or unknown = it stops for a step. */
  seq?(id: number): SeqMoveRule | undefined;
}

/** What decides whether a seq plays while its actor steps (the seq def's fields, -1 = unset). */
export interface SeqMoveRule {
  readonly precedenceAnimating: number;
  readonly priority: number;
  readonly interleave?: unknown;
  readonly boneMask?: unknown;
}

/**
 * Whether an action seq keeps playing over a step, as the game client decides it: a seq started on a tick its actor
 * steps goes by op 9, one started standing by op 10; 2 = it plays over the movement (the default with an interleave
 * order or bone mask), 0 = the client holds the mover still under it, 1 = the step wins. Only 2 plays here: the
 * scene's tiles are fixed per tick, so a held mover would fall behind its own steps.
 */
export function playsOverStep(d: SeqMoveRule | undefined, startedOnStep: boolean): boolean {
  if (!d) return false;
  const v = startedOnStep ? d.precedenceAnimating : d.priority;
  return (v === -1 ? (d.interleave || d.boneMask ? 2 : 0) : v) === 2;
}

/** A weapon's movement seqs, as the engine's weapon data names them. */
export interface SceneBas {
  /** Its stand seq; absent = the default human one. */
  readonly ready?: number;
  readonly turn: number;
  readonly walk: number;
  readonly walkBack: number;
  readonly walkLeft: number;
  readonly walkRight: number;
  readonly run: number;
}

/** Equipment slot name by wear position (the worn record keys; any unique key draws the same). */
const SLOT_OF_WEARPOS = ['head', 'cape', 'amulet', 'weapon', 'body', 'shield', 'arms', 'legs', 'hair', 'hands', 'feet', 'jaw', 'ring', 'ammo'];

/**
 * A player's look in these items: each in the slot of its wearPos1, the kits under any of their wear positions dropped.
 * `stand` = a seq looped in place of the weapon's ready seq (a skilling loop); undefined = the weapon's.
 */
export function sceneAppearance(items: readonly number[], defs: SceneDefs, stand: number | undefined, look?: SceneLook): PlayerAppearance {
  const worn: Record<string, number> = {};
  const covered = new Set<number>();
  let weapon: number | undefined;
  for (const id of items) {
    const d = defs.obj(id);
    const pos = d?.wearPos1 ?? -1;
    if (pos < 0) continue;
    worn[SLOT_OF_WEARPOS[pos] ?? `w${pos}`] = id;
    if (pos === 3) weapon = id;
    for (const w of [d!.wearPos1, d!.wearPos2, d!.wearPos3]) if (w >= 0) covered.add(w);
  }
  // Standing, turning, walking and running as the game does with that weapon (its BAS), as the fights do.
  const b = weapon !== undefined ? defs.bas?.(weapon) : undefined;
  // The body kits by part (hair, jaw, torso, arms, hands, legs, feet): the default male ones, or the look's.
  let kits = defs.kits;
  if (look) {
    const female = look.female === true;
    const hair = hairKit(look);
    const jaw = jawKit(look);
    kits = (female ? [hair, ...FEMALE_BODY] : defs.kits).map((k, i) => (i === 0 ? hair : i === 1 && jaw !== undefined ? jaw : k));
    // Torso, arms, hands, legs, feet are kit slots 2..6.
    const parts = female ? FEMALE_PARTS : MALE_PARTS;
    kits = kits.map((k, i) => (i >= 2 && i < 7 && look[PART_FIELDS[i - 2]!] !== undefined ? parts[i - 2]![look[PART_FIELDS[i - 2]!]!]! : k));
  }
  return {
    female: look?.female === true,
    kits: kits.map((k, i) => (covered.has(defs.kitWearPos[i]!) ? -1 : k)),
    worn: worn as PlayerAppearance['worn'],
    colors: [look?.hair ?? 0, look?.torsoColor ?? 0, look?.legsColor ?? 0, look?.feetColor ?? 0, look?.skin ?? 0],
    standSeq: stand ?? b?.ready ?? PLAYER_SEQS.stand, walkSeq: b?.walk ?? PLAYER_SEQS.walk, runSeq: b?.run ?? PLAYER_SEQS.run, turnSeq: b?.turn ?? PLAYER_SEQS.turn,
    walkBackSeq: b?.walkBack ?? PLAYER_SEQS.back, walkLeftSeq: b?.walkLeft ?? PLAYER_SEQS.left, walkRightSeq: b?.walkRight ?? PLAYER_SEQS.right,
  };
}

/** A closed loop of tiles filled in to single steps (diagonal first, then straight), as a player walks it. */
export function walkTiles(loop: readonly Tile[]): Tile[] {
  const out: Tile[] = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!, b = loop[(i + 1) % loop.length]!;
    let x = a.x, y = a.y;
    out.push(a);
    for (;;) {
      x += Math.sign(b.x - x);
      y += Math.sign(b.y - y);
      if (x === b.x && y === b.y) break;
      out.push({ x, y, plane: a.plane });
    }
  }
  return out;
}

/** A scene actor's move: from loop tick `at` toward world tile `to`, `stride` tiles a tick (2 = running); `exact` = an exact move of that many cycles, all of it on its tick. */
export interface SceneMove {
  readonly at: number;
  readonly to: Tile;
  readonly stride: number;
  readonly exact?: number;
}

/** The tiles from a to b one step at a time (diagonal first, then straight), a left out. */
export function lineTiles(a: Tile, b: Tile): Tile[] {
  const out: Tile[] = [];
  let x = a.x, y = a.y;
  while (x !== b.x || y !== b.y) {
    x += Math.sign(b.x - x);
    y += Math.sign(b.y - y);
    out.push({ x, y, plane: a.plane });
  }
  return out;
}

/**
 * Where an actor that opens the loop on `start` stands at loop tick `k` after its `moves` (in tick order): its tile,
 * the tile it stood on the tick before, the tiles it stepped this tick (empty = standing) and whether it runs. A
 * later move starts from wherever the one before had got to.
 */
export function moveAt(start: Tile, moves: readonly SceneMove[], k: number): { tile: Tile; prev: Tile; steps: Tile[]; run: boolean; exact?: number } {
  let cur = start;
  for (let j = 0; j < moves.length; j++) {
    const mv = moves[j]!;
    if (mv.at > k) break;
    const line = lineTiles(cur, mv.to);
    const next = moves[j + 1];
    if (next && next.at <= k) {
      const done = Math.min(line.length, (next.at - mv.at) * mv.stride);
      if (done) cur = line[done - 1]!;
      continue;
    }
    const done = Math.min(line.length, (k - mv.at + 1) * mv.stride), before = Math.min(line.length, (k - mv.at) * mv.stride);
    return { tile: done ? line[done - 1]! : cur, prev: before ? line[before - 1]! : cur, steps: line.slice(before, done), run: mv.stride > 1, ...(mv.exact && k === mv.at ? { exact: mv.exact } : {}) };
  }
  return { tile: cur, prev: cur, steps: [], run: false };
}

/** How far round a follower looks for a way to its owner when nothing straight toward him is free (tiles; own value). */
const FOLLOW_SEARCH = 12;
const STEPS8: readonly (readonly [number, number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
/**
 * A follower's (a pet's) tile each loop tick, as measured from recordings of a player's own pet (replays/community:
 * quests/OSRS-TheBloodMoonRises-4288, levi/OSRS-Yama-3285, misc/OSRS-Session-3153; 571 ticks): each tick it looks at
 * the tile its owner stood on at the end of the tick before, walks one tile and never runs. Orthogonally next to that
 * tile it stands still (380 of 380 ticks); anywhere else it steps toward it, diagonally first (100 of 143 steps, the
 * rest round walls) unless that would leave it diagonal to him (straight then, 4 of 4); on his tile it steps off (west, east, south,
 * north). Where that tile is not `free(k, tile)` it steps out of the way instead (the game lets him walk over it):
 * onto a free tile next to him, else the free one in reach nearest him. A scaled scene's actors are `unit` world tiles
 * a side: it takes up to `unit` one-tile steps a tick, so it keeps up and lines up with an owner off its grid.
 * `owner[k]` = his tile at loop tick k; index 0 of the result is `home`, which must be next to him unless `anyHome`
 * (a walk carried on from the end of the loop before). Null when it would have to stand where it may not.
 */
export function followerWalk(owner: readonly Tile[], home: Tile, unit: number, free: (k: number, t: Tile) => boolean, anyHome = false): Tile[] | null {
  const at = (t: Tile, dx: number, dy: number): Tile => ({ x: t.x + dx, y: t.y + dy, plane: t.plane });
  const same = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;
  const span = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  // Its block on his, sharing an edge with his, touching only at a corner.
  const over = (a: Tile, o: Tile): boolean => Math.abs(a.x - o.x) < unit && Math.abs(a.y - o.y) < unit;
  const side = (a: Tile, o: Tile): boolean => span(a, o) === unit && Math.min(Math.abs(a.x - o.x), Math.abs(a.y - o.y)) < unit;
  const sides = (o: Tile): Tile[] => [at(o, -unit, 0), at(o, unit, 0), at(o, 0, -unit), at(o, 0, unit)];
  if (!free(0, home) || (!anyHome && !side(home, owner[0]!))) return null;
  const out = [home];
  let cur = home;
  for (let k = 1; k < owner.length; k++) {
    const o = owner[k - 1]!;
    let next: Tile | undefined = cur;
    if (over(cur, o)) next = sides(o).find((t) => span(t, cur) <= unit && lineTiles(cur, t).every((s) => free(k, s))) ?? cur;
    else {
      // Steps left to a free tile next to him over free tiles (FOLLOW_SEARCH out): a step always takes one off it, so
      // it walks round walls (the game's pets do) and never back and forth along one.
      const dist = new Map<string, number>();
      let ring = sides(o).filter((t) => free(k, t));
      for (const t of ring) dist.set(`${t.x},${t.y}`, 0);
      for (let d = 1; d <= FOLLOW_SEARCH && ring.length; d++) {
        const nextRing: Tile[] = [];
        for (const c of ring) {
          for (const [dx, dy] of STEPS8) {
            const t = at(c, dx, dy), id = `${t.x},${t.y}`;
            if (dist.has(id) || over(t, o) || !free(k, t)) continue;
            dist.set(id, d);
            nextRing.push(t);
          }
        }
        ring = nextRing;
      }
      const left = (t: Tile): number => dist.get(`${t.x},${t.y}`) ?? Infinity;
      const subs: Tile[] = [];
      for (let n = 0; n < unit && !side(next, o); n++) {
        const c: Tile = next;
        const here = Math.min(left(c), ...STEPS8.map(([dx, dy]) => left(at(c, dx, dy)) + 1));
        const sx = Math.sign(o.x - c.x), sy = Math.sign(o.y - c.y), diag = at(c, sx, sy);
        const diagOk = sx !== 0 && sy !== 0 && !(span(diag, o) === unit && !side(diag, o));
        // Toward him, diagonally first, where that is on a shortest way; else any step on one.
        const step = [...(diagOk ? [diag] : []), at(c, sx, 0), at(c, 0, sy), ...STEPS8.map(([dx, dy]) => at(c, dx, dy))]
          .find((t) => !same(t, c) && left(t) === here - 1);
        if (!step || here === Infinity) break;
        subs.push((next = step));
      }
      // The tick's move is drawn straight to its end (lineTiles): if that line is not clear, only the first step.
      if (subs.length > 1 && !lineTiles(cur, next).every((t) => free(k, t))) next = subs[0]!;
    }
    if (!free(k, next)) {
      // Out of the way: a free tile next to him first, else the free tile in reach nearest him.
      const near: Tile[] = [];
      for (let dx = -unit; dx <= unit; dx++) for (let dy = -unit; dy <= unit; dy++) near.push(at(cur, dx, dy));
      near.sort((a, b) => span(a, owner[k]!) - span(b, owner[k]!));
      next = [...sides(owner[k]!), ...sides(o), ...near].find((t) => !same(t, cur) && span(t, cur) <= unit && !over(t, owner[k]!) && lineTiles(cur, t).every((s) => free(k, s)));
    }
    if (!next) return null;
    out.push(next);
    cur = next;
  }
  return out;
}

/** A tile marker to draw this frame (scene `marks`): a size x size world footprint from its SW tile, with its count. */
export interface SceneMarkView {
  readonly tile: Tile;
  readonly size: number;
  /** Ticks left until it goes, shown on it (1 on its last tick). */
  readonly count: number;
  readonly colour: readonly [number, number, number];
}
/** Default marker colour: orange-red. */
export const MARK_COLOUR: readonly [number, number, number] = [255, 90, 30];

/** The game's walk click cross: sprite CROSS frames 0-3 (4-7 = the red action cross), and how far before its tick it is clicked (cycles; own value). */
export const CLICK_FRAMES: readonly number[] = [0, 1, 2, 3];
export const CLICK_LEAD = 10;

/** First npc / player key a scene uses: past every ring slot (npc keys there are model indices). */
export const SCENE_NPC_KEY = 100000;

/**
 * Plays a scene in front of an anchor from engine tick `t0`: `frame(tick)` builds that tick's views, once per tick
 * (the same object for the same tick, so a frame loop reads it without allocating). `gen` numbers the play: each
 * play's actors draw under keys of their own, so the renderer's per-key movers (position, mid-walk, turn) never
 * carry an actor of one scene into the next. `carried` (a carry over: scene actor id -> the seq it was playing in the
 * scene before) plays on for that actor until its own first seq or step, so nobody snaps out of a gesture at the swap.
 */
export function createScenePlayer(scene: StageScene, anchor: SceneAnchor, defs: SceneDefs, t0: number, held = false, gen = 0, carried?: ReadonlyMap<string, SeqPlay>): {
  frame(tick: number): SceneFrame;
  /**
   * Start a held scene's clock at `tick`. Until then (and on any tick before the scene's first) `frame` is the
   * scene standing still as it opens: everyone on their own tile in their idle pose, no step played.
   */
  begin(tick: number): void;
  /**
   * A fixed scene: 'boss' is now this ring boss (the scene keeps its place and loop). With the engine tick, actors
   * re-placed for its size walk to their new tiles from the next tick; without it they are there at once.
   */
  bind(boss: Pick<SceneAnchor, 'key' | 'attackSeq' | 'attackSeqs' | 'deathSeq'> & { readonly size?: number }, tick?: number): void;
  /** The actor key each scene actor id draws under ('boss' = the bound boss). */
  readonly keys: ReadonlyMap<string, ActorKey>;
  /** The anchor's walkable test on the laid-out tiles (turned with the scene), absent = every tile. */
  readonly floor?: (x: number, y: number) => boolean;
} {
  const L = scene.loop;
  const start = scene.start ?? 0;
  const actors = scene.actors ?? [], steps = scene.steps ?? [];
  // A non-fixed scene is laid out facing the slot's nearest cardinal way and turned the rest as one piece by the
  // frame (sceneTurn, fixedCarry in main.ts): rounding scene tiles at the slot's own angle broke adjacency and step
  // lengths. A laid-out tile asks the floor for the tile it is drawn over. In a real place loc rotations and numeric
  // faces are map ones, turned with it.
  const placeTile = scene.ground?.place;
  if (!scene.fixed) {
    const d = sceneTurn(anchor.orientation), floor = anchor.floor;
    anchor = { ...anchor, orientation: placeOrientation(anchor.orientation) };
    if (floor && d !== 0) {
      const a = (d * Math.PI) / 1024, sn = Math.sin(a), cs = Math.cos(a);
      const mx = anchor.tile.x + anchor.size / 2, my = anchor.tile.y + anchor.size / 2;
      anchor = {
        ...anchor, floor: (x, y) => {
          const dx = x + 0.5 - mx, dy = y + 0.5 - my;
          return floor(Math.floor(mx + dx * cs + dy * sn), Math.floor(my - dx * sn + dy * cs));
        },
      };
    }
  }
  // The map turned so the viewer looks from its `view` side: quarter turns from the map to the world.
  const quarter = placeTile ? ((anchor.orientation >> 9) - (scene.ground?.view ?? 0)) & 3 : 0;
  // A loc's rotation turns with the map (a place) or with the slot's facing (rotation 0 = as on a south-facing slot),
  // so a scene loc faces the same way against the boss and its arena on every slot.
  const locTurn = placeTile ? quarter : Math.round(anchor.orientation / 512) & 3;
  const rot = (r = 0): number => (r + locTurn) & 3;
  // A scene's own numeric face is a map one in a place (a beside face is worked out in the world already).
  const mapFace = <T,>(f: T): T => (typeof f === 'number' ? (((f + quarter * 512) & 2047) as T) : f);
  const keyOf = new Map<string, ActorKey>([['boss', anchor.key]]);
  let np = gen * SCENE_LIMITS.actors, nn = np;
  for (const a of actors) keyOf.set(a.id, a.player ? `p${SCENE_NPC_KEY + np++}` : `n${SCENE_NPC_KEY + nn++}`);
  // World tiles per scene tile: positions, models, spotanim and item heights all grow with it. A place is real size.
  const K = placeTile ? 1 : scene.scale ?? anchor.scale, S = K * 128;
  const rawTileOf = (at: SceneAt): Tile => sceneTile(anchor, at, K);
  // A tile an actor walks to or stands on is one the arena's floor allows (anchor.floor): else the nearest that is.
  const floorOf = anchor.floor;
  const tileOf = (at: SceneAt): Tile => (floorOf ? standable(rawTileOf(at), floorOf) : rawTileOf(at));
  const up = (id: string, h: number): number => (id === 'boss' ? h : h * K);
  // A place: map offsets (from the `place` tile) to world tile offsets (from scene tile [0, 0]) and back, exact
  // for a cardinal turn (the patch's rule, emitGroundPatch).
  const c = [1, 0, -1, 0][quarter]!, s = [0, 1, 0, -1][quarter]!;
  const origin = sceneTile(anchor, [0, 0], K, K);
  const toWorld = (dx: number, dy: number): [number, number] => [dy * s + dx * c, dy * c - dx * s];
  const toMap = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  /**
   * The SW world tile of a footprint `w` x `h` (map sizes, before the place's turn) whose scene tile is `at`: its
   * centre near `at` (sceneTile), or in a place the map's own rule, `at` being its SW map tile.
   */
  const footTile = (at: SceneAt, w: number, h: number): Tile => {
    if (!placeTile) return (quarter & 1) === 1 ? sceneTile(anchor, at, K, h, w) : sceneTile(anchor, at, K, w, h);
    const t = sceneTile(anchor, at, K);
    const [dx, dy] = toMap(t.x - origin.x, t.y - origin.y);
    let x = Infinity, y = Infinity;
    for (const i of [0, w - 1]) for (const j of [0, h - 1]) {
      const [X, Y] = toWorld(dx + i, dy + j);
      x = Math.min(x, origin.x + X);
      y = Math.min(y, origin.y + Y);
    }
    return { x, y, plane: t.plane };
  };
  // Npcs and locs stand with their footprint's centre on their scene tile (a place: SW tile); an actor `beside` one stands at its edge.
  const tiles = new Map<string, Tile>();
  const feet = new Map<string, { tile: Tile; w: number; h: number }>();
  for (const a of actors) {
    const n = a.npc !== undefined ? Math.max(1, defs.npc(a.npc)?.size ?? 1) : 1;
    const tile = footTile(a.at, n, n);
    tiles.set(a.id, tile);
    feet.set(a.id, { tile, w: n, h: n });
  }
  // A loc's footprint in the world: its def size turned by its map rotation, then by the place's turn.
  const locFoot = (id: number, at: SceneAt, r: number | undefined): { tile: Tile; w: number; h: number } => {
    const d = defs.loc?.(id), odd = ((r ?? 0) & 1) === 1;
    const w = Math.max(1, (odd ? d?.sizeY : d?.sizeX) ?? 1), h = Math.max(1, (odd ? d?.sizeX : d?.sizeY) ?? 1);
    if (!placeTile && (locTurn & 1) === 1) return { tile: sceneTile(anchor, at, K, h, w), w: h, h: w };
    const tile = footTile(at, w, h);
    return (quarter & 1) === 1 ? { tile, w: h, h: w } : { tile, w, h };
  };
  const locTiles = new Map<string, Tile>();
  for (const l of scene.locs ?? []) {
    const f = locFoot(l.loc, l.at, l.rotation);
    locTiles.set(l.id, f.tile);
    feet.set(l.id, f);
  }
  // Scenery: the same views every tick (a fixed scene's carry keys on them).
  const decorViews: LocView[] = (scene.decor ?? []).map((d) => {
    const f = locFoot(d.loc, d.at, d.rotation);
    return { id: d.loc, tile: f.tile, shape: 10, rotation: rot(d.rotation), seq: null, scale: ((d.scale ?? 128) * S) / 128 };
  });
  const screenViews: { readonly id: string; readonly view: ScreenView }[] = (scene.screens ?? []).map((s) => {
    const p = scenePoint(anchor, s.at, K);
    return {
      id: s.id,
      view: {
        x: p.x, y: p.y, plane: anchor.tile.plane, width: s.width * S, height: s.height * S, lift: (s.lift ?? 0) * K,
        border: (s.border ?? 0) * K, image: s.image, scale: 128,
      },
    };
  });
  const gs = scene.ground;
  // A place: map tile `place` is drawn on world tile `origin` (scene tile [0, 0]); the patch centre and the map tile
  // under a world point follow from the same turn.
  const ox = origin.x + 0.5, oy = origin.y + 0.5;
  const placeCentre = (): { x: number; y: number } => {
    const [X, Y] = toWorld(gs!.from[0] + gs!.size[0] / 2 - (placeTile![0] + 0.5), gs!.from[1] + gs!.size[1] / 2 - (placeTile![1] + 0.5));
    return { x: ox + X, y: oy + Y };
  };
  const mapTileOf = (x: number, y: number): { x: number; y: number } => {
    const [X, Y] = toMap(x - ox, y - oy);
    return { x: Math.floor(placeTile![0] + 0.5 + X), y: Math.floor(placeTile![1] + 0.5 + Y) };
  };
  const groundView: GroundView | null = gs ? {
    from: { x: gs.from[0], y: gs.from[1], plane: gs.from[2] }, w: gs.size[0], h: gs.size[1],
    ...(placeTile ? placeCentre() : scenePoint(anchor, gs.at ?? [0, 0], K)),
    plane: anchor.tile.plane, orientation: placeTile ? quarter * 512 : anchor.orientation, scale: K, fade: gs.fade ?? 3,
    // The scene's own locs stand in for the map's copy on their tile (so they can be named, stood beside, animated).
    ...(placeTile ? {
      locs: true, ...(gs.open ? { cut: { x: placeTile[0], y: placeTile[1], view: gs.view ?? 0 } } : {}), omit: (scene.locs ?? []).map((l) => {
        const f = feet.get(l.id)!;
        return { id: l.loc, ...mapTileOf(f.tile.x + f.w / 2, f.tile.y + f.h / 2) };
      }),
    } : {}),
  } : null;
  const besideFace = new Map<string, number>();
  const own = new Map(tiles);
  for (const a of actors) {
    const f = a.beside !== undefined ? feet.get(a.beside) : undefined;
    if (!f) continue;
    const b = besideTile(f.tile, f.w, f.h, K, own.get(a.id)!);
    tiles.set(a.id, b.tile);
    besideFace.set(a.id, b.orientation);
  }
  // Beside the boss: next to the front boss's footprint (never scaled), about the slot's centre, where every front
  // boss of a fixed scene stands, each on a tile of its own clear of the others; placed again when bind brings a
  // boss of another size.
  const bcx = anchor.tile.x + anchor.size / 2, bcy = anchor.tile.y + anchor.size / 2;
  const melee = actors.filter((a) => a.beside === 'boss');
  // Players and npcs not beside the boss stand where the floor lets them (props and big npcs keep their footprint).
  if (floorOf) {
    const taken: Tile[] = [];
    for (const a of actors) {
      if (a.beside === 'boss' || a.beside !== undefined || a.follows !== undefined || a.anyTile || a.npc !== undefined && (defs.npc(a.npc)?.size ?? 1) > 1) continue;
      const t = standable(tiles.get(a.id)!, floorOf, taken, anchor.orientation, K);
      tiles.set(a.id, t);
      taken.push(t);
    }
  }
  // Players shown at once never share a tile: sceneTile's rounding on a slot facing between the map's ways can land
  // two scene tiles on one world tile, and two actors `beside` one edge can meet. A later player on a tile an earlier
  // one holds while both show at home moves to the nearest free tile (beside a prop: another tile along its edge).
  {
    const flips = steps.filter((s) => s.show || s.hide).sort((x, y) => x.at - y.at);
    // Ticks of the loop it shows on while still on its own tile (a move's first step is the tick after it).
    const home = (a: SceneActor): boolean[] => {
      const go = Math.min(L - 1, ...steps.filter((s) => s.actor === a.id && s.move).map((s) => s.at));
      const v: boolean[] = [];
      let on = !a.hidden, j = 0;
      for (let k = 0; k <= go; k++) {
        for (; j < flips.length && flips[j]!.at <= k; j++) {
          if (flips[j]!.show?.includes(a.id)) on = true;
          if (flips[j]!.hide?.includes(a.id)) on = false;
        }
        v.push(on);
      }
      return v;
    };
    const players = actors.filter((a) => a.player && a.beside !== 'boss' && !a.path);
    const shown = new Map(players.map((a) => [a.id, home(a)]));
    const together = (a: SceneActor, b: SceneActor): boolean => shown.get(a.id)!.some((on, k) => on && shown.get(b.id)![k]);
    const solid = [...feet].filter(([id]) => !players.some((p) => p.id === id)).map(([, f]) => f);
    const inside = (t: Tile, f: { tile: Tile; w: number; h: number }): boolean =>
      t.x >= f.tile.x && t.x < f.tile.x + f.w && t.y >= f.tile.y && t.y < f.tile.y + f.h;
    players.forEach((a, i) => {
      const held = players.slice(0, i).filter((b) => together(a, b)).map((b) => tiles.get(b.id)!);
      const t = tiles.get(a.id)!;
      const taken = (c: Tile): boolean => held.some((h) => h.x === c.x && h.y === c.y);
      if (!taken(t)) return;
      const free = (c: Tile): boolean => !taken(c) && !solid.some((f) => inside(c, f)) && (!floorOf || floorOf(c.x, c.y));
      const f = a.beside !== undefined ? feet.get(a.beside) : undefined;
      const cands: Tile[] = [];
      if (f) {
        // The tiles sharing an edge with the footprint.
        for (let x = f.tile.x - 1; x <= f.tile.x + f.w; x++) {
          for (let y = f.tile.y - 1; y <= f.tile.y + f.h; y++) {
            const side = (x < f.tile.x || x >= f.tile.x + f.w) !== (y < f.tile.y || y >= f.tile.y + f.h);
            if (side) cands.push({ x, y, plane: t.plane });
          }
        }
      } else {
        for (let x = t.x - 6; x <= t.x + 6; x++) for (let y = t.y - 6; y <= t.y + 6; y++) cands.push({ x, y, plane: t.plane });
      }
      const d2 = (c: Tile): number => (c.x - t.x) ** 2 + (c.y - t.y) ** 2;
      const best = cands.filter(free).sort((p, q) => d2(p) - d2(q))[0];
      if (!best) return;
      tiles.set(a.id, best);
      if (f) {
        const cx = f.tile.x + f.w / 2, cy = f.tile.y + f.h / 2;
        besideFace.set(a.id, Math.round((Math.atan2(-(cx - best.x - 0.5), -(cy - best.y - 0.5)) * 1024) / Math.PI) & 2047);
      }
    });
  }
  const others = actors.filter((a) => a.beside !== 'boss').map((a) => tiles.get(a.id)!);
  const besideBoss = (size: number): void => {
    const foot = { x: Math.round(bcx - size / 2), y: Math.round(bcy - size / 2), plane: anchor.tile.plane };
    const got = besideBossTiles(foot, size, anchor.orientation, melee.map((a) => own.get(a.id)!), others, K, floorOf);
    melee.forEach((a, i) => {
      tiles.set(a.id, got[i]!.tile);
      besideFace.set(a.id, got[i]!.orientation);
    });
  };
  besideBoss(anchor.size);
  tiles.set('boss', anchor.tile);
  const looks = new Map<string, PlayerAppearance>();
  for (const a of actors) if (a.player) looks.set(a.id, sceneAppearance(a.player, defs, a.seq, a.look));
  // Gear switches: each `wear` step's look, built once (its stance the new weapon's unless the actor loops its own seq).
  const stand = new Map(actors.map((a) => [a.id, a.seq]));
  const bodies = new Map(actors.filter((a) => a.look).map((a) => [a.id, a.look]));
  const wearLooks = new Map<SceneStep, PlayerAppearance>();
  for (const s of steps) if (s.wear && s.actor) wearLooks.set(s, sceneAppearance(s.wear, defs, stand.get(s.actor), bodies.get(s.actor)));
  // A tile an actor walks to: an npc bigger than a tile names it as it names `at` (its footprint's SW tile).
  const walkTile = (id: string, at: SceneAt): Tile => {
    const f = feet.get(id);
    return f && f.w > 1 ? footTile(at, f.w, f.h) : tileOf(at);
  };
  const paths = new Map<string, Tile[]>();
  for (const a of actors) if (a.path) paths.set(a.id, walkTiles(a.path.map((at) => walkTile(a.id, at))));
  // A scaled player runs (two tiles a tick), so its stride keeps up with its size.
  const stride = K > 1 ? 2 : 1;
  const ordered = steps.map((s, i) => ({ s, i })).sort((x, y) => x.s.at - y.s.at || x.i - y.i);
  // A boss move's SW tile: `at` scene tiles off its home along the viewer's right and toward the viewer.
  const bossTileAt = (at: SceneAt): Tile => {
    const ang = (anchor.orientation * Math.PI) / 1024, fx = -Math.sin(ang), fy = -Math.cos(ang);
    const x = at[0] * K, y = at[1] * K;
    return { x: anchor.tile.x + Math.round(fy * -x + fx * y), y: anchor.tile.y + Math.round(fx * x + fy * y), plane: anchor.tile.plane };
  };
  // A boss stands only where its whole footprint is floor (anchor.floor): a move target that is not holds it where its
  // last target put it.
  const footOnFloor = (t: Tile): boolean => {
    for (let x = 0; x < anchor.size; x++) for (let y = 0; y < anchor.size; y++) if (!floorOf!(t.x + x, t.y + y)) return false;
    return true;
  };
  const moves = new Map<string, SceneMove[]>();
  for (const { s } of ordered) {
    if (!s.move || !s.actor) continue;
    const list = moves.get(s.actor) ?? [];
    const boss = s.actor === 'boss';
    let to = boss ? bossTileAt(s.move.to) : walkTile(s.actor, s.move.to);
    // An exact move is a jump the host placed (a boss that surfaces elsewhere in water): never held.
    if (boss && floorOf && !s.move.exact && !footOnFloor(to)) to = list.length ? list[list.length - 1]!.to : anchor.tile;
    list.push({
      at: s.at, to,
      stride: s.move.exact ? EXACT_STRIDE : s.move.run || (K > 1 && !boss) ? 2 : 1, ...(s.move.exact ? { exact: s.move.exact } : {}),
    });
    moves.set(s.actor, list);
  }
  // Followers: each walk worked out here on the laid-out tiles (floor, boss, every other actor's real tiles), in actor
  // order, each clear of the ones before it. One with no clear walk, or none that ends where it starts, is not shown.
  const unfollowed = new Set<string>();
  for (const f of actors) {
    if (f.follows === undefined) continue;
    const U = K, once = !!scene.once;
    const wrap = (k: number): number => (once ? Math.max(0, Math.min(L - 1, k)) : ((k % L) + L) % L);
    // Where an actor is at loop tick k: its tile and every tile it stepped through that tick.
    const heldAt = (id: string, k: number): Tile[] => {
      const path = paths.get(id), mv = moves.get(id);
      if (path) return Array.from({ length: stride + 1 }, (_, j) => path[(((k * stride - j) % path.length) + path.length) % path.length]!);
      if (!mv) return [tiles.get(id)!];
      const m = moveAt(tiles.get(id)!, mv, k);
      return [...m.steps, m.tile];
    };
    const lead = f.follows;
    const owner = Array.from({ length: L }, (_, k) => heldAt(lead, k).at(-1)!);
    const others = actors.filter((a) => a.id !== f.id && !unfollowed.has(a.id) && (a.follows === undefined || actors.indexOf(a) < actors.indexOf(f)));
    const key = (x: number, y: number): number => x * 65536 + y;
    const occ: Set<number>[] = Array.from({ length: L }, () => new Set<number>());
    const block = (set: Set<number>, t: Tile, n: number): void => {
      for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) set.add(key(t.x + x, t.y + y));
    };
    for (let k = 0; k < L; k++) {
      for (const a of others) for (const t of heldAt(a.id, k)) block(occ[k]!, t, (feet.get(a.id)?.w ?? 1) * U);
      // The boss's footprint, unless the scene stands on its own ground (no boss on it).
      if (!gs) block(occ[k]!, moves.get('boss') ? moveAt(anchor.tile, moves.get('boss')!, k).tile : anchor.tile, anchor.size);
    }
    const solid = new Set<number>();
    for (const l of scene.locs ?? []) if ((l.shape ?? 10) !== 22) {
      const ft = feet.get(l.id)!;
      for (let x = 0; x < ft.w; x++) for (let y = 0; y < ft.h; y++) solid.add(key(ft.tile.x + x, ft.tile.y + y));
    }
    // Marked tiles while marked, a ground spotanim's tile the tick before to the tick after.
    const danger: Set<number>[] = Array.from({ length: L }, () => new Set<number>());
    for (const s of steps) {
      if (s.marks) for (let k = s.at; k <= Math.min(L - 1, s.at + s.marks.ticks); k++) for (const m of s.marks.tiles) block(danger[k]!, sceneTile(anchor, m, K, K), K);
      if (s.mapAnim) for (let k = s.at - 1; k <= s.at + 1; k++) block(danger[wrap(k)]!, rawTileOf(s.mapAnim.at), 1);
    }
    const allowed = f.followTiles ? new Set(f.followTiles.map((t) => { const w = rawTileOf(t); return key(w.x, w.y); })) : null;
    // Clear of marked tiles first; a follower that has no such walk may stand on them (the game's pets do).
    let wary = true;
    const free = (k: number, t: Tile): boolean => {
      if (allowed && !allowed.has(key(t.x, t.y))) return false;
      for (let x = 0; x < U; x++) {
        for (let y = 0; y < U; y++) {
          const c = key(t.x + x, t.y + y);
          if (solid.has(c) || (wary && danger[k]!.has(c)) || (floorOf && !floorOf(t.x + x, t.y + y))) return false;
          for (const j of [k - 1, k, k + 1]) if ((once && (j < 0 || j >= L)) ? false : occ[wrap(j)]!.has(c)) return false;
        }
      }
      return true;
    };
    // Homes: the side tile nearest its own `at` first, then beside him (across the view), behind, in front.
    const ang = (anchor.orientation * Math.PI) / 1024, fx = Math.round(-Math.sin(ang)), fy = Math.round(-Math.cos(ang));
    const want = rawTileOf(f.at), o0 = owner[0]!;
    const homes = [[-fy, fx], [fy, -fx], [-fx, -fy], [fx, fy]]
      .map(([dx, dy], i) => ({ t: { x: o0.x + dx! * U, y: o0.y + dy! * U, plane: o0.plane }, i }))
      .sort((a, b) => (a.t.x === want.x && a.t.y === want.y ? -1 : 0) - (b.t.x === want.x && b.t.y === want.y ? -1 : 0) || a.i - b.i)
      .map((h) => h.t);
    let walk: Tile[] | null = null;
    for (const pass of [true, false]) {
      wary = pass;
      for (const h of homes) {
        let w = followerWalk(owner, h, U, free);
        // A loop ends where it starts: one that ends elsewhere carries on from there (up to three loops more).
        for (let n = 0; n < 3 && w && !once && (w.at(-1)!.x !== w[0]!.x || w.at(-1)!.y !== w[0]!.y); n++) w = followerWalk(owner, w.at(-1)!, U, free, true);
        if (w && (once || (w.at(-1)!.x === w[0]!.x && w.at(-1)!.y === w[0]!.y))) {
          walk = w;
          break;
        }
      }
      if (walk) break;
    }
    if (!walk) {
      unfollowed.add(f.id);
      continue;
    }
    tiles.set(f.id, walk[0]!);
    feet.set(f.id, { tile: walk[0]!, w: 1, h: 1 });
    const list: SceneMove[] = [];
    for (let k = 1; k < walk.length; k++) if (walk[k]!.x !== walk[k - 1]!.x || walk[k]!.y !== walk[k - 1]!.y) list.push({ at: k, to: walk[k]!, stride: U });
    if (list.length) moves.set(f.id, list);
  }
  // Actors a new loop puts back on their own tile from somewhere else: nothing they were playing comes with them.
  const jumps = new Set<string>();
  for (const [id, mv] of moves) {
    const end = moveAt(tiles.get(id)!, mv, L - 1).tile, from = tiles.get(id)!;
    if (end.x !== from.x || end.y !== from.y) jumps.add(id);
  }
  // The way each mover's last step went, per loop tick (-1 = none yet this loop): an actor with no face of its own
  // keeps it while standing, as in the game, instead of turning back to the viewer. An exact move turns nobody.
  const moveFaces = new Map<string, Int16Array>();
  for (const [id, mv] of moves) {
    const out = new Int16Array(L).fill(-1);
    for (let k = 0, o = -1; k < L; k++) {
      const at = moveAt(tiles.get(id)!, mv, k);
      if (at.steps.length && !at.exact) {
        const from = at.steps.length > 1 ? at.steps[at.steps.length - 2]! : at.prev;
        o = stepDirection(at.tile.x - from.x, at.tile.y - from.y, o < 0 ? anchor.orientation : o);
      }
      out[k] = o;
    }
    // Before its first step of a loop (held, tick 0, after the loop restarts) he already faces his way, never the
    // viewer: put back on his tile, along his first step; one that ends the loop at home, the way he came back.
    const lead = out.findIndex((v) => v >= 0);
    if (lead > 0) out.fill(jumps.has(id) || scene.once ? out[lead]! : out[L - 1]!, 0, lead);
    moveFaces.set(id, out);
  }
  let attackSeq = anchor.attackSeq, attackSeqs = anchor.attackSeqs, deathSeq = anchor.deathSeq ?? -1;
  // A boss with several attack seqs swings a seeded pick of them per attack (step, loop number), never one every time.
  const seqOf = (s: SceneStep, loop: number, idx: number): number => {
    if (s.seq === 'death') return deathSeq;
    if (s.seq !== 'attack') return s.seq as number;
    if (!attackSeqs || attackSeqs.length < 2) return attackSeq;
    let h = (Math.imul(idx + 1, 0x9e3779b1) ^ Math.imul(loop + 7, 0x85ebca6b) ^ Math.imul(s.at + 3, 0xc2b2ae35)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = (h ^ (h >>> 12)) >>> 0;
    return attackSeqs[h % attackSeqs.length]!;
  };
  const C = CYCLES_PER_TICK;
  // A fixed scene is moved with the camera at draw time and the boss is not: facing the boss is a fixed angle toward
  // the anchor's centre (where every front boss stands), and the boss faces no scene actor.
  const fixed = !!scene.fixed;
  const cx = anchor.tile.x + anchor.size / 2, cy = anchor.tile.y + anchor.size / 2;
  const towardBoss = (t: Tile, size: number): number =>
    Math.round((Math.atan2(-(cx - t.x - size / 2), -(cy - t.y - size / 2)) * 1024) / Math.PI) & 2047;

  // Re-placed actors walk (run past 2 tiles) from where they stood on the bind tick to their new tile, first step
  // the tick after; `arrive` = the tick of the last step. While walking they do nothing else.
  const transits = new Map<string, { from: Tile; start: number; move: SceneMove; arrive: number; resume: number }>();
  const baseAt = (id: string, tick: number): { tile: Tile; prev: Tile; steps: Tile[]; run: boolean } | null => {
    const tr = transits.get(id);
    return tr && tick <= tr.arrive ? moveAt(tr.from, [tr.move], tick) : null;
  };
  const walking = (id: string, tick: number): boolean => {
    const tr = transits.get(id);
    return !!tr && tick > tr.start && tick <= tr.arrive;
  };
  // A `by` step stays quiet from the walk's start until the actor's first seq after it arrives (hits land after
  // their swing, so any before that belong to a swing it never made).
  const seqTicks = new Map<string, number[]>();
  for (const { s } of ordered) if (s.actor && s.seq !== undefined) seqTicks.set(s.actor, [...(seqTicks.get(s.actor) ?? []), s.at]);
  const resumeOf = (id: string, arrive: number): number => {
    const ats = seqTicks.get(id);
    if (!ats?.length) return arrive + 1;
    const rel = Math.max(0, arrive + 1 - t0) + start, n = Math.floor(rel / L);
    for (let m = n; m <= n + 1; m++) for (const at of ats) if (t0 - start + m * L + at > arrive) return t0 - start + m * L + at;
    return arrive + 1;
  };
  const busyBy = (id: string, t: number): boolean => {
    const tr = transits.get(id);
    return !!tr && t > tr.start && t < tr.resume;
  };

  // The crowd is placed once: its view is the same object every tick (a carry keys on it).
  const crowdView: CrowdView | null = scene.crowd ? (() => {
    const cr = scene.crowd!;
    const near = cr.grow && scene.camera ? centre(scene.camera.from) : undefined;
    const spots = crowdLayout(cr, actors.map((a) => a.at), near, (scene.locs ?? []).map((l) => l.at));
    const n = spots.length;
    const x = new Float32Array(n), y = new Float32Array(n), phase = new Float32Array(n), rate = new Float32Array(n);
    const orientation = new Int16Array(n), look = new Uint8Array(n), emote = new Uint8Array(n);
    const mark = cr.face !== undefined && cr.face !== 'viewer' ? rawTileOf(cr.face) : null;
    for (const [i, p] of spots.entries()) {
      const t = rawTileOf(p.at);
      x[i] = t.x + 0.5 + p.dx * K;
      y[i] = t.y + 0.5 + p.dy * K;
      const face = mark ? Math.round((Math.atan2(-(mark.x + 0.5 - x[i]!), -(mark.y + 0.5 - y[i]!)) * 1024) / Math.PI) : anchor.orientation;
      orientation[i] = (face + p.turn) & 2047;
      look[i] = p.look;
      emote[i] = p.emote;
      rate[i] = p.rate;
      phase[i] = p.delay * CYCLES_PER_TICK;
    }
    return {
      count: n, x, y, plane: anchor.tile.plane, orientation, look, emote, rate, rest: Math.round((cr.rest ?? 0.4) * 256), phase,
      live: Math.ceil((cr.live ?? 1) * cr.looks.length),
      ...(near && scene.camera ? { grow: { from: (t0 - start + (scene.camera.start ?? 0)) * CYCLES_PER_TICK, cycles: scene.camera.ticks * CYCLES_PER_TICK } } : {}),
      looks: cr.looks.map((l) => sceneAppearance(l.player ?? [], defs, undefined, l.look)), emotes: cr.emotes,
      period: (cr.period ?? 8) * CYCLES_PER_TICK, start: (t0 - start) * CYCLES_PER_TICK, scale: S,
    };
  })() : null;

  let last: SceneFrame | null = null;
  /** Actors past their carried seq (`carried`): the earliest tick their own seq or step was seen (a follow camera builds ticks ahead). */
  const ownSince = new Map<string, number>();
  const dropFrom = new Map<string, readonly [number, number, number]>();
  // An orbit's centre when its actor is hidden this tick: where it stands on its own tile.
  const tileCentre = (id: string): [number, number, number] | undefined => {
    const t = tiles.get(id), a = actors.find((x) => x.id === id);
    const sz = a?.npc !== undefined ? defs.npc(a.npc)?.size ?? 1 : 1;
    return t ? [t.x + sz / 2, t.y + sz / 2, 0] : undefined;
  };
  return {
    keys: keyOf,
    ...(anchor.floor ? { floor: anchor.floor } : {}),
    bind(boss, tick) {
      keyOf.set('boss', boss.key);
      attackSeq = boss.attackSeq;
      attackSeqs = boss.attackSeqs;
      deathSeq = boss.deathSeq ?? -1;
      if (boss.size !== undefined) {
        const before = new Map(actors.map((a) => [a.id, tick === undefined ? tiles.get(a.id)! : baseAt(a.id, tick)?.tile ?? tiles.get(a.id)!]));
        besideBoss(boss.size);
        if (tick !== undefined) {
          for (const a of actors) {
            const from = before.get(a.id)!, to = tiles.get(a.id)!;
            if (from.x === to.x && from.y === to.y) {
              transits.delete(a.id);
              continue;
            }
            const n = lineTiles(from, to).length, stride = n > 2 || K > 1 ? 2 : 1;
            const arrive = tick + Math.ceil(n / stride);
            transits.set(a.id, { from, start: tick, move: { at: tick + 1, to, stride }, arrive, resume: resumeOf(a.id, arrive) });
          }
        }
      }
      last = null;
    },
    begin(tick) {
      t0 = tick;
      held = false;
      last = null;
      dropFrom.clear();
      if (crowdView) {
        const cv = crowdView as { start: number; grow?: { from: number; cycles: number } };
        cv.start = (t0 - start) * CYCLES_PER_TICK;
        if (cv.grow) cv.grow = { from: (t0 - start + (scene.camera?.start ?? 0)) * CYCLES_PER_TICK, cycles: cv.grow.cycles };
      }
    },
    frame(tick: number): SceneFrame {
      if (last && last.tick === tick) return last;
      // Before its clock starts the scene stands still as it opens.
      const pre = held || tick < t0;
      // A loc's cycle runs on the real clock (a held once scene keeps cycling), its seq started afresh each tick
      // (a `once` entry: on its first tick).
      const locSeq = (l: Pick<SceneLoc, 'anims' | 'animStart'>, r: number, now: number): SeqPlay | null => {
        if (!l.anims) return null;
        const total = l.anims.reduce((sum, a) => sum + a.ticks, 0);
        let k = (((r - (l.animStart ?? 0)) % total) + total) % total;
        for (const a of l.anims) {
          if (k < a.ticks) return a.seq < 0 ? null : { seqId: a.seq, startCycle: (a.once ? now - k : now) * C };
          k -= a.ticks;
        }
        return null;
      };
      // A once scene holds its last tick; the clock stays on the real tick, so a held loc keeps animating.
      const rel = pre ? start : Math.max(0, tick - t0) + start;
      const n = scene.once ? 0 : Math.floor(rel / L), k = scene.once ? Math.min(rel, L - 1) : rel - n * L;
      // Absolute tick of a step in loop m (negative m = not played).
      const abs = (at: number, m: number): number => t0 - start + m * L + at;
      const visible = new Map<string, boolean>();
      for (const p of [...actors, ...(scene.items ?? []), ...(scene.locs ?? []), ...(scene.sprites ?? []), ...(scene.screens ?? [])]) visible.set(p.id, !p.hidden);
      const shownAt = new Map<string, number>();
      for (const { s } of ordered) {
        if (s.at > k) break;
        for (const id of s.show ?? []) {
          visible.set(id, true);
          shownAt.set(id, abs(s.at, n));
        }
        for (const id of s.hide ?? []) visible.set(id, false);
      }
      // An actor's `arrive` is on the scene's own clock, not the loop's: once in, it stays in.
      for (const a of actors) if (a.arrive !== undefined && rel < a.arrive) visible.set(a.id, false);
      // A follower shows while its owner does.
      for (const a of actors) if (a.follows !== undefined) visible.set(a.id, visible.get(a.follows) === true);
      // An item's `appear` / `drop` tick is a gate on top of its show / hide state, and a pop-in from then on.
      const gate = (it: SceneItem): number | undefined => it.drop?.tick ?? it.appear;
      for (const it of scene.items ?? []) {
        const g = gate(it);
        if (g !== undefined && k < g) visible.set(it.id, false);
      }
      // Per actor: the last seq / face / fade at or before now (this loop, else the loop before), spots of the last loop.
      const act = new Map<string, {
        seq: SeqPlay | null; face: string | number | undefined; fade: TransparencyFade | undefined; spots: ActorSpotAnim[]; overhead: SceneOverhead | null;
        look: PlayerAppearance | undefined;
      }>();
      const stateOf = (id: string) => {
        let st = act.get(id);
        if (!st) act.set(id, (st = { seq: null, face: undefined, fade: undefined, spots: [], overhead: null, look: undefined }));
        return st;
      };
      for (const a of actors) {
        const st = stateOf(a.id);
        st.face = a.face !== undefined ? mapFace(a.face) : besideFace.get(a.id);
        st.overhead = a.overhead ?? null;
        st.look = looks.get(a.id);
        if (a.spot) st.spots.push({ spotAnimId: a.spot.id, height: up(a.id, a.spot.height), startCycle: abs(0, n) * C + (a.spot.delay ?? 0) });
      }
      let bossTarget: string | undefined;
      const projectiles: ProjectileView[] = [], mapAnims: MapAnimView[] = [], marks: SceneMarkView[] = [], splats: SceneSplatView[] = [];
      const hpOf = new Map(actors.filter((a) => a.hp).map((a) => [a.id, a.hp!]));
      const dmg = new Map<string, { lost: number; last: number }>();
      for (const m of [n - 1, n]) {
        if (m < 0 || pre) continue;
        for (const { s, i } of ordered) {
          const t = abs(s.at, m);
          if (t > tick) continue;
          const thisLoop = m === n;
          // Who the boss is attacking: the target of its latest projectile, or whoever its attack hit.
          if (s.actor === 'boss' && typeof s.projectile?.to === 'string' && keyOf.has(s.projectile.to)) bossTarget = s.projectile.to;
          else if (s.by === 'boss' && s.actor && s.actor !== 'boss') bossTarget = s.actor;
          if (thisLoop && s.hit && s.actor && hpOf.has(s.actor) && t >= (shownAt.get(s.actor) ?? -Infinity)) {
            const b = dmg.get(s.actor) ?? { lost: 0, last: t };
            b.lost += s.hit.amount;
            b.last = t;
            dmg.set(s.actor, b);
          }
          // A walking actor's own attack bits, and what its attacks do (`by`), are left out.
          const quiet = (!!s.actor && s.actor !== 'boss' && walking(s.actor, t)) || (s.by !== undefined && busyBy(s.by, t));
          if (s.actor) {
            const st = stateOf(s.actor);
            // Showing an actor again starts it afresh: no seq, spotanim or fade from before.
            const fresh = t >= (shownAt.get(s.actor) ?? -Infinity) && (thisLoop || !jumps.has(s.actor));
            if (fresh && !quiet && s.seq !== undefined && seqOf(s, m, i) >= 0) st.seq = { seqId: seqOf(s, m, i), startCycle: t * C };
            if (fresh && !quiet && s.spot) st.spots.push({ spotAnimId: s.spot.id, height: up(s.actor, s.spot.height), startCycle: t * C + (s.spot.delay ?? 0) });
            if (thisLoop && s.face !== undefined) st.face = mapFace(s.face);
            if (thisLoop && s.overhead !== undefined) st.overhead = s.overhead;
            if (thisLoop && s.wear) st.look = wearLooks.get(s);
            if (s.hit && !quiet && visible.get(s.actor) !== false && tick * C < t * C + SCENE_SPLAT_CYCLES) {
              splats.push({ on: keyOf.get(s.actor)!, kind: hitKind(s.hit), value: s.hit.amount, startCycle: t * C, scale: s.actor === 'boss' ? 1 : K });
            }
            if (thisLoop && fresh && s.fade) st.fade = { from: s.fade.from ?? 0, to: s.fade.to, startCycle: t * C, endCycle: (t + s.fade.ticks) * C };
          }
          const p = s.projectile;
          if (p && !quiet && tick <= t + p.ticks) {
            const to = typeof p.to === 'string' ? p.to : null;
            // An actor that moves about fires from the tile it stood on at the launch: the shot does not follow it after.
            // The boss's shots leave its drawn model (its key), wherever its moves take it.
            const mv = s.actor && s.actor !== 'boss' ? moves.get(s.actor) : undefined;
            projectiles.push({
              id: SCENE_NPC_KEY + m * SCENE_LIMITS.steps + i, spotAnimId: p.id,
              source: s.actor && !mv ? keyOf.get(s.actor)! : null,
              sourceTile: s.actor ? (mv ? moveAt(tiles.get(s.actor)!, mv, s.at).tile : tiles.get(s.actor)!) : rawTileOf(p.from!),
              target: to ? keyOf.get(to)! : null, targetTile: to ? tiles.get(to)! : rawTileOf(p.to as SceneAt),
              startCycle: t * C + (p.delay ?? 0), endCycle: t * C + (p.cycles ?? p.ticks * C), startHeight: s.actor ? up(s.actor, p.startHeight ?? 172) : (p.startHeight ?? 172) * K,
              endHeight: to ? up(to, p.endHeight ?? 124) : (p.endHeight ?? 124) * K, slope: p.slope ?? 16, progress: p.progress !== undefined ? p.progress * K : 64, scale: S,
            });
          }
          if (s.mapAnim && !quiet && tick - t < L) {
            mapAnims.push({ id: SCENE_NPC_KEY + m * SCENE_LIMITS.steps + i, spotAnimId: s.mapAnim.id, tile: rawTileOf(s.mapAnim.at), height: (s.mapAnim.height ?? 0) * K, startCycle: t * C + (s.mapAnim.delay ?? 0), scale: S, ...(locTurn ? { turns: locTurn } : {}) });
          }
          const mk = s.marks;
          if (mk && tick < t + mk.ticks) {
            for (const at of mk.tiles) marks.push({ tile: sceneTile(anchor, at, K, K), size: K, count: t + mk.ticks - tick, colour: mk.colour ?? MARK_COLOUR });
          }
        }
      }
      // A move's click cross: set off on the tile a little before the step's tick (the click comes first), as the
      // game's walk cross plays (4 frames, 100 ms each; crossFrame in src/ui/hud/world.ts).
      const clicks: SceneSpriteView[] = [];
      for (const m of [n - 1, n, n + 1]) {
        if (m < 0 || pre) continue;
        for (const { s } of ordered) {
          const t = abs(s.at, m);
          if (!s.move || s.move.click === false || s.move.exact || s.actor === 'boss' || t > tick + 1 || t < tick - 1) continue;
          clicks.push({ sprite: CROSS, frames: CLICK_FRAMES, frameMs: 100, once: true, startCycle: t * C - CLICK_LEAD, tile: tileOf(s.move.to), on: null, scale: K });
        }
      }
      // A hidden actor draws no view to turn toward, so facing it is an angle to its tile instead (a host's invisible
      // mark: a crowd watching a screen on its tile).
      // Only a scene actor hidden right now: 'boss' and 'viewer' are not in `visible` and keep their own facing.
      const hiddenTarget = (f: string | number | undefined): Tile | null =>
        (typeof f === 'string' && visible.get(f) === false && keyOf.has(f) ? tiles.get(f) ?? null : null);
      const faceKey = (f: string | number | undefined): ActorKey | null =>
        (typeof f === 'string' && f !== 'viewer' && !(fixed && f === 'boss') && !hiddenTarget(f) ? keyOf.get(f) ?? null : null);
      const toward = (t: Tile, size: number, to: Tile): number =>
        Math.round((Math.atan2(-(to.x + 0.5 - t.x - size / 2), -(to.y + 0.5 - t.y - size / 2)) * 1024) / Math.PI) & 2047;
      const faceAngle = (f: string | number | undefined, t: Tile, size: number): number => {
        const mark = hiddenTarget(f);
        if (mark) return toward(t, size, mark);
        if (typeof f === 'number') return f;
        if (f === 'boss') return towardBoss(t, size);
        // An actor it faces: the renderer turns it toward that actor's mover, but until that mover exists (it comes
        // into the snapshot a frame later) the actor is drawn at this angle, so it must already be the right one.
        const at = typeof f === 'string' ? feet.get(f) : undefined;
        if (at && f !== 'viewer') return toward(t, size, { x: at.tile.x + (at.w - 1) / 2, y: at.tile.y + (at.h - 1) / 2, plane: at.tile.plane });
        return anchor.orientation;
      };
      const views: ActorView[] = [];
      // The boss's own moves: where it stands this tick, how it got there, and its centre sliding with it.
      const bmv = moves.get('boss');
      let bossMove: SceneFrame['boss']['move'] = null, bossGlide: { x: number; y: number; from: number; to: number } | undefined;
      let bcx = cx, bcy = cy;
      if (bmv) {
        const at = moveAt(anchor.tile, bmv, k);
        const tile = pre ? at.prev : at.tile, prev = at.prev, half = anchor.size / 2;
        bcx = tile.x + half;
        bcy = tile.y + half;
        if (pre || !at.steps.length) bossMove = { tile, prevTile: tile, moveMode: 'none' };
        else if (at.exact) bossMove = { tile, prevTile: prev, moveMode: 'teleport', forceMove: { from: prev, startCycle: tick * C, endCycle: tick * C + at.exact } };
        else {
          const from = at.steps.length > 1 ? at.steps[at.steps.length - 2]! : prev;
          bossMove = { tile, prevTile: prev, moveMode: at.run ? 'run' : 'walk', steps: at.steps, orientation: stepDirection(tile.x - from.x, tile.y - from.y, anchor.orientation) };
          // As a scene actor's: a seq the client would hold the mover still under is dropped for the step.
          const bs = act.get('boss');
          if (bs?.seq && !playsOverStep(defs.seq?.(bs.seq.seqId), bs.seq.startCycle === tick * C)) bs.seq = null;
        }
        if (!pre && (tile.x !== prev.x || tile.y !== prev.y)) bossGlide = { x: prev.x + half, y: prev.y + half, from: tick * C, to: tick * C + (at.exact ?? C) };
      }
      // Each actor's centre (world tiles) and a launch height, for orbits and drops.
      const centres = new Map<string, readonly [number, number, number]>([['boss', [bcx, bcy, anchor.size * 100 * 0.6]]]);
      for (const a of actors) {
        if (!visible.get(a.id) || unfollowed.has(a.id)) continue;
        const st = act.get(a.id)!;
        const key = keyOf.get(a.id)!;
        const path = paths.get(a.id);
        const went = st.face === undefined ? moveFaces.get(a.id)?.[k] ?? -1 : -1;
        let tile = tiles.get(a.id)!, prev = tile, steps: Tile[] | undefined, orientation = went >= 0 ? went : faceAngle(st.face, tile, a.npc !== undefined ? defs.npc(a.npc)?.size ?? 1 : 1);
        let mode: ActorView['moveMode'] = 'none', force: ForceMove | undefined;
        if (path && pre) tile = prev = path[(rel * stride) % path.length]!;
        else if (path) {
          const i = (rel * stride) % path.length;
          tile = path[i]!;
          const mid = path[(i + path.length - 1) % path.length]!;
          prev = path[(i + path.length - stride) % path.length]!;
          steps = stride > 1 ? [mid, tile] : [tile];
          orientation = stepDirection(tile.x - mid.x, tile.y - mid.y, orientation);
          mode = stride > 1 ? 'run' : 'walk';
        }
        const tr = baseAt(a.id, tick);
        if (tr) {
          tile = tr.tile;
          prev = tr.prev;
          if (tr.steps.length) {
            steps = tr.steps;
            const from = tr.steps.length > 1 ? tr.steps[tr.steps.length - 2]! : prev;
            orientation = stepDirection(tile.x - from.x, tile.y - from.y, orientation);
            mode = tr.run ? 'run' : 'walk';
            st.seq = null;
          }
        }
        const mv = moves.get(a.id);
        if (mv && pre) tile = prev = moveAt(tile, mv, k).prev;
        else if (mv) {
          const at = moveAt(tile, mv, k);
          tile = at.tile;
          prev = at.prev;
          if (at.steps.length && at.exact) {
            // An exact move: a straight slide within the tick, facing and seq untouched.
            mode = 'teleport';
            force = { from: prev, startCycle: tick * C, endCycle: tick * C + at.exact };
          } else if (at.steps.length) {
            steps = at.steps;
            const from = at.steps.length > 1 ? at.steps[at.steps.length - 2]! : prev;
            orientation = stepDirection(tile.x - from.x, tile.y - from.y, orientation);
            mode = at.run ? 'run' : 'walk';
            // A seq plays on over the step only where the game's client would let both run (a jab thrown while
            // stepping in); any other is dropped: the client holds a mover still under it (a skilling seq), which
            // left a walking actor stuck behind its own steps.
            if (st.seq && !playsOverStep(defs.seq?.(st.seq.seqId), st.seq.startCycle === tick * C)) st.seq = null;
          }
        }
        // Carried over: the seq from the scene before plays on until the actor's own first seq or step.
        const since = ownSince.get(a.id);
        if (carried?.has(a.id) && !(since !== undefined && since <= tick)) {
          if (!pre && (st.seq || mode !== 'none' || n > 0)) ownSince.set(a.id, Math.min(since ?? tick, tick));
          else st.seq = carried.get(a.id)!;
        }
        const def = a.npc !== undefined ? defs.npc(a.npc) : undefined;
        const asz = def?.size ?? 1;
        centres.set(a.id, [tile.x + asz / 2, tile.y + asz / 2, Math.max(PLAYER_TOP, asz * 100) * K * 0.6]);
        views.push({
          key, kind: a.player ? 'player' : 'npc', ...(a.npc !== undefined ? { npcId: a.npc } : {}), ...(a.player ? { appearance: st.look ?? looks.get(a.id)! } : {}),
          name: def?.name ?? '', combatLevel: 0, size: def?.size ?? 1, prevTile: prev, tile, moveMode: mode,
          orientation, facing: mode === 'walk' || mode === 'run' ? null : faceKey(st.face), ...(steps ? { steps } : {}), ...(force ? { forceMove: force } : {}),
          baseSeq: a.player ? (st.look ?? looks.get(a.id)!).standSeq : a.seq ?? def?.standSeq ?? -1,
          actionSeq: st.seq, spotAnims: st.spots, health: null, healthUntil: 0, overhead: st.overhead === 'missiles' ? 'ranged' : st.overhead,
          dead: false, tint: null, scale: S,
          ...(st.fade ? { transparency: st.fade } : {}),
          ...(a.seqPhase ? { basePhase: a.seqPhase } : {}),
          ...(a.lift ? { lift: a.lift * K } : {}),
        });
      }
      const locs: LocView[] = [
        ...decorViews,
        ...(scene.locs ?? []).filter((l) => visible.get(l.id)).map((l) => ({ id: l.loc, tile: locTiles.get(l.id)!, shape: l.shape ?? 10, rotation: rot(l.rotation), seq: locSeq(l, rel, tick), scale: S })),
      ];
      const objs: ObjView[] = [];
      for (const [i, it] of (scene.items ?? []).entries()) {
        if (!visible.get(it.id)) continue;
        const g = gate(it);
        const since = g !== undefined ? Math.max(abs(g, n), shownAt.get(it.id) ?? -Infinity) * C : undefined;
        const o: { -readonly [P in keyof ObjView]: ObjView[P] } = {
          item: it.item, tile: rawTileOf(it.at), height: (it.height ?? (it.drop ? DROP_REST : 96)) * K, spin: (it.spin ?? 32) / C, scale: (it.scale ?? 128) * K,
        };
        if (it.flat) o.flat = true;
        if (it.npc !== undefined) o.npc = it.npc;
        let beamFrom = since === undefined ? 0 : since + BEAM_LAG;
        if (it.drop && since !== undefined) {
          // The throw leaves where the actor stands the first time this loop's frame is built (an actor that walks does not drag it).
          const key = `${it.id}:${n}`;
          let from = dropFrom.get(key);
          if (!from) {
            const c = centres.get(it.drop.from) ?? centres.get('boss')!;
            dropFrom.set(key, (from = c));
            if (dropFrom.size > 64) dropFrom.delete(dropFrom.keys().next().value!);
          }
          o.drop = { x: from[0], y: from[1], height: from[2], start: since };
          beamFrom = landedAt(o.drop);
        } else if (since !== undefined) o.since = since;
        if (it.orbit) {
          const ar = it.orbit.around;
          let c: readonly [number, number, number] | undefined;
          if (Array.isArray(ar)) {
            const p = scenePoint(anchor, ar as SceneAt, K);
            c = [p.x, p.y, 0];
          } else c = centres.get(ar as string) ?? (ar === 'boss' ? undefined : tileCentre(ar as string));
          if (c) {
            const turns = it.orbit.periodTicks * C;
            o.orbit = {
              x: c[0], y: c[1], radius: it.orbit.radius * K, period: turns, phase: it.orbit.phase ?? i / Math.max(1, (scene.items ?? []).length),
              ...(ar === 'boss' && bossGlide ? { glide: bossGlide } : {}),
            };
          }
        }
        if (it.tumble) {
          const [ax, ay, az] = it.tumble.axis, len = Math.hypot(ax, ay, az);
          o.tumble = { x: ax / len, y: ay / len, z: az / len, speed: it.tumble.speed / C, wobble: TUMBLE_WOBBLE };
        }
        if (it.hover) {
          const h = it.hover === true ? {} : it.hover;
          o.bob = { amp: (h.amp ?? 10) * K, period: (h.periodTicks ?? 5) * C, phase: i * 0.37 };
        }
        if (it.beam) o.beam = { rgb: it.beam as readonly [number, number, number], k: K, from: beamFrom, glints: it.glints ?? MOTE.count };
        objs.push(o);
      }
      const sprites: SceneSpriteView[] = (scene.sprites ?? []).filter((p) => visible.get(p.id)).map((p) => ({
        sprite: p.sprite, frames: p.frames ?? [0], frameMs: p.frameMs ?? 100, once: !!p.once, startCycle: (shownAt.get(p.id) ?? abs(0, n)) * C,
        tile: p.at ? rawTileOf(p.at) : null, on: p.on ? keyOf.get(p.on)! : null, scale: K,
      }));
      // Overhead prayers over each shown actor's head, then the click crosses on the floor.
      for (const a of actors) {
        const o = visible.get(a.id) ? act.get(a.id)!.overhead : null;
        if (o) sprites.push({ sprite: HEADICONS_PRAYER, frames: [overheadFrame(o)], frameMs: 100, once: false, startCycle: 0, tile: null, on: keyOf.get(a.id)!, scale: K });
      }
      sprites.push(...clicks);
      const bars: SceneBarView[] = [];
      for (const [id, d] of dmg) {
        if (visible.get(id) && tick <= d.last + SCENE_BAR_TICKS) bars.push({ on: keyOf.get(id)!, ratio: Math.max(0, 1 - d.lost / hpOf.get(id)!), scale: K });
      }
      const b = act.get('boss');
      // Its form: the last `form` at or before now, this loop's or the loop before's; as a transform, it stops a seq
      // started before it.
      let form: number | null = null, formAt = -Infinity;
      for (const m of [n - 1, n]) {
        if (m < 0) continue;
        for (const { s } of ordered) {
          if (m === n && s.at > k) break;
          if (s.actor === 'boss' && s.form !== undefined) {
            form = s.form;
            formAt = abs(s.at, m);
          }
        }
      }
      if (b?.seq && b.seq.startCycle < formAt * C) b.seq = null;
      last = {
        tick, actors: views, projectiles, mapAnims, locs, objs, sprites, marks, splats, bars, ground: groundView, crowd: crowdView,
        ...(screenViews.length ? { screens: screenViews.filter((s) => visible.get(s.id)).map((s) => s.view) } : {}),
        ...(scene.arenaLocs?.length && !scene.ground ? { arenaLocs: scene.arenaLocs.flatMap((l) => {
          const seq = locSeq(l, rel, tick);
          return seq ? [{ id: l.loc, seq }] : [];
        }) } : {}),
        boss: {
          actionSeq: b?.seq && b.seq.seqId !== deathSeq ? { ...b.seq, once: true } : b?.seq ?? null, spotAnims: b?.spots ?? [],
          facing: fixed || bossMove?.steps ? null : faceKey(b?.face ?? bossTarget ?? 'me'), move: bossMove,
          form, hidden: visible.get('boss') === false,
        },
      };
      return last;
    },
  };
}

/** The frame index of a scene sprite at a (fractional) client cycle; -1 = nothing to draw (a once sprite that ended). */
export function spriteFrameAt(s: Pick<SceneSpriteView, 'frames' | 'frameMs' | 'once' | 'startCycle'>, cycle: number): number {
  const ms = (cycle - s.startCycle) * 20;
  if (ms < 0) return -1;
  const i = Math.floor(ms / s.frameMs);
  if (s.once && i >= s.frames.length) return -1;
  return s.frames[i % s.frames.length]!;
}
