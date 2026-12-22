// What a content module (src/content/<boss>) implements, and the commands the engine gives it.

import type { AssetManifest, Assets } from './cache';
import type { Bonuses, CombatStyle, EquipSlot, ItemStack, Loadout, OverheadIcon, Prayer, Skill } from './game';
import type { HitRoll, HitSpec, IncomingHit, NpcSpawn, NpcState, NpcTransform, PlayerAttackInfo, PlayerAttackMod, PlayerLaunch, World } from './engine';
import type { InputPacket } from './input';
import type { ActorRef, Tile, TickNo } from './types';
import type { SimAddon } from './addon';
import type { PracticeCue } from './scene';

/** A loc an encounter adds at runtime. Collision follows the loc def (interact type, size, shape). */
export interface DynamicLoc {
  readonly id: number;
  readonly tile: Tile;
  readonly shape: number;
  readonly rotation: number;
  /** A further turn about the loc's centre, JAU11 like an npc's (the boss select ring; game locs have none). */
  readonly orientation?: number;
  /** The orientation also turns the loc's centre about this world point (tiles): one part of a boss (the Olm's claws). */
  readonly pivot?: { readonly x: number; readonly y: number };
}

/** Projectile flight fields shared by actor and tile projectiles; cycles are from now. */
interface Flight {
  readonly spotAnimId: number;
  readonly source: ActorRef;
  readonly sourceTile: Tile;
  readonly startCycle: number;
  readonly endCycle: number;
  readonly startHeight: number;
  readonly endHeight: number;
  readonly slope: number;
  readonly progress: number;
}

/** One option in the encounter modal (Preparation / Mechanics / the add-on's Extra section). */
export type EncounterOptionDef =
  | { readonly kind: 'toggle'; readonly id: string; readonly section: OptionSection; readonly label: string; readonly help?: string; readonly default: boolean }
  | { readonly kind: 'choice'; readonly id: string; readonly section: OptionSection; readonly label: string; readonly help?: string; readonly choices: readonly string[]; readonly default: string };

export type OptionSection = 'preparation' | 'mechanics' | 'extra';

/** Chosen option values by id. */
export type EncounterOptions = Readonly<Record<string, boolean | string>>;

/** Option ids the engine reads for every encounter (absent = off, so tests start plain). */
export const SETUP_OPTION = { prepot: 'prepot', quickPrayers: 'quickPrayersOn', invincible: 'invincible', onTask: 'onSlayerTask' } as const;

/**
 * Setup options every encounter lists: recorded players start boosted and praying, and a practice run keeps
 * going through mistakes (those on by default); "On slayer task" is off, so a slayer helmet counts only when set.
 */
export const SETUP_OPTIONS: readonly EncounterOptionDef[] = [
  { kind: 'toggle', id: SETUP_OPTION.prepot, section: 'preparation', label: 'Auto-Prepot', help: "Start boosted by one dose of each boosting potion in the setup's inventory.", default: true },
  { kind: 'toggle', id: SETUP_OPTION.quickPrayers, section: 'preparation', label: 'Quick prayers on', help: "Start with the setup's quick prayers on.", default: true },
  { kind: 'toggle', id: SETUP_OPTION.invincible, section: 'preparation', label: 'Invincible', help: 'Hits still land, but a hit that would kill you resets you to full hitpoints and the fight goes on.', default: true },
  { kind: 'toggle', id: SETUP_OPTION.onTask, section: 'preparation', label: 'On slayer task', help: 'The boss counts as your slayer task: a slayer helmet or black mask gives its bonus.', default: false },
];

/** The setup the page shows: the add-on's (src/shared/addon.ts) when there is one, else no 'extra' option. */
export function visibleOptions(info: EncounterInfo, addon: SimAddon | null): EncounterInfo {
  if (addon) return addon.setupInfo?.(info) ?? info;
  return { ...info, options: info.options.filter((o) => o.section !== 'extra') };
}

