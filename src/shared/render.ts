// Renderer contract (docs/render.md). Implemented in src/render on raw WebGL2; never mutates game state.

import type { Assets } from './cache';
import type { FpsCap } from './clock';
import type { WorldSnapshot } from './scene';
import type { ActorKey, Cycle, LocalPoint, ScreenPoint, Tile } from './types';

/** Static scene to build once per arena (terrain + locs of the listed regions). */
export interface SceneSpec {
  /** Regions to draw; all must be covered by a finished Assets.require(). */
  readonly regions: readonly number[];
  /** Planes to draw (arenas use [0]). */
  readonly planes: readonly number[];
  /** World tile of local (0,0) for this scene. */
  readonly baseX: number;
  readonly baseY: number;
  /** Optional finished tile colours dumped from a real client (docs/render.md 8); null = our own builder. */
  readonly terrainPaint: unknown | null;
}

/** Graphics options the renderer honours (mirrors Settings.graphics). */
export interface RenderOptions {
  readonly renderScale: number;
  readonly fpsCap: FpsCap;
  /** MSAA on the offscreen target, switchable at runtime; 'auto' = off on software renderers. */
  readonly antiAliasing: 'auto' | 'on' | 'off';
  /** Palette lookup of interpolated HSL (vanilla) vs smooth RGB. */
  readonly banding: 'game' | 'smooth';
  /** Lerp between frames (RuneLite Animation Smoothing); false = snap per cycle. */
  readonly smoothAnimations: boolean;
  /** Float vertices; false = integer vanilla snapping. */
  readonly removeVertexSnapping: boolean;
  readonly brightness: number;
  readonly contrast: number;
  readonly saturation: number;
  /** Tiles; 0 = draw everything. */
  readonly drawDistance: number;
  /** 0 = no fog. */
  readonly fogDepth: number;
}

/**
 * Orbit camera about a focus point. Yaw/pitch JAU14. The ui input layer drives it (held camera.* keybinds per
 * frame, drag, wheel, compass); src/render's CameraControls is for dev harnesses only.
 */
export interface Camera {
  readonly yaw: number;
  readonly pitch: number;
  readonly zoom: number;
  /** Rotate by a JAU14 delta; the caller applies speed and invert settings. */
  rotate(dYaw: number, dPitch: number): void;
  /** Scroll zoom, clamped to the limits. */
  zoomBy(delta: number): void;
  /** Compass click. */
  faceNorth(): void;
  /** Point followed (the local player, per frame). */
  setFocus(p: LocalPoint): void;
  setLimits(limits: CameraLimits): void;
}

/** RuneLite Camera plugin limits: pitch relaxer, inner zoom limit 1400, outer limit adjust -400..400. */
export interface CameraLimits {
  readonly expandPitch: boolean;
  readonly innerLimit: boolean;
  readonly outerLimit: number;
}

/**
 * Camera delta for a middle-mouse drag of (dx, dy) CSS px at `perPx` JAU14 per px, before invert settings.
 * As the live client: dragging right turns like the Left arrow (yaw falls), dragging down like the Up arrow
 * (pitch rises).
 */
export function dragRotation(dx: number, dy: number, perPx: number): [dYaw: number, dPitch: number] {
  return [-dx * perPx, dy * perPx];
}

/** Screen anchors of one actor on the presented frame (for hitsplats, health bars, overheads, text). */
export interface ActorAnchor {
  readonly key: ActorKey;
  /** Top of the model (overhead icon goes above). */
  readonly head: ScreenPoint;
  /** Mid height (hitsplats). */
  readonly centre: ScreenPoint;
  /** Ground under the actor's centre. */
  readonly ground: ScreenPoint;
  readonly visible: boolean;
}

/** Projected outline of a tile (4 corners sw, se, ne, nw), null corners clipped. */
export type TileQuad = readonly [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];

