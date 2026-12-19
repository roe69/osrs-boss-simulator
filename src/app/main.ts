// Boot: load the cache, build every module from its factory and run the two loops - the 600 ms tick (engine)
// and the rAF render loop (renderer + ui). Rendering never advances the game (docs/architecture.md).
// Flow: loading -> boss select -> encounter modal -> countdown -> fight -> summary -> restart / boss select.
// The boss select screen is the phase still named 'lobby' in code.

import {
  Collision, CYCLES_PER_TICK, DEFAULT_CACHE_ID, carryPoint, clockSpeed, DEFAULT_FETCH_CONCURRENCY, DEFAULT_OPENRS2_BASE, REGION_SIZE, regionsUnder, TICK_MS, TILE_UNITS, fightOptions, startOptions, trackDevicePixels,
  type ActorView, type CollisionMap, type GroundView, type CombatEvent, type ScreenPoint, type Encounter, type EncounterInfo, type EncounterOptions, type InputPacket, type LoadProgress, type Loadout,
  type ActorAnchor, type ActorKey, type AddonFight, type FpsCap, type RenderOptions, type RunSummary, type SeqPlay, type Settings, type StageCarry, type StartRequest, type TickReport, type Tile, type WorldSnapshot,
} from '../shared';
// The build's add-on, or null (docs/addons.md): the one place it is imported; everything else gets it passed in.
import addon from 'sim:addon';
import { createAssets, loadItemIndex, synthesizeSound } from '../cache';
import { createAudio } from '../audio';
import { buildCollision, createCollisionMap, createEngine, createInputQueue, createItemTables, createTickClock, KIT_WEARPOS, weaponBasOf, weaponExtra } from '../engine';
import { createFrameLimiter, createRenderer, NO_WEBGL, locExtent, standingExtent, yawToward, type SimSceneSpec } from '../render';
import { createSettingsStore, createUi } from '../ui';
import { ENCOUNTERS } from '../content';
import { ACHIEVEMENTS } from '../content/achievements';
import { achievementStore, createTracker } from '../achievements';
import type { AchievementOutcome } from '../shared/achievements';
import { createLoadingScreen } from './loading';
import { bootMusicEmbed, parseMusicEmbed } from './musicEmbed';
import { createEmbedMenu, sceneNames } from './embedMenu';
import { clickCombat, createClickPlayer, inQuad, uncarryPoint } from './stageClick';
import { createFollowPlayer } from './stageFollow';
import { crossFrame, type ClickCross } from '../ui/hud/world';
import { NO_INSET, createLoadSum, embedCommand, insetStage, npcSlotId, npcSlotInfo, parseEmbed, sceneLoopTick, stageRing, type EmbedCommand, type Inset } from './embed';
import {
  LOBBY_BASE, LOBBY_LOADOUT, LOBBY_SIZE, lobbyBesideOffsets, lobbyLocOffset, lobbyShotShift, showcaseEncounter, showcaseModels, showcaseScene,
  type LobbyExtent, type Rect, type ShowcaseDriver, type ShowcaseModel,
} from './lobby';
import {
  PITCH, RING_ENVELOPE_FILL, RING_ZOOM, blendView, cameraYaw, createRingTurn, crowdAt, crowdFades, groupStep, drawnSlots, frontView,
  followView, partsBox, ringFocus, ringPitch, ringView, sceneCarry, ringViews, slotOf, spotlights, type FitPart, type ModelInBox, type RingView,
} from './ring';
import { CUE_NONE, createShowcaseSequencer, seqMs } from './showcaseSeq';
import { cameraProgress } from './stageCrowd';
import { FOLLOW, followAt, followBlend, followStep, type FollowState, type FollowTarget } from './sceneFollow';
import {
  carriesOver, createScenePlayer, parseScene, placeOrientation, sceneSnap, sceneTurn, FRONT_SCENE_SHARE, PLAYER_TOP, SCENE_LIMITS, SCENE_SPLAT_CYCLES, sceneManifest, sceneProps, sceneScale, spriteFrameAt,
  type SceneAnchor, type SceneDefs, type SceneFrame, type StageScene,
} from './stageScene';
import { arenaOf, arenaOffset, type StageArena } from './stageArena';
import { npcArenaOf } from './stageNpcArenas';
import { npcShowcase } from './stageNpcSeqs';
import { ORBIT_DISTANCE } from '../render/camera';
import { seqCycles } from '../render/pose';
import { createBossSelect, type SelectEntry } from '../ui/screens/bossSelect';
import { createFightCounter } from './fightCounter';
import { createOverlayLayer, drawOverlayText, type GroundMark } from './overlayLayer';
import { argbOf, cssOf, groundMarkerStore, visibleMarkers } from '../ui/settings/groundMarkers';
import { fightManifest, manifestSounds, selectManifest, setupManifest } from './manifest';
import { frameTime } from './timeline';
import { PRESENCE, PRESENCE_SHOWN, createPresence, type PresenceLook } from './presence';
import { createSceneFade, fadeSwapReady } from './sceneFade';
import {
  createRecorder, createReplayBar, createReplayList, createReplayRunner, createReplayStore, decodeRecording, encodeRecording, freeCameraDrag,
  replayFileName, stateHash, withPractice, type Recorder, type Recording, type ReplayBar, type ReplayRunner,
} from '../replay';
import { SIM_BUILD, setGraphicsInfo } from '../ui/screens/build';
import { createMetronome, withMetronome } from '../ui/hud/metronome';
import { createSpriteCache } from '../ui/draw/sprites';
import { createTextRenderer } from '../ui/draw/text';
import { CROSS, HITMARK, uiSpriteIds } from '../ui/draw/ids';
import { SPLAT_SLOTS } from '../ui/hud/world';

type Hit = Extract<CombatEvent, { kind: 'hit' }>;

/** Ticks between the fight's result and the summary panel (lets the death animation play). */
const SUMMARY_DELAY = 3;
/** Fight camera zoom (clientscript value, fov 300) and pitch (JAU14): zoomed out, looking down across the arena (our choice). */
const FIGHT_ZOOM = 315;
const FIGHT_PITCH = 2200;
/** Boss select pointer: a press that moves less than this (CSS px) within CLICK_MS is a click; wheel steps at most every WHEEL_MS. */
const CLICK_PX = 6;
const CLICK_MS = 450;
const WHEEL_MS = 90;
/** Time constant (s) of the camera easing to a new fit. Own value. */
const CAM_TAU = 0.2;
/** Dock portraits: side in px and the share of it the drawn model's screen box fills, drawn once at boot. Own values. */
const PORTRAIT = 192;
const PORTRAIT_FILL = 0.8;
/** A boss drawn as a lobby loc keeps the cylinder fit (no hull to measure): this share of the card, by eye. */
const PORTRAIT_LOC_FILL = 1.2;
/** Embed fit=front: square (px) each slot is drawn at once to measure its model in its cylinder (measureModels). */
const MEASURE = 256;
/**
 * Stage embed: the one camera fit (RING_ENVELOPE_FILL) times this, pulling the ring back so the neighbours beside
 * the front boss stay inside a host page's frame. Own value, by eye.
 */
const EMBED_FILL = 0.85;
/**
 * Embed sim:empty with fit=front: the camera frames the scene as if a human-size boss (size 1, the height of the
 * smallest ring bosses) stood on the scene's front row, at that boss's pitch, and the scene is at its real size.
 */
const EMPTY_STAND: LobbyExtent = { radius: 64, top: 240 };
const EMPTY_PITCH = ringPitch(EMPTY_STAND);
/** Embed fit=front: a stage under this width / height is tall (frontView's `tall`) unless the host says (sim:tall). Own value. */
const TALL_ASPECT = 1.2;
/** Spotlight weight on a portrait card's boss (the ring's front boss gets 1). Own value. */
const PORTRAIT_SPOT = 0.5;

function renderOptions(s: Settings): RenderOptions {
  const g = s.graphics;
  return {
    renderScale: g.renderScale, fpsCap: g.fpsCap, antiAliasing: g.antiAliasing, banding: g.banding,
    smoothAnimations: g.smoothAnimations, removeVertexSnapping: g.removeVertexSnapping, brightness: g.brightness,
    contrast: g.contrast, saturation: g.saturation, drawDistance: g.drawDistance, fogDepth: g.fogDepth,
  };
}