/** Option values that switch every 'extra' option off (toggle false, choice its 'Off' choice, else its first). */
export function extraValuesOff(info: EncounterInfo): EncounterOptions {
  const off: Record<string, boolean | string> = {};
  for (const o of info.options) if (o.section === 'extra') off[o.id] = o.kind === 'toggle' ? false : o.choices.includes('Off') ? 'Off' : o.choices[0]!;
  return off;
}

/** A start request's options as the setup page shows them (add-on options included) at their defaults, then `options`. */
export function startOptions(info: EncounterInfo, addon: SimAddon | null, options: EncounterOptions = {}): EncounterOptions {
  return { ...Object.fromEntries(visibleOptions(info, addon).options.map((o) => [o.id, o.default])), ...options };
}

/** The options a fight runs with: with no add-on, every 'extra' option forced off whatever was saved. */
export function fightOptions(info: EncounterInfo, options: EncounterOptions, addon: SimAddon | null): EncounterOptions {
  return addon ? options : { ...options, ...extraValuesOff(info) };
}

/** Practice panel phase jump / Actions menu entry. */
export interface PracticeAction {
  readonly id: string;
  readonly label: string;
  readonly kind: 'phase' | 'action';
}

/** One entry of an encounter's variant chooser (Ocellus Phase 1 / Phase 4). */
export interface EncounterVariant {
  /** Value the start request carries in the chooser's option id. */
  readonly value: string;
  readonly label: string;
  /** Line under the label in the chooser. */
  readonly help?: string;
  /** Setup screen subtitle for this variant; absent = label, then info.subtitle. */
  readonly subtitle?: string;
  /** Key that picks it in the chooser (a single character). */
  readonly key: string;
  /** Presets the setup offers for this variant; each is also in info.presets. */
  readonly presets: readonly Loadout[];
  /** Option ids the setup leaves out for this variant (they keep their defaults). */
  readonly hide?: readonly string[];
}

/** A chooser shown before the setup screen: the pick sets one option and narrows the presets and options. */
export interface EncounterVariants {
  /** Option id set to the chosen variant's value; not listed in info.options. */
  readonly optionId: string;
  /** Chooser heading, e.g. "Choose a phase". */
  readonly title: string;
  readonly list: readonly EncounterVariant[];
}

/** EncounterInfo.showcase. */
export interface ShowcaseInfo {
  /** Seqs it plays in turn between idles, ids from the encounter's data module. */
  readonly seqs: readonly number[];
  /** Camera pitch on it, JAU14 (else from its shape, ringPitch in src/app/ring.ts). */
  readonly pitch?: number;
  /**
   * The boss's own spawn seq (its skeleton, at most 3 s). The stage embed does not play it: every slot pops in and
   * out the same way (docs/embed.md "Spawn and despawn").
   */
  readonly spawn?: number;
  /** The boss's own despawn (often death) seq; not played by the stage embed either. */
  readonly despawn?: number;
}

