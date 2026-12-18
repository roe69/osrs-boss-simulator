// createRenderer: raw WebGL2 scene renderer (docs/render.md 12). Static scene (terrain + locs) in one buffer
// built per arena; actors, spotanims and projectiles posed on the CPU and streamed per frame.

import {
  TILE_UNITS, carryPoint, carryTurn, transparencyAt,
  type ActorAnchor, type ActorKey, type ActorView, type Assets, type CreateRenderer, type FrameData, type FrameInput,
  type FrameResult, type Framemap, type GroundView,
  type LocalPoint, type NpcDef, type PickResult, type PlayerAppearance, type RenderOptions, type Renderer, type SceneSpec, type ScreenPoint, type SeqDef,
  type SeqPlay, type Tile, type TileQuad, type WorldSnapshot,
} from '../shared';
import { NEAR, OrbitCamera, pixelRay, projectPoint, viewProjection, type ViewState } from './camera';
import { DynamicEmitter, type Placement } from './dynamic';
import { paintRuns } from './order';
import { PickBuffer } from './pick';
import {
  FX_FLOATS, FxWriter, REFLECTION, SPARKLE, SPARKLE_FLOATS, SPOTLIGHT, STAGE_CLIP_Y, STAGE_FOG, emitBackdrop, emitFloor, emitFogSheets, emitShaft,
  emitSparkles, sparkleField, spotColor, stageFogColor, type LobbyStage,
} from './fx';
import { LOOT, MOTE, MOTE_FLOATS, RIM, bobAt, beamTint, dropAt, moteField, orbitAt, rimHsl, smooth, tumbleAt, type LootTint } from './loot';
import { cos11, cos14, sin11, sin14 } from './trig';
import { ICON_H, ICON_W, iconRgba, rasterIcon, stackDef } from './icon';
import type { LitModel } from './lighting';
import { ModelStore, seqHands } from './models';
import { createPalette } from './palette';
import { actionFrame, applyFrame, applyInterleaved, applyTween, newPose, resetPose, seqCycles, seqFrameAt, spotDone, turnPose, type Pose, type SeqFrame } from './pose';
import { createCrowdDraw, type CrowdStats } from './crowdDraw';
import { createScreenDraw } from './screenDraw';
import { projectileAt } from './projectile';
import { buildStaticScene, locCentre, type StaticScene } from './scene';
import { buildGroundPatch, emitGroundPatch, GROUND, patchPoint, type GroundPatch } from './stageGround';
import { SkeletalAnimator } from './skeletal';
import { TextureArray } from './textures';
import { FRAG, VERT } from './shaders/main';
import { FX_FRAG, FX_VERT } from './shaders/fx';
import { toGlsl100 } from './shaders/glsl100';
import { createCanvasTarget, createSceneTarget } from './target';
import { acquireContext } from './context';
import { SceneGrid, rayTile } from './terrain';
import { CameraFollow } from './follow';
import { forcedPoint, Motion, ownMoveSeq, PLAYER_TURN, type MoveSeqs, type MoverInfo } from './motion';
import { VERTEX_BYTES, VertexWriter } from './vertices';

const SOFTWARE_RE = /swiftshader|llvmpipe|software|basic render/i;
/** Thrown by createRenderer when neither WebGL2 nor WebGL1 gives a context (the loading screen shows it). */
export const NO_WEBGL = 'This browser gives the page no WebGL (neither WebGL2 nor WebGL1)';