/** Result of drawing one frame. */
export interface FrameResult {
  /** Increments per presented frame; packets record it. */
  readonly frameId: number;
  readonly anchors: ReadonlyMap<ActorKey, ActorAnchor>;
  /** Draw time on the CPU side, ms. */
  readonly cpuMs: number;
}

/** What is under a pixel on the last presented frame. */
export interface PickResult {
  /** Actors under the pixel, front to back (the client's box + face test on the frame on screen, render/pick.ts). */
  readonly actors: readonly ActorKey[];
  /**
   * Runtime locs ('l<loc id>') and floating items ('o<obj id>', 'o<obj id>/<npc id>' for one drawn as an npc) under
   * the pixel, front to back; items are picked by their box alone.
   */
  readonly props?: readonly string[];
  /** Tile under the pixel, null = off the scene. */
  readonly tile: Tile | null;
  readonly frameId: number;
}

/** One frame's input: the latest snapshot and the render clock. */
export interface FrameInput {
  readonly snapshot: WorldSnapshot;
  readonly now: number;
  /** Fractional absolute cycle (TickClock.cycle(now)). */
  readonly cycle: Cycle;
  /** 0..1 through the current tick. */
  readonly alpha: number;
  /** Camera focus in world tiles (fractional), the replay's free camera; absent = follow the local player. */
  readonly focus?: { readonly x: number; readonly y: number };
  /** Stage embed fixed scene: its views drawn turned and moved with the camera (docs/embed.md); absent = none. */
  readonly carry?: StageCarry;
}

/**
 * A rigid move of some snapshot views, applied per frame at draw time: a point at `from` (world tiles) is drawn at
 * `to`, everything turned about it by `turn`.
 */
export interface StageCarry {
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  /** Radians in the ring's angle sense (orientation JAU11 = angle * 1024 / pi), so JAU11 grows by turn * 1024 / pi. */
  readonly turn: number;
  /** The view objects it moves (actors, locs, objs, map anims; a projectile's tile ends). */
  readonly views: ReadonlySet<object>;
}

/** Where a world point (tiles, fractional) is drawn under a carry. */
export function carryPoint(c: Pick<StageCarry, 'from' | 'to' | 'turn'>, x: number, y: number): [number, number] {
  const s = Math.sin(c.turn), k = Math.cos(c.turn), dx = x - c.from.x, dy = y - c.from.y;
  return [c.to.x + dx * k + dy * s, c.to.y - dx * s + dy * k];
}

/** A carry's turn as JAU11 (whole units). */
export function carryTurn(c: Pick<StageCarry, 'turn'>): number {
  return Math.round((c.turn * 1024) / Math.PI);
}

/** The renderer. */
export interface Renderer {
  readonly camera: Camera;
  /** Software rendering detected (SwiftShader / no HW accel), with the renderer string. */
  readonly software: { readonly detected: boolean; readonly renderer: string };
  /** Graphics API in use: WebGL1 is the fallback when the browser gives no WebGL2 (render.md 12.6). */
  readonly context: 'WebGL2' | 'WebGL1';
  setOptions(opts: RenderOptions): void;
  /** Build and upload the static scene (replaces the previous one). */
  setScene(scene: SceneSpec): void;
  /** Canvas CSS size changed. */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void;
  /** Draw one frame. */
  render(frame: FrameInput): FrameResult;
  /** Hit-test against the last presented frame. */
  pick(p: ScreenPoint): PickResult;
  /** Project a local point on the last presented frame; null when behind the camera. */
  project(p: LocalPoint): ScreenPoint | null;
  /** Projected tile outline at its ground height, null when off screen. */
  projectTile(tile: Tile): TileQuad | null;
  /** Item icon drawn from its inventory model (ItemSpriteFactory lighting), 36x32; null until loaded. */
  itemIcon(objId: number, qty: number): ImageBitmap | HTMLCanvasElement | null;
  dispose(): void;
}

/** Factory src/render exports as createRenderer. */
export type CreateRenderer = (canvas: HTMLCanvasElement, assets: Assets, opts: RenderOptions) => Renderer;