/** Static description for the boss select screen, encounters dialog and modal. */
export interface EncounterInfo {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly wikiUrl: string;
  readonly tags: readonly string[];
  /** Npc shown on the boss select stage and in its portrait. */
  readonly lobbyNpcId: number;
  /**
   * A loc drawn over the lobby npc, centred on it and facing south like it, on its def's anim: for a boss
   * drawn as locs (Great Olm), whose npc is an invisible pick box.
   */
  readonly lobbyLocId?: number;
  /**
   * Further locs drawn beside the lobby loc, turning with it about its centre (the Olm's two claws): each stands
   * `dx`, `dy` tiles from the lobby loc's SW tile with the boss facing south, and plays only its own def anim.
   */
  readonly lobbyLocsBeside?: readonly { readonly id: number; readonly dx: number; readonly dy: number }[];
  /**
   * Where a stage scene's shots from the boss leave, in tiles from its lobby npc's centre with the boss facing south
   * (x east, y north), when that is not the npc's centre (the Olm's head: its front, the game's source tile).
   */
  readonly lobbyShotFrom?: { readonly x: number; readonly y: number };
  /**
   * Size and stand seq to stand the lobby npc on in place of its def's: for a drawn form whose def has neither (a
   * multinpc target, Moons of Peril 13011), taken from its wire npc's def.
   */
  readonly lobbyStand?: { readonly size: number; readonly standSeq: number };
  /**
   * The side of the boss its stage arena is seen from (0 south, 1 west, 2 north, 3 east), where that is not the side
   * the fight puts the player on at the start: the Hueycoatl's player starts at the mountain's foot to its east, and
   * its head, which never turns, is fought from the summit south of it.
   */
  readonly arenaView?: 0 | 1 | 2 | 3;
  /** Tiles its stage arena reaches past the boss each side, where it fights farther out (default ARENA_REACH). */
  readonly arenaReach?: number;
  /** Map loc ids that are its floor (objects with a raised edge, which the stage arena's cutaway would take away). */
  readonly arenaFloor?: readonly number[];
  /** Its stage arena shows what lies under its floor (GroundView `sunk`: the Inferno's lava pit under its magenta tiles). */
  readonly arenaSunk?: true;
  /**
   * Boss select ring (docs/ux.md 2): what it plays while it is the front boss - seqs of the lobby npc's own
   * skeleton (as its stand seq), or the lobby loc's when there is one - and an optional pitch. Absent = idles only.
   */
  readonly showcase?: ShowcaseInfo;
  readonly options: readonly EncounterOptionDef[];
  readonly presets: readonly Loadout[];
  readonly practice: readonly PracticeAction[];
  /** Variant chooser shown before the setup screen (docs/adding-a-boss.md 4); absent = straight to the setup. */
  readonly variants?: EncounterVariants;
}

