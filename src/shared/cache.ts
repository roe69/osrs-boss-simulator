// Cache layer contracts (docs/cache.md). Implemented in src/cache, consumed by render, ui, content and app.

import type { HealthbarDef, HitsplatDef, KitDef, LocDef, NpcDef, ObjDef, OverlayDef, SeqDef, SpotAnimDef, TextureDef, UnderlayDef } from './defs';
import type { MapSquare, PlaceRect } from './map';
import type { FrameData, Framemap, ModelData, SkeletalAnim } from './model';
import type { BitmapFont, Sprite } from './sprite';

/** Archive (index) ids used by the sim (RuneLite IndexType). */
export const Archive = {
  Frames: 0,
  Framemaps: 1,
  Configs: 2,
  Sounds: 4,
  Maps: 5,
  MusicTracks: 6,
  Models: 7,
  Sprites: 8,
  Textures: 9,
  Fonts: 13,
  MusicSamples: 14,
  MusicPatches: 15,
  Skeletal: 22,
  GameVals: 24,
  Meta: 255,
} as const;
export type Archive = (typeof Archive)[keyof typeof Archive];

/** Config group ids inside archive 2 (RuneLite ConfigType). */
export const ConfigGroup = {
  Underlay: 1,
  Identkit: 3,
  Overlay: 4,
  Loc: 6,
  Npc: 9,
  Obj: 10,
  Param: 11,
  Seq: 12,
  SpotAnim: 13,
  Hitsplat: 32,
  Healthbar: 33,
} as const;
export type ConfigGroup = (typeof ConfigGroup)[keyof typeof ConfigGroup];

/** Where the cache comes from. */
export interface CacheConfig {
  /** OpenRS2 cache id (default DEFAULT_CACHE_ID). */
  readonly cacheId: number;
  /** Base URL without the id (default DEFAULT_OPENRS2_BASE). */
  readonly baseUrl: string;
  /** Parallel fetches. */
  readonly concurrency: number;
  /** false = never touch IndexedDB (tests, private windows). */
  readonly useIndexedDb: boolean;
}

/** Raw transport: one JS5 container per group, simple GET only, 404 = null. */
export interface CacheSource {
  fetchGroup(archive: number, group: number): Promise<Uint8Array | null>;
}

/** Persistent raw-group store (IndexedDB); every call fails soft. */
export interface GroupStore {
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, data: Uint8Array): Promise<void>;
}

/** One group's entry in a reference table. */
export interface GroupInfo {
  readonly id: number;
  readonly crc: number;
  readonly version: number;
  readonly nameHash: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  /** File ids in table order. */
  readonly fileIds: Int32Array;
}

/** Decoded reference table of one archive. */
export interface ReferenceTable {
  readonly archive: number;
  readonly revision: number;
  readonly groups: ReadonlyMap<number, GroupInfo>;
}

/** Verified, decompressed, unpacked groups of one cache. */
export interface ArchiveReader {
  readonly cacheId: number;
  /** Master index + reference tables; must resolve before the other calls. */
  init(): Promise<void>;
  table(archive: number): ReferenceTable | null;
  /** Decompressed group bytes, CRC-checked; null when absent. */
  group(archive: number, group: number): Promise<Uint8Array | null>;
  /** Files of a group by file id (single-file groups give one entry). */
  files(archive: number, group: number): Promise<ReadonlyMap<number, Uint8Array> | null>;
  file(archive: number, group: number, file: number): Promise<Uint8Array | null>;
  /** Group id by name (named archives only, lowercased String.hashCode). */
  groupByName(archive: number, name: string): number | null;
}

/** What an encounter or screen needs; require() resolves every dependency transitively. */
export interface AssetManifest {
  readonly npcs?: readonly number[];
  readonly seqs?: readonly number[];
  readonly spotAnims?: readonly number[];
  readonly objs?: readonly number[];
  /** Objs drawn only as icons: the def and its inventory model, no worn models. Set (even empty) = the obj config group loads. */
  readonly icons?: readonly number[];
  readonly kits?: readonly number[];
  readonly models?: readonly number[];
  readonly regions?: readonly number[];
  /** Regions whose floor alone is needed (stage scene ground): the map square, floor configs and overlay textures, no loc models. */
  readonly floors?: readonly number[];
  /**
   * Real places (stage scene ground with its map locs): each rect's map squares load as `floors`, plus the def, models
   * and retextures of every loc whose tile is inside it on its planes (default the plane of `from`).
   */
  readonly places?: readonly PlaceRect[];
  /**
   * Map squares built in code (the boss select floor): mapSquare() serves them like decoded regions, and their floor and loc
   * configs, models and textures load as a region's do.
   */
  readonly squares?: readonly MapSquare[];
  readonly sprites?: readonly number[];
  readonly fonts?: readonly number[];
  /** Synth sound ids (archive 4); raw bytes for soundBytes(). */
  readonly sounds?: readonly number[];
  /** Loc ids added at runtime: the loc config group plus each def's models, anim seq and retextures. */
  readonly locs?: readonly number[];
  /** The whole hitsplat config group 32 (small). */
  readonly hitsplats?: boolean;
  /** The whole health bar config group 33 (small). */
  readonly healthbars?: boolean;
  /** All textures referenced by loaded models and overlays (default true). */
  readonly textures?: boolean;
}

/** Progress of a require() call. */
export interface LoadProgress {
  readonly done: number;
  readonly total: number;
  readonly bytes: number;
}

/**
 * Decoded game data. require() is async and loads groups; every getter is sync and returns only what a
 * finished require() covered (undefined otherwise), so per-frame code never awaits.
 */
export interface Assets {
  readonly cacheId: number;
  require(manifest: AssetManifest, onProgress?: (p: LoadProgress) => void): Promise<void>;
  npc(id: number): NpcDef | undefined;
  seq(id: number): SeqDef | undefined;
  spotAnim(id: number): SpotAnimDef | undefined;
  obj(id: number): ObjDef | undefined;
  loc(id: number): LocDef | undefined;
  kit(id: number): KitDef | undefined;
  underlay(id: number): UnderlayDef | undefined;
  overlay(id: number): OverlayDef | undefined;
  hitsplat(id: number): HitsplatDef | undefined;
  healthbar(id: number): HealthbarDef | undefined;
  model(id: number): ModelData | undefined;
  /** frameId = (group << 16) | file. */
  frame(frameId: number): FrameData | undefined;
  framemap(id: number): Framemap | undefined;
  /** Skeletal anim by seq animMayaId: header and curves (docs/skeletal.md 4). */
  skeletalHeader(id: number): SkeletalAnim | undefined;
  texture(id: number): TextureDef | undefined;
  /** All texture defs, by id. */
  textures(): readonly TextureDef[];
  sprite(id: number): Sprite | undefined;
  font(id: number): BitmapFont | undefined;
  mapSquare(regionId: number): MapSquare | undefined;
  /** Raw synth sound bytes (decoding/synthesis blocked, docs/cache.md 11). */
  soundBytes(id: number): Uint8Array | undefined;
}

/** Factory src/cache exports as createAssets. */
export type CreateAssets = (config: CacheConfig) => Assets;