async function boot(): Promise<void> {
  const gameCanvas = document.getElementById('game') as HTMLCanvasElement;
  const overlay = document.getElementById('overlay') as HTMLCanvasElement;
  const root = document.getElementById('ui') as HTMLElement;
  // Stage embed (docs/embed.md): only the ring, for a framing host page; no DOM, no fight assets at boot.
  const knownIds = ENCOUNTERS.map((e) => e.info.id);
  // `query`: the address's; `embed` (below) is the same with the host's sim:ring in it when wait=1.
  const query = parseEmbed(location.search, knownIds);
  // Embed: no loading screen (no title, bar or note), only the page backdrop until the stage draws.
  const loading = createLoadingScreen(document.body, !!query);
  if (query) root.style.display = 'none';
  /** Embed: messages to the framing page. They carry no private data, so '*' is fine. */
  const toHost = (msg: object): void => {
    if (query && window.parent !== window) window.parent.postMessage(msg, '*');
  };
  // Embed: the host is listened to from the start; its commands wait here until the stage exists, then run in order.
  const early: EmbedCommand[] = [];
  let onCommand: ((c: EmbedCommand) => void) | null = null;
  // wait=1: the first sim:ring settles this; any other (or one without wait=1) is ignored.
  let takeRing: ((c: Extract<EmbedCommand, { type: 'sim:ring' }>) => void) | null = null;
  const ringAsked = query?.wait ? new Promise<Extract<EmbedCommand, { type: 'sim:ring' }>>((r) => (takeRing = r)) : null;
  if (query) {
    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || window.parent === window) return;
      const c = embedCommand(e.data);
      if (c?.type === 'sim:ring') {
        const take = takeRing;
        takeRing = null;
        take?.(c);
      } else if (c) (onCommand ? onCommand(c) : early.push(c));
    });
    toHost({ type: 'sim:hello' });
  }
  // Embed: sim:progress, summed over every load the stage waits for, at most every 100 ms.
  const loads = createLoadSum();
  let progressDue = 0, progressSent = '';
  const sendProgress = (): void => {
    progressDue = 0;
    const k = `${loads.loaded}/${loads.total}`;
    if (k === progressSent) return;
    progressSent = k;
    toHost({ type: 'sim:progress', loaded: loads.loaded, total: loads.total });
  };
  const tracked = (key: string, then?: (p: LoadProgress) => void) => (p: LoadProgress): void => {
    then?.(p);
    if (!query) return;
    loads.update(key, p.done, p.total);
    if (!progressDue) progressDue = window.setTimeout(sendProgress, 100);
  };
  const fail = (message: string): void => {
    loading.error(message);
    toHost({ type: 'sim:error', message });
  };
  const settings = createSettingsStore('sim.settings', addon);
  const assets = createAssets({ cacheId: DEFAULT_CACHE_ID, baseUrl: DEFAULT_OPENRS2_BASE, concurrency: DEFAULT_FETCH_CONCURRENCY, useIndexedDb: true });
  // wait=1: while the host fetches its ring, warm what every ring loads (master index and reference tables, the npc
  // and seq config groups, texture defs); -1 names no def. Untracked: sim:progress starts with the ring's loads.
  if (ringAsked) void assets.require({ npcs: [-1], seqs: [-1] }).catch((e: unknown) => console.warn('[sim] warm-up', e));
  // Offline preset tables until the cache item index loads (they cover every preset's ids).
  let items = createItemTables();
  const engine = createEngine({ addon });
  const input = createInputQueue();
  const clock = createTickClock({ maxCatchUp: 5 });
  // A stage embed is a backdrop, not a game: 60 frames a second, whatever the display, keeps its core cost a third of 144.
  const frameCap = (cap: FpsCap): FpsCap => (query && (cap === 0 || cap > 60) ? 60 : cap);
  const limiter = createFrameLimiter(frameCap(settings.get().graphics.fpsCap));

  // The player's kits and movement seqs come from the engine's appearance; a throwaway start reads them.
  engine.start({ encounter: showcaseEncounter([]), options: {}, loadout: LOBBY_LOADOUT, collision: createCollisionMap(0, 0, 0, 0), items, assets, seed: 1 });
  const me = engine.snapshot().actors.find((a) => a.kind === 'player')!.appearance!;
  // wait=1: the host's sim:ring, checked as the address's bosses / front, stands in for them from here on.
  const hostRing = ringAsked ? stageRing(await ringAsked, knownIds) : null;
  if (ringAsked && !hostRing) {
    fail('sim:ring names no boss or npc slot');
    return;
  }
  const embed = query && hostRing ? { ...query, ...hostRing } : query;
  const onStage = embed?.bosses ? ENCOUNTERS.filter((e) => embed.bosses!.includes(e.info.id)) : ENCOUNTERS;
  // Embed `npc:<id>` slots: any npc from the cache, on its def's model and stand seq.
  const embedNpcs = (embed?.bosses ?? []).flatMap((k) => npcSlotId(k) ?? []);
  const stageManifest = selectManifest(onStage);
  try {
    await assets.require({ ...stageManifest, npcs: [...(stageManifest.npcs ?? []), ...embedNpcs] }, tracked('boot', (p) => loading.progress('Loading game data', p)));
    // Showcase bosses idle on their def's stand seq.
    const idle = [
      ...onStage.map((e) => e.info.lobbyStand?.standSeq ?? assets.npc(e.info.lobbyNpcId)?.standSeq ?? -1),
      ...embedNpcs.map((id) => assets.npc(id)?.standSeq ?? -1),
    ].filter((s) => s >= 0);
    await assets.require({ seqs: idle }, tracked('idle'));
  } catch (e) {
    fail(String(e instanceof Error ? e.message : e));
    return;
  }
  // Every item from the cache (search, stats, names), kept in IndexedDB after the first build; on a failure
  // the offline preset tables stay.
  if (!embed) {
    try {
      loading.progress('Building item list', { done: 0, total: 1, bytes: 0 });
      items = createItemTables(await loadItemIndex(assets));
    } catch (e) {
      console.warn('[sim] item index', e);
    }
    // Item names and stack flags for any setup (the group the index was built from: in IndexedDB by now).
    void assets.require({ icons: [] }).catch((e: unknown) => console.warn('[sim] obj defs', e));
  }

  // Boss select: every boss on one ring on the renderer's fx stage (no map), spaced and framed by its posed
  // bounding cylinder (its stand seq, and the lobby loc drawn over it).
  // Embed npc slots with no def or no model are dropped (sim:ready lists what is on the ring).
  const npcInfos = embedNpcs.flatMap((id) => {
    const def = assets.npc(id);
    return def && def.models.length && standingExtent(assets, id) ? [npcSlotInfo(id, def.name, npcShowcase(id, ENCOUNTERS.map((e) => e.info)))] : [];
  });
  const stageInfos = [...onStage.map((e) => e.info), ...npcInfos];
  const showcase = showcaseModels(stageInfos, (id) => assets.npc(id), (info, spawn) => {
    const loc = info.lobbyLocId === undefined ? undefined : assets.loc(info.lobbyLocId);
    return standingExtent(assets, info.lobbyNpcId, info.lobbyLocId, loc && lobbyLocOffset(spawn, loc), [], info.lobbyStand?.standSeq, lobbyBesideOffsets(spawn, info, (i) => assets.loc(i)));
  }, embed?.bosses?.filter((k) => stageInfos.some((i) => i.id === k)) ?? undefined);
  const lobbyModels = showcase.models, ring = showcase.ring;
  const lobbyMap = createCollisionMap(LOBBY_BASE.x, LOBBY_BASE.y, LOBBY_SIZE, LOBBY_SIZE);
  const lobbySpec = showcaseScene(lobbyModels);
  const indexOf = (id: string): number => Math.max(0, lobbyModels.findIndex((m) => m.info.id === id));
  // A boss's showcase seqs load when it comes to the front (embed: every slot's in the background); it idles until then.
  const readySeqs = new Set<number>();
  const swingExtent = new Map<string, LobbyExtent>();
  const warming = new Map<string, Promise<void>>();
  const warm = (m: ShowcaseModel, onProgress?: (p: LoadProgress) => void): Promise<void> => {
    let p = warming.get(m.info.id);
    if (p) return p;
    const seqs = m.info.showcase?.seqs ?? [];
    // The despawn (death) seq too: a stage scene plays it as step seq 'death'.
    const load = [...seqs, ...(m.info.showcase?.despawn !== undefined ? [m.info.showcase.despawn] : [])];
    p = (load.length ? assets.require({ seqs: load }, onProgress) : Promise.resolve()).then(() => {
      for (const s of seqs) readySeqs.add(s);
      const loc = m.info.lobbyLocId === undefined ? undefined : assets.loc(m.info.lobbyLocId);
      const e = standingExtent(assets, m.info.lobbyNpcId, m.info.lobbyLocId, loc && lobbyLocOffset(m.spawn, loc), seqs, m.info.lobbyStand?.standSeq, lobbyBesideOffsets(m.spawn, m.info, (i) => assets.loc(i)));
      if (e) swingExtent.set(m.info.id, e);
      viewsKey = '';
    }, (e: unknown) => (warming.delete(m.info.id), console.warn('[sim] showcase seqs', m.info.id, e)));
    warming.set(m.info.id, p);
    return p;
  };
  /** The boss at the front first, then its neighbour each side, so a step along the ring performs at once. */
  const warmNear = (i: number): void => {
    const n = lobbyModels.length;
    void warm(lobbyModels[i]!).then(() => Promise.all([warm(lobbyModels[(i + 1) % n]!), warm(lobbyModels[(i + n - 1) % n]!)]));
  };
  // The front boss's seq cycle, asked once a tick by the stage's encounter on the engine's timeline; `performer`
  // is the model playing it (-1 = none: turning, or held for still shots).
  const seqr = createShowcaseSequencer();
  const seqDuration = (id: number): number | undefined => {
    const s = readySeqs.has(id) ? assets.seq(id) : undefined;
    return s && seqMs(s);
  };
  let performer = -1;
  let holdShow = false;
  // Embed scenes (docs/embed.md "Scenes"): the scene loaded and shown (the showcase seqs hold while one is set), its
  // player on the front slot once the ring rests, and a count of asks so a slow load never replaces a newer scene.
  let stageScene: StageScene | null = null;
  // A fixed scene (scene.fixed) is placed once in front of slot `origin` and carried with the camera from there.
  // `empty`: placed for an empty stage (its scale differs), so it is placed again when that changes.
  // `placed`: the slot its beside-the-boss actors were last placed for (a solo swap places them as it starts).
  // held: its clock has not started (it is still growing in); stop: the tick its clock froze on (it is leaving).
  let scenePlay: {
    front: number; origin: number; empty: boolean; player: ReturnType<typeof createScenePlayer>; placed?: number; t0: number; held?: boolean; stop?: number;
    /** The same player when its one player actor can be clicked about (stageClick.ts). */
    click?: ReturnType<typeof createClickPlayer<ReturnType<typeof createScenePlayer>>>;
  } | null = null;
  /** The last click cross drawn over the stage (screen px, the game's walk / action cross). */
  let stageCross: ClickCross | null = null;
  /** The scene's frame for an engine tick: a leaving scene plays nothing new. */
  const sceneFrame = (tick: number): SceneFrame => scenePlay!.player.frame(scenePlay!.stop !== undefined ? Math.min(tick, scenePlay!.stop) : tick);
  /** Scene plays so far: each gets actor keys of its own (createScenePlayer `gen`). */
  let scenePlays = 0;
  let sceneCarried: { sf: SceneFrame; boss: object | null; views: Set<object> } | null = null;
  /** The front boss's view in the last ring snapshot while a non-fixed scene plays (turned with it, fixedCarry). */
  let sceneBossView: object | null = null;
  let sceneAsks = 0;
  // A scene loc's posed size for the fit=front camera, measured once (a yew stands far taller than a player).
  const locSizes = new Map<number, { radius: number; top: number } | undefined>();
  const locSize = (id: number): { radius: number; top: number } | undefined => {
    if (!locSizes.has(id)) locSizes.set(id, locExtent(assets, id));
    return locSizes.get(id);
  };
  // The embed has no item index: a weapon with no row moves by its cache name and combat interface (obj op 94).
  const sceneBas = (id: number) => {
    const o = assets.obj(id);
    return o?.wearPos1 === 3 ? weaponBasOf(id, o.name, 'category' in o && typeof o.category === 'number' ? o.category : -1) : weaponExtra(id).bas;
  };
  const sceneDefs: SceneDefs = { obj: (id) => assets.obj(id), npc: (id) => assets.npc(id), loc: (id) => assets.loc(id), kits: me.kits, kitWearPos: KIT_WEARPOS, bas: sceneBas, seq: (id) => assets.seq(id) };
  // Embed fit=front: each slot's own camera, so its scene is drawn at real size beside it (the game's sizes: a 2x
  // player and bodyguards stood as tall as Duke Sucellus or Kree'arra); otherwise one camera framed on the tallest
  // boss, and the scene with it.
  const fit = embed?.fit ?? 'ring';
  // A fixed scene has one scale for every slot: against the tallest ring boss in either mode.
  const sceneScaleOf = (m: ShowcaseModel): number => stageScene?.scale
    ?? (fit === 'front' && !stageScene?.fixed ? 1
      : sceneScale(Math.max(...lobbyModels.map((x) => x.extent.top)), fit === 'front' ? FRONT_SCENE_SHARE : 0.5));
  // A fixed scene stands clear of the biggest ring slot's footprint, the same place in front of every slot.
  const sceneClear = (m: ShowcaseModel): number => (stageScene?.fixed ? Math.max(...lobbyModels.map((x) => x.spawn.size)) : m.spawn.size);
  const driver: ShowcaseDriver = {
    get focus() {
      return performer;
    },
    cue: (t) => (performer < 0 ? CUE_NONE : seqr.step(t, seqDuration)),
  };
  // The camera per slot at the current window size (the same view for every boss unless embed fit=front), redone
  // when the size, a slot's fit or the scene changes.
  let views: RingView[] = [];
  // A scene camera move's two ends (fit=front) and scratch for the blend.
  let viewsFrom: RingView[] | null = null, viewsTo: RingView[] | null = null;
  const camFrom = { pitch: 0, distance: 1, shiftX: 0, shiftY: 0 }, camTo = { ...camFrom };
  let viewsKey = '', sizeKey = '';
  // A follow camera (scene `follow`, fit=front): its eased state and the scene play it is for, the
  // framing it eases toward (redone each tick), and the focus's offset from the ring's (world tiles; eased back to 0
  // once nothing follows).
  let follow: FollowState | null = null, followPlay: object | null = null, followKey = '';
  // The framings of the tick they were made on and of the next tick (the target blends between them over the tick).
  let followTarget: FollowTarget | null = null, followNext: FollowTarget | null = null;
  // A spotanim's length in cycles (its seq's), for the follow's `marks`: only one still playing is kept in view.
  const spotLengths = new Map<number, number>();
  const spotLength = (id: number): number => {
    const n = spotLengths.get(id);
    if (n !== undefined) return n;
    const s = assets.spotAnim(id), q = s && s.seq >= 0 ? assets.seq(s.seq) : undefined;
    // Not loaded yet: a tick, asked again later.
    if (!s || (s.seq >= 0 && !q)) return CYCLES_PER_TICK;
    spotLengths.set(id, q ? seqCycles(q) : CYCLES_PER_TICK);
    return spotLengths.get(id)!;
  };
  const followOff = { x: 0, y: 0 };
  // A followed npc's posed size, measured once its model is in.
  const npcSizes = new Map<number, { radius: number; top: number }>();
  const npcSize = (id: number): { radius: number; top: number } | undefined => {
    if (!npcSizes.has(id)) {
      const e = standingExtent(assets, id);
      if (e) npcSizes.set(id, e);
    }
    return npcSizes.get(id);
  };

  // Arenas by region list and planes: the scene spec (base = SW corner of the regions) and collision, built
  // once. The collision is shared by every run of the arena; the engine layers each run's changes over it.
  const arenas = new Map<string, { key: string; spec: SimSceneSpec; collision: CollisionMap }>();
  const arenaFor = (regions: readonly number[], planes: readonly number[]): { key: string; spec: SimSceneSpec; collision: CollisionMap } => {
    const key = `arena:${regions.join(',')}:${planes.join(',')}`;
    let a = arenas.get(key);
    if (!a) {
      const squares = regions.flatMap((r) => assets.mapSquare(r) ?? []);
      const baseX = Math.min(...regions.map((r) => (r >> 8) * REGION_SIZE));
      const baseY = Math.min(...regions.map((r) => (r & 255) * REGION_SIZE));
      a = { key, spec: { regions, planes, baseX, baseY, terrainPaint: null }, collision: buildCollision(squares, (id) => assets.loc(id)) };
      arenas.set(key, a);
    }
    return a;
  };
  // Encounters whose own assets finished loading (each fight loads its arena on its first start).
  const loaded = new Set<string>();

  let renderer: ReturnType<typeof createRenderer>;
  try {
    renderer = createRenderer(gameCanvas, assets, renderOptions(settings.get()));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    fail(msg === NO_WEBGL
      ? `${NO_WEBGL}, and the sim needs one of them to draw. Things to check: chrome://gpu (about:support in Firefox) shows whether WebGL is enabled or blocklisted for your GPU driver; the browser's hardware acceleration setting; an extension or privacy setting that blocks WebGL; another browser on the same machine.`
      : `The renderer failed to start: ${msg}`);
    return;
  }
  setGraphicsInfo(`${renderer.context}, ${renderer.software.renderer}${renderer.software.detected ? ' (software)' : ''}`);
  const overlaySprites = createSpriteCache(assets);
  const sceneText = createTextRenderer(assets, null);
  const overlayLayer = createOverlayLayer(gameCanvas, renderer, (id, frame) => overlaySprites.frame(id, frame), addon);
  const audio = createAudio({ pcm: (id) => synthesizeSound(assets.soundBytes(id)) }, settings.get());
  const metronome = createMetronome();
  /** The tick's snapshot with the Metronome plugin's sound added (a fight or a replay only). */
  const heard = (snap: WorldSnapshot): WorldSnapshot => withMetronome(snap, metronome.tick(snap, settings.get().plugins.metronome));
  let sceneKey = '';
  let sceneRegions: ReadonlySet<number> = new Set();
  const showScene = (key: string, spec: SimSceneSpec): void => {
    if (sceneKey === key) return;
    sceneKey = key;
    sceneRegions = new Set(spec.regions);
    renderer.setScene(spec);
  };
  // Ground markers: render only, never in the snapshot or the engine (replays stay deterministic).
  const markers = groundMarkerStore();
  const groundMarks = (snapshot: WorldSnapshot): GroundMark[] => {
    const gm = settings.get().plugins.groundMarkers;
    if (!gm.on || markers.list().length === 0) return [];
    const me = snapshot.actors.find((a) => a.key === snapshot.localPlayer)?.tile ?? null;
    const fallback = argbOf(gm.color);
    return visibleMarkers(markers.list(), sceneRegions, me).map(({ tile, point }) => {
      const c = point.color ?? fallback;
      // Fill: the marker's rgb at fillOpacity (GroundMarkerOverlay.drawTile).
      return { tile, stroke: cssOf(c), fill: cssOf(c, gm.fillOpacity / 255), width: gm.borderWidth, label: point.label };
    });
  };
  const frameCamera = (zoom: number, pitch: number): void => {
    renderer.camera.faceNorth();
    renderer.camera.zoomBy(zoom - renderer.camera.zoom);
    renderer.camera.rotate(0, pitch - renderer.camera.pitch);
  };
  /** Fight start: the camera looks from the player toward the boss (its footprint centre). */
  let fitBoss = false;
  // The boss-flagged npc, else the biggest (Sol's landing form, Zuk), else the encounter's target (the Olm
  // before it rises).
  const startBoss = (): { tile: Tile; size: number; height?: number } | undefined => {
    const live = engine.world.npcs.filter((n) => n && !n.dead);
    const n = live.find((x) => x.spawn.boss) ?? live.reduce<(typeof live)[number] | undefined>((a, x) => (!a || x.spawn.size > a.spawn.size ? x : a), undefined);
    return n ? { tile: n.tile, size: n.spawn.size } : engine.cameraTarget() ?? undefined;
  };
  const faceBoss = (): void => {
    const w = engine.world;
    const boss = startBoss();
    if (!boss) return;
    const h = (boss.size - 1) / 2;
    const yaw = yawToward(w.player.tile.x, w.player.tile.y, boss.tile.x + h, boss.tile.y + h);
    renderer.camera.rotate(yaw - renderer.camera.yaw, 0);
    fitBoss = true;
  };
  /** After a drawn frame: zoom out a step while the boss (its tile and 3/4 of a tile above it per tile of size) is off the screen or under the HUD. */
  const fitBossStep = (width: number, height: number): void => {
    const boss = startBoss();
    const h = boss ? boss.size >> 1 : 0;
    const c = boss && { x: boss.tile.x + h, y: boss.tile.y + h, plane: boss.tile.plane };
    const p = c && renderer.projectAbove(c, 0);
    const top = c && renderer.projectAbove(c, boss.height ?? 96 * boss.size);
    const inView = !!p && !!top && p.x >= 40 && p.x <= width - 260 && top.y >= 50 && p.y <= height - 200;
    const zoom = renderer.camera.zoom;
    if (boss && !inView) renderer.camera.zoomBy(-50);
    if (!boss || inView || renderer.camera.zoom === zoom) fitBoss = false;
  };

  // ---- run state ----
  type Phase = 'lobby' | 'countdown' | 'fight' | 'over' | 'replay';
  let phase: Phase = 'lobby';
  let lastReq: StartRequest | null = null;
  /** The add-on's state for the fight running, null when it has none. */
  let addonFight: AddonFight | null = null;
  let countdownLeft = 0;
  let damage: Hit[] = [];
  let result: { status: 'won' | 'lost'; tick: number; shown: boolean } | null = null;
  let modalOpen = false;
  let starting = false;
  let practice: string[] = [];
  let lastReport: TickReport | null = null;
  // Combat achievements of the fight running (docs/achievements.md); replays are not tracked.
  const tracker = createTracker(ACHIEVEMENTS, achievementStore());
  let achievements: AchievementOutcome | null = null;
  const packetLog: InputPacket[] = [];
  // Replays: every fight is recorded (seed + setup + each tick's packets) and saved when it ends or is left.
  const replays = createReplayStore();
  let recorder: Recorder | null = null;
  let lastRecording: Recording | null = null;
  interface Watching { runner: ReplayRunner; bar: ReplayBar; playing: boolean; speed: number; free: { x: number; y: number } | null; desynced: boolean }
  let watching: Watching | null = null;
  let listEl: HTMLElement | null = null;
  let menuPaused = false;

  const ui = createUi({
    root, overlay, gameCanvas, renderer, assets, settings, items, addon,
    // Every click goes straight into the queue with its event time; the log is for the debug hook below.
    input: { push: (p) => pushInput(p) },
    encounters: ENCOUNTERS.map((e) => e.info),
    actions: {
      start: (req) => void startFight(req),
      restart: () => {
        if (lastReq && phase !== 'lobby') void startFight(lastReq);
      },
      returnToLobby: () => startLobby(),
      practice: (id) => {
        if (id === 'start') {
          if (lastReq) void startFight(lastReq);
        } else {
          practice.push(id);
          tracker.notePractice();
        }
      },
      setMenuPause: (p) => {
        menuPaused = p;
        applyPause();
      },
      replay: () => {
        if (phase === 'lobby' || phase === 'replay') return void showList();
        endRecording();
        if (lastRecording) void watch(lastRecording);
      },
    },
  });

  // ---- boss select ----
  const detailOf = (m: ShowcaseModel): string =>
    [m.info.subtitle, m.spawn.combatLevel > 0 ? `Combat level ${m.spawn.combatLevel}` : '', m.info.tags.includes('Unfinished') ? 'Unfinished' : '']
      .filter(Boolean).join(' - ');
  // The models come in ring order, group by group.
  const selectGroups: { name: string; entries: SelectEntry[] }[] = [];
  for (const m of lobbyModels) {
    const entry: SelectEntry = { id: m.info.id, name: m.info.name, detail: detailOf(m), unfinished: m.info.tags.includes('Unfinished') };
    const last = selectGroups.at(-1);
    if (last?.name === m.group) last.entries.push(entry);
    else selectGroups.push({ name: m.group, entries: [entry] });
  }
  /** Set up fight (the setup modal, variant chooser first) or Quick start (`direct`: the last setup at once). */
  // A boss's setup waits for its presets' icons and the spell sprites (setupManifest), behind a loading screen the
  // first time; its fight's own assets (default options) then download while the setup is open.
  const setupLoads = new Map<string, Promise<void>>();
  const setupReady = async (info: EncounterInfo): Promise<void> => {
    let p = setupLoads.get(info.id);
    if (!p) {
      const screen = createLoadingScreen(document.body);
      const progress = (x: LoadProgress): void => screen.progress(`Loading ${info.name}`, x);
      p = assets.require(setupManifest(info, uiSpriteIds()), progress).then(
        () => screen.close(),
        (e: unknown) => (screen.close(), setupLoads.delete(info.id), console.warn(`[sim] ${info.id} setup`, e)),
      );
      setupLoads.set(info.id, p);
    }
    await p;
    const enc = ENCOUNTERS.find((e) => e.info.id === info.id);
    if (enc) void assets.require(enc.assets(startOptions(info, addon))).catch(() => undefined);
  };
  const setupFight = (info: EncounterInfo, direct: boolean): void => {
    if (modalOpen || phase !== 'lobby') return;
    modalOpen = true;
    void (direct ? Promise.resolve() : setupReady(info)).then(() => ui.openEncounter(info, null, direct)).then((req) => {
      modalOpen = false;
      if (req) void startFight(req);
    });
  };
  const n = lobbyModels.length;
  // Fights simulated and page loads by everyone (fightCounter.ts; load() counts this one): off in a stage embed and
  // in a build with no counter address.
  const fights = createFightCounter(embed ? undefined : (import.meta.env?.VITE_COUNTER_URL as string | undefined));
  const selectView = createBossSelect(selectGroups, {
    focus: (id) => turn.jump(indexOf(id), performance.now()),
    setup: (id) => setupFight(lobbyModels[indexOf(id)]!.info, false),
    quick: (id) => setupFight(lobbyModels[indexOf(id)]!.info, true),
    step: (d) => turn.step(d, performance.now()),
  }, embed ? embed.front : undefined, fights.enabled);
  fights.listen(() => selectView.setCounts(fights.totals()));
  void fights.load();
  // The ring's turn: steps and jumps, eased to rest (ring.ts).
  let turn = createRingTurn(n, indexOf(selectView.selected), performance.now());
  let front = indexOf(selectView.selected);
  // Embed spawn / despawn (presence.ts): each slot pops up once its seqs are in, and shrinks away when it leaves.
  // Solo: only the front slot is wanted; a select while solo despawns it, cuts the ring to the new slot while the
  // stage is empty and spawns that one there. Empty: no slot is wanted; a select cuts the ring the same way.
  const presence = embed ? createPresence(n) : null;
  const looks: (PresenceLook | null)[] = new Array(n).fill(null);
  const popTint = (lk: PresenceLook): ActorView['tint'] =>
    lk.glow > 0 ? { ...PRESENCE.glow, amount: Math.round(lk.glow * PRESENCE.glow.amount) } : null;
  let wasAnimating = false;
  const inView = new Uint8Array(n);
  let solo = embed?.solo ?? false;
  let empty = false;
  // sim:empty as the camera fit and a non-fixed scene's placement see it: changed only once that scene has left the stage.
  let fitEmpty = false;
  let soloNext = -1;
  // The solo swap to soloNext is a fade select: the front slot stays until the cut, made under a sceneFade copy.
  let soloFade = false;
  // A fade sim:empty waiting (null = none): applied under the fade swap's copy, with the select / scene asked with it.
  let emptyFade: boolean | null = null;
  // The solo spotlight's strength 0..1, eased toward its slot's look (SPOT_FADE_MS time constant).
  let spotFade = 1;
  const SPOT_FADE_MS = 120;
  // Embed arena=1 (docs/embed.md "Arenas"): each boss slot's own fight arena, worked out once from its encounter.
  const stageArenas: (StageArena | null | undefined)[] = new Array(n).fill(undefined);
  const arenaAt = (i: number): StageArena | null => {
    if (!embed?.arena) return null;
    if (stageArenas[i] === undefined) {
      const m = lobbyModels[i]!, npc = npcSlotId(m.info.id);
      const enc = ENCOUNTERS.find((e) => e.info.id === m.info.id);
      // An npc:<id> slot stands in its lair from the table (stageNpcArenas.ts), at its own def size.
      stageArenas[i] = npc !== null ? npcArenaOf(npc, m.spawn.size) : enc ? arenaOf(enc) : null;
    }
    return stageArenas[i]!;
  };
  // Which world tiles of slot i's arena a player can stand on (SceneAnchor.floor): a world tile (the ring's) maps to
  // the arena's map tile through the room's turn (the inverse of the ground patch's turn in ringSnapshot), and the
  // map's collision (walls, rocks, pools) says. Built once the arena's squares are in; every tile before that.
  const arenaFloors = new Map<number, (x: number, y: number) => boolean>();
  const floorOf = (i: number): ((x: number, y: number) => boolean) | undefined => {
    const a = arenaAt(i);
    if (!a) return undefined;
    let f = arenaFloors.get(i);
    if (!f) {
      const m = lobbyModels[i]!;
      const o = (m.spawn.orientation - a.view * 512) & 2047, ang = (o * Math.PI) / 1024, s = Math.sin(ang), c = Math.cos(ang);
      const wx = m.spawn.tile.x + m.spawn.size / 2, wy = m.spawn.tile.y + m.spawn.size / 2;
      const mx = a.tile.x + a.size / 2, my = a.tile.y + a.size / 2;
      let col: CollisionMap | null = null;
      f = (x, y) => {
        col ??= (() => {
          const squares = regionsUnder(a.place.from, a.place.w, a.place.h).map((r) => assets.mapSquare(r));
          return squares.every((q) => q) ? buildCollision(squares as never, (id) => assets.loc(id)) : null;
        })();
        if (!col) return true;
        const dx = x + 0.5 - wx, dy = y + 0.5 - wy;
        const tx = Math.floor(mx + dx * c - dy * s), ty = Math.floor(my + dx * s + dy * c);
        return (col.flags(tx, ty, a.place.from.plane) & Collision.BlockMovementFull) === 0;
      };
      arenaFloors.set(i, f);
    }
    return f;
  };
  // The arena's share now (0..1), eased toward shown or not, so a scene's own ground taking over never cuts.
  let arenaFade = 0;
  // A fade swap just went: the arena share snaps to its new value under the copy.
  let arenaSnap = false;
  const ARENA_FADE_MS = 150;
  const ARENA_FADE_TILES = 3;
  // Tiles past the boss's half width, across the view, in which the cutaway takes objects in front of it.
  const ARENA_CUT_MARGIN = 1;
  const presenceLoads = new Map<number, Promise<void>>();
  const warmPresence = (i: number, key?: string): Promise<void> => {
    let p = presenceLoads.get(i);
    if (p) return p;
    // Its showcase seqs: they refit the camera (fit=front), which must not happen mid-spawn. With arena=1 its arena
    // too, so it spawns standing in it.
    const arena = arenaAt(i);
    p = Promise.all([
      warm(lobbyModels[i]!, key ? tracked(key) : undefined),
      arena ? assets.require({ places: [arena.place] }, key ? tracked(`${key}:arena`) : undefined).catch((e: unknown) => console.warn('[sim] arena', lobbyModels[i]!.info.id, e)) : null,
    ]).then(
      () => presence?.ready(i),
      (e: unknown) => {
        console.warn('[sim] showcase seqs', lobbyModels[i]!.info.id, e);
        presence?.ready(i);
      },
    );
    presenceLoads.set(i, p);
    return p;
  };
  // Embed scenes spawn and despawn as one, with the same look (docs/embed.md "Spawn and despawn"): a new or cleared
  // scene waits for the shown one to leave, and a scene in front of a boss leaves and comes back with it on a solo
  // swap; a fixed scene stays through a boss swap. `sceneChanging` = the sim:scene ask under way (0 = none), its
  // scene in `sceneNext` once loaded.
  const scenePresence = embed ? createPresence(1) : null;
  scenePresence?.ready(0);
  let sceneLook: PresenceLook = PRESENCE_SHOWN;
  let sceneChanging = 0;
  let sceneNext: { scene: StageScene | null; ask: number } | null = null;
  /** The ask (0 = none) of a scene that carries over from the shown one (`carriesOver`): the shown one stays meanwhile. */
  let carryAsk = 0;
  /** A carry over's seqs of the scene it took over from (scene actor id -> seq), for the next play to begin with. */
  let carriedSeqs: Map<string, SeqPlay> | null = null;
  /** The ask (0 = none) of a `swap: 'fade'` scene: the shown one stays while it loads, then dissolves into it in place. */
  let fadeAsk = 0;
  const sceneFade = embed ? createSceneFade([gameCanvas, overlayLayer.canvas], overlay) : null;
  const applyScene =(scene: StageScene | null): void => {
    stageScene = scene;
    // fit=front fits the scene's props too.
    viewsKey = '';
    scenePlay = null;
  };
  const NO_SCENE: Pick<SceneFrame, 'actors' | 'locs' | 'objs' | 'projectiles' | 'mapAnims' | 'sprites' | 'marks' | 'splats' | 'bars' | 'ground' | 'crowd' | 'screens'> = {
    actors: [], locs: [], objs: [], projectiles: [], mapAnims: [], sprites: [], marks: [], splats: [], bars: [], ground: null, crowd: null, screens: [],
  };
  let sceneLooked: { sf: SceneFrame; lk: PresenceLook; out: SceneFrame } | null = null;
  /** The scene play whose camera move's end the host has been told of. */
  let cameraTold: object | null = null;
  /** The scene's views sized about their own feet (the floor patch about its centre) and glowing as sceneLook says. */
  const lookedScene = (sf: SceneFrame): SceneFrame => {
    const lk = sceneLook;
    if (lk === PRESENCE_SHOWN) return sf;
    if (sceneLooked?.sf === sf && sceneLooked.lk === lk) return sceneLooked.out;
    const k = lk.scale, tint = popTint(lk);
    const out: SceneFrame = !lk.visible || k <= 0 ? { ...sf, ...NO_SCENE } : {
      ...sf,
      actors: sf.actors.map((a) => ({ ...a, scale: (a.scale ?? 128) * k, tint: tint ?? a.tint })),
      locs: sf.locs.map((l) => ({ ...l, scale: (l.scale ?? 128) * k, tint: tint ?? l.tint })),
      objs: sf.objs.map((o) => ({ ...o, scale: o.scale * k, ...(o.beam ? { grow: k } : {}) })),
      projectiles: sf.projectiles.map((p) => ({ ...p, scale: (p.scale ?? 128) * k })),
      mapAnims: sf.mapAnims.map((m) => ({ ...m, scale: (m.scale ?? 128) * k })),
      ground: sf.ground ? { ...sf.ground, scale: sf.ground.scale * k } : null,
      crowd: sf.crowd ? { ...sf.crowd, scale: sf.crowd.scale * k } : null,
      ...(sf.screens ? { screens: sf.screens.map((v) => ({ ...v, scale: v.scale * k })) } : {}),
    };
    sceneLooked = { sf, lk, out };
    return out;
  };
  // Under the top bar and every layer the ui opens later.
  root.prepend(selectView.el);
  // Embed: every DOM control is hidden from boot (root display none above); keys, wheel and clicks do nothing.
  ui.onSelectKey((k) => {
    if (embed) return;
    const t = performance.now();
    if (k === 'enter') setupFight(lobbyModels[front]!.info, false);
    else if (k === 'left' || k === 'right') turn.step(k === 'left' ? -1 : 1, t);
    else turn.jump(groupStep(ring, turn.target, k === 'up' ? -1 : 1), t);
  });
  // Pointer: a click on the front boss sets up its fight (on another in view, turns to it), the wheel steps one
  // boss a notch. Nothing drags the ring.
  let press: { x: number; y: number; t: number } | null = null;
  let lastWheel = -Infinity;
  const clickAt = (x: number, y: number): void => {
    for (const k of renderer.pick({ x, y }).actors) {
      const i = k[0] === 'n' ? Number(k.slice(1)) : -1;
      if (i < 0 || i >= n || !shown.includes(i)) continue;
      if (i === front && turn.settled) setupFight(lobbyModels[i]!.info, false);
      else turn.jump(i, performance.now());
      return;
    }
  };
  ui.onSelectPointer((e) => {
    if (phase !== 'lobby' || embed) return;
    if (e.kind === 'down') press = { x: e.x, y: e.y, t: e.t };
    else if (e.kind === 'up') {
      const p = press;
      press = null;
      if (p && Math.hypot(e.x - p.x, e.y - p.y) < CLICK_PX && e.t - p.t < CLICK_MS) clickAt(e.x, e.y);
    } else if (e.kind === 'wheel' && e.t - lastWheel >= WHEEL_MS) {
      lastWheel = e.t;
      turn.step(e.dy ?? 0, e.t);
    }
  });
  /**
   * Models drawn this frame (drawnSlots: the front boss and RING_REACH neighbours each side) and their opacity, and
   * each lobby loc's model by its tile. Nothing else on the ring is drawn, so nothing far off shows as a dark shape.
   */
  let shown: number[] = [];
  const drawn: { index: number; opacity: number }[] = [];
  const opacityOf = new Float64Array(n);
  const lastOpacity = new Float64Array(n);
  /** Bumped when the drawn set or a fade changes: the ring snapshot is rebuilt only then or on a new tick. */
  let drawnVersion = 0;
  const setDrawn = (list: readonly { index: number; opacity: number }[]): void => {
    opacityOf.fill(0);
    for (const d of list) opacityOf[d.index] = d.opacity;
    let same = true;
    for (let i = 0; i < n; i++) if (opacityOf[i] !== lastOpacity[i]) same = false;
    if (same) return;
    lastOpacity.set(opacityOf);
    drawnVersion++;
    shown = list.map((d) => d.index);
  };
  /** Whole-model transparency (0..255) of a drawn model: its fade along the ring. */
  const fadeOf = (i: number): number => Math.round((1 - (opacityOf[i] ?? 0)) * 255);
  const locOwner = new Map<string, number>();
  // The last ring snapshot and what it was built from: frames between ticks reuse it (no allocation).
  let ringMemo: { s: WorldSnapshot; v: number; sf: SceneFrame | null; out: WorldSnapshot } | null = null;
  const ringSnapshot = (s: WorldSnapshot): WorldSnapshot => {
    if (locOwner.size === 0) {
      for (const l of s.locs ?? []) {
        const i = lobbyModels.findIndex((m) => m.info.lobbyLocId === l.id || m.info.lobbyLocsBeside?.some((b) => b.id === l.id));
        if (i >= 0) locOwner.set(`${l.tile.x},${l.tile.y}`, i);
      }
    }
    // The scene's views for this tick, and the front slot's seq, spotanims and facing from it.
    const sf = scenePlay ? lookedScene(sceneFrame(s.tick)) : null;
    if (ringMemo && ringMemo.s === s && ringMemo.v === drawnVersion && ringMemo.sf === sf) return ringMemo.out;
    const boss = sf && scenePlay ? scenePlay.front : -1;
    sceneBossView = null;
    const actors: WorldSnapshot['actors'][number][] = [];
    for (const a of s.actors) {
      // The engine's player is never drawn; npc index = model index.
      const i = a.kind === 'npc' ? Number(a.key.slice(1)) : -1;
      if (i < 0 || !(opacityOf[i]! > 0)) continue;
      if (i === boss && sf?.boss.hidden) continue;
      const t = fadeOf(i);
      let v = t > 0 ? { ...a, transparency: { from: t, to: t, startCycle: 0, endCycle: 0 } } : a;
      if (i === boss && sf) {
        const info = lobbyModels[i]!.info;
        const locId = info.lobbyLocId;
        // A non-fixed scene is laid out on the slot's nearest cardinal way and the boss turned with it (fixedCarry), so
        // it stands facing that way here: drawn, the turn brings it back to the slot's own facing. A boss drawn as a
        // loc never faces its target: a loc does not rotate in the game (the Olm's head turns by its seqs).
        v = {
          ...v, actionSeq: sf.boss.actionSeq ?? v.actionSeq, spotAnims: sf.boss.spotAnims.length ? [...v.spotAnims, ...sf.boss.spotAnims] : v.spotAnims,
          facing: locId === undefined ? sf.boss.facing ?? v.facing : v.facing, ...(stageScene?.fixed ? {} : { orientation: placeOrientation(v.orientation) }),
        };
        // A boss drawn as a loc off its npc's centre fires from where the game's shots start (lobbyShotFrom), else
        // from where the loc is drawn.
        const def = locId === undefined ? undefined : assets.loc(locId);
        const from = info.lobbyShotFrom;
        const south = from ? { x: from.x * TILE_UNITS, z: from.y * TILE_UNITS } : lobbyShotShift(lobbyModels[i]!.spawn, def);
        // Both are taken facing south: turned to the way the boss is drawn (JAU11, 0 south, 512 west).
        const a = (v.orientation * Math.PI) / 1024;
        const off = south && { x: south.x * Math.cos(a) + south.z * Math.sin(a), z: -south.x * Math.sin(a) + south.z * Math.cos(a) };
        if (off) v = { ...v, shotShift: off };
        // A scene that walks or charges the boss (`move` on 'boss'): drawn where its steps have it.
        const mv = sf.boss.move;
        if (mv) {
          v = {
            ...v, tile: mv.tile, prevTile: mv.prevTile, moveMode: mv.moveMode, ...(mv.steps ? { steps: mv.steps } : {}),
            ...(mv.forceMove ? { forceMove: mv.forceMove } : {}), ...(mv.orientation !== undefined ? { orientation: mv.orientation } : {}),
          };
        }
        // A `form` step: drawn as that npc, its footprint about the same middle (whole tiles).
        const fd = sf.boss.form === null ? undefined : assets.npc(sf.boss.form);
        if (fd) {
          const d = Math.floor((v.size - fd.size) / 2), at = (u: typeof v.tile): typeof v.tile => ({ ...u, x: u.x + d, y: u.y + d });
          v = { ...v, npcId: sf.boss.form!, size: fd.size, tile: at(v.tile), prevTile: at(v.prevTile), ...(fd.standSeq >= 0 ? { baseSeq: fd.standSeq } : {}) };
        }
      }
      // Spawning or despawning: sized about its feet and glowing (presence.ts).
      const lk = looks[i];
      if (lk && lk !== PRESENCE_SHOWN) v = { ...v, scale: lk.scale * 128, tint: popTint(lk) };
      if (i === boss && !stageScene?.fixed) sceneBossView = v;
      actors.push(v);
    }
    const locs: NonNullable<WorldSnapshot['locs']>[number][] = [];
    for (const l of s.locs ?? []) {
      const i = locOwner.get(`${l.tile.x},${l.tile.y}`) ?? -1;
      if (i < 0 || !(opacityOf[i]! > 0)) continue;
      const t = fadeOf(i);
      let v = t > 0 ? { ...l, transparency: t } : l;
      // A boss drawn as a loc (the Olm) plays the scene's seqs on it.
      if (i === boss && sf?.boss.actionSeq && l.id === lobbyModels[i]!.info.lobbyLocId) v = { ...v, seq: sf.boss.actionSeq };
      const lk = looks[i];
      if (lk && lk !== PRESENCE_SHOWN) v = { ...v, scale: lk.scale * 128, tint: popTint(lk) };
      locs.push(v);
    }
    // arena=1: the front boss stands in its own arena, sized with it as it spawns and despawns.
    const grounds: GroundView[] = [];
    const ai = arenaFade > 0 ? turn.target : -1;
    const arena = ai >= 0 ? arenaAt(ai) : null;
    const alk = arena ? looks[ai] : null;
    if (arena && opacityOf[ai]! > 0 && (!alk || alk.visible)) {
      const m = lobbyModels[ai]!, k = (alk ? alk.scale : 1) * arenaFade;
      if (k > 0) {
        // The room turned so its players' side (arena.view) faces the viewer: the room turns, the boss keeps facing
        // out. The patch centre off the boss's, turned with it as the patch is drawn (emitGroundPatch), scaled with it.
        const o = (m.spawn.orientation - arena.view * 512) & 2047;
        const [dx, dy] = arenaOffset(arena), a = (o * Math.PI) / 1024, s = Math.sin(a), c = Math.cos(a);
        grounds.push({
          from: arena.place.from, w: arena.place.w, h: arena.place.h,
          x: m.spawn.tile.x + m.spawn.size / 2 + k * (dy * s + dx * c), y: m.spawn.tile.y + m.spawn.size / 2 + k * (dy * c - dx * s),
          plane: m.spawn.tile.plane, orientation: o, scale: k, fade: ARENA_FADE_TILES, locs: true, planes: arena.place.planes,
          // Nothing of the room between the viewer and the boss's middle row or column (pillars, rocks, walls there hide it).
          cut: { x: arena.tile.x + (arena.size >> 1), y: arena.tile.y + (arena.size >> 1), view: arena.view, objects: true, half: arena.size / 2 + ARENA_CUT_MARGIN, ...(m.info.arenaFloor ? { keep: m.info.arenaFloor } : {}) },
          // The room's own heights (a pool below a raised bank), the boss's footprint centre on the stage floor.
          relief: { x: arena.tile.x + arena.size / 2, y: arena.tile.y + arena.size / 2, plane: arena.tile.plane },
          // The scene's seqs on the room's animated objects (the Hydra's vents).
          ...(sf?.arenaLocs?.length ? { liveSeqs: sf.arenaLocs } : {}),
          ...(m.info.arenaSunk ? { sunk: true } : {}),
        });
      }
    }
    if (sf?.ground) grounds.push(sf.ground);
    const out: WorldSnapshot = sf
      ? {
        ...s, actors: [...actors, ...sf.actors], locs: [...locs, ...sf.locs], objs: sf.objs,
        projectiles: [...s.projectiles, ...sf.projectiles], mapAnims: [...s.mapAnims, ...sf.mapAnims],
        ...(grounds.length ? { grounds } : {}), ...(sf.crowd ? { crowd: sf.crowd } : {}), ...(sf.screens?.length ? { screens: sf.screens } : {}),
      }
      : { ...s, actors, locs, ...(grounds.length ? { grounds } : {}) };
    ringMemo = { s, v: drawnVersion, sf, out };
    return out;
  };
  let stage: Rect = { x: 0, y: 0, w: 1, h: 1 };
  // Embed: frame edges the host covers (sim:inset), and with fit=front where each slot's model sits in its cylinder's
  // box (measureModels) and each neighbour's fade per front slot (crowdFades).
  let inset: Inset = NO_INSET;
  // Embed sim:tall: the host's word on whether its stage is a tall one (null = by TALL_ASPECT).
  let tallHost: boolean | null = null;
  const modelIn: (ModelInBox | undefined)[] = [];
  let crowd: number[][] = [];
  // The camera's fit as drawn, eased toward the blend (a boss's seqs loading refits it): snapped on entering.
  const want = { pitch: 0, distance: 0, shiftX: 0, shiftY: 0 }, cam = { ...want };
  let camSnap = true;
  let lastFrame = performance.now();
  /** Embed: the front boss last told to the host (-1 = not ready yet). */
  let told = -1;
  let loadingTold = false;
  // Embed preload=1 (docs/embed.md "Preload"): sim:ready waits for sim:preload's loads and for no scene still loading.
  let preloaded = !embed?.preload;
  let preloadAsked = false;
  let scenesLoading = 0;
  /** Nothing spawning or despawning, the scene (if any) standing, and the front slot unless the stage is empty. */
  const stageAtRest = (): boolean => {
    if (!presence) return true;
    if (sceneNext || sceneChanging || (stageScene && scenePresence?.state(0) !== 'shown')) return false;
    for (let i = 0; i < n; i++) {
      const s = presence.state(i);
      if (s === 'spawning' || s === 'despawning') return false;
    }
    return empty || presence.state(turn.target) === 'shown';
  };
  /**
   * Boss select camera for a viewport (CSS px): one fit for every boss (ringViews: ringView on their envelope, or each
   * slot's own with embed fit=front: pitch,
   * distance, lens shift), worked out when the size changes; the yaw looks straight in at the ring's position.
   */
  const ringCamera = (w: number, h: number, now: number, cycle: number): void => {
    // A fade swap, loaded: the stage as it stood is copied over the frame, the new scene takes it in place (held at its
    // first tick, as a carry) and the camera snaps to its fit under the copy. Before the fit below, so this frame has it.
    // A fade select (solo) waits for its slot and for a scene asked with it, then both swap under one copy.
    // A fade sim:empty goes with them; turned off, it waits for the slot it brings back.
    const slotFade = soloFade && soloNext >= 0 && !!presence;
    const emptyIn = emptyFade !== null && !!presence;
    const sceneIn = !!fadeAsk && sceneNext?.ask === fadeAsk;
    const slotReady = slotFade ? presence!.isReady(soloNext) : emptyFade === false ? presence!.isReady(turn.target) : emptyIn ? true : null;
    if (fadeSwapReady(slotReady, sceneIn ? 'ready' : sceneChanging ? 'loading' : 'none')) {
      let copied = false;
      const copy = (): void => {
        if (!copied) sceneFade?.capture();
        copied = true;
      };
      if (sceneIn) {
        // Shown, growing in or none: it takes the stage at full size under the copy. Going in a despawn swap
        // meanwhile: it spawns as any other scene.
        if (!(soloNext >= 0 && !soloFade)) {
          copy();
          applyScene(sceneNext!.scene);
          scenePresence?.snap(0, sceneNext!.scene !== null);
          if (sceneChanging === sceneNext!.ask) sceneChanging = 0;
          sceneNext = null;
          camSnap = true;
        }
        carryAsk = fadeAsk = 0;
      }
      if (emptyIn) {
        copy();
        empty = fitEmpty = emptyFade!;
        emptyFade = null;
        viewsKey = '';
      }
      if (slotFade) {
        // The new slot stands at full size at once and the old one is gone, the spotlight and the backdrop's clear
        // ring snap to it: all under the copy, which fades out over them.
        copy();
        presence!.snap(turn.target, false);
        turn.cut(soloNext, now);
        presence!.snap(soloNext, !empty);
        soloNext = -1;
        soloFade = false;
      }
      if (emptyIn) for (let i = 0; i < n; i++) presence!.snap(i, !empty && (!solo || i === turn.target));
      if (copied) {
        spotFade = empty ? 0 : 1;
        renderer.snapBackdrop();
        camSnap = true;
        arenaSnap = true;
      }
    }
    if (fitEmpty !== empty && (!stageScene || stageScene.fixed || !scenePresence || scenePresence.state(0) === 'hidden')) fitEmpty = empty;
    const size = `${w}x${h}`, key = `${size}:${inset.left},${inset.right},${inset.top},${inset.bottom}:${fitEmpty}:${tallHost}`;
    if (key !== viewsKey) {
      viewsKey = key;
      // Embed: no dock or hero, the stage is the viewport less the host's insets.
      stage = embed ? insetStage(w, h, inset) : selectView.layout(w, h);
      const tall = fit === 'front' && (tallHost ?? stage.w < TALL_ASPECT * stage.h);
      // One view for every boss (the envelope of their stand cylinders): stepping never changes the zoom. Embed
      // fit=front: each slot's own fit on its measured model, its scene's props included; an empty stage with a
      // scene is fitted to the scene with EMPTY_STAND on its front row, at EMPTY_PITCH.
      const sceneOnly = fitEmpty && fit === 'front' && !!stageScene;
      const fitFor = (sc: StageScene | null, aim = true): RingView[] => ringViews(fit, lobbyModels.map((m, i) => {
        const k = sceneScaleOf(m);
        return {
          extent: sceneOnly ? EMPTY_STAND : m.extent, pitch: sceneOnly ? (sc?.pitch ?? EMPTY_PITCH) : (fit === 'front' && sc?.pitch) || m.pitch, model: sceneOnly ? undefined : modelIn[i],
          z: sceneOnly ? ((sceneClear(m) + k) / 2) * 128 : 0,
          props: fit === 'front' && sc ? sceneProps(sc, sceneClear(m), k, (id) => assets.npc(id)?.size ?? 1, locSize,
            // Laid out on the slot's cardinal way (createScenePlayer), a place at real size.
            sc.fixed ? undefined : sceneSnap({ ...m.spawn, orientation: placeOrientation(m.spawn.orientation), clear: sceneClear(m) }, sc.ground?.place ? 1 : sc.scale ?? k), tall, aim) : undefined,
          capActors: fit === 'front' && !sceneOnly,
          tall: tall ? { stand: sceneOnly } : undefined,
        };
      }), stage, w, h, embed ? RING_ENVELOPE_FILL * EMBED_FILL : RING_ENVELOPE_FILL);
      views = fitFor(stageScene);
      // A scene camera move: the fit of each end, blended per frame by the scene's time.
      const move = fit === 'front' ? stageScene?.camera : undefined;
      // Each end frames its own tiles (no frameTall), centred on them.
      viewsFrom = move ? fitFor({ ...stageScene!, frame: move.from, frameTall: undefined }, false) : null;
      viewsTo = move ? fitFor({ ...stageScene!, frame: move.to, frameTall: undefined }, false) : null;
      crowd = fit === 'front' ? crowdFades(ring.slots, lobbyModels.map((m) => m.extent), modelIn, views, stage, w, h) : [];
      // A new size snaps the camera; new insets or a refit ease to it.
      if (size !== sizeKey) camSnap = true;
      sizeKey = size;
    }
    turn.update(now);
    // A new or cleared scene takes the stage once the shown one has left it.
    // A carrying scene takes it at once, in place (its play below starts on the next tick, nothing grows in).
    // A fade scene waiting above for its slot is not a carry, and only the fade swap above applies it.
    if (sceneNext && sceneNext.ask !== fadeAsk && (!stageScene || !scenePresence || scenePresence.state(0) === 'hidden' || (sceneNext.ask === carryAsk && !fadeAsk))) {
      if (sceneNext.ask === carryAsk) {
        carryAsk = 0;
        // Each actor's seq as it stands now, played on by the same actor id in the scene taking over.
        const was = scenePlay?.player.frame(engine.world.tick);
        carriedSeqs = new Map();
        for (const [id, key] of scenePlay?.player.keys ?? []) {
          const seq = was?.actors.find((a) => a.key === key)?.actionSeq;
          if (seq) carriedSeqs.set(id, seq);
        }
      }
      applyScene(sceneNext.scene);
      if (sceneChanging === sceneNext.ask) sceneChanging = 0;
      sceneNext = null;
    }
    // Solo swap: once nothing is left on the stage, the ring is at the new slot at once (no turn to see). A scene
    // on its way waits too, so the new boss and the new scene spawn together; only a fixed scene stays.
    if (presence && soloNext >= 0 && !soloFade) {
      let clear = sceneChanging === 0 && (!stageScene || !!stageScene.fixed || scenePresence?.state(0) === 'hidden');
      for (let i = 0; i < n && clear; i++) clear = presence.state(i) === 'hidden' || presence.state(i) === 'waiting';
      if (clear && presence.isReady(soloNext)) {
        turn.cut(soloNext, now);
        soloNext = -1;
        // A fixed scene stays on the stage, so the camera eases to the new slot's fit; with the stage clear it cuts unseen.
        if (!stageScene?.fixed) camSnap = true;
      }
    }
    const f = slotOf(turn.u, n);
    if (f !== front) {
      front = f;
      selectView.setFront(lobbyModels[f]!.info.id);
    }
    // The selected boss performs at once, while the ring is still turning to it.
    const rest = holdShow || stageScene || (presence && presence.state(turn.target) !== 'shown') ? -1 : turn.target;
    if (rest !== performer) {
      performer = rest;
      if (rest >= 0) {
        warmNear(rest);
        seqr.reset(lobbyModels[rest]!.info.showcase?.seqs ?? [], engine.world.tick * TICK_MS);
      }
    }
    // Ready on the first rest; with preload=1 once every load is in and the stage stands still (the camera is then
    // snapped to its fit, so nothing moves after the host shows the frame). Later rests are settled turns.
    const readyNow = !!embed && told < 0 && turn.settled
      && (!embed.preload || (preloaded && scenesLoading === 0 && soloNext < 0 && stageAtRest()));
    if (readyNow && embed.preload) camSnap = true;
    if (embed && told >= 0 && turn.settled && front !== told) {
      toHost({ type: 'sim:selected', id: lobbyModels[front]!.info.id });
      told = front;
    }
    // After ready: a boss swap or a scene still loading, so a host can show it is working.
    if (embed && told >= 0) {
      const busy = scenesLoading > 0 || soloNext >= 0;
      if (busy !== loadingTold) {
        loadingTold = busy;
        toHost({ type: 'sim:loading', on: busy });
      }
    }
    // A scene plays in front of the front slot once the ring rests there, from that tick; none while it turns. A
    // fixed one starts at once, keeps its loop through turns and takes each new front boss as 'boss' on a rest.
    const anchorOf = (i: number): SceneAnchor => {
      const m = lobbyModels[i]!;
      return {
        tile: m.spawn.tile, size: m.spawn.size, orientation: m.spawn.orientation, key: `n${i}`, attackSeq: m.info.showcase?.seqs[0] ?? -1, attackSeqs: m.info.showcase?.seqs, deathSeq: m.info.showcase?.despawn ?? -1, ...(!stageScene?.ground && !stageScene?.fixed && floorOf(i) ? { floor: floorOf(i)! } : {}),
        scale: sceneScaleOf(m), clear: sceneClear(m),
      };
    };
    // A scene with one player: he walks where the stage is clicked (stageClick.ts), on the scene's floor within its reach.
    // Pets follow the views as drawn, his click walk included (stageFollow.ts).
    const clickable = (player: ReturnType<typeof createScenePlayer>, i: number, empty: boolean): Pick<NonNullable<typeof scenePlay>, 'player' | 'click'> => {
      // Only a combat scene (its one player fights something on the stage); elsewhere clicks do nothing.
      const fight = stageScene ? clickCombat(stageScene, empty) : null;
      if (!fight || !stageScene) return { player: createFollowPlayer(player) };
      const { id, attack } = fight;
      // The click cross is drawn from the sprite cache: load it with the scene.
      void assets.require({ sprites: [CROSS] }).catch(() => {});
      const m = lobbyModels[i]!, k = sceneScaleOf(m), floor = player.floor;
      const cx = m.spawn.tile.x + m.spawn.size / 2, cy = m.spawn.tile.y + m.spawn.size / 2, reach = SCENE_LIMITS.reach * k + m.spawn.size / 2;
      const runs = k > 1 || (stageScene.steps ?? []).some((s) => s.actor === id && s.move?.run);
      const click = createClickPlayer(player, {
        id, stride: runs ? 2 : 1, attack, scene: stageScene,
        walk: (x, y) => Math.abs(x + 0.5 - cx) <= reach && Math.abs(y + 0.5 - cy) <= reach && (!floor || floor(x, y)),
        boss: empty ? null : { ...m.spawn.tile, size: m.spawn.size },
      });
      const followed = createFollowPlayer(click);
      return { player: followed, click: followed };
    };
    if (stageScene?.fixed) {
      if (!scenePlay) {
        void warm(lobbyModels[front]!);
        scenePlay = { front, origin: front, empty: fitEmpty, ...clickable(createScenePlayer(stageScene, anchorOf(front), sceneDefs, engine.world.tick, false, ++scenePlays), front, fitEmpty), t0: engine.world.tick };
      } else if (soloNext >= 0 && !soloFade && soloNext !== scenePlay.front && scenePlay.placed !== soloNext) {
        // A solo swap: the crowd beside the boss sets off for its tiles round the next boss now, while the old one
        // despawns, so nobody stands where the new one grows in.
        scenePlay.placed = soloNext;
        scenePlay.player.bind({ ...anchorOf(scenePlay.front), size: lobbyModels[soloNext]!.spawn.size }, engine.world.tick);
      } else if (turn.settled && scenePlay.front !== front) {
        void warm(lobbyModels[front]!);
        const placed = scenePlay.placed === front;
        scenePlay.front = front;
        scenePlay.placed = front;
        const a = anchorOf(front);
        scenePlay.player.bind(placed ? { key: a.key, attackSeq: a.attackSeq, attackSeqs: a.attackSeqs, deathSeq: a.deathSeq } : a, engine.world.tick);
      }
    } else if (stageScene && turn.settled) {
      if (scenePlay?.front !== front || scenePlay.empty !== fitEmpty) {
        void warm(lobbyModels[front]!);
        // It grows in standing still: its clock starts once it is full size (below).
        const held = !!scenePresence;
        scenePlay = {
          front, origin: front, empty: fitEmpty, ...clickable(createScenePlayer(stageScene, anchorOf(front), sceneDefs, engine.world.tick, held, ++scenePlays, carriedSeqs ?? undefined), front, fitEmpty),
          t0: held ? Infinity : engine.world.tick, held,
        };
        carriedSeqs = null;
      }
    } else scenePlay = null;
    let sceneAnimating = false;
    if (scenePresence) {
      // Wanted while no other scene is on its way; a scene in front of a boss leaves with it on a solo swap, and to be
      // placed again for sim:empty.
      // One in front of a boss also waits for that boss's assets, so the two spawn together.
      const carrying = carryAsk !== 0 && sceneChanging === carryAsk;
      const wanted = !!scenePlay && (sceneChanging === 0 || carrying) && (!sceneNext || carrying)
        && (!!stageScene?.fixed || ((soloNext < 0 || soloFade) && scenePlay.empty === empty && (empty || !presence || presence.isReady(scenePlay.front))));
      scenePresence.sync(0, wanted, true, cycle);
      sceneLook = scenePresence.look(0, cycle);
      sceneAnimating = sceneLook !== PRESENCE_SHOWN && sceneLook.visible;
      if (scenePlay) {
        // A scene plays from the tick after it has grown to full size, and nothing new once it starts to leave: no
        // seq, step or loop restart shows on a half-sized actor, and none carries from one scene into the next.
        const st = scenePresence.state(0);
        if (scenePlay.held && sceneLook.visible && sceneLook.scale >= 1 && st !== 'despawning') {
          scenePlay.t0 = engine.world.tick + 1;
          scenePlay.held = false;
          scenePlay.player.begin(scenePlay.t0);
        }
        if (st === 'despawning') scenePlay.stop ??= engine.world.tick;
        else if (scenePlay.stop !== undefined) delete scenePlay.stop;
      }
    }
    // arena=1: the front boss's arena shows unless the scene brings a ground of its own (eased, ARENA_FADE_MS).
    if (embed?.arena) {
      const want = !empty && !stageScene?.ground && !sceneNext?.scene?.ground && !!arenaAt(turn.target) ? 1 : 0;
      // It is drawn at its boss's size: set while the boss is off the stage and held while it leaves, so the boss
      // never grows in or shrinks away off its floor.
      const st = presence?.state(turn.target), leaving = empty || (solo && soloNext >= 0 && !soloFade);
      const next = !presence || (st === 'shown' && !leaving) ? (Math.abs(want - arenaFade) < 0.01 ? want : arenaFade + (want - arenaFade) * (1 - Math.exp(-Math.max(0, now - lastFrame) / ARENA_FADE_MS)))
        : st === 'despawning' || st === 'shown' ? arenaFade : want;
      const to = arenaSnap ? want : next;
      arenaSnap = false;
      if (to !== arenaFade) (arenaFade = to), drawnVersion++;
    }
    renderer.stageFocus = front;
    renderer.stageFade = turn.opacity;
    spotlights(n, turn.u, renderer.stageSpots);
    renderer.stageSparkles = true;
    drawnSlots(n, turn.u, drawn);
    // fit=front: a big neighbour crowding a close camera fades out (ring.ts crowdFades).
    if (crowd.length) {
      let k = 0;
      for (const d of drawn) {
        d.opacity *= crowdAt(crowd, turn.u, d.index);
        if (d.opacity > 0) drawn[k++] = d;
      }
      drawn.length = k;
    }
    if (presence) {
      inView.fill(0);
      if (turn.opacity > 0) for (const d of drawn) inView[d.index] = 1;
      let animating = sceneAnimating;
      // A boss not on the stage waits for its scene: none still on its way, and one standing in front of it
      // spawning with it (sim:empty off with the same boss up next brought it in before its scene and arena).
      const sceneSt = scenePresence?.state(0);
      const sceneHold = solo && !!scenePresence && (sceneChanging !== 0 || !!sceneNext
        || (!!stageScene && !stageScene.fixed && sceneSt !== 'spawning' && sceneSt !== 'shown'));
      for (let i = 0; i < n; i++) {
        const wanted = !empty && (!solo || ((soloNext < 0 || soloFade) && i === turn.target));
        if (wanted && inView[i] && !presence.isReady(i)) void warmPresence(i);
        const st = presence.state(i);
        presence.sync(i, wanted && !(sceneHold && st !== 'spawning' && st !== 'shown'), inView[i] === 1, cycle);
        const lk = presence.look(i, cycle);
        looks[i] = lk;
        if (lk !== PRESENCE_SHOWN && lk.visible) animating = true;
      }
      let k = 0;
      for (const d of drawn) {
        const lk = looks[d.index]!;
        if (!lk.visible || lk.scale <= 0) continue;
        drawn[k++] = d;
      }
      drawn.length = k;
      // A spawn or despawn changes every frame: the ring snapshot is rebuilt while any plays.
      if (animating || wasAnimating) drawnVersion++;
      wasAnimating = animating;
      // Solo: the spotlight (shaft and lit floor) fades out over a swap and back in with the new slot, so the cut
      // never moves a lit spot; eased, and off while the stage is empty (a scene alone has nothing to spotlight).
      if (solo) {
        const lk = looks[turn.target];
        const want = (soloNext >= 0 && !soloFade) || empty ? 0 : lk?.visible ? lk.scale : 0;
        spotFade += (want - spotFade) * (1 - Math.exp(-Math.max(0, now - lastFrame) / SPOT_FADE_MS));
        const sp = renderer.stageSpots;
        sp[1] = sp[1]! * spotFade;
        sp[3] = sp[3]! * spotFade;
      }
    }
    setDrawn(drawn);
    const dt = Math.max(0, now - lastFrame) / 1000;
    lastFrame = now;
    // fit=front: a far jump cuts while the stage is faded out, so the camera cuts with it rather than easing in view.
    const k = camSnap || (fit === 'front' && turn.opacity <= 0) ? 1 : 1 - Math.exp(-dt / CAM_TAU);
    camSnap = false;
    blendView(views, turn.u, want);
    const move = stageScene?.camera;
    if (move && viewsFrom && viewsTo && scenePlay) {
      // Scene ticks since it started (its loop does not restart the move), eased between the two fits; the distance in log steps.
      blendView(viewsFrom, turn.u, camFrom);
      blendView(viewsTo, turn.u, camTo);
      const p = cameraProgress(move, cycle / CYCLES_PER_TICK - scenePlay.t0 + (stageScene!.start ?? 0));
      // Once per scene: the pull has reached its last framing (a growing crowd is all in by then too).
      if (p >= 1 && cameraTold !== scenePlay) {
        cameraTold = scenePlay;
        toHost({ type: 'sim:camera', done: true });
      }
      want.pitch = camFrom.pitch + (camTo.pitch - camFrom.pitch) * p;
      want.distance = camFrom.distance * Math.pow(camTo.distance / camFrom.distance, p);
      want.shiftX = camFrom.shiftX + (camTo.shiftX - camFrom.shiftX) * p;
      want.shiftY = camFrom.shiftY + (camTo.shiftY - camFrom.shiftY) * p;
    }
    const fol = fit === 'front' && scenePlay && !stageScene?.fixed ? stageScene?.follow : undefined;
    if (fol && scenePlay) {
      // With a boss up the slot's own pitch unless the scene sets one.
      const folPitch = stageScene!.pitch ?? (fitEmpty ? EMPTY_PITCH : want.pitch);
      // Framed once a tick on every tile they stand on from FOLLOW.trail ticks back to FOLLOW.lead ticks on (the scene
      // is known ahead), then eased after (followStep): the camera sets off before a lunge, not after it, waits a
      // moment before closing in again, and steps and exact moves never snap it.
      const m = lobbyModels[scenePlay.front]!;
      const c = { x: m.spawn.tile.x + m.spawn.size / 2, y: m.spawn.tile.y + m.spawn.size / 2 };
      const tick = engine.world.tick, key = `${viewsKey}:${tick}`;
      if (followPlay !== scenePlay) followTarget = followNext = null;
      const play = scenePlay;
      // The framing about tick `mid`, null when no followed actor shows.
      const framing = (mid: number): FollowTarget | null => {
        // The scene's layout axes (placeOrientation; the frame turns it onto the slot's own).
        const a = (placeOrientation(m.spawn.orientation) * Math.PI) / 1024, fx = -Math.sin(a), fy = -Math.cos(a);
        const parts: FitPart[] = [];
        const add = (v: SceneFrame['actors'][number], t: { x: number; y: number }): void => {
          const n = v.size, s = (v.scale ?? 128) / 128, e = v.npcId !== undefined ? npcSize(v.npcId) : undefined;
          const dx = t.x + n / 2 - c.x, dy = t.y + n / 2 - c.y;
          // Its footprint and up to half a tile past it: a posed radius reaches the tips of wings and weapons on
          // every frame, and as a cylinder it framed a wide-winged boss far smaller than fits.
          const radius = Math.max(n * 64, Math.min(e?.radius ?? 64, (n + 1) * 64)) * s;
          parts.push({ x: (dx * -fy + dy * fx) * TILE_UNITS, z: (dx * fx + dy * fy) * TILE_UNITS, radius, top: (e?.top ?? PLAYER_TOP) * s, actor: true });
        };
        // A spotanim or tile marker within `marks` tiles of a followed actor's footprint (a strike's tiles).
        const reach = fol.marks ?? 0, feet: { x: number; y: number; n: number }[] = [];
        const mark = (t: { x: number; y: number }, n: number): void => {
          if (!feet.some((f) => t.x + n - 1 >= f.x - reach && t.x <= f.x + f.n - 1 + reach && t.y + n - 1 >= f.y - reach && t.y <= f.y + f.n - 1 + reach)) return;
          const dx = t.x + n / 2 - c.x, dy = t.y + n / 2 - c.y;
          parts.push({ x: (dx * -fy + dy * fx) * TILE_UNITS, z: (dx * fx + dy * fy) * TILE_UNITS, radius: n * 64, top: 0 });
        };
        for (let d = -FOLLOW.trail; d <= FOLLOW.lead; d++) {
          const t = Math.max(0, mid + d), at = play.stop !== undefined ? Math.min(t, play.stop) : t;
          const sf = play.player.frame(at);
          feet.length = 0;
          for (const id of fol.actors) {
            // The front boss on its slot (with a boss up): its footprint and posed height.
            if (id === 'boss') {
              if (!fitEmpty) parts.push({ x: 0, z: 0, radius: m.spawn.size * 64, top: m.extent.top, actor: true });
              continue;
            }
            const key = play.player.keys.get(id), v = sf.actors.find((x) => x.key === key);
            if (!v) continue;
            add(v, v.tile);
            if (d === 0) add(v, v.prevTile);
            feet.push({ x: v.tile.x, y: v.tile.y, n: v.size });
          }
          if (reach > 0) {
            // A scene frame lists every map anim of the last loop: only those still playing at `at` (they piled up
            // to hundreds of parts by the end of a loop, and the fit's cost with them).
            for (const s of sf.mapAnims) if (s.startCycle <= at * CYCLES_PER_TICK && at * CYCLES_PER_TICK < s.startCycle + spotLength(s.spotAnimId)) mark(s.tile, 1);
            for (const k of sf.marks) mark(k.tile, k.size);
          }
        }
        return parts.length ? followView(parts, folPitch, stage, w, h, fol.margin ?? FOLLOW.margin, fol.size ?? FOLLOW.size) : null;
      };
      if (followPlay !== scenePlay || followKey !== key || !followTarget) {
        // One fit a tick: the next tick's framing made last tick is this tick's.
        followTarget = followPlay === scenePlay && followKey === `${viewsKey}:${tick - 1}` && followNext ? followNext : framing(tick);
        followNext = followTarget && framing(tick + 1);
        followKey = key;
        // This tick last, so the frame the renderer then asks for is the one cached.
        scenePlay.player.frame(scenePlay.stop !== undefined ? Math.min(tick, scenePlay.stop) : tick);
      }
      if (!followTarget) follow = null;
      else {
        // Blended toward the next tick's framing over the tick, so the target moves every frame, not once a tick.
        const t = followBlend(followTarget, followNext ?? followTarget, cycle / CYCLES_PER_TICK - tick);
        // A new play, a snap (new size, ready, fade swap) or a cut: there at once.
        if (followPlay !== scenePlay || !follow || k >= 1) follow = followAt(t);
        else followStep(follow, t, dt);
        followPlay = scenePlay;
        want.pitch = folPitch;
        // Eased already: the camera takes it as it is.
        cam.pitch = want.pitch;
        cam.distance = want.distance = Math.exp(follow.logD);
        cam.shiftX = want.shiftX = follow.shiftX;
        cam.shiftY = want.shiftY = follow.shiftY;
        // The focus: the slot's middle moved by the follow's offset along the slot's own axes, from the ring's focus.
        const o = (m.spawn.orientation * Math.PI) / 1024, ox = -Math.sin(o), oy = -Math.cos(o), rf = ringFocus(ring, turn.u);
        followOff.x = c.x + (follow.x * -oy + follow.z * ox) / TILE_UNITS - rf.x;
        followOff.y = c.y + (follow.x * ox + follow.z * oy) / TILE_UNITS - rf.y;
      }
    } else {
      follow = null;
      followOff.x -= followOff.x * k;
      followOff.y -= followOff.y * k;
    }
    if (!follow) {
      cam.pitch += (want.pitch - cam.pitch) * k;
      cam.distance += (want.distance - cam.distance) * k;
      cam.shiftX += (want.shiftX - cam.shiftX) * k;
      cam.shiftY += (want.shiftY - cam.shiftY) * k;
    }
    const c = renderer.camera;
    c.distance = cam.distance;
    c.zoomBy(RING_ZOOM - c.zoom);
    c.rotate(cameraYaw(ring, turn.u) - c.yaw, Math.round(cam.pitch) - c.pitch);
    c.setShift(cam.shiftX, cam.shiftY);
    if (readyNow) {
      toHost({ type: 'sim:ready', bosses: lobbyModels.map((m) => m.info.id) });
      told = front;
    }
  };
  /**
   * Each boss once through the renderer at PORTRAIT px for its dock card: the stage scene (floor, mirror image,
   * fog) with only that boss drawn, seen from its front, its model fitted to PORTRAIT_FILL, copied off the canvas in the
   * same task (the drawing buffer is still valid) while the loading screen covers it. Run after startLobby.
   */
  async function drawPortraits(): Promise<void> {
    const box: Rect = { x: 0, y: 0, w: PORTRAIT, h: PORTRAIT };
    const c = renderer.camera;
    renderer.resize(PORTRAIT, PORTRAIT, 1);
    renderer.stageFade = 1;
    const snap = engine.snapshot();
    let now = performance.now();
    for (const [i, m] of lobbyModels.entries()) {
      loading.progress('Drawing boss portraits', { done: i, total: n, bytes: 0 });
      await new Promise((r) => setTimeout(r, 0));
      setDrawn([{ index: i, opacity: 1 }]);
      renderer.stageFocus = i;
      // A faint still spotlight on the card's boss, no glints.
      renderer.stageSpots.set([i, PORTRAIT_SPOT, -1, 0]);
      renderer.stageSparkles = false;
      const v = ringView(m.extent, m.extent, PITCH.high, box, PORTRAIT, PORTRAIT, m.info.lobbyLocId === undefined ? PORTRAIT_FILL : PORTRAIT_LOC_FILL, { min: 0, max: Infinity });
      c.distance = v.distance;
      c.zoomBy(RING_ZOOM - c.zoom);
      c.rotate(cameraYaw(ring, i) - c.yaw, v.pitch - c.pitch);
      let sx = v.shiftX, sy = v.shiftY;
      c.setShift(sx, sy);
      const draw = (): void => {
        // Far apart in time, so the backdrop's ease lands on this boss at once.
        now += 10000;
        renderer.render({ snapshot: ringSnapshot(snap), now, cycle: snap.cycleBase, alpha: 0, focus: ringFocus(ring, i) });
      };
      // The cylinder is loose round most models: refit on the drawn model's own screen box (its hull) until it
      // fills PORTRAIT_FILL of the card, centred.
      const key = `n${i}` as ActorKey;
      renderer.actorHull(key, true);
      draw();
      // A boss drawn as a lobby loc (the Great Olm) has only an invisible pick box for a hull: it keeps the cylinder fit.
      for (let pass = 0; pass < 3 && m.info.lobbyLocId === undefined; pass++) {
        const hull = renderer.actorHull(key, true);
        if (!hull || hull.length < 3) break;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of hull) (x0 = Math.min(x0, p.x)), (y0 = Math.min(y0, p.y)), (x1 = Math.max(x1, p.x)), (y1 = Math.max(y1, p.y));
        const size = Math.max(x1 - x0, y1 - y0);
        if (!(size > 2)) break;
        c.distance *= size / (PORTRAIT_FILL * PORTRAIT);
        sx += PORTRAIT / 2 - (x0 + x1) / 2;
        sy += PORTRAIT / 2 - (y0 + y1) / 2;
        c.setShift(sx, sy);
        draw();
      }
      const img = document.createElement('canvas');
      img.width = img.height = PORTRAIT;
      img.getContext('2d')?.drawImage(gameCanvas, 0, 0, gameCanvas.width, gameCanvas.height, 0, 0, PORTRAIT, PORTRAIT);
      selectView.setPortrait(m.info.id, img);
    }
    // Back to the window's size on the next frame, the ring fading in from the front boss.
    sized = { w: 0, h: 0, dpr: 0 };
    resize();
    turn = createRingTurn(n, front, performance.now(), true);
    camSnap = true;
    viewsKey = '';
  }

  /**
   * Embed fit=front: each slot drawn alone once from its front (stand pose, MEASURE px square, one task so no frame
   * of it is shown), recording where its model's hull sits in its cylinder's screen box (modelIn). A lobby loc (the
   * Olm, an invisible pick box for a hull) keeps the cylinder.
   */
  function measureModels(): void {
    const box: Rect = { x: 0, y: 0, w: MEASURE, h: MEASURE };
    const c = renderer.camera;
    renderer.resize(MEASURE, MEASURE, 1);
    renderer.stageFade = 1;
    const snap = engine.snapshot();
    for (const [i, m] of lobbyModels.entries()) {
      if (m.info.lobbyLocId !== undefined) continue;
      setDrawn([{ index: i, opacity: 1 }]);
      renderer.stageFocus = i;
      const cyl = [{ x: 0, z: 0, radius: m.extent.radius, top: m.extent.top }];
      const v = frontView(cyl, m.pitch, box, MEASURE, MEASURE);
      c.distance = v.distance;
      c.zoomBy(RING_ZOOM - c.zoom);
      c.rotate(cameraYaw(ring, i) - c.yaw, v.pitch - c.pitch);
      c.setShift(v.shiftX, v.shiftY);
      const key = `n${i}` as ActorKey;
      renderer.actorHull(key, true);
      renderer.render({ snapshot: ringSnapshot(snap), now: performance.now(), cycle: snap.cycleBase, alpha: 0, focus: ringFocus(ring, i) });
      const hull = renderer.actorHull(key, true);
      if (!hull || hull.length < 3) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of hull) (x0 = Math.min(x0, p.x)), (y0 = Math.min(y0, p.y)), (x1 = Math.max(x1, p.x)), (y1 = Math.max(y1, p.y));
      const b = partsBox(cyl, v.pitch, v.distance, MEASURE, MEASURE);
      const bx = b.x + v.shiftX, by = b.y + v.shiftY;
      if (!(x1 - x0 > 2 && y1 - y0 > 2 && b.w > 0 && b.h > 0)) continue;
      modelIn[i] = { x0: (x0 - bx) / b.w, y0: (y0 - by) / b.h, x1: (x1 - bx) / b.w, y1: (y1 - by) / b.h };
    }
    sized = { w: 0, h: 0, dpr: 0 };
    resize();
    camSnap = true;
    viewsKey = '';
  }

  /** Leaving the select screen for a fight or a replay. */
  const leaveSelect = (): void => {
    selectView.show(false);
    renderer.camera.setShift(0, 0);
    renderer.camera.distance = ORBIT_DISTANCE;
    renderer.stageFade = 1;
    performer = -1;
  };

  // ---- replays ----
  const applyPause = (): void => {
    const now = performance.now();
    if (menuPaused || (phase === 'replay' && watching && !watching.playing)) clock.pause(now);
    else clock.resume(now);
  };

  /** Saves the fight being recorded (won / lost when it ended, else left). */
  function endRecording(): void {
    const r = recorder;
    recorder = null;
    if (!r || r.ticks === 0 || !lastReq) return;
    lastRecording = r.close(engine.world, result ? result.status : 'left', result ? result.tick : null);
    void replays.put(lastRecording);
  }

  const refreshBar = (): void => {
    const w = watching;
    if (!w) return;
    if (w.runner.done) w.desynced = stateHash(engine.world) !== w.runner.recording.hash;
    w.bar.update({ tick: w.runner.tick, length: w.runner.length, playing: w.playing, speed: w.speed, freeCamera: w.free !== null, desynced: w.desynced });
  };

  function stopWatching(): void {
    if (!watching) return;
    watching.bar.el.remove();
    watching = null;
    clock.setSpeed(clockSpeed(settings.get().simulation), performance.now());
  }

  function seekTo(tick: number): void {
    const w = watching;
    if (!w) return;
    w.runner.seek(tick);
    lastReport = null;
    audio.stopAll();
    clock.start(performance.now());
    if (w.runner.done) w.playing = false;
    applyPause();
    refreshBar();
  }

  function closeList(): void {
    listEl?.remove();
    listEl = null;
  }

  async function showList(error = ''): Promise<void> {
    const rows = await replays.list();
    closeList();
    listEl = createReplayList(rows, {
      watch: (rec) => void watch(rec),
      exportFile: (rec) => downloadReplay(rec),
      remove: (id) => void replays.remove(id).then(() => listEl && showList()),
      importFile: (file) =>
        void file.text().then((text) => {
          try {
            const rec = decodeRecording(text);
            void replays.put(rec).then(() => watch(rec));
          } catch (e) {
            void showList(e instanceof Error ? e.message : String(e));
          }
        }),
      close: closeList,
    }, error);
    root.append(listEl);
  }

  function downloadReplay(rec: Recording): void {
    const url = URL.createObjectURL(new Blob([encodeRecording(rec)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = replayFileName(rec);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Watch a recording: its arena loads like a fight's, then the engine re-runs it tick by tick. */
  async function watch(rec: Recording): Promise<void> {
    const enc = ENCOUNTERS.find((e) => e.info.id === rec.encounterId);
    if (!enc) return void showList(`This replay is of an encounter this build does not have (${rec.encounterId}).`);
    if (starting) return;
    endRecording();
    const options = fightOptions(enc.info, rec.options, addon);
    const arena = await prepare(enc, options, rec.loadout);
    closeList();
    stopWatching();
    const fromLobby = sceneKey === 'select';
    leaveSelect();
    lastReq = { encounterId: rec.encounterId, loadout: rec.loadout, options };
    ui.setEncounter(enc.info.id);
    damage = [];
    result = null;
    input.clear();
    audio.stopAll();
    const runner = createReplayRunner(rec, engine, (queue) => ({
      encounter: withPractice(enc, queue), options, loadout: rec.loadout, collision: arena.collision, items, assets, seed: rec.seed,
    }));
    showScene(arena.key, arena.spec);
    if (fromLobby) frameCamera(FIGHT_ZOOM, FIGHT_PITCH);
    const w: Watching = {
      runner, playing: true, speed: 1, free: null, desynced: false,
      bar: createReplayBar(rec, {
        playPause: () => {
          if (!w.playing && runner.done) seekTo(0);
          w.playing = !w.playing;
          applyPause();
          refreshBar();
        },
        seek: (t) => seekTo(t),
        speed: (x) => {
          w.speed = x;
          clock.setSpeed(x, performance.now());
          refreshBar();
        },
        freeCamera: (on) => {
          const me = engine.snapshot().actors.find((a) => a.kind === 'player');
          w.free = on && me ? { x: me.tile.x + me.size / 2, y: me.tile.y + me.size / 2 } : null;
          refreshBar();
        },
        exportFile: () => downloadReplay(rec),
        list: () => void showList(),
        exit: () => startLobby(),
      }),
    };
    watching = w;
    root.append(w.bar.el);
    phase = 'replay';
    cameraLimits(settings.get());
    ui.setMode('replay');
    clock.start(performance.now());
    clock.setSpeed(w.speed, performance.now());
    applyPause();
    refreshBar();
  }

  freeCameraDrag(gameCanvas, () => phase === 'replay' && !!watching?.free, () => renderer.camera.yaw, (dx, dy) => {
    if (watching?.free) watching.free = { x: watching.free.x + dx, y: watching.free.y + dy };
  });
  const replayKey = (fn: (w: Watching) => void) => () => phase === 'replay' && watching && fn(watching);
  ui.onKey('replay.playPause', replayKey((w) => w.bar.el.querySelector<HTMLButtonElement>('button.primary')?.click()));
  ui.onKey('replay.back', replayKey((w) => seekTo(w.runner.tick - 1)));
  ui.onKey('replay.forward', replayKey((w) => seekTo(w.runner.tick + 1)));
  ui.onKey('replay.start', replayKey(() => seekTo(0)));
  ui.onKey('replay.end', replayKey((w) => seekTo(w.runner.length)));

  /** The boss select screen (the phase named 'lobby'): the ring, the remembered boss at the front, fading in. */
  function startLobby(): void {
    endRecording();
    stopWatching();
    phase = 'lobby';
    result = null;
    input.clear();
    audio.stopAll();
    cameraLimits(settings.get());
    selectView.show(true);
    front = indexOf(selectView.selected);
    turn = createRingTurn(n, front, performance.now(), true);
    performer = -1;
    camSnap = true;
    press = null;
    engine.start({ encounter: showcaseEncounter(lobbyModels, driver), options: {}, loadout: LOBBY_LOADOUT, collision: lobbyMap, items, assets, seed: 1 });
    showScene('select', lobbySpec);
    renderer.stageFade = 0;
    ui.setMode('lobby');
    clock.start(performance.now());
  }

  async function startFight(req: StartRequest): Promise<void> {
    const enc = ENCOUNTERS.find((e) => e.info.id === req.encounterId);
    if (!enc || starting) return;
    // The one place a fight's options are fixed: with no add-on its options are forced off, whatever was saved.
    const options = fightOptions(enc.info, req.options as EncounterOptions, addon);
    const arena = await prepare(enc, options, req.loadout);
    endRecording();
    stopWatching();
    closeList();
    const fromLobby = sceneKey === 'select';
    leaveSelect();
    lastReq = req;
    ui.setEncounter(enc.info.id);
    practice = [];
    damage = [];
    result = null;
    input.clear();
    audio.stopAll();
    const seed = (Math.random() * 0x7fffffff) | 0;
    engine.start({
      encounter: withPractice(enc, practice), options, loadout: req.loadout,
      collision: arena.collision, items, assets, seed,
    });
    tracker.begin(enc.info, options, engine.world);
    achievements = null;
    // A boss on the ring only (not the practice dummy); replays never count.
    if (lobbyModels.some((m) => m.info.id === enc.info.id)) void fights.count(enc.info.id);
    // Its clicks are recorded as packets, so a replay never re-runs it.
    addonFight = addon?.startFight?.(options, seed) ?? null;
    recorder = createRecorder({ build: SIM_BUILD, encounterId: enc.info.id, name: enc.info.name, options, loadout: req.loadout, seed, at: Date.now() });
    showScene(arena.key, arena.spec);
    if (fromLobby) frameCamera(FIGHT_ZOOM, FIGHT_PITCH);
    faceBoss();
    const cd = settings.get().countdown;
    clock.start(performance.now());
    if (cd.enabled && cd.lengthTicks > 0) {
      phase = 'countdown';
      countdownLeft = cd.lengthTicks;
      ui.setMode('countdown');
      ui.showCountdown(countdownLeft);
    } else {
      phase = 'fight';
      ui.setMode('fight');
    }
    cameraLimits(settings.get());
  }

  /**
   * The encounter's arena, npcs, seqs and sounds plus the player and the items picked in the modal; a loading
   * screen the first time (later starts hit the cache). Failed groups leave holes, the fight still starts.
   */
  async function prepare(enc: Encounter, options: EncounterOptions, loadout: Loadout): Promise<{ key: string; spec: SimSceneSpec; collision: CollisionMap }> {
    starting = true;
    const screen = loaded.has(enc.info.id) ? null : createLoadingScreen(document.body);
    const manifest = fightManifest(enc, options, loadout, [...(addon?.fightSprites?.(enc.info.id, options) ?? []), ...uiSpriteIds()], me);
    const progress = (p: LoadProgress): void => screen?.progress(`Loading ${enc.info.name}`, p);
    const warn = (e: unknown): void => console.warn(`[sim] ${enc.info.id} assets`, e);
    await assets.require(manifest, progress).catch(warn);
    // Runtime locs: their defs come with the config load above, then their models and anims.
    const locDefs = (manifest.locs ?? []).flatMap((id) => assets.loc(id) ?? []);
    if (locDefs.length > 0) {
      await assets.require({ models: locDefs.flatMap((d) => d.models.map((m) => m.model)), seqs: locDefs.map((d) => d.anim).filter((s) => s >= 0) }, progress).catch(warn);
    }
    // Synth the fight's sounds now (8-330 ms a boss, up to ~40 ms one sound), not on each one's first play
    // mid-fight; later starts hit the audio's cache. Yields so the loading screen keeps painting.
    const sounds = manifestSounds(manifest, assets);
    let slice = performance.now();
    for (let i = 0; i < sounds.length; i++) {
      audio.prepare(sounds[i]!);
      if (performance.now() - slice > 12) {
        progress({ done: i + 1, total: sounds.length, bytes: 0 });
        await new Promise((r) => setTimeout(r, 0));
        slice = performance.now();
      }
    }
    screen?.close();
    loaded.add(enc.info.id);
    starting = false;
    return arenaFor(enc.regions(options), enc.planes?.(options) ?? [0]);
  }

  function pushInput(p: InputPacket): void {
    packetLog.push(p);
    if (packetLog.length > 200) packetLog.shift();
    // A replay plays its recorded clicks only.
    if (phase === 'replay') return;
    input.push(p);
  }

  const onTick = (packets: InputPacket[]): void => {
    if (phase === 'countdown') {
      countdownLeft--;
      ui.showCountdown(countdownLeft);
      if (countdownLeft <= 0) {
        phase = 'fight';
        ui.setMode('fight');
      }
      return;
    }
    if (phase === 'replay') {
      const r = watching?.runner.step();
      if (!r || !watching) return;
      lastReport = r;
      const snap = engine.snapshot();
      audio.play(heard(snap), frameTime(clock, snap.cycleBase, performance.now()).cycle);
      if (watching.runner.done) {
        watching.playing = false;
        applyPause();
      }
      refreshBar();
      return;
    }
    // Recorded before the tick runs: its packets and the practice ids its start applies.
    if (recorder && phase !== 'lobby') recorder.add(engine.world.tick + 1, packets, practice);
    const r = engine.runTick(packets);
    lastReport = r;
    const snap = engine.snapshot();
    // The select screen is silent (its seqs' frame sounds included).
    if (phase !== 'lobby') audio.play(heard(snap), frameTime(clock, snap.cycleBase, performance.now()).cycle);
    // Home teleport: back to boss select.
    if (r.homeTeleport) return startLobby();
    if (phase === 'lobby') return;
    if (addonFight) {
      const click = addonFight.afterTick(snap, engine.world);
      if (click) ui.pressPrayer(click.prayer, click.on, snap);
    }
    for (const e of r.events) if (e.kind === 'hit' && e.target.kind === 'player') damage.push(e);
    if (phase === 'fight') tracker.observe(engine.world, r);
    if (phase === 'fight' && r.status !== 'running') {
      achievements = tracker.finish(r.status, engine.world);
      phase = 'over';
      result = { status: r.status, tick: r.tick, shown: false };
    }
    if (result && !result.shown && r.tick >= result.tick + SUMMARY_DELAY) {
      result.shown = true;
      endRecording();
      const avoided = engine.world.player.deathsAvoided;
      const summary: RunSummary = { result: result.status, ticks: result.tick, damageTaken: damage, ...(avoided > 0 ? { deathsAvoided: avoided } : {}), achievements };
      ui.showSummary(summary);
    }
  };

  const cameraLimits = (s: Settings): void => {
    // Boss select: the ring sets its own zoom and pitch (ring.ts) inside these, whatever the Camera plugin says; the
    // expanded pitch only lets a scene's own low `pitch` through (the ring's are all within vanilla).
    if (phase === 'lobby') return renderer.camera.setLimits({ expandPitch: true, innerLimit: true, outerLimit: 0 });
    const c = s.plugins.camera;
    renderer.camera.setLimits(c.on ? { expandPitch: c.expandPitch, innerLimit: c.innerLimit, outerLimit: c.outerLimit } : { expandPitch: false, innerLimit: false, outerLimit: 0 });
  };
  cameraLimits(settings.get());
  settings.subscribe((s) => {
    cameraLimits(s);
    renderer.setOptions(renderOptions(s));
    limiter.setCap(frameCap(s.graphics.fpsCap));
    if (!watching) clock.setSpeed(clockSpeed(s.simulation), performance.now());
    audio.setSettings(s);
  });
  const focus = (): void => audio.setFocused(document.visibilityState === 'visible' && document.hasFocus());
  window.addEventListener('focus', focus);
  window.addEventListener('blur', focus);
  document.addEventListener('visibilitychange', focus);

  // Checked every frame: a devicePixelRatio change (zoom, another monitor) may leave the CSS size as it was.
  const gamePixels = trackDevicePixels(gameCanvas);
  let sized = { w: 0, h: 0, dpr: 0 };
  const resize = (): void => {
    const { w, h } = gamePixels();
    const dpr = window.devicePixelRatio || 1;
    if (w === sized.w && h === sized.h && dpr === sized.dpr) return;
    sized = { w, h, dpr };
    renderer.resize(w / dpr, h / dpr, dpr);
  };
  resize();
  if (renderer.software.detected) ui.showSoftwareWarning(renderer.software.renderer);

  // Ticks run on an accumulator checked every rAF and by a 50 ms backup timer (hidden tabs stop rAF).
  const runDueTicks = (now: number): void => {
    for (let n = clock.due(now); n > 0; n--) {
      const boundary = clock.advance();
      // Countdown ticks leave clicks in the queue for the first fight tick (nothing is dropped).
      onTick(phase === 'countdown' ? [] : input.take(boundary, settings.get().simulation.inputLagMs));
    }
  };
  // Scene sprites (click crosses on the floor, head icons over an actor) on the overlay layer, at the game's 1x size.
  const spriteCtx: {
    list: SceneFrame['sprites'] | null; marks: SceneFrame['marks'] | null; splats: SceneFrame['splats'] | null; bars: SceneFrame['bars'] | null; anchors: ReadonlyMap<string, ActorAnchor>; cycle: number; carry: StageCarry | undefined;
  } = {
    list: null, marks: null, splats: null, bars: null, anchors: new Map(), cycle: 0, carry: undefined,
  };
  // A fixed scene's carry this frame: its views moved from its origin slot to the camera's focus.
  // Any other scene is laid out facing the slot's nearest cardinal way (createScenePlayer): it and the front boss are
  // turned the rest about the slot. Called after this frame's ringSnapshot (sceneBossView).
  const fixedCarry = (tick: number): StageCarry | undefined => {
    if (!scenePlay || !stageScene) return undefined;
    const m = lobbyModels[scenePlay.front]!;
    const d = sceneTurn(m.spawn.orientation);
    if (!stageScene.fixed && d === 0) return undefined;
    const sf = lookedScene(sceneFrame(tick));
    const boss = stageScene.fixed ? null : sceneBossView;
    if (sceneCarried?.sf !== sf || sceneCarried.boss !== boss) {
      sceneCarried = { sf, boss, views: new Set<object>([...sf.actors, ...sf.locs, ...sf.objs, ...sf.projectiles, ...sf.mapAnims, ...(sf.ground ? [sf.ground] : []), ...(sf.crowd ? [sf.crowd] : []), ...(sf.screens ?? []), ...(boss ? [boss] : [])]) };
    }
    if (stageScene.fixed) return { ...sceneCarry(ring, scenePlay.origin, turn.u), views: sceneCarried.views };
    const c = { x: m.spawn.tile.x + m.spawn.size / 2, y: m.spawn.tile.y + m.spawn.size / 2 };
    return { from: c, to: c, turn: (d * Math.PI) / 1024, views: sceneCarried.views };
  };
  const drawSceneSprites = (g: CanvasRenderingContext2D): void => {
    // A spawning or despawning scene's sprites fade with its size.
    g.globalAlpha = sceneLook === PRESENCE_SHOWN ? 1 : sceneLook.visible ? sceneLook.scale : 0;
    // Tile markers first, on the floor: outline, see-through fill, the ticks left in the middle.
    const c = spriteCtx.carry;
    const floor = (x: number, y: number, plane: number): ScreenPoint | null => {
      const [px, py] = c ? carryPoint(c, x, y) : [x, y];
      return renderer.projectAbove({ x: px - 0.5, y: py - 0.5, plane }, 0);
    };
    for (const mk of spriteCtx.marks ?? []) {
      const { x, y, plane } = mk.tile, s = mk.size;
      const q = [floor(x, y, plane), floor(x + s, y, plane), floor(x + s, y + s, plane), floor(x, y + s, plane)];
      if (q.some((p) => !p)) continue;
      const [r, gr, b] = mk.colour;
      g.beginPath();
      q.forEach((p, i) => (i ? g.lineTo(p!.x, p!.y) : g.moveTo(p!.x, p!.y)));
      g.closePath();
      g.fillStyle = `rgba(${r},${gr},${b},0.28)`;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = `rgb(${r},${gr},${b})`;
      g.stroke();
      const mid = floor(x + s / 2, y + s / 2, plane)!;
      const px = Math.max(12, Math.min(36, Math.round(Math.hypot(q[1]!.x - q[0]!.x, q[1]!.y - q[0]!.y) * 0.45)));
      g.font = `bold ${px}px sans-serif`;
      drawOverlayText(g, String(mk.count), mid.x, mid.y + px * 0.35, '#ffffff');
    }
    // The game's own size: one sprite pixel to one CSS pixel at any camera zoom, as the client draws hitsplats, head
    // icons and health bars. Scaling them with the models drew them too big, and smoothed (blurred) at fractions.
    const spriteK = (_scale: number): number => 1;
    g.imageSmoothingEnabled = false;
    for (const sv of spriteCtx.list ?? []) {
      const f = spriteFrameAt(sv, spriteCtx.cycle);
      const img = f < 0 ? null : overlaySprites.frame(sv.sprite, f);
      if (!img) continue;
      const k = spriteK(sv.scale);
      const w = img.width * k, h = img.height * k;
      if (sv.on) {
        const a = spriteCtx.anchors.get(sv.on);
        if (a?.visible) g.drawImage(img, Math.round(a.head.x - w / 2), Math.round(a.head.y - h - 2), w, h);
      } else if (sv.tile) {
        const c = spriteCtx.carry;
        const [x, y] = c ? carryPoint(c, sv.tile.x + 0.5, sv.tile.y + 0.5) : [sv.tile.x + 0.5, sv.tile.y + 0.5];
        const p = renderer.projectAbove({ x: x - 0.5, y: y - 0.5, plane: sv.tile.plane }, 0);
        if (p) g.drawImage(img, Math.round(p.x - w / 2), Math.round(p.y - h / 2), w, h);
      }
    }
    // Hitsplats last, on the model's mid height as the game's: the newest 4 per actor in the client's slots.
    const live = new Map<string, NonNullable<SceneFrame['splats']>[number][]>();
    for (const sp of spriteCtx.splats ?? []) {
      if (spriteCtx.cycle < sp.startCycle || spriteCtx.cycle >= sp.startCycle + SCENE_SPLAT_CYCLES) continue;
      const list = live.get(sp.on) ?? [];
      list.push(sp);
      live.set(sp.on, list);
    }
    for (const [on, list] of live) {
      const a = spriteCtx.anchors.get(on);
      if (!a?.visible) continue;
      list.slice(-SPLAT_SLOTS.length).forEach((sp, i) => {
        const k = spriteK(sp.scale);
        const [ox, oy] = SPLAT_SLOTS[i]!;
        const x = Math.round(a.centre.x + ox * k), y = Math.round(a.centre.y + oy * k);
        const img = overlaySprites.frame(HITMARK[sp.kind], 0);
        if (img) g.drawImage(img, Math.round(x - (img.width * k) / 2), Math.round(y - (img.height * k) / 2), img.width * k, img.height * k);
        g.save();
        g.translate(x, y);
        g.scale(k, k);
        sceneText.draw(g, String(sp.value), 0, 5, '#ffffff', { font: 'p11', align: 'center' });
        g.restore();
      });
    }
    // Health bars over the head as the game's: 30 x 5, red under the green share left.
    for (const bar of spriteCtx.bars ?? []) {
      const a = spriteCtx.anchors.get(bar.on);
      if (!a?.visible) continue;
      const k = spriteK(bar.scale), w = 30 * k, h = 5 * k;
      const x = Math.round(a.head.x - w / 2), y = Math.round(a.head.y - 10 * k);
      g.fillStyle = '#ff0000';
      g.fillRect(x, y, w, h);
      g.fillStyle = '#00ff00';
      g.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, bar.ratio))), h);
    }
    // The click cross where the stage was clicked, as the client draws it: the point - 8, whole pixels, no fade.
    const cf = stageCross ? crossFrame(stageCross.kind, stageCross.t, performance.now()) : null;
    const cross = cf === null ? null : overlaySprites.frame(CROSS, cf);
    if (cf === null) stageCross = null;
    else if (cross) {
      g.globalAlpha = 1;
      g.drawImage(cross, Math.round(stageCross!.x) - 8, Math.round(stageCross!.y) - 8);
    }
    g.imageSmoothingEnabled = true;
    g.globalAlpha = 1;
  };
  // Embed: sim:actors, each scene actor's feet on screen (CSS px of the frame), when they moved and at most every 100 ms.
  let actorsAt = 0, actorsSent = '';
  const sendActors = (now: number, keys: ReadonlyMap<string, string> | null, anchors: ReadonlyMap<string, ActorAnchor>): void => {
    if (!embed || now - actorsAt < 100) return;
    const list: { id: string; x: number; y: number }[] = [];
    for (const [id, key] of keys ?? []) {
      const a = id === 'boss' ? undefined : anchors.get(key);
      if (a?.visible) list.push({ id, x: Math.round(a.ground.x), y: Math.round(a.ground.y) });
    }
    const w = Math.round(sized.w / sized.dpr), h = Math.round(sized.h / sized.dpr);
    // shown: the scene has spawned in full (its presence is past growing in).
    const shown = scenePresence?.state(0) === 'shown';
    const sig = JSON.stringify([w, h, shown, list]);
    if (sig === actorsSent) return;
    actorsAt = now;
    actorsSent = sig;
    toHost({ type: 'sim:actors', w, h, shown, list });
  };
  // Embed: sim:tick, the loop tick the scene plays, once per tick of its running clock (not while it grows in, nor
  // once it leaves), so a host can time its own page to a step of the scene.
  let tickSent = '';
  const sendSceneTick = (): void => {
    if (!scenePlay || !stageScene || scenePlay.held || scenePlay.stop !== undefined) {
      tickSent = '';
      return;
    }
    const tick = sceneLoopTick(engine.world.tick, scenePlay.t0, stageScene.start ?? 0, stageScene.loop, stageScene.once === true);
    const sig = `${scenePlays}:${tick}`;
    if (tick === null || sig === tickSent) return;
    tickSent = sig;
    toHost({ type: 'sim:tick', tick, loop: stageScene.loop });
  };
  const frame = (now: number): void => {
    runDueTicks(now);
    // Embed: nothing is drawn while the page is hidden (ticks still run).
    if (limiter.shouldRender(now) && !(embed && document.hidden)) {
      resize();
      const select = phase === 'lobby';
      const snapshot = engine.snapshot();
      // Drawn time on the engine's timeline: countdown ticks advance the clock but not the engine.
      const { cycle, alpha } = frameTime(clock, snapshot.cycleBase, now);
      if (select) ringCamera(sized.w / sized.dpr, sized.h / sized.dpr, now, cycle);
      const rf = select ? ringFocus(ring, turn.u) : undefined;
      const focus = phase === 'replay' ? watching?.free ?? undefined : rf ? { x: rf.x + followOff.x, y: rf.y + followOff.y } : undefined;
      const drawn = select ? ringSnapshot(snapshot) : snapshot;
      const carry = select ? fixedCarry(snapshot.tick) : undefined;
      const res = renderer.render({ snapshot: drawn, now, cycle, alpha, focus, carry });
      sceneFade?.step(now);
      if (fitBoss && !select) fitBossStep(sized.w / sized.dpr, sized.h / sized.dpr);
      const sf = select && scenePlay ? lookedScene(sceneFrame(snapshot.tick)) : null;
      const sprites = sf?.sprites ?? null;
      spriteCtx.list = sprites;
      spriteCtx.marks = sf?.marks ?? null;
      spriteCtx.splats = sf?.splats ?? null;
      spriteCtx.bars = sf?.bars ?? null;
      spriteCtx.anchors = res.anchors;
      spriteCtx.cycle = cycle;
      spriteCtx.carry = carry;
      if (embed) sendActors(now, sf && scenePlay ? scenePlay.player.keys : null, res.anchors);
      if (embed) sendSceneTick();
      overlayLayer.draw(snapshot, res.anchors, select ? [] : groundMarks(snapshot), !select, sprites?.length || sf?.marks.length || sf?.splats.length || sf?.bars.length || stageCross ? drawSceneSprites : null);
      ui.update({ snapshot, frame: res, now, cycle, fps: limiter.fps });
    }
    requestAnimationFrame(frame);
  };
  setInterval(() => runDueTicks(performance.now()), 50);

  // The remembered boss's showcase seqs first, not waited for: it idles until they are in.
  warmNear(indexOf(selectView.selected));
  // Portraits before the page hook appears, so a headless check waiting for it finds the dock drawn.
  startLobby();
  // Embed: no dock, so no portraits.
  if (!embed) await drawPortraits();
  else if (fit === 'front') measureModels();
  // Embed: every slot's seqs in the background, one slot at a time, with its spawn / despawn seqs, so a slot turned
  // to later spawns without a wait. The select screen loads a boss's seqs when it comes to the front (warmNear).
  if (presence) {
    void (async () => {
      for (const i of lobbyModels.keys()) {
        await warmPresence(i);
        await new Promise((r) => setTimeout(r, 60));
      }
    })();
  }
  /** Turn the ring to a boss the short way (far ones fade through); false for an id not on the ring. */
  const selectBoss = (id: string, swap?: 'fade'): boolean => {
    const i = lobbyModels.findIndex((m) => m.info.id === id);
    if (i < 0) return false;
    // Solo or empty: swap the one boss in place (despawn, cut, spawn); asking for the boss already there does nothing.
    // A fade select while solo keeps the front one until the cut instead, unless a despawn swap is under way.
    if (presence && (solo || empty)) {
      // While empty only with a fade sim:empty off waiting (it brings the new slot in under the same copy).
      soloFade = swap === 'fade' && solo && (!empty || emptyFade === false) && (soloNext < 0 || soloFade);
      if (soloFade && i === turn.target) soloNext = -1;
      else if (soloNext >= 0 || i !== turn.target) soloNext = i;
      if (soloNext < 0) soloFade = false;
      void warmPresence(i);
    } else turn.jump(i, performance.now());
    return true;
  };
  /** Solo on: the other slots despawn. Off: they spawn again; a swap under way turns the ring there instead. */
  const setSolo = (on: boolean): void => {
    if (!presence || on === solo) return;
    solo = on;
    soloFade = false;
    if (!on && soloNext >= 0) {
      turn.jump(soloNext, performance.now());
      soloNext = -1;
    }
  };
  /** Empty on: every slot despawns, only the scene stays. Off: the front slot (every slot unless solo) spawns again. */
  const setEmpty = (on: boolean, swap?: 'fade'): void => {
    if (!presence) return;
    // Fade (after ready): waits for the fade select / scene asked with it and goes under the same copy; a solo swap
    // already asked goes with it.
    if (swap === 'fade' && told >= 0) {
      emptyFade = on === empty ? null : on;
      if (solo && soloNext >= 0 && (!empty || emptyFade === false)) soloFade = true;
      return;
    }
    emptyFade = null;
    if (on === empty) return;
    empty = on;
    // A fade select waiting meanwhile goes on as a despawn swap.
    soloFade = false;
    if (!on && !solo && soloNext >= 0) {
      turn.jump(soloNext, performance.now());
      soloNext = -1;
    }
  };
  const turnBy = (steps: number): void => {
    if (presence && (solo || empty)) selectBoss(lobbyModels[(((turn.target + Math.round(steps)) % n) + n) % n]!.info.id);
    else turn.step(Math.round(steps), performance.now());
  };
  // Embed: the host drives the ring. Only the framing page is listened to; a host should check event.source on
  // the sim's messages too.
  /** sim:preload: every slot's showcase seqs and every scene's assets, counted in sim:progress; sim:ready waits for them. */
  const preload = (scenes: readonly unknown[]): void => {
    const ok = scenes.flatMap((d) => {
      const r = parseScene(d);
      if ('error' in r) console.warn('[sim] preload scene', r.error);
      return 'error' in r ? [] : [r.scene];
    });
    // A later one only loads its scenes in the background (a host warming the next scene of a timed swap).
    if (preloadAsked) {
      for (const s of ok) void loadSceneAssets(s);
      return;
    }
    preloadAsked = true;
    void Promise.all([
      ...lobbyModels.map((_, i) => warmPresence(i, `seqs:${i}`)),
      ...ok.map((s, i) => loadSceneAssets(s, `scene:${i}`)),
    ]).then(() => {
      preloaded = true;
      sendProgress();
    });
  };
  // Embed: the host drives the ring. Only the framing page is listened to (the listener at the top of boot); a host
  // should check event.source on the sim's messages too.
  if (embed) {
    onCommand = (c) => {
      if (c.type === 'sim:select') selectBoss(c.id, c.swap);
      else if (c.type === 'sim:hold') holdShow = c.on;
      else if (c.type === 'sim:solo') setSolo(c.on);
      else if (c.type === 'sim:empty') setEmpty(c.on, c.swap);
      else if (c.type === 'sim:scene') void setScene(c.scene, c.swap);
      else if (c.type === 'sim:inset') inset = c.inset;
      else if (c.type === 'sim:tall') tallHost = c.on;
      else if (c.type === 'sim:preload') preload(c.scenes);
    };
    for (const c of early.splice(0)) onCommand(c);
    // A left click on the stage (docs/embed.md "Click to walk"): the scene's one player walks to the floor tile under
    // the pointer, or attacks what he attacks in the scene. The pick's tile is the drawn one: the scene may be turned
    // (carry), so the laid-out tile is the one whose drawn quad holds the point.
    /** The click-controlled scene player, while his scene is up and playing. */
    const clickable = () => {
      const play = scenePlay, ctl = play?.click;
      return ctl && play && !play.held && play.stop === undefined && sceneLook.visible ? { play, ctl } : null;
    };
    /** Attack an actor; the action cross at `cross`. */
    const clickAttackKey = (key: ActorKey, cross: { x: number; y: number }): void => {
      const c = clickable();
      if (c && c.ctl.attackable(key) && c.ctl.click(engine.world.tick, { target: key })) stageCross = { ...cross, kind: 'act', t: performance.now() };
    };
    const stageClick = (x: number, y: number): void => {
      const c = clickable();
      const target = c ? renderer.pick({ x, y }).actors.find((k) => c.ctl.attackable(k)) : undefined;
      if (target) clickAttackKey(target, { x, y });
      else clickWalk(x, y, { x, y });
    };
    /** Walk to the floor tile under (x, y); the walk cross at `cross`. */
    const clickWalk = (x: number, y: number, cross: { x: number; y: number }): void => {
      const cl = clickable();
      const tile = cl && clickTile(x, y);
      // The cross shows wherever he was sent, as in the game, even where nothing is reachable.
      if (!cl) return;
      if (tile) cl.ctl.click(engine.world.tick, { tile });
      stageCross = { ...cross, kind: 'walk', t: performance.now() };
    };
    /** The laid-out scene tile drawn under (x, y), null off the floor's drawn quads. */
    const clickTile = (x: number, y: number): Tile | null => {
      const play = scenePlay;
      const pick = renderer.pick({ x, y });
      if (!play || !pick.tile) return null;
      const c = spriteCtx.carry, plane = lobbyModels[play.front]!.spawn.tile.plane;
      const [ux, uy] = c ? uncarryPoint(c, pick.tile.x + 0.5, pick.tile.y + 0.5) : [pick.tile.x + 0.5, pick.tile.y + 0.5];
      const corner = (cx: number, cy: number) => {
        const [px, py] = c ? carryPoint(c, cx, cy) : [cx, cy];
        return renderer.projectAbove({ x: px - 0.5, y: py - 0.5, plane }, 0);
      };
      let tile: { x: number; y: number; plane: number } | null = null;
      for (let r = 0; r <= 2 && !tile; r++) {
        for (let dx = -r; dx <= r && !tile; dx++) {
          for (let dy = -r; dy <= r && !tile; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const tx = Math.floor(ux) + dx, ty = Math.floor(uy) + dy;
            const q = [corner(tx, ty), corner(tx + 1, ty), corner(tx + 1, ty + 1), corner(tx, ty + 1)];
            if (q.every((p) => p) && inQuad(q as { x: number; y: number }[], x, y)) tile = { x: tx, y: ty, plane };
          }
        }
      }
      return tile;
    };
    createEmbedMenu({
      click: stageClick,
      // The walk tile is the one under the menu's point when it opened (the camera may move before a row is chosen).
      actions: (at, cross) => {
        const c = clickable();
        if (!c) return null;
        const tile = clickTile(at.x, at.y);
        return {
          attackable: (k) => c.ctl.attackable(k),
          walk: () => {
            const now = clickable();
            if (now?.play !== c.play) return;
            if (tile) now.ctl.click(engine.world.tick, { tile });
            stageCross = { ...cross(), kind: 'walk', t: performance.now() };
          },
          attack: (k) => (clickable()?.play === c.play ? clickAttackKey(k, cross()) : undefined),
        };
      },
      renderer, assets, toHost, stage: () => stage,
      snapshot: () => ringSnapshot(engine.snapshot()),
      names: () => sceneNames(stageScene?.actors, scenePlay?.player.keys),
    });
  }

  /** A scene's models, seqs and defs (the first require brings the npc, loc and obj defs the second one reads). */
  async function loadSceneAssets(scene: StageScene, key?: string): Promise<void> {
    try {
      await assets.require(sceneManifest(scene, me.kits.filter((k) => k >= 0), sceneBas), key ? tracked(`${key}:a`) : undefined);
      // Npc stand seqs, runtime loc models / anims and the worn weapons' movement sets come with their defs above.
      const npcs = [...(scene.actors ?? []), ...(scene.items ?? [])].flatMap((a) => (a.npc === undefined ? [] : [a.npc]));
      const locDefs = [...(scene.locs ?? []), ...(scene.decor ?? [])].flatMap((l) => assets.loc(l.loc) ?? []);
      await assets.require({
        seqs: [...npcs.map((id) => assets.npc(id)?.standSeq ?? -1), ...locDefs.map((d) => d.anim), ...(sceneManifest(scene, [], sceneBas).seqs ?? [])].filter((s) => s >= 0),
        models: locDefs.flatMap((d) => d.models.map((m) => m.model)),
      }, key ? tracked(`${key}:b`) : undefined);
    } catch (e) {
      console.warn('[sim] scene assets', e);
    }
  }

  /**
   * Set (after its assets load; the one shown stays until then), replace or clear (null) the embed scene. In embed
   * the shown one despawns from the ask on and the new one takes the stage once it has gone (ringCamera).
   */
  async function setScene(data: unknown, swap?: 'fade'): Promise<boolean> {
    const ask = ++sceneAsks;
    const take = (scene: StageScene | null): void => {
      if (scenePresence) sceneNext = { scene, ask };
      else (applyScene(scene), (sceneChanging = 0));
    };
    // A fade ask (not in a despawn swap): the shown scene stays until the fade swap in ringCamera applies this one.
    const fadeIn = swap === 'fade' && !!scenePresence && !(soloNext >= 0 && !soloFade);
    if (data === null) {
      if (!fadeIn) soloFade = false;
      carryAsk = fadeAsk = fadeIn ? ask : 0;
      sceneChanging = ask;
      take(null);
      return true;
    }
    const r = parseScene(data);
    if ('error' in r) {
      console.warn('[sim] scene', r.error);
      // The older ask it replaced is dropped: the shown scene stays (or the loaded one still comes).
      sceneChanging = sceneNext?.ask ?? 0;
      return false;
    }
    sceneChanging = ask;
    // Shown or growing in on the same ground: the new scene takes over in place once loaded.
    const st = scenePresence?.state(0);
    const inPlace = !!scenePresence && !!stageScene && (st === 'shown' || st === 'spawning');
    // With a fade select waiting it is one dissolve or none: a scene that does not fade makes that a despawn swap.
    const withSlot = soloFade && soloNext >= 0;
    if (swap !== 'fade') soloFade = false;
    carryAsk = fadeIn || (inPlace && carriesOver(stageScene, r.scene)) ? ask : 0;
    // A fade swap that is not a carry (or comes with a fade select or sim:empty): the shown one stays while this one
    // loads, then dissolves into it; with none shown it appears at full size under the copy.
    fadeAsk = fadeIn && (withSlot || emptyFade !== null || !inPlace || !carriesOver(stageScene, r.scene)) ? ask : 0;
    scenesLoading++;
    // Progress only before sim:ready (a preloaded scene loads at once after it).
    await loadSceneAssets(r.scene, told < 0 ? `set:${ask}` : undefined);
    scenesLoading--;
    if (ask !== sceneAsks) return false;
    take(r.scene);
    return true;
  }

  // Read-only hook for the headless checks (docs/screens).
  (window as unknown as { __sim: unknown }).__sim = {
    get phase() { return phase; },
    get encounter() { return phase === 'lobby' ? null : lastReq?.encounterId ?? null; },
    get tick() { return engine.world.tick; },
    get report() { return lastReport; },
    get packets() { return packetLog; },
    get world() { return engine.world; },
    get audioStarted() { return audio.started; },
    /** The selectable bosses, in ring order (info, the npc on its slot, its posed extent, pitch). */
    lobbyModels,
    /** The front boss on the select screen. */
    get selected() { return selectView.selected; },
    /** Turn the ring to a boss as a dock card does (the short way; far ones fade through); false for an unknown id. */
    select: selectBoss,
    /** Turn the ring `steps` bosses (positive = next), as the arrow keys, the wheel and the side buttons do. */
    turn: turnBy,
    /** Embed: only the front slot on the stage (sim:solo). */
    solo: setSolo,
    /** Embed: no slot on the stage, the scene alone (sim:empty). */
    empty: setEmpty,
    /** Hold the showcase still (no attack seqs) for still shots; idles still play. */
    hold: (on: boolean) => {
      holdShow = on;
    },
    /** Set, replace or clear (null) the embed scene as sim:scene does; resolves false for a scene it refused or a newer one won. */
    setScene,
    /** The scene playing: its views this tick, null when none is set or the ring is turning. */
    get scene() {
      return scenePlay ? sceneFrame(engine.world.tick) : null;
    },
    /**
     * The ring: position u (slots), front and target slot, settled, speed (slots per s), opacity, the
     * slots drawn, the camera (yaw, pitch, distance, zoom, lens shift), the stage rectangle, and the front boss's
     * showcase seqs (the model playing them, the seq playing (-1 = idle), the next, when it is due (engine ms),
     * swing extent loaded).
     */
    get ring() {
      const c = renderer.camera, v = c.view(1, 1), m = lobbyModels[front]!;
      return {
        u: turn.u, front, id: m.info.id, target: turn.target, settled: turn.settled, speed: turn.speed,
        opacity: turn.opacity, shown: [...shown], slots: ring.slots, spots: [...renderer.stageSpots],
        camera: { yaw: c.yaw, pitch: c.pitch, distance: c.distance, zoom: c.zoom, shift: { x: v.cx - 0.5, y: v.cy - 0.5 }, follow: !!follow }, rect: stage,
        // fit=front: each slot's fade at rest on the front slot (crowdFades), and each slot's model in its cylinder box.
        crowd: crowd[front] ?? null, modelIn: [...modelIn],
        // Embed: solo, the slot a solo swap goes to (-1 = none) and each slot's spawn state (presence.ts).
        solo, empty, soloNext, presence: presence ? lobbyModels.map((_, i) => presence.state(i)) : null,
        // The scene's spawn state and size (0..1): one presence for all its views.
        scenePresence: scenePresence?.state(0) ?? null, sceneScale: sceneLook.visible ? sceneLook.scale : 0, arena: arenaFade,
        // A fade swap's copy of the stage before it (1 -> 0; 0 = none up).
        sceneFade: sceneFade?.opacity ?? 0,
        seq: { performer, playing: seqr.playing, next: seqr.next, dueAt: seqr.dueAt, engineMs: engine.world.tick * TICK_MS, loaded: swingExtent.has(m.info.id) },
      };
    },
    /** Play a seq on the front boss (or its lobby loc) at the next tick, then go on with its list; loads it first. */
    showcasePlay: (seqId: number) =>
      assets.require({ seqs: [seqId] }).then(() => {
        readySeqs.add(seqId);
        seqr.play(seqId, engine.world.tick * TICK_MS);
        return true;
      }),
    /** Start a fight with its defaults and one of its presets (headless checks; the modal does this for players). */
    start: (encounterId: string, preset = 0, options: EncounterOptions = {}) => {
      const enc = ENCOUNTERS.find((e) => e.info.id === encounterId);
      if (!enc) return Promise.resolve(false);
      return startFight({ encounterId, loadout: enc.info.presets[preset]!, options: startOptions(enc.info, addon, options) }).then(() => true);
    },
    snapshot: () => engine.snapshot(),
    renderer,
    /** Replay state while one plays (tick, length, playing, speed, free camera, desynced), else null. */
    get replay() {
      const w = watching;
      return w ? { tick: w.runner.tick, length: w.runner.length, playing: w.playing, speed: w.speed, free: w.free, desynced: w.desynced } : null;
    },
    get lastRecording() { return lastRecording; },
    listReplays: () => replays.list(),
  };

  loading.close();
  requestAnimationFrame(frame);
}

// Music embed (docs/embed.md "Music embed"): no renderer, ring or UI, only the music player.
const musicEmbed = parseMusicEmbed(location.search);
if (musicEmbed) bootMusicEmbed(musicEmbed);
else void boot();