/** A model instance queued for this frame. */
interface Instance {
  readonly model: LitModel;
  readonly pose: Pose;
  readonly at: Placement;
  readonly owner: number;
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(s) ?? ''}`);
  return s;
}

/** Scene spec plus the lobby look (render-local until SceneSpec carries it). */
export type SimSceneSpec = SceneSpec & {
  /** Boss select stage: backdrop, glass floor with the bosses' mirror images, ground fog (fx.ts). */
  readonly lobby?: LobbyStage;
  /** Lobby grid side in tiles when it has no regions (picking and heights), default 64. */
  readonly size?: number;
  /** Map locs left out (locKey); the renderer rebuilds with the snapshot's removedLocs. */
  readonly removedLocs?: readonly string[];
};

/** The renderer with the lobby scene extension. */
export type SimRenderer = Renderer & {
  /** The orbit camera, with its lens shift (setShift). */
  readonly camera: OrbitCamera;
  setScene(scene: SimSceneSpec): void;
  /**
   * Screen convex hull of the actor's posed model on the last frame (RuneLite getConvexHull), CSS px; null
   * until a frame after the first ask (hulls are kept only for actors asked for).
   */
  actorHull(key: ActorKey, visible?: boolean): readonly ScreenPoint[] | null;
  /** A tile's centre `height` local units above its ground (Perspective.localToCanvas with a z offset); null off screen. */
  projectAbove(tile: Tile, height: number): ScreenPoint | null;
  /**
   * Boss select stage opacity 0..1 (1 = shown): below 1 the backdrop is drawn again over the boss and its effects
   * at 1 - this, so they fade into it together. Ignored outside the boss select stage.
   */
  stageFade: number;
  /**
   * Boss select: the front stand's index. The backdrop's wash is over it, the ground fog thins round it, and
   * everything past it fades into the dark (STAGE_FOG).
   */
  stageFocus: number;
  /** The backdrop and the fog's clear ring take the front stand's on the next frame, no ease (a fade swap's cut). */
  snapBackdrop(): void;
  /**
   * Boss select spotlight: [stand a, weight a, stand b, weight b] (stand -1 = none; ring.ts spotlights). Each lit
   * stand gets its shaft, floor patch and model lift times its weight (fx.ts SPOTLIGHT).
   */
  readonly stageSpots: Float64Array;
  /** Boss select: glints on the lit stands (fx.ts SPARKLE), times their spot weight. */
  stageSparkles: boolean;
  /** The scene crowd's last frame: players on screen by detail, instanced calls, vertices, runs built (measuring). */
  readonly crowdStats: CrowdStats;
};

/** Seconds the backdrop's haze and tint take to ease (1 / e) to a new boss's (own value). */
export const BACKDROP_EASE = 0.2;
/** A screen-facing quad's two triangles (mode 5 specks). */
const MOTE_CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const;
/** A loot rim's two shells, the wide faint one first (loot.ts RIM). */
const RIM_SHELLS = [RIM.outer, RIM.inner] as const;

/** Ease `cur` toward `target` in place over `dt` seconds with time constant `tau` (frame-rate independent). */
export function easeToward(cur: Float32Array, target: ArrayLike<number>, dt: number, tau: number): void {
  const k = 1 - Math.exp(-Math.max(0, dt) / tau);
  for (let i = 0; i < cur.length; i++) cur[i]! += (target[i]! - cur[i]!) * k;
}

/** Same keys in any order (removed-loc lists are short; checked every frame without allocating). */
export function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!b.includes(a[i]!)) return false;
  return true;
}

/** Movement seqs of an actor for the client motion (players: BAS, one turn seq both ways; npcs: def). */
export function moveSeqs(a: ActorView, def: NpcDef | undefined): MoveSeqs {
  const p = a.appearance;
  if (p) {
    const turn = p.turnSeq ?? -1;
    return {
      stand: p.standSeq, walk: p.walkSeq, back: p.walkBackSeq ?? -1, left: p.walkLeftSeq ?? -1, right: p.walkRightSeq ?? -1,
      run: p.runSeq, runBack: -1, runLeft: -1, runRight: -1, turnLeft: turn, turnRight: turn,
    };
  }
  if (def) {
    return {
      stand: def.standSeq, walk: def.walkSeq, back: def.walkBackSeq, left: def.walkLeftSeq, right: def.walkRightSeq,
      run: def.runSeq, runBack: -1, runLeft: -1, runRight: -1, turnLeft: def.idleRotateLeftSeq, turnRight: def.idleRotateRightSeq,
    };
  }
  return { stand: a.baseSeq, walk: -1, back: -1, left: -1, right: -1, run: -1, runBack: -1, runLeft: -1, runRight: -1, turnLeft: -1, turnRight: -1 };
}

/** The engine's movement seq is one of the actor's own: the client motion picks it instead. */
export function isMoveSeq(seq: number, s: MoveSeqs): boolean {
  return seq !== -1 && (seq === s.stand || seq === s.walk || seq === s.back || seq === s.left || seq === s.right || seq === s.run);
}

/** Flat empty scene for the lobby: a grid for picking, no terrain or locs (the floor is an fx mesh). */
export function lobbyScene(spec: SimSceneSpec): StaticScene {
  const n = spec.size ?? 64;
  return {
    grid: new SceneGrid(spec.baseX, spec.baseY, n, n),
    opaqueBytes: new Uint8Array(0), alphaBytes: new Uint8Array(0), opaqueCount: 0, alphaCount: 0, missingLocs: 0,
  };
}

/** A program from a `#version 300 es` pair; WebGL1 compiles the toGlsl100 variants with `attribs` at 0, 1, 2. */
function program(gl: WebGLRenderingContext, gl1: boolean, vert: string, frag: string, attribs: readonly string[]): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, gl1 ? toGlsl100(vert, 'vertex') : vert));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, gl1 ? toGlsl100(frag, 'fragment') : frag));
  if (gl1) attribs.forEach((name, i) => gl.bindAttribLocation(p, i, name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(p) ?? ''}`);
  return p;
}

/** A bound attribute layout: a VAO (WebGL2, or OES_vertex_array_object), else the setup re-run on every bind. */
interface Vao {
  bind(): void;
  dispose(): void;
}

interface VaoApi {
  create(): object;
  bind(v: object | null): void;
  del(v: object): void;
}

function vaoFactory(gl: WebGLRenderingContext, gl2: WebGL2RenderingContext | null): { make(setup: () => void): Vao; unbind(): void } {
  let api: VaoApi | null = null;
  if (gl2) {
    api = {
      create: () => gl2.createVertexArray()!,
      bind: (v) => gl2.bindVertexArray(v as WebGLVertexArrayObject | null),
      del: (v) => gl2.deleteVertexArray(v as WebGLVertexArrayObject),
    };
  } else {
    const ext = gl.getExtension('OES_vertex_array_object');
    if (ext) {
      api = {
        create: () => ext.createVertexArrayOES()!,
        bind: (v) => ext.bindVertexArrayOES(v as WebGLVertexArrayObjectOES | null),
        del: (v) => ext.deleteVertexArrayOES(v as WebGLVertexArrayObjectOES),
      };
    }
  }
  return {
    make(setup) {
      const a = api;
      if (!a) return { bind: setup, dispose() {} };
      const vao = a.create();
      a.bind(vao);
      setup();
      a.bind(null);
      return { bind: () => a.bind(vao), dispose: () => a.del(vao) };
    },
    unbind() {
      api?.bind(null);
    },
  };
}

/** Scene vertex layout (vertices.ts); WebGL1 has no integer attributes: abhsl as 4 bytes, the shorts as floats. */
function sceneLayout(gl: WebGLRenderingContext, gl2: WebGL2RenderingContext | null, buf: WebGLBuffer): () => void {
  return () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_BYTES, 0);
    gl.enableVertexAttribArray(1);
    if (gl2) gl2.vertexAttribIPointer(1, 1, gl2.INT, VERTEX_BYTES, 12);
    else gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, false, VERTEX_BYTES, 12);
    gl.enableVertexAttribArray(2);
    if (gl2) gl2.vertexAttribIPointer(2, 4, gl2.SHORT, VERTEX_BYTES, 16);
    else gl.vertexAttribPointer(2, 4, gl.SHORT, false, VERTEX_BYTES, 16);
  };
}

function fxLayout(gl: WebGLRenderingContext, buf: WebGLBuffer): () => void {
  return () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = FX_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 24);
  };
}

/** 0xRRGGBB palette words as RGBA8 texels (the WebGL1 palette texture). */
export function paletteRgba(words: Uint32Array): Uint8Array {
  const out = new Uint8Array(words.length * 4);
  for (let i = 0; i < words.length; i++) {
    const c = words[i]!;
    out[i * 4] = (c >> 16) & 255;
    out[i * 4 + 1] = (c >> 8) & 255;
    out[i * 4 + 2] = c & 255;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** Vertex ranges (first, count) of the static boss select fx buffer: the backdrop, the floor, the fog sheets. */
export interface FxRanges {
  readonly backdrop: readonly [number, number];
  readonly floor: readonly [number, number];
  readonly fog: readonly [number, number];
}

/** Build the static boss select fx stream (backdrop quad, floor quad, fog sheet quads) and its draw ranges. */
export function buildLobbyFx(stage: LobbyStage): { readonly floats: Float32Array; readonly ranges: FxRanges } {
  const w = new FxWriter(64);
  const mark = (f: () => void): [number, number] => {
    const start = w.count;
    f();
    return [start, w.count - start];
  };
  const backdrop = mark(() => emitBackdrop(w));
  const floor = mark(() => emitFloor(stage.side, w));
  const fog = mark(() => emitFogSheets(stage.side, w));
  return { floats: w.floats().slice(), ranges: { backdrop, floor, fog } };
}

/**
 * Backdrop targets for a view: the boss's axis x, its ground and top y in clip space (from their projected
 * points, CSS px), and the viewport's width / height; the group tint follows in [4..6].
 */
export function backdropTarget(ground: ScreenPoint | null, top: ScreenPoint | null, w: number, h: number, tint: readonly [number, number, number], out: Float32Array): void {
  const gx = ground ? ground.x : w / 2, gy = ground ? ground.y : h * 0.75, ty = top ? top.y : h * 0.25;
  out[0] = (2 * gx) / w - 1;
  out[1] = 1 - (2 * gy) / h;
  out[2] = 1 - (2 * ty) / h;
  out[3] = w / h;
  out[4] = tint[0];
  out[5] = tint[1];
  out[6] = tint[2];
}

const createSimRenderer = (canvas: HTMLCanvasElement, assets: Assets, initial: RenderOptions): SimRenderer => {
  let opts = initial;
  // WebGL2: the scene draws into an offscreen target (float depth for reverse Z, MSAA by option) blitted to the
  // canvas; the default framebuffer's depth can be 16-bit (SwiftShader), which z-fights walls against the cliffs.
  // WebGL1 fallback (context.ts) draws into the canvas and its depth buffer.
  const ctx = acquireContext(canvas);
  if (!ctx) throw new Error(NO_WEBGL);
  const { gl, gl2 } = ctx;
  const gl1 = !gl2;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const software = { detected: SOFTWARE_RE.test(rendererName), renderer: rendererName };
  const vaos = vaoFactory(gl, gl2);

  const prog = program(gl, gl1, VERT, FRAG, ['aPos', 'aAbhsl', 'aTex']);
  const u = (n: string): WebGLUniformLocation | null => gl.getUniformLocation(prog, n);
  const uViewProj = u('uViewProj'), uPalette = u('uPalette'), uEye = u('uEye'), uFogStart = u('uFogStart');
  const uFogDepth = u('uFogDepth'), uBanded = u('uBanded'), uFogColor = u('uFogColor');
  const uContrast = u('uContrast'), uSaturation = u('uSaturation');
  const uTextures = u('uTextures'), uBrightness = u('uBrightness'), uTexAnim = u('uTexAnim'), uTexCycle = u('uTexCycle');
  const uReflect = u('uReflect'), uReflectFalloff = u('uReflectFalloff'), uClipY = u('uClipY'), uInstScale = u('uInstScale');

  const fxProg = program(gl, gl1, FX_VERT, FX_FRAG, ['aPos', 'aNormal', 'aColor']);
  const fu = (n: string): WebGLUniformLocation | null => gl.getUniformLocation(fxProg, n);
  const fxViewProj = fu('uViewProj'), fxMode = fu('uMode'), fxTime = fu('uTime');
  const fxBack = fu('uBack'), fxTint = fu('uTint'), fxVeil = fu('uVeil'), fxFocus = fu('uFocus'), fxEyePos = fu('uEyePos');
  const fxSpotA = fu('uSpotA'), fxSpotB = fu('uSpotB'), fxSpotLook = fu('uSpotLook'), fxPx = fu('uPx');
  const uSpotA = u('uSpotA'), uSpotB = u('uSpotB');
  const fxStaticBuf = gl.createBuffer()!;
  const fxStaticVao = vaos.make(fxLayout(gl, fxStaticBuf));
  // Spotlight shafts then glints, rebuilt each frame into one reused writer (no per-frame allocation once grown).
  const fxDynBuf = gl.createBuffer()!;
  const fxDynVao = vaos.make(fxLayout(gl, fxDynBuf));
  const fxDyn = new FxWriter((SPARKLE.count + 1) * 2 * 6);
  const glints = new Float32Array(SPARKLE.count * SPARKLE_FLOATS);
  const spotRgb: [number, number, number] = [0, 0, 0];
  /** The lit stands this frame: x, z, radius, weight each (uSpotA / uSpotB), and the dyn fx ranges. */
  const spot = new Float32Array(8);
  let shaftVerts = 0, glintVerts = 0;
  /** The scratch point of an item's motion. */
  const lootPt: number[] = [0, 0, 0];
  const tumbleM = new Float32Array(9);
  /** This frame's rarity motes (x, y, z, half size px, brightness, r, g, b each; at most MAX_MOTES) and one item's field. */
  const MAX_MOTES = 256;
  const motes = new Float32Array(MAX_MOTES * 8), moteBuf = new Float32Array(MOTE.max * MOTE_FLOATS);
  let moteCount = 0;
  // One tint per beam colour (never built per frame).
  const beamTints = new Map<number, LootTint>();
  const beamTintOf = (c: readonly [number, number, number]): LootTint => {
    const key = (c[0] << 16) | (c[1] << 8) | c[2];
    let t = beamTints.get(key);
    if (!t) beamTints.set(key, (t = beamTint(c[0], c[1], c[2])));
    return t;
  };
  let lobby: { readonly stage: LobbyStage; readonly ranges: FxRanges } | null = null;
  /** Backdrop uniforms as drawn (eased toward `backWant`; backdropTarget layout) and the last frame's time. */
  const backNow = new Float32Array(7), backWant = new Float32Array(7);
  let backSnap = true;
  let lastNow = 0;
  /** The stage's fog this frame: measured on the ground from the front stand's axis, starting at its radius. */
  let fogStart = 0, fogX = 0, fogZ = 0;
  const fogColor: [number, number, number] = [0, 0, 0];
  /** Stage time this frame, seconds (the fog's drift). */
  let stageSeconds = 0;
  /** Built arena scenes by spec, so switching lobby <-> fight does not rebuild the arena. */
  const built = new Map<string, StaticScene>();
  let sceneSpec: SimSceneSpec | null = null;

  const staticBuf = gl.createBuffer()!;
  const dynBuf = gl.createBuffer()!;
  const staticVao = vaos.make(sceneLayout(gl, gl2, staticBuf));
  const dynVao = vaos.make(sceneLayout(gl, gl2, dynBuf));

  const paletteTex = gl.createTexture()!;
  let paletteBrightness = NaN;
  const uploadPalette = (): void => {
    if (paletteBrightness === opts.brightness) return;
    paletteBrightness = opts.brightness;
    gl.bindTexture(gl.TEXTURE_2D, paletteTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (gl2) gl2.texImage2D(gl2.TEXTURE_2D, 0, gl2.R32UI, 256, 256, 0, gl2.RED_INTEGER, gl2.UNSIGNED_INT, createPalette(opts.brightness));
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, paletteRgba(createPalette(opts.brightness)));
  };

  const camera = new OrbitCamera();
  const models = new ModelStore(assets);
  const emitter = new DynamicEmitter();
  const skeletal = new SkeletalAnimator(assets);
  const textures = new TextureArray(gl, gl2, assets);
  const textureLayer = (id: number): number => textures.layer(id);
  const pick = new PickBuffer();
  const opaque = new VertexWriter(1 << 15);
  const alpha = new VertexWriter(1 << 13);
  /** A floating item's translucent faces, held back so they go into `alpha` after its rim (which writes no depth). */
  const itemAlpha = new VertexWriter(1 << 10);
  /** Opaque vertex ranges [start, count] of player models, which the game paints in face order with no depth test. */
  const painted: [number, number][] = [];
  const motion = new Motion();
  const follow = new CameraFollow();
  /** Hulls of the actors asked for (actorHull), rebuilt each frame. */
  const hulls = new Map<ActorKey, readonly ScreenPoint[] | null>();
  /** Actors whose hull is asked for over drawn faces only (actorHull's `visible`). */
  const visibleHulls = new Set<ActorKey>();
  /** Plane of the local player on the last frame (picking on plane-1 arenas). */
  let lastPlane = 0;
  const poses = new Map<LitModel, Pose>();
  /** Item icons by `${objId}:${stack def id}`; a miss (def or model not loaded) is retried on the next call. */
  const icons = new Map<string, HTMLCanvasElement>();
  let iconPalette: Uint32Array = new Uint32Array(0);
  let iconBrightness = NaN;
  const iconLoads = new Set<number>();

  let scene: StaticScene | null = null;
  let cssW = canvas.clientWidth || 1, cssH = canvas.clientHeight || 1, dpr = 1;
  let view: ViewState = camera.view(cssW, cssH);
  let frameId = 0;
  // Pick owners: actor keys, and 'l<loc id>' / 'o<obj id>' for runtime locs and floating items (PickResult.props).
  let owners: string[] = [];
  let lastBase = { x: 0, y: 0 };

  const textureColor = (id: number): number => assets.texture(id)?.averageHsl ?? 0;
  // Stage scene ground patches by what they copy, built once their map squares are loaded (stageGround.ts).
  const grounds = new Map<string, GroundPatch>();
  const GROUND_KEEP = 8;

  const target = gl2 ? createSceneTarget(gl2) : createCanvasTarget(gl);
  /** MSAA samples for the option: 'auto' = 4 unless software rendering (render.md 12.5: fill rate); none on WebGL1. */
  const maxSamples = gl2 ? Math.min(4, Number(gl2.getParameter(gl2.MAX_SAMPLES)) || 0) : 0;
  const samples = (): number => {
    const want = opts.antiAliasing === 'on' || (opts.antiAliasing === 'auto' && !software.detected);
    return want ? maxSamples : 0;
  };
  const sizeCanvas = (): void => {
    // Render scale 1 = one canvas pixel per device pixel, at any devicePixelRatio.
    const k = dpr * opts.renderScale;
    canvas.width = Math.max(1, Math.round(cssW * k));
    canvas.height = Math.max(1, Math.round(cssH * k));
  };

  /**
   * Pose a model for a seq (optionally interleaved over a movement seq) at a fractional cycle. `turns`: a loc's
   * baked rotation, undone while the frames apply (turnPose).
   */
  /**
   * A player's model with the hand items of the action seq while it plays (seqHands), else of his stand seq while he
   * stands (a stage scene loops a skilling seq as the stand; the game's stand seqs carry none); the worn look until
   * they load.
   */
  const playerModel = (look: PlayerAppearance, action: SeqPlay | null, base: number, cycle: number, dead?: boolean): LitModel | null => {
    const act = action ? assets.seq(action.seqId) : undefined;
    const c = opts.smoothAnimations ? cycle : Math.floor(cycle);
    const held = act && actionFrame(act, c - action!.startCycle, dead === true, action!.once) ? act : base === look.standSeq ? assets.seq(base) : undefined;
    const shown = seqHands(look, held);
    return (shown !== look && models.player(shown)) || models.player(look);
  };

  const posed = (
    m: LitModel, action: SeqPlay | null, base: number, cycle: number, interleaveOk: boolean, dead = false, turns = 0, basePhase = 0,
  ): Pose => {
    let p = poses.get(m);
    if (!p) {
      p = newPose(m);
      poses.set(m, p);
    }
    resetPose(p, m);
    turnPose(p, -turns);
    const snap = !opts.removeVertexSnapping;
    const c = opts.smoothAnimations ? cycle : Math.floor(cycle);
    // The base (stand / walk) loop's own clock: the actor's phase ahead of the shared one.
    const bc = c + basePhase;
    const act = action ? assets.seq(action.seqId) : undefined;
    const actFrame = act ? actionFrame(act, c - action!.startCycle, dead, action!.once) : null;
    const useAct = act && actFrame ? act : null;
    const mov = base >= 0 ? assets.seq(base) : undefined;
    const main = useAct ?? mov;
    if (main && main.animMayaId >= 0) {
      skeletal.pose(p, m, main, useAct && actFrame ? actFrame : seqFrameAt(main, bc, true), useAct && interleaveOk ? mov : undefined, bc);
      turnPose(p, turns);
      return p;
    }
    const frameOf = (seq: SeqDef, frame: number): [FrameData | undefined, Framemap | undefined] => {
      const id = seq.frameIds[frame];
      const fd = id === undefined ? undefined : assets.frame(id);
      return [fd, fd ? assets.framemap(fd.framemapId) : undefined];
    };
    // Smoothing tweens one seq's frame toward its next (applyTween); an interleaved pair is never tweened (game client).
    const apply = (seq: SeqDef, f: SeqFrame): void => {
      const [fd, fm] = frameOf(seq, f.frame);
      if (!fd || !fm) return;
      if (opts.smoothAnimations && f.t > 0 && f.next !== f.frame) {
        const [nd] = frameOf(seq, f.next);
        if (nd && nd.framemapId === fd.framemapId) {
          applyTween(p, m, fd, nd, fm, f.t);
          return;
        }
      }
      applyFrame(p, m, fd, fm, snap);
    };
    if (useAct && actFrame) {
      const list = useAct.interleave;
      if (list && interleaveOk && mov) {
        const mf = seqFrameAt(mov, bc, true);
        const [af, am] = frameOf(useAct, actFrame.frame);
        const [vf, vm] = frameOf(mov, mf.frame);
        applyInterleaved(p, m, af, am, vf, vm, snap, list);
      } else {
        apply(useAct, actFrame);
      }
    } else if (mov) {
      apply(mov, seqFrameAt(mov, bc, true));
    }
    turnPose(p, turns);
    return p;
  };

  // The stage's ground patches with a height this frame (an arena that keeps its map heights, a ship's raised deck),
  // where they are drawn: everything placed by groundAt stands on them instead of the flat stage (0 off them).
  const reliefs: { heightAt: (x: number, z: number) => number; x: number; z: number; sin: number; cos: number; scale: number }[] = [];
  // A ground patch this frame shows what lies under its floor (GroundView `sunk`): no stage clip but in the mirror pass.
  let underFloor = false;
  const stageGroundAt = (lx: number, lz: number): number => {
    for (const r of reliefs) {
      const dx = lx - r.x, dz = lz - r.z;
      const h = r.heightAt((dx * r.cos - dz * r.sin) / r.scale, (dx * r.sin + dz * r.cos) / r.scale);
      if (h) return h * r.scale;
    }
    return 0;
  };
  const groundAt = (lx: number, lz: number, plane: number): number =>
    (scene ? scene.grid.heightAt(lx, lz, plane) : 0) + (reliefs.length ? stageGroundAt(lx, lz) : 0);
  const groundKey = (g: GroundView): string => `${g.from.x},${g.from.y},${g.from.plane},${g.w},${g.h},${g.fade}`
    + (g.locs ? `:${(g.planes ?? []).join('.')}:${(g.omit ?? []).map((o) => `${o.id}@${o.x}.${o.y}`).join(',')}:${g.cut ? `${g.cut.x}.${g.cut.y}.${g.cut.view}.${g.cut.objects ? 1 : 0}.${g.cut.half ?? ''}` : ''}:${g.relief ? `${g.relief.x}.${g.relief.y}.${g.relief.plane}` : ''}` : '');
  /** A ground view's built patch (cached, the newest few kept: a real place holds tens of thousands of vertices); null until its map squares are loaded. */
  const patchOf = (g: GroundView): GroundPatch | null => {
    const key = groundKey(g);
    let patch = grounds.get(key);
    if (!patch) {
      const built = buildGroundPatch(g, (r) => assets.mapSquare(r), assets, (id, shape, rot) => models.loc(id, shape, rot), (id) => assets.loc(id));
      if (!built) return null;
      if (grounds.size >= GROUND_KEEP) grounds.delete(grounds.keys().next().value!);
      grounds.set(key, (patch = built));
    }
    return patch;
  };

  // A scene crowd: posed runs shared by instanced draws (crowdDraw.ts); a frame without one draws nothing of it.
  const screenDraw = createScreenDraw(gl, gl2, (v, f, a) => program(gl, gl1, v, f, a), (setup) => vaos.make(setup));
  const crowdDraw = createCrowdDraw(gl, gl2, (b) => sceneLayout(gl, gl2, b), (setup) => vaos.make(setup), {
    model: (a) => models.player(a),
    pose: (m, action, base, cycle) => posed(m, action === null ? null : { seqId: action, startCycle: 0 }, base, cycle, false),
    seqCycles: (id) => {
      const s = assets.seq(id);
      return s ? seqCycles(s) : 0;
    },
    textureLayer,
    textureColor,
  });

  /** Actor centre in local units this frame (lerped by tick progress). */
  const actorPoint = (a: ActorView, snap: WorldSnapshot, alphaT: number): [number, number] => {
    const bx = scene ? scene.grid.baseX : snap.baseX, by = scene ? scene.grid.baseY : snap.baseY;
    const half = (a.size * TILE_UNITS) / 2;
    const k = a.moveMode === 'walk' || a.moveMode === 'run' ? alphaT : 1;
    const x = a.prevTile.x + (a.tile.x - a.prevTile.x) * k, y = a.prevTile.y + (a.tile.y - a.prevTile.y) * k;
    return [(x - bx) * TILE_UNITS + half, (y - by) * TILE_UNITS + half];
  };

  const npcDef = (a: ActorView): NpcDef | undefined => (a.kind === 'npc' && a.npcId != null ? assets.npc(a.npcId) : undefined);

  const moverInfo = (a: ActorView): MoverInfo => {
    const def = npcDef(a);
    const play = a.actionSeq;
    return {
      seqs: moveSeqs(a, def),
      turnSpeed: def ? def.rotationSpeed : PLAYER_TURN,
      rotates: true,
      action(cycle) {
        if (!play || cycle < play.startCycle) return null;
        const s = assets.seq(play.seqId);
        if (!s || seqFrameAt(s, cycle - play.startCycle, false).done) return null;
        // SequenceDefinition: ops 9 / 10 default to 2 with an interleave or bone mask, else 0 (0 = movement waits).
        const dflt = s.interleave || s.boneMask ? 2 : 0;
        return [play.startCycle, s.precedenceAnimating === -1 ? dflt : s.precedenceAnimating, s.priority === -1 ? dflt : s.priority];
      },
    };
  };

  const renderer: SimRenderer = {
    camera,
    software,
    context: ctx.version,
    stageFade: 1,
    stageFocus: 0,
    snapBackdrop() {
      backSnap = true;
    },
    stageSpots: Float64Array.of(-1, 0, -1, 0),
    stageSparkles: true,
    crowdStats: crowdDraw.stats,

    setOptions(o) {
      const rescale = o.renderScale !== opts.renderScale;
      opts = o;
      if (rescale) sizeCanvas();
    },

    setScene(spec: SimSceneSpec) {
      sceneSpec = spec;
      let next: StaticScene;
      if (spec.lobby && spec.regions.length === 0) next = lobbyScene(spec);
      else {
        // Keyed without the decor: every boss select scene shares one built floor.
        const key = JSON.stringify({ ...spec, lobby: undefined });
        next = built.get(key) ?? buildStaticScene(spec, assets, models, textureLayer);
        built.set(key, next);
      }
      if (spec.lobby) {
        const fx = buildLobbyFx(spec.lobby);
        gl.bindBuffer(gl.ARRAY_BUFFER, fxStaticBuf);
        gl.bufferData(gl.ARRAY_BUFFER, fx.floats, gl.STATIC_DRAW);
        // Entering the stage starts the backdrop where it belongs; from there it eases after the front boss.
        backSnap = true;
        lobby = { stage: spec.lobby, ranges: fx.ranges };
      } else lobby = null;
      gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
      const data = new Uint8Array(next.opaqueBytes.length + next.alphaBytes.length);
      data.set(next.opaqueBytes, 0);
      data.set(next.alphaBytes, next.opaqueBytes.length);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      scene = next;
      motion.clear();
      follow.reset();
    },

    resize(w, h, ratio) {
      cssW = Math.max(1, w);
      cssH = Math.max(1, h);
      dpr = ratio;
      sizeCanvas();
    },

    render(frame: FrameInput): FrameResult {
      const t0 = performance.now();
      const snap = frame.snapshot;
      // Map locs an encounter removed: blank their vertices when the list only grew, else rebuild the static scene.
      if (sceneSpec && !sceneSpec.lobby) {
        const want = snap.removedLocs ?? [];
        const have = sceneSpec.removedLocs ?? [];
        if (!sameKeys(want, have)) {
          if (scene?.locRanges && have.every((k) => want.includes(k))) {
            blankLocs(scene, want.filter((k) => !have.includes(k)));
            sceneSpec = { ...sceneSpec, removedLocs: [...want] };
          } else renderer.setScene({ ...sceneSpec, removedLocs: [...want] });
        }
      }
      lastBase = { x: snap.baseX, y: snap.baseY };
      const bx0 = scene ? scene.grid.baseX : snap.baseX, by0 = scene ? scene.grid.baseY : snap.baseY;
      // Client motion per cycle: waypoints at the client's speeds, facing, turning, movement seqs.
      motion.update(snap, frame.cycle, bx0, by0, moverInfo);
      // A carried view (stage embed fixed scene) moves after motion: local units -> world tiles -> carried -> back.
      const carry = frame.carry;
      const turnBy = carry ? carryTurn(carry) : 0;
      const carried = (v: object, x: number, z: number): [number, number] => {
        if (!carry || !carry.views.has(v)) return [x, z];
        const [cx, cy] = carryPoint(carry, x / TILE_UNITS + bx0, z / TILE_UNITS + by0);
        return [(cx - bx0) * TILE_UNITS, (cy - by0) * TILE_UNITS];
      };
      underFloor = (snap.grounds ?? []).some((g) => g.sunk);
      // Where this frame's relief patches lie (the same placement the ground loop below draws them at).
      reliefs.length = 0;
      for (const g of snap.grounds ?? []) {
        const heightAt = patchOf(g)?.heightAt;
        if (!heightAt) continue;
        const [x, z] = carried(g, (g.x - bx0) * TILE_UNITS, (g.y - by0) * TILE_UNITS);
        const o = carry?.views.has(g) ? (g.orientation + turnBy) & 2047 : g.orientation;
        reliefs.push({ heightAt, x, z, sin: sin11(o), cos: cos11(o), scale: g.scale });
      }
      const points = new Map<ActorKey, [number, number, number]>();
      for (const a of snap.actors) {
        const mv = motion.get(a.key);
        const [x, z] = carried(a, ...(forcedPoint(a, frame.cycle, bx0, by0) ?? (mv ? [mv.x, mv.y] : actorPoint(a, snap, frame.alpha))));
        points.set(a.key, [x, groundAt(x, z, a.tile.plane), z]);
      }
      // Where an actor's projectiles leave from when that is not its centre (a boss drawn as an off-centre loc): the
      // same point shifted before the carry, so it turns with the actor.
      const shotPoints = new Map<ActorKey, [number, number, number]>();
      for (const a of snap.actors) {
        if (!a.shotShift) continue;
        const mv = motion.get(a.key);
        const [px, pz] = forcedPoint(a, frame.cycle, bx0, by0) ?? (mv ? [mv.x, mv.y] : actorPoint(a, snap, frame.alpha));
        const [x, z] = carried(a, px + a.shotShift.x, pz + a.shotShift.z);
        shotPoints.set(a.key, [x, groundAt(x, z, a.tile.plane), z]);
      }
      const local = snap.actors.find((a) => a.key === snap.localPlayer);
      if (frame.focus) {
        const fx = (frame.focus.x - bx0) * TILE_UNITS, fz = (frame.focus.y - by0) * TILE_UNITS;
        camera.setFocus({ x: fx, y: groundAt(fx, fz, local?.tile.plane ?? lastPlane) - 50, z: fz });
      } else if (local) {
        const lp = points.get(local.key)!;
        lastPlane = local.tile.plane;
        // x / z ease after the player per cycle; height is the player's ground (camFollowHeight 50).
        const [fx, fz] = follow.frame(frame.cycle, lp[0], lp[2]);
        camera.setFocus({ x: fx, y: lp[1] - 50, z: fz });
      }
      view = camera.view(cssW, cssH);
      opaque.reset();
      alpha.reset();
      painted.length = 0;
      pick.reset();
      owners = [];
      const anchors = new Map<ActorKey, ActorAnchor>();
      const instances: Instance[] = [];
      const wantHulls = [...hulls.keys()];
      hulls.clear();
      for (const k of wantHulls) if (points.has(k)) hulls.set(k, null);

      // Ground first: its see-through rim is drawn before every other alpha face.
      for (const g of snap.grounds ?? []) {
        const patch = patchOf(g);
        if (!patch) continue;
        const [x, z] = carried(g, (g.x - bx0) * TILE_UNITS, (g.y - by0) * TILE_UNITS);
        const o = carry?.views.has(g) ? (g.orientation + turnBy) & 2047 : g.orientation;
        emitGroundPatch(patch, x, z, o, g.scale, opaque, alpha, textureLayer, textureColor);
        // The place's animated objects, each on its def's own anim (or the seq the scene plays on it).
        for (const l of patch.live ?? []) {
          const def = assets.loc(l.id);
          const m = def && models.loc(l.id, l.shape, l.rotation);
          if (!def || !m) continue;
          const [lx, lz] = patchPoint(l.x, l.z, x, z, o, g.scale);
          const pose = posed(m, g.liveSeqs?.find((v) => v.id === l.id)?.seq ?? null, def.anim, frame.cycle, false, false, l.rotation);
          const size = Math.round(128 * g.scale);
          emitter.emit(m, pose, { x: lx, y: l.y * g.scale - GROUND.lift, z: lz, orientation: o, pitch: 0, scaleXZ: size, scaleY: size, tint: null, textureColor, textureLayer, transparency: l.alpha }, view, opaque, alpha, null, -1);
        }
      }

      for (const a of snap.actors) {
        const p = points.get(a.key)!;
        const def = npcDef(a);
        const mv = motion.get(a.key);
        const seqs = moveSeqs(a, def);
        // ownMoveSeq: after transformNpc the mover can hold the old form's seq until its next cycle.
        const base = mv && isMoveSeq(a.baseSeq, seqs) && ownMoveSeq(mv.seq, seqs) ? mv.seq : a.baseSeq;
        const m = a.kind === 'npc' && a.npcId != null ? models.npc(a.npcId) : a.appearance ? playerModel(a.appearance, a.actionSeq, base, frame.cycle, a.dead) : null;
        const orientation = carry?.views.has(a) ? ((mv ? mv.current : a.orientation) + turnBy) & 2047 : mv ? mv.current : a.orientation;
        let top = -2 * TILE_UNITS;
        if (m) {
          const pose = posed(m, a.actionSeq, base, frame.cycle, base !== seqs.stand, a.dead, 0, a.basePhase);
          const at: Placement = {
            x: p[0], y: p[1], z: p[2], orientation, pitch: 0,
            scaleXZ: ((def?.widthScale ?? 128) * (a.scale ?? 128)) / 128, scaleY: ((def?.heightScale ?? 128) * (a.scale ?? 128)) / 128, tint: a.tint, textureColor, textureLayer,
            transparency: a.transparency ? transparencyAt(a.transparency, frame.cycle) : 0,
            // As the client: players and size-1 npcs are picked by their box alone (pick.ts).
            boundsOnly: a.kind === 'player' || (def?.size ?? a.size) === 1,
          };
          owners.push(a.key);
          const from = opaque.count;
          const e = emitter.emit(m, pose, at, view, opaque, alpha, pick, owners.length - 1);
          if (a.kind === 'player' && m.priorities && opaque.count > from) painted.push([from, opaque.count - from]);
          top = e.topY;
          if (hulls.has(a.key)) hulls.set(a.key, emitter.hull(visibleHulls.has(a.key)));
        }
        for (const s of a.spotAnims) {
          // The game draws an actor's spotanims at the actor's own facing (a bow's draw-back arrow turns with the player).
          // A looping spotanim (endCycle) repeats its seq until it ends.
          if (s.endCycle !== undefined && frame.cycle >= s.endCycle) continue;
          queueSpot(instances, s.spotAnimId, s.startCycle, frame.cycle, p[0], p[1] - s.height, p[2], orientation, 0, s.endCycle !== undefined, a.scale);
        }
        const ground = projectPoint(view, p[0], p[1], p[2]);
        const head = projectPoint(view, p[0], p[1] + top, p[2]);
        const centre = projectPoint(view, p[0], p[1] + top / 2, p[2]);
        anchors.set(a.key, {
          key: a.key,
          head: head ?? { x: -1, y: -1 },
          centre: centre ?? { x: -1, y: -1 },
          ground: ground ?? { x: -1, y: -1 },
          visible: !!(ground && head && centre),
        });
      }

      // Locs added at runtime: posed per frame by their locAnim or their def's own anim.
      for (const l of snap.locs ?? []) {
        const def = assets.loc(l.id);
        const m = def && models.loc(l.id, l.shape, l.rotation);
        if (!def || !m) continue;
        const bx = scene ? scene.grid.baseX : snap.baseX, by = scene ? scene.grid.baseY : snap.baseY;
        let [cx, cz] = locCentre(l.tile.x, l.tile.y, l.shape, l.rotation, def.sizeX, def.sizeY, bx, by);
        if (l.pivot && l.orientation) {
          // A part of a boss (the Olm's claw): its centre swings about the boss's with the turn, clockwise like the model.
          const px = (l.pivot.x - bx) * TILE_UNITS, pz = (l.pivot.y - by) * TILE_UNITS;
          const a = (l.orientation * Math.PI) / 1024, sn = Math.sin(a), cs = Math.cos(a), ox = cx - px, oz = cz - pz;
          cx = px + ox * cs + oz * sn;
          cz = pz - ox * sn + oz * cs;
        }
        const [x, z] = carried(l, cx, cz);
        const pose = posed(m, l.seq, l.seq && !l.seq.once ? -1 : def.anim, frame.cycle, false, false, l.rotation);
        const lo = carry?.views.has(l) ? ((l.orientation ?? 0) + turnBy) & 2047 : l.orientation ?? 0;
        const at: Placement = { x, y: groundAt(x, z, l.tile.plane), z, orientation: lo, pitch: 0, scaleXZ: l.scale ?? 128, scaleY: l.scale ?? 128, tint: l.tint ?? null, textureColor, textureLayer, transparency: l.transparency ?? 0 };
        owners.push(`l${l.id}`);
        emitter.emit(m, pose, at, view, opaque, alpha, pick, owners.length - 1);
      }

      // Floating item models (stage embed scenes): pitched as their icon (xan2d), turning about the vertical.
      moteCount = 0;
      let objIndex = 0;
      for (const o of snap.objs ?? []) {
        const seed = o.item * 7 + objIndex++ * 131;
        const def = assets.obj(o.item);
        // An item drawn as an npc's model (a pet): that npc idling on its stand seq, moved and rolled like any item;
        // the item's own model when the npc's is not there.
        const npcDef = o.npc !== undefined ? assets.npc(o.npc) : undefined;
        const creature = npcDef ? models.lootNpc(o.npc!) : null;
        const m = creature ?? (def && models.obj(o.item));
        if (!m || (!creature && !def)) continue;
        const bx = scene ? scene.grid.baseX : snap.baseX, by = scene ? scene.grid.baseY : snap.baseY;
        // Loot motion (render/loot.ts): a thrown item, a circle, a bob; world tiles in, local units out.
        let wx = o.tile.x + 0.5, wy = o.tile.y + 0.5, up = o.height, sc = o.scale;
        if (o.since !== undefined) sc *= smooth((frame.cycle - o.since) / LOOT.pop);
        if (o.drop) {
          if (!dropAt(o.drop, wx, wy, o.height, LOOT.arc * (o.beam?.k ?? o.scale / 128), frame.cycle, lootPt)) continue;
          wx = lootPt[0]!;
          wy = lootPt[1]!;
          up = lootPt[2]!;
        }
        if (o.orbit) {
          orbitAt(o.orbit, frame.cycle, lootPt);
          wx = lootPt[0]!;
          wy = lootPt[1]!;
        }
        if (o.bob) up += bobAt(o.bob, frame.cycle);
        const [x, z] = carried(o, (wx - bx) * TILE_UNITS, (wy - by) * TILE_UNITS);
        // A circling item keeps its ring level: the ground under the circle's centre, not under itself.
        const [ox, oz] = o.orbit ? carried(o, (o.orbit.x - bx) * TILE_UNITS, (o.orbit.y - by) * TILE_UNITS) : [x, z];
        const gy = groundAt(ox, oz, o.tile.plane);
        if (sc < 1) continue;
        if (o.beam) {
          const w = smooth((frame.cycle - o.beam.from) / MOTE.swell) * (o.grow ?? 1);
          const n = w > 0.002 ? moteField(seed, o.beam.glints, frame.cycle, moteBuf) : 0;
          const k = o.beam.k, c = o.beam.rgb, wh = MOTE.white * 255;
          for (let i = 0; i < n && moteCount < MAX_MOTES; i++) {
            const f = i * MOTE_FLOATS;
            // An orbiting item's mote stays where it left the item (a short trail behind it), not dragged round.
            let mx = x, mz = z;
            if (o.orbit) {
              orbitAt(o.orbit, frame.cycle - moteBuf[f]!, lootPt);
              [mx, mz] = carried(o, (lootPt[0]! - bx) * TILE_UNITS, (lootPt[1]! - by) * TILE_UNITS);
            }
            const m = moteCount++ * 8;
            motes[m] = mx + moteBuf[f + 1]! * k;
            motes[m + 1] = gy - up - moteBuf[f + 2]! * k;
            motes[m + 2] = mz + moteBuf[f + 3]! * k;
            motes[m + 3] = moteBuf[f + 4]!;
            motes[m + 4] = moteBuf[f + 5]! * w * MOTE.gain;
            motes[m + 5] = (c[0] * (1 - MOTE.white) + wh) / 255;
            motes[m + 6] = (c[1] * (1 - MOTE.white) + wh) / 255;
            motes[m + 7] = (c[2] * (1 - MOTE.white) + wh) / 255;
          }
        }
        if (o.tumble) tumbleAt(o.tumble, frame.cycle, tumbleM);
        // The icon turns the model by xan2d the other way to Placement.pitch (icon.ts): with +xan2d the infernal
        // cape's lava side faced the floor and only its lining turned to the eye.
        const at: Placement = {
          x, y: gy - up, z, orientation: o.tumble ? 0 : (o.spin * frame.cycle) % 2048, pitch: o.flat || creature ? 0 : -def!.xan2d & 2047,
          tumble: o.tumble ? tumbleM : undefined,
          scaleXZ: creature ? (sc * npcDef!.widthScale) / 128 : sc, scaleY: creature ? (sc * npcDef!.heightScale) / 128 : sc,
          tint: o.beam ? beamTintOf(o.beam.rgb) : null, textureColor, textureLayer, unfogged: true,
          // An item's model is an open shell (its icon shows one side): turned over, its inside is drawn too.
          twoSided: !creature,
        };
        owners.push(o.npc !== undefined ? `o${o.item}/${o.npc}` : `o${o.item}`);
        const itemPose = posed(m, null, creature ? npcDef!.standSeq : -1, frame.cycle, false);
        itemAlpha.reset();
        emitter.emit(m, itemPose, { ...at, boundsOnly: true }, view, opaque, itemAlpha, pick, owners.length - 1);
        if (o.beam) {
          // The rarity rim (loot.ts RIM): a soft band in the colour round the item's silhouette, richer with more motes.
          const w = smooth((frame.cycle - o.beam.from) / MOTE.swell) * (o.grow ?? 1) * (1 + (o.beam.glints - MOTE.count) * RIM.perGlint);
          const [r, g, b] = o.beam.rgb;
          for (const s of RIM_SHELLS) {
            emitter.emitRim(m, itemPose, view, alpha, rimHsl(r, g, b, s.light), s.alpha * w, s.px, (RIM.fit * s.px) / RIM.outer.px);
          }
        }
        // After the rim: a translucent item (uncut onyx, alpha 64 on every face) writes no depth, so a rim drawn
        // after it covered it in the beam colour.
        alpha.append(itemAlpha);
      }

      // Scene screens face the camera: their width runs along its right on the ground.
      if (snap.screens?.length) {
        const rx = cos14(view.yaw), rz = sin14(view.yaw);
        for (const s of snap.screens) {
          const [x, z] = carried(s, (s.x - bx0) * TILE_UNITS, (s.y - by0) * TILE_UNITS);
          screenDraw.add(s, x, groundAt(x, z, s.plane), z, rx, rz);
        }
      }

      for (const ma of snap.mapAnims) {
        const bx = scene ? scene.grid.baseX : snap.baseX, by = scene ? scene.grid.baseY : snap.baseY;
        const [x, z] = carried(ma, (ma.tile.x - bx) * TILE_UNITS + 64, (ma.tile.y - by) * TILE_UNITS + 64);
        if (ma.endCycle !== undefined && frame.cycle >= ma.endCycle) continue;
        queueSpot(instances, ma.spotAnimId, ma.startCycle, frame.cycle, x, groundAt(x, z, ma.tile.plane) - ma.height, z, carry?.views.has(ma) ? turnBy : 0, 0, ma.endCycle !== undefined, ma.scale, ma.turns);
      }

      for (const pr of snap.projectiles) {
        const bx = scene ? scene.grid.baseX : snap.baseX, by = scene ? scene.grid.baseY : snap.baseY;
        const tileCentre = (t: Tile): [number, number, number] => {
          // A carried projectile's tile ends move with it; an actor end is that actor's (carried or not) point.
          const [x, z] = carried(pr, (t.x - bx) * TILE_UNITS + 64, (t.y - by) * TILE_UNITS + 64);
          return [x, groundAt(x, z, t.plane), z];
        };
        const s = (pr.source && (shotPoints.get(pr.source) ?? points.get(pr.source))) || tileCentre(pr.sourceTile);
        const t = (pr.target && points.get(pr.target)) || tileCentre(pr.targetTile);
        const pp = projectileAt({
          sx: s[0], sy: s[1], sz: s[2], tx: t[0], ty: t[1], tz: t[2],
          startHeight: pr.startHeight, endHeight: pr.endHeight, slope: pr.slope, progress: pr.progress,
          startCycle: pr.startCycle, endCycle: pr.endCycle,
        }, opts.smoothAnimations ? frame.cycle : Math.floor(frame.cycle));
        if (pp) queueSpot(instances, pr.spotAnimId, pr.startCycle, frame.cycle, pp.x, pp.y, pp.z, pp.yaw, pp.pitch, true, pr.scale);
      }

      for (const inst of instances) emitter.emit(inst.model, inst.pose, inst.at, view, opaque, alpha, null, inst.owner);
      const d = lobby && lobby.stage.stands[Math.min(lobby.stage.stands.length - 1, Math.max(0, renderer.stageFocus))];
      if (lobby && d) {
        stageSeconds = frame.now / 1000;
        backdropTarget(projectPoint(view, d.x, 0, d.z), projectPoint(view, d.x, -d.top, d.z), cssW, cssH, d.tint, backWant);
        if (backSnap) backNow.set(backWant);
        else easeToward(backNow, backWant, (frame.now - lastNow) / 1000, BACKDROP_EASE);
        // The clear ring round the front stand eases with the backdrop: a new front of another size never pops it.
        const fogWant = d.radius * 1.12;
        fogStart = backSnap ? fogWant : fogStart + (fogWant - fogStart) * (1 - Math.exp(-Math.max(0, frame.now - lastNow) / 1000 / BACKDROP_EASE));
        backSnap = false;
        fogX = d.x;
        fogZ = d.z;
        stageFogColor(backNow[4]!, backNow[5]!, backNow[6]!, fogColor);
      }
      crowdDraw.prepare(snap.crowd ? { crowd: snap.crowd, carry, view, cycle: frame.cycle, bx: bx0, by: by0, groundAt } : null);
      buildSpots();
      lastNow = frame.now;
      drawCycle = frame.cycle;
      draw();
      frameId++;
      return { frameId, anchors, cpuMs: performance.now() - t0 };
    },

    actorHull(key: ActorKey, visible = false) {
      if (visible) visibleHulls.add(key);
      else visibleHulls.delete(key);
      const h = hulls.get(key);
      if (h === undefined) hulls.set(key, null);
      return h ?? null;
    },

    pick(p: ScreenPoint): PickResult {
      const keys = pick.hit(p.x, p.y).map((i) => owners[i]!).filter(Boolean);
      const actors = keys.filter((k) => k[0] === 'n' || k[0] === 'p') as ActorKey[];
      return { actors, props: keys.filter((k) => k[0] === 'l' || k[0] === 'o'), tile: tileUnder(p), frameId };
    },

    project(p: LocalPoint) {
      return projectPoint(view, p.x, p.y, p.z);
    },

    projectAbove(tile: Tile, height: number): ScreenPoint | null {
      const bx = scene ? scene.grid.baseX : lastBase.x, by = scene ? scene.grid.baseY : lastBase.y;
      const x = (tile.x - bx) * TILE_UNITS + TILE_UNITS / 2, z = (tile.y - by) * TILE_UNITS + TILE_UNITS / 2;
      return projectPoint(view, x, groundAt(x, z, tile.plane) - height, z);
    },

    projectTile(tile: Tile): TileQuad | null {
      const bx = scene ? scene.grid.baseX : lastBase.x, by = scene ? scene.grid.baseY : lastBase.y;
      const x0 = (tile.x - bx) * TILE_UNITS, z0 = (tile.y - by) * TILE_UNITS;
      const c = [[x0, z0], [x0 + TILE_UNITS, z0], [x0 + TILE_UNITS, z0 + TILE_UNITS], [x0, z0 + TILE_UNITS]] as const;
      const out: ScreenPoint[] = [];
      for (const [x, z] of c) {
        const s = projectPoint(view, x, groundAt(Math.min(x, x0 + TILE_UNITS - 1), Math.min(z, z0 + TILE_UNITS - 1), tile.plane), z);
        if (!s) return null;
        out.push(s);
      }
      return [out[0]!, out[1]!, out[2]!, out[3]!];
    },

    itemIcon(objId: number, qty: number) {
      const base = assets.obj(objId);
      if (!base) return null;
      const def = stackDef(assets, base, qty);
      const key = `${objId}:${def.id}`;
      // The game draws icons on its current 3D palette: a brightness change redraws them.
      if (iconBrightness !== opts.brightness) {
        iconBrightness = opts.brightness;
        iconPalette = createPalette(iconBrightness);
        icons.clear();
      }
      const hit = icons.get(key);
      if (hit) return hit;
      const px = rasterIcon(assets, def, iconPalette);
      if (!px && def !== base) {
        // Stack models (countObj) are not in any manifest: load once, show the base icon meanwhile.
        if (!iconLoads.has(def.id)) {
          iconLoads.add(def.id);
          assets.require({ icons: [def.id] }).catch(() => iconLoads.delete(def.id));
        }
        return renderer.itemIcon(objId, 1);
      }
      if (!px || typeof document === 'undefined') return null;
      const c = document.createElement('canvas');
      c.width = ICON_W;
      c.height = ICON_H;
      c.getContext('2d')?.putImageData(new ImageData(iconRgba(px), ICON_W, ICON_H), 0, 0);
      icons.set(key, c);
      return c;
    },

    dispose() {
      gl.deleteBuffer(staticBuf);
      gl.deleteBuffer(dynBuf);
      staticVao.dispose();
      dynVao.dispose();
      gl.deleteTexture(paletteTex);
      textures.dispose();
      target.dispose();
      gl.deleteProgram(prog);
      gl.deleteBuffer(fxStaticBuf);
      gl.deleteBuffer(fxDynBuf);
      fxStaticVao.dispose();
      gl.deleteProgram(fxProg);
      screenDraw.dispose();
    },
  };

  function queueSpot(
    out: Instance[], id: number, start: number, cycle: number, x: number, y: number, z: number, yaw: number, pitch: number,
    loop = false, scale = 128, turns = 0,
  ): void {
    const def = assets.spotAnim(id);
    const m = def && models.spot(id);
    if (!def || !m) return;
    const seq = def.seq >= 0 ? assets.seq(def.seq) : undefined;
    if (seq && !loop && spotDone(seq, cycle - start)) return;
    if (cycle < start) return;
    const pose = posed(m, loop ? null : { seqId: def.seq, startCycle: start }, loop ? def.seq : -1, loop ? cycle - start : cycle, false);
    out.push({
      model: m,
      // posed() reuses one pose per model; copy so two instances of a spotanim do not share vertices.
      pose: { x: pose.x.slice(), y: pose.y.slice(), z: pose.z.slice(), alphas: pose.alphas },
      // Resize then the quarter turn, both after posing (docs/skeletal.md 6).
      at: {
        x, y, z, orientation: yaw, pitch, scaleXZ: (def.scaleXZ * scale) / 128, scaleY: (def.scaleY * scale) / 128, turns: ModelStore.spotTurns(def.rotation) + turns,
        tint: null, textureColor, textureLayer,
      },
      owner: -1,
    });
  }

  /** Zero the static vertices of these map locs (degenerate triangles draw nothing), as a rebuild without them. */
  function blankLocs(s: StaticScene, keys: readonly string[]): void {
    gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
    for (const k of keys) {
      const r = s.locRanges?.get(k);
      if (!r) continue;
      for (let i = 0; i < r.length; i += 4) {
        if (r[i + 1]! > 0) gl.bufferSubData(gl.ARRAY_BUFFER, r[i]! * VERTEX_BYTES, new Uint8Array(r[i + 1]! * VERTEX_BYTES));
        if (r[i + 3]! > 0) gl.bufferSubData(gl.ARRAY_BUFFER, (s.opaqueCount + r[i + 2]!) * VERTEX_BYTES, new Uint8Array(r[i + 3]! * VERTEX_BYTES));
      }
    }
  }

  function tileUnder(p: ScreenPoint): Tile | null {
    if (!scene) return null;
    return rayTile(scene.grid, [view.eyeX, view.eyeY, view.eyeZ], pixelRay(view, p.x, p.y), lastPlane, NEAR);
  }

  /** The cycle of the frame being drawn (animated textures). */
  let drawCycle = 0;
  function draw(): void {
    uploadPalette();
    target.bind(canvas.width, canvas.height, samples());
    gl.viewport(0, 0, canvas.width, canvas.height);
    const back = [0, 0, 0] as const;
    gl.clearColor(back[0], back[1], back[2], 1);
    gl.clearDepth(0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.GREATER);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const vp = viewProjection(view);
    if (lobby) drawBackdrop(vp, 1);
    gl.useProgram(prog);
    gl.uniformMatrix4fv(uViewProj, false, vp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, paletteTex);
    gl.uniform1i(uPalette, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(textures.target, textures.tex);
    gl.uniform1i(uTextures, 1);
    gl.uniform1f(uBrightness, opts.brightness);
    gl.uniform2fv(uTexAnim, textures.anim);
    // Whole cycles as the client steps them; & 127 keeps the float exact (the uv shift wraps whole repeats).
    gl.uniform1f(uTexCycle, Math.floor(drawCycle) & 127);
    if (lobby) {
      // The stage: everything past the front boss along the ring fades into the backdrop's dark (the fog's
      // distance is from its axis, not the eye: its neighbours are about as far from the eye as it is).
      gl.uniform3f(uEye, fogX, 0, fogZ);
      gl.uniform1f(uFogStart, fogStart);
      gl.uniform1f(uFogDepth, STAGE_FOG.depth);
      gl.uniform3f(uFogColor, fogColor[0], fogColor[1], fogColor[2]);
      gl.uniform4f(uSpotA, spot[0]!, spot[1]!, spot[2]!, spot[3]! * SPOTLIGHT.lift);
      gl.uniform4f(uSpotB, spot[4]!, spot[5]!, spot[6]!, spot[7]! * SPOTLIGHT.lift);
    } else {
      gl.uniform4f(uSpotA, 0, 0, 0, 0);
      gl.uniform4f(uSpotB, 0, 0, 0, 0);
      gl.uniform3f(uEye, view.eyeX, view.eyeY, view.eyeZ);
      const fogDepth = opts.fogDepth * TILE_UNITS;
      const dd = (opts.drawDistance > 0 ? opts.drawDistance : 64) * TILE_UNITS;
      gl.uniform1f(uFogStart, dd - fogDepth);
      gl.uniform1f(uFogDepth, fogDepth);
      gl.uniform3f(uFogColor, back[0], back[1], back[2]);
    }
    gl.uniform1i(uBanded, opts.banding === 'game' ? 1 : 0);
    gl.uniform1f(uContrast, opts.contrast);
    gl.uniform1f(uSaturation, opts.saturation);
    gl.uniform4f(uReflect, 0, 0, 0, 0);
    gl.uniform1f(uReflectFalloff, REFLECTION.falloff);
    gl.uniform1f(uClipY, lobby && !underFloor ? STAGE_CLIP_Y : 1e9);

    // Dynamic stream: opaque then alpha in emitted order.
    const dynOpaque = opaque.count;
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    // One bufferData with the bytes: a sized bufferData is zero-filled by WebGL before the sub-uploads land.
    opaque.append(alpha);
    gl.bufferData(gl.ARRAY_BUFFER, opaque.bytes(), gl.STREAM_DRAW);

    gl.disable(gl.BLEND);
    // Boss select: the opaque models mirrored under the ground (only what the frame streams: the bosses in view),
    // then the glass floor over them. Every eye ray meets the floor before anything under it and after anything
    // over it, so the depth test sorts mirror images, floor and the bosses themselves with no extra buffer.
    if (lobby && dynOpaque + alpha.count > 0) {
      const [tr, tg, tb] = REFLECTION.tint;
      gl.uniform4f(uReflect, tr, tg, tb, REFLECTION.gain);
      // What lies under the floor is never mirrored (its image would stand over the floor).
      if (underFloor) gl.uniform1f(uClipY, STAGE_CLIP_Y);
      // Mirroring reverses the winding.
      gl.frontFace(gl.CW);
      dynVao.bind();
      if (dynOpaque > 0) gl.drawArrays(gl.TRIANGLES, 0, dynOpaque);
      // The ring's faded neighbours are in the alpha stream: their mirror images fade with them.
      if (alpha.count > 0) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.depthMask(false);
        gl.drawArrays(gl.TRIANGLES, dynOpaque, alpha.count);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      gl.frontFace(gl.CCW);
      gl.uniform4f(uReflect, 0, 0, 0, 0);
      if (underFloor) gl.uniform1f(uClipY, 1e9);
    }
    if (lobby) drawStageFx(vp, 2);
    if (scene && scene.opaqueCount > 0) {
      staticVao.bind();
      gl.drawArrays(gl.TRIANGLES, 0, scene.opaqueCount);
    }
    if (dynOpaque > 0) {
      dynVao.bind();
      // A player's faces are in the game's painter order and overpaint each other whatever their depth (a cape
      // over a plate it intersects): drawn tested against the scene but without writing depth, then their depth
      // alone is written for what comes after.
      for (const run of paintRuns(painted, dynOpaque)) {
        if (!run.painted) {
          gl.drawArrays(gl.TRIANGLES, run.start, run.count);
          continue;
        }
        gl.depthMask(false);
        gl.drawArrays(gl.TRIANGLES, run.start, run.count);
        gl.depthMask(true);
        gl.colorMask(false, false, false, false);
        gl.drawArrays(gl.TRIANGLES, run.start, run.count);
        gl.colorMask(true, true, true, true);
      }
    }
    // The scene's crowd: instanced runs, depth tested and written like the opaque models.
    crowdDraw.draw((s) => gl.uniform1f(uInstScale, s));
    // Scene screens: opaque pictures behind whatever stands nearer the eye.
    screenDraw.draw(vp);
    gl.useProgram(prog);
    // The ground fog before the alpha pass: a boss's translucent faces (a ground shadow, the Great Olm's layered
    // back) cover it as they cover anything behind.
    if (lobby) drawStageFx(vp, 3);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.depthMask(false);
    if (scene && scene.alphaCount > 0) {
      staticVao.bind();
      gl.drawArrays(gl.TRIANGLES, scene.opaqueCount, scene.alphaCount);
    }
    if (alpha.count > 0) {
      dynVao.bind();
      gl.drawArrays(gl.TRIANGLES, dynOpaque, alpha.count);
    }
    // The spotlight's shaft and glints, under the fade's veil like the rest of the stage.
    if (lobby) drawSpotFx(vp);
    const fade = Math.min(1, Math.max(0, renderer.stageFade));
    if (lobby && fade < 1) drawBackdrop(vp, 1 - fade);
    gl.depthMask(true);
    vaos.unbind();
    target.present(canvas.width, canvas.height);
  }

  /**
   * The frame's spotlight from stageSpots: the lit stands' uniforms, then their shafts and (stageSparkles) glints
   * into the dyn fx buffer. Nothing outside the boss select stage.
   */
  function buildSpots(): void {
    spot.fill(0);
    shaftVerts = glintVerts = 0;
    if (!lobby) return;
    const stands = lobby.stage.stands, sp = renderer.stageSpots;
    fxDyn.reset();
    // The camera's right on the ground: the shafts face the eye.
    const rx = cos14(view.yaw), rz = sin14(view.yaw);
    // Shafts first, then glints: two ranges, two modes.
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < 2; k++) {
        const s = stands[sp[k * 2]!], w = sp[k * 2 + 1]!;
        if (!s || !(w > 0.001)) continue;
        spotColor(s.tint, spotRgb);
        if (pass === 0) {
          const o = k * 4;
          spot[o] = s.x;
          spot[o + 1] = s.z;
          spot[o + 2] = s.radius;
          spot[o + 3] = w;
          emitShaft(fxDyn, s, w, rx, rz, spotRgb);
        } else if (renderer.stageSparkles) {
          emitSparkles(fxDyn, s, glints, sparkleField(stageSeconds, s.radius, s.top, glints), w, spotRgb);
        }
      }
      if (pass === 0) shaftVerts = fxDyn.count;
    }
    // Loot rarity motes: soft specks like the glints (mode 5), in each item's colour.
    for (let i = 0; i < moteCount; i++) {
      const m = i * 8;
      for (const [cx, cy] of MOTE_CORNERS) fxDyn.push(motes[m]!, motes[m + 1]!, motes[m + 2]!, cx, cy, motes[m + 3]!, motes[m + 5]!, motes[m + 6]!, motes[m + 7]!, motes[m + 4]!);
    }
    glintVerts = fxDyn.count - shaftVerts;
    if (fxDyn.count > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, fxDynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, fxDyn.floats(), gl.STREAM_DRAW);
    }
  }

  /**
   * The shafts (mode 4) and glints (mode 5) added onto the frame, depth tested (the boss hides what is behind it),
   * no depth writes. Leaves blending off.
   */
  function drawSpotFx(vp: Float32Array): void {
    if (shaftVerts + glintVerts === 0) return;
    useFx(vp, 4);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    fxDynVao.bind();
    if (shaftVerts > 0) gl.drawArrays(gl.TRIANGLES, 0, shaftVerts);
    if (glintVerts > 0) {
      gl.uniform1i(fxMode, 5);
      gl.uniform2f(fxPx, 2 / Math.max(1, view.width), 2 / Math.max(1, view.height));
      gl.drawArrays(gl.TRIANGLES, shaftVerts, glintVerts);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }

  /** The fx program with the frame's matrix, time, eye and front stand; culling off, no depth writes. */
  function useFx(vp: Float32Array, mode: number): void {
    gl.useProgram(fxProg);
    gl.uniformMatrix4fv(fxViewProj, false, vp);
    gl.uniform1i(fxMode, mode);
    gl.uniform1f(fxTime, stageSeconds);
    gl.uniform3f(fxFocus, fogX, fogZ, fogStart);
    gl.uniform3f(fxEyePos, view.eyeX, view.eyeY, view.eyeZ);
    gl.uniform3f(fxTint, backNow[4]!, backNow[5]!, backNow[6]!);
    gl.uniform4f(fxSpotA, spot[0]!, spot[1]!, spot[2]!, spot[3]!);
    gl.uniform4f(fxSpotB, spot[4]!, spot[5]!, spot[6]!, spot[7]!);
    gl.uniform4f(fxSpotLook, SPOTLIGHT.floorGain, SPOTLIGHT.floorReflect, SPOTLIGHT.floorRadius, SPOTLIGHT.shaftTop);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
  }

  /**
   * The backdrop over the whole viewport, no depth test: first opaque (alpha 1, blending off), later as the fade's
   * veil (alpha < 1, blended over the boss and its effects). Leaves blending as it found it for the veil.
   */
  function drawBackdrop(vp: Float32Array, alpha: number): void {
    const r = lobby!.ranges;
    useFx(vp, 1);
    gl.uniform4f(fxBack, backNow[0]!, backNow[1]!, backNow[2]!, backNow[3]!);
    gl.uniform1f(fxVeil, alpha);
    fxStaticVao.bind();
    gl.disable(gl.DEPTH_TEST);
    if (alpha < 1) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    } else gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, r.backdrop[0], r.backdrop[1]);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
  }

  /**
   * The glass floor (mode 2) or the ground fog sheets (mode 3), alpha blended over what is drawn, depth tested,
   * no depth writes. Leaves the scene program bound, blending off.
   */
  function drawStageFx(vp: Float32Array, mode: 2 | 3): void {
    const r = mode === 2 ? lobby!.ranges.floor : lobby!.ranges.fog;
    useFx(vp, mode);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    fxStaticVao.bind();
    gl.drawArrays(gl.TRIANGLES, r[0], r[1]);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.useProgram(prog);
  }

  return renderer;
};

export const createRenderer = createSimRenderer;
// The contract factory still holds.
const _contract: CreateRenderer = createSimRenderer;
void _contract;