/** Commands an encounter may issue; the engine records them into the snapshot. Cycle delays are from now. */
export interface EncounterContext {
  readonly world: World;
  readonly assets: Assets;
  readonly options: EncounterOptions;
  readonly now: TickNo;
  spawnNpc(spawn: NpcSpawn): NpcState;
  despawnNpc(npc: NpcState): void;
  /**
   * Change an npc's form (npc id, stats, seqs, size, flags) and keep the npc: index, hp, drained stats, the
   * player's interaction and hits in flight stay. The action seq is dropped (another skeleton would tear the
   * new model): play the new form's seq after it (docs/engine.md 16).
   */
  transformNpc(npc: NpcState, fields: NpcTransform): void;
  /** Give or take away the npc's Attack op; taking it ends the player's attack on it (hits in flight land). */
  setNpcAttackable(npc: NpcState, attackable: boolean): void;
  /**
   * Forced movement (exact move): the npc's tile becomes `tile` now and the renderer slides it there in a
   * straight line from delayCycles to delayCycles + durationCycles (docs/engine.md 16).
   */
  forceMoveNpc(npc: NpcState, tile: Tile, delayCycles: number, durationCycles: number): void;
  /** Teleport or place the player (fight start, phase jump). */
  placePlayer(tile: Tile): void;
  /** Action seq on an actor; delay in cycles. */
  playSeq(actor: ActorRef, seqId: number, delayCycles?: number): void;
  /** Spotanim on an actor; `loopCycles` = its seq loops for that many cycles (a channel) instead of playing once. */
  spotAnim(actor: ActorRef, spotAnimId: number, height: number, delayCycles?: number, loopCycles?: number): void;
  /** Spotanim on a tile; `loopCycles` as spotAnim. */
  mapAnim(tile: Tile, spotAnimId: number, height: number, delayCycles?: number, loopCycles?: number): void;
  /** End every looping spotanim of this id on an actor or a tile now. */
  stopSpotAnim(on: ActorRef | Tile, spotAnimId: number): void;
  projectile(p: Flight & { readonly target: ActorRef }): void;
  /** Projectile that lands on a tile (MejJak lava). */
  projectileToTile(p: Flight & { readonly targetTile: Tile }): void;
  sound(soundId: number, delayCycles?: number): void;
  /** Area sound at a tile, heard within `range` tiles. */
  soundAt(tile: Tile, soundId: number, range: number, delayCycles?: number): void;
  /** Queue an attack; prayer, roll and cap are resolved by the engine (HitSpec). */
  queueHit(hit: HitSpec): void;
  /** Like queueHit, but dropped when cancelIf() is true at prayerTick (after that tick's packets). */
  queueHitIf(hit: HitSpec, cancelIf: () => boolean): void;
  heal(npc: NpcState, amount: number, showSplat: boolean): void;
  /** Fixed damage on an npc now (hitsplat, onHit, death), no roll; `splat: false` shows no hitsplat (a prune). */
  damageNpc(npc: NpcState, amount: number, source: ActorRef, opts?: { readonly splat?: boolean }): void;
  setNpcHp(npc: NpcState, hp: number): void;
  /** Set the npc's maximum hitpoints (a form with its own pool); hp stays, at most the new max. */
  setNpcMaxHp(npc: NpcState, maxHp: number): void;
  /** Set the npc's current Defence level (a reset to spawn.combat.defence on a form change, a raise), at least 0. */
  setNpcDefence(npc: NpcState, level: number): void;
  /**
   * Poison an npc at `damage` a proc (severity 5 x damage; a proc 30 ticks on, then every 30, one severity less
   * each [W Poison 15421204]). Nothing on a poison-immune npc, an envenomed one or one poisoned harder.
   */
  poisonNpc(npc: NpcState, damage: number): void;
  /**
   * Envenom an npc: 6 a proc 30 ticks on, 2 more each 30 ticks, at most 20 [W Venom 15403615]. A venom-immune npc
   * that poison can hurt is poisoned at severity 26 instead (6 a proc) [W Poison "Venom converted to poison"].
   */
  venomNpc(npc: NpcState): void;
  /** Naive npc step toward a tile (docs/engine.md 4), respecting collision. Returns true if it moved. */
  stepToward(npc: NpcState, tile: Tile): boolean;
  /** Like stepToward, but toward the tile where the npc's footprint stands against `tile` on the side the npc is on (the tile itself is never stepped onto). */
  stepAgainst(npc: NpcState, tile: Tile): boolean;
  /** Walks an npc up to `steps` tiles along the route a player click on `tile` would take (breadth first, west / east / south / north before the diagonals), respecting collision. Returns the tiles walked. */
  walkRoute(npc: NpcState, tile: Tile, steps: number): number;
  /** Move an npc ignoring collision: 'walk' / 'run' lerp, 'teleport' snaps. */
  moveNpc(npc: NpcState, tile: Tile, mode: 'walk' | 'run' | 'teleport'): void;
  /** Face an actor (also while moving); null = reset: the npc keeps its current angle (docs/facing.md 2). */
  face(npc: NpcState, target: ActorRef | null): void;
  /** Face the centre of a tile; re-aimed whenever it stands. Instant = snap, no turn. */
  faceTile(npc: NpcState, tile: Tile, instant?: boolean): void;
  /** Face an angle (JAU11, 0 south, 512 west, 1024 north, 1536 east). Instant = snap, no turn. */
  faceAngle(npc: NpcState, angle: number, instant?: boolean): void;
  setTarget(npc: NpcState, target: ActorRef | null): void;
  message(text: string, kind?: 'game' | 'npc', speaker?: string): void;
  /** Overhead text on an npc for a few ticks plus a chat line. */
  say(npc: NpcState, text: string): void;
  /** Heal the player, capped at base hitpoints (or the modifyPlayer cap). */
  healPlayer(amount: number, showSplat: boolean): void;
  drainPrayer(points: number): void;
  /** Kill the player now (the death table shows `reason`). */
  killPlayer(reason: string): void;
  /** Turn a prayer off and refuse it until (inclusive) untilTick, saying `message` on each refusal. */
  disablePrayer(prayer: Prayer, untilTick: TickNo, message: string): void;
  /** The player's next attack up to untilTick hits its max (when it hits). */
  boostNextPlayerHit(untilTick: TickNo): void;
  /** End the player's attack cooldown: their next attack can fire this tick. */
  readyPlayerAttack(): void;
  /**
   * Root the player through untilTick (inclusive), replacing any hold: no steps, the route dropped. `stun` also
   * stops attacks, refuses move / attack clicks and ends the interaction (Verzik's body slam; a web roots only).
   * A past tick releases.
   */
  holdPlayer(untilTick: TickNo, stun: boolean): void;
  /**
   * Fight-wide player modifiers (Colosseum Frailty and Myopia); `attackSpeedDelta` is added to the ticks every
   * player attack and cast waits after it (never below 1; 0 = normal). Each field replaces its last value.
   */
  modifyPlayer(m: { readonly maxHitpoints?: number; readonly attackRangeDelta?: number; readonly attackSpeedDelta?: number }): void;
  /** Add ticks to the player's attack delay now: the next attack fires that many ticks later (a stagger). */
  delayPlayerAttack(ticks: number): void;
  /**
   * Set a skill's current level (drain, lower, restore or a temporary boost), at least 0. It returns toward the
   * base level by 1 every 100 ticks like any drain or boost (docs/engine.md 17).
   */
  setPlayerSkill(skill: Exclude<Skill, 'hitpoints' | 'prayer'>, level: number): void;
  /**
   * Poison the player, starting at `damage` a hit (severity 5 x damage): a proc 30 ticks on and every 30 after.
   * Nothing while immune, envenomed or poisoned as hard; cured by antipoison potions (docs/engine.md 17).
   */
  poisonPlayer(damage: number): void;
  /** Envenom the player: 6 damage 30 ticks on, then 2 more a hit every 30 ticks, at most 20. Nothing while immune. */
  venomPlayer(): void;
  /** Burn: add `stacks` stacks (at most 5 held), each lasting `ticks` (default 40); a hit of the stacks held every 4 ticks. */
  burnPlayer(stacks: number, ticks?: number): void;
  /**
   * Bleed (replaces one running): `damage` next tick and every `every` ticks after, and on each tick the player
   * runs, for the next `ticks` ticks (default 14).
   */
  bleedPlayer(damage: number, every: number, ticks?: number): void;
  /** Lower run energy by `amount` (0..10000, 100 = 1%); at 0 run turns off. */
  drainRunEnergy(amount: number): void;
  /** Turn run on or off; `lockUntil` refuses the run toggle (and ctrl-click runs) through that tick. */
  setPlayerRun(running: boolean, lockUntil?: TickNo): void;
  /** Forced chat on the player: overhead text for 5 ticks and a chat line. */
  sayPlayer(text: string): void;
  /** Restore prayer points, never above the Prayer level. */
  restorePrayer(points: number): void;
  /** Restore special attack energy (0..1000, 10 = 1%), at most full. */
  restoreSpecEnergy(amount: number): void;
  /** The player's worn equipment bonuses now (attack, defence, strength, ranged and magic damage, prayer). */
  playerBonuses(): Bonuses;
  /**
   * Exact move on the player (knockback, pull, throw): the tile becomes `tile` now and the renderer slides the
   * player there from delayCycles to delayCycles + durationCycles; route and attack end, and move / attack clicks
   * are refused through lockUntil (default: the tick the slide ends). `seq` plays at delayCycles (docs/engine.md 18).
   */
  forceMovePlayer(tile: Tile, delayCycles: number, durationCycles: number, opts?: { readonly seq?: number; readonly lockUntil?: TickNo }): void;
  /** Forced walking: the player walks (runs with `run`) to `tile`, no attacks and move / attack clicks refused through untilTick. */
  walkPlayer(tile: Tile, untilTick: TickNo, run?: boolean): void;
  /**
   * Take a worn item off: 'inventory' puts it in the first free slot (null when there is none or nothing is worn
   * there); 'away' removes it and returns it for giveWorn. Without a weapon the player fights unarmed.
   */
  takeWorn(slot: EquipSlot, into: 'inventory' | 'away'): ItemStack | null;
  /** Wear an item again (after takeWorn 'away'): in an empty slot it is worn, else it goes to a free inventory slot; null = neither. */
  giveWorn(item: ItemStack, slot: EquipSlot): 'worn' | 'inventory' | null;
  /** Runtime collision: block or free a tile for movement. */
  setBlocked(tile: Tile, blocked: boolean): void;
  /** Add a loc (drawn and colliding); one loc per (tile, shape) replaces the old one. */
  addLoc(loc: DynamicLoc): void;
  /** Remove the loc at (tile, shape): one added at runtime or one of the map. */
  removeLoc(tile: Tile, shape: number): void;
  /** Play a seq on the added loc at a tile (any shape). */
  locAnim(tile: Tile, seqId: number, delayCycles?: number): void;
  /**
   * Make a loc (map or added) clickable: its def's ops (Take-axe, Mine, Absorb) go in the world menu over its
   * footprint; a click walks the player beside it, then EncounterInstance.onLocOp runs. False = not clickable.
   */
  setLocClickable(loc: { readonly id: number; readonly tile: Tile; readonly rotation?: number }, clickable: boolean): void;
  /** Put `qty` of an item in the inventory (stacked when the obj def is stackable); false = no room, nothing given. */
  giveItem(objId: number, qty?: number): boolean;
  /** Take up to `qty` of an item out of the inventory; returns how many were taken. */
  takeItem(objId: number, qty?: number): number;
  /** Client varbit (kept for the ui and debug). */
  setVarbit(id: number, value: number): void;
  /** Overhead prayer icon on an npc (headicon), null = none. Shown only; damage rules stay the controller's. */
  setNpcOverhead(npc: NpcState, icon: OverheadIcon | null): void;
  /**
   * Fade an npc's whole model from one transparency to another (0 opaque .. 255 invisible) over durationCycles,
   * starting delayCycles from now; it holds `to` until the next fade.
   */
  fadeNpc(npc: NpcState, from: number, to: number, delayCycles: number, durationCycles: number): void;
  /** A second bar under the boss bar (Ocellus' charge meter), null = none. */
  setBossBarExtra(extra: { readonly value: number; readonly max: number } | null): void;
  /**
   * Black over the 3D view (under the HUD): opacity 0 (none) .. 255, the client easing to it 1 per client cycle.
   * The game's value is a transparency, 255 - this (Nex's Embrace Darkness). Shown only; not in hashed state.
   * `cycles`: a linear fade from the shown value over that many client cycles (0 = at once), the game's fade
   * overlay (Drakan's 50-cycle fades).
   */
  setScreenDarkness(level: number, cycles?: number): void;
}

/** Per-npc AI, called in npc index order in the npc phase. */
export interface NpcController {
  tick(npc: NpcState, ctx: EncounterContext): void;
  /** A hit landed on this npc (after hp changed); hpBefore for threshold rules, source for retaliation. */
  onHit?(npc: NpcState, damage: number, hpBefore: number, ctx: EncounterContext, source: ActorRef): void;
  /** Change an incoming hit before it lands (deflect, reduction); returns the damage to apply. */
  modifyIncoming?(npc: NpcState, hit: IncomingHit, ctx: EncounterContext): number;
  /**
   * Refuse the player's attack on this npc: a string is said in chat ('' = silent) and the attack ends, before
   * any step toward it; null / undefined = allowed. Asked every tick the player is set to attack it.
   */
  refuseAttack?(npc: NpcState, attack: PlayerAttackInfo, ctx: EncounterContext): string | null | undefined;
  /** Change the player's attack on this npc as it fires, before the accuracy and damage rolls (PlayerAttackMod). */
  modifyPlayerAttack?(npc: NpcState, attack: PlayerAttackInfo, ctx: EncounterContext): PlayerAttackMod | null | undefined;
  /**
   * A non-Attack npc op (Mine, Chop; op 1..5): with this set the click walks the player into melee reach and this
   * runs on arrival, once; without it every op attacks as before. The Attack op is the def's, else op 2.
   */
  onOp?(npc: NpcState, op: number, ctx: EncounterContext): void;
  /** An inventory item used on this npc, on arrival in melee reach; absent = "Nothing interesting happens." */
  onItemUse?(npc: NpcState, item: { readonly slot: number; readonly id: number }, ctx: EncounterContext): void;
  onDeath?(npc: NpcState, ctx: EncounterContext): void;
}

/** An npc hit that landed on the player (EncounterInstance.onPlayerHit). */
export interface LandedHit extends HitRoll {
  readonly source: ActorRef;
  readonly style: CombatStyle;
}

/** One running fight. */
export interface EncounterInstance {
  /** Step 1 of the tick: arena timers, scripted events. */
  onTickStart?(ctx: EncounterContext): void;
  /** Controller for an npc it spawned. */
  controller(npc: NpcState): NpcController | undefined;
  status(ctx: EncounterContext): 'running' | 'won' | 'lost';
  /** Practice panel / Actions menu. */
  practice?(actionId: string, ctx: EncounterContext): void;
  /** An optional timing cue projected onto the arena by the practice overlay. */
  practiceCue?(): PracticeCue | undefined;
  /** A packet before the engine applies it; true = consumed (not applied). */
  onPacket?(packet: InputPacket, ctx: EncounterContext): boolean;
  /**
   * An npc hit landed on the player (after hp changed), every one: prayed and 0 too. `hit` = its source, style
   * and roll (accuracy 'none' when a protection prayer blocked it); the engine always passes it.
   */
  onPlayerHit?(damage: number, label: string, ctx: EncounterContext, hit?: LandedHit): void;
  /**
   * The player attacked an npc this tick (the tick of their attack animation); `spell` = a cast's spell obj id;
   * `launch` = what was rolled on the target, before it lands (the engine always passes it).
   */
  onPlayerAttack?(target: NpcState, ctx: EncounterContext, spell?: number, launch?: PlayerLaunch): void;
  /** After the player phase of every tick (clicks, attack, movement): `world.player.tile` is where the player ended it. */
  afterPlayer?(ctx: EncounterContext): void;
  /** The player reached a clickable loc (setLocClickable) after choosing its op 1..5: beside its footprint, once. */
  onLocOp?(loc: { readonly id: number; readonly tile: Tile }, op: number, ctx: EncounterContext): void;
  /**
   * Where the fight's start camera looks while no npc is up (a boss that rises later: the Great Olm); `height` =
   * units above the tile kept in view (default 96 per tile of size).
   */
  cameraTarget?(): { readonly tile: Tile; readonly size: number; readonly height?: number } | null;
}

/** A content module's export. */
export interface Encounter {
  readonly info: EncounterInfo;
  /** Regions to load and draw. */
  regions(options: EncounterOptions): readonly number[];
  /** Planes to draw; absent = [0]. */
  planes?(options: EncounterOptions): readonly number[];
  /** Everything to preload before start (npcs, seqs, spotanims, regions, sounds via seqs). */
  assets(options: EncounterOptions): AssetManifest;
  /** Spawn and place everything for tick 0. */
  create(ctx: EncounterContext): EncounterInstance;
}
