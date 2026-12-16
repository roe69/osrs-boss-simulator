// Assets: require() loads a manifest and everything it depends on; getters are sync over what is loaded.

import type {
  AssetManifest,
  Assets,
  BitmapFont,
  CacheConfig,
  FrameData,
  Framemap,
  GroupStore,
  HealthbarDef,
  HitsplatDef,
  KitDef,
  LoadProgress,
  LocDef,
  MapSquare,
  ModelData,
  NpcDef,
  ObjDef,
  OverlayDef,
  Recolor,
  SeqDef,
  SkeletalAnim,
  SpotAnimDef,
  Sprite,
  TextureDef,
  UnderlayDef,
} from '../shared';
import { Archive, ConfigGroup, inPlace, regionsUnder, shownLoc } from '../shared';
import { decodeFrame, decodeFramemap, decodeSkeletalAnim, frameFramemapId } from './anim';
import { CacheArchiveReader } from './archive';
import { decodeLoc } from './config/loc';
import { decodeNpc } from './config/npc';
import { decodeObj } from './config/obj';
import { decodeSeq } from './config/seq';
import { decodeHealthbar, decodeHitsplat, decodeKit, decodeOverlay, decodeSpotAnim, decodeUnderlay } from './config/small';
import { loadItemIndex, type ItemIndex } from './items';
import { decodeLocs, decodeTerrain } from './map';
import { decodeModel } from './model';
import { OpenRs2Source, type FetchStats } from './net';
import { createStore } from './store';
import { decodeSprite, decodeTexture } from './sprite';

type Files = ReadonlyMap<number, Uint8Array>;

/** Lazily decoded view over one config group's files. */
class ConfigTable<T> {
  private readonly decoded = new Map<number, T>();
  constructor(
    private readonly files: Files,
    private readonly decode: (id: number, data: Uint8Array) => T,
  ) {}
  get(id: number): T | undefined {
    let v = this.decoded.get(id);
    if (v === undefined) {
      const data = this.files.get(id);
      if (!data) return undefined;
      v = this.decode(id, data);
      this.decoded.set(id, v);
    }
    return v;
  }
  ids(): IterableIterator<number> {
    return this.files.keys();
  }
}

const DECODERS = {
  [ConfigGroup.Underlay]: decodeUnderlay,
  [ConfigGroup.Identkit]: decodeKit,
  [ConfigGroup.Overlay]: decodeOverlay,
  [ConfigGroup.Loc]: decodeLoc,
  [ConfigGroup.Npc]: decodeNpc,
  [ConfigGroup.Obj]: decodeObj,
  [ConfigGroup.Seq]: decodeSeq,
  [ConfigGroup.SpotAnim]: decodeSpotAnim,
  [ConfigGroup.Hitsplat]: decodeHitsplat,
  [ConfigGroup.Healthbar]: decodeHealthbar,
} as const;
type Decoders = typeof DECODERS;
type DefOf<G extends keyof Decoders> = ReturnType<Decoders[G]>;

const valid = (id: number): boolean => id >= 0 && id !== 0xffff;
/** Loc shape of ground decoration (floor planes, cracks, flowers): the part of a map's locs a floor load brings. */
const GROUND_DECOR_SHAPE = 22;

function addRetextures(out: Set<number>, r: Recolor | null): void {
  if (r) for (const t of r.replace) if (valid(t)) out.add(t);
}

export class CacheAssetsImpl implements Assets {
  readonly cacheId: number;
  private readonly source: OpenRs2Source;
  private readonly reader: CacheArchiveReader;
  private readonly configs = new Map<number, Promise<ConfigTable<unknown>>>();
  private readonly loadedConfigs = new Map<number, ConfigTable<unknown>>();
  private readonly models = new Map<number, ModelData>();
  private readonly frames = new Map<number, FrameData>();
  private readonly framemaps = new Map<number, Framemap>();
  private readonly skeletal = new Map<number, SkeletalAnim>();
  private readonly sprites = new Map<number, Sprite>();
  private readonly fonts = new Map<number, BitmapFont>();
  private readonly squares = new Map<number, MapSquare>();
  private readonly sounds = new Map<number, Uint8Array>();
  private textureDefs: TextureDef[] = [];
  private readonly textureById = new Map<number, TextureDef>();
  private readonly once = new Map<string, Promise<unknown>>();

  constructor(config: CacheConfig, fetchFn?: (url: string) => Promise<Response>) {
    this.cacheId = config.cacheId;
    this.source = new OpenRs2Source(config.baseUrl, config.cacheId, config.concurrency, fetchFn);
    this.store = createStore(config.useIndexedDb);
    this.reader = new CacheArchiveReader(config.cacheId, this.source, this.store);
  }

  private readonly store: GroupStore;
  private items: Promise<ItemIndex> | null = null;

  /** The item database (docs/items.md), built once from the obj / param / enum groups and kept in the store. */
  itemIndex(): Promise<ItemIndex> {
    if (!this.items) {
      this.items = loadItemIndex(this.reader, this.store);
      this.items.catch(() => (this.items = null));
    }
    return this.items;
  }

  /** Requests and bytes fetched from the network so far (store hits excluded); tests and dev tools. */
  get stats(): Readonly<FetchStats> {
    return this.source.stats;
  }

  get archives(): CacheArchiveReader {
    return this.reader;
  }

  // --- loading -------------------------------------------------------------------------------------------

  /** Run a load once per key (concurrent require() calls share it). */
  private load<T>(key: string, fn: () => Promise<T>): Promise<T> {
    let p = this.once.get(key) as Promise<T> | undefined;
    if (!p) {
      p = fn();
      this.once.set(key, p);
      p.catch(() => this.once.delete(key));
    }
    return p;
  }

  private config<G extends keyof Decoders>(group: G): Promise<ConfigTable<DefOf<G>>> {
    let p = this.configs.get(group);
    if (!p) {
      p = (async () => {
        const files = (await this.reader.files(Archive.Configs, group)) ?? new Map<number, Uint8Array>();
        const table = new ConfigTable<unknown>(files, DECODERS[group] as (id: number, d: Uint8Array) => unknown);
        this.loadedConfigs.set(group, table);
        return table;
      })();
      this.configs.set(group, p);
      p.catch(() => this.configs.delete(group));
    }
    return p as Promise<ConfigTable<DefOf<G>>>;
  }

  private def<G extends keyof Decoders>(group: G, id: number): DefOf<G> | undefined {
    return (this.loadedConfigs.get(group) as ConfigTable<DefOf<G>> | undefined)?.get(id);
  }

  private loadModel(id: number): Promise<void> {
    return this.load(`m${id}`, async () => {
      const data = await this.reader.group(Archive.Models, id);
      if (data) this.models.set(id, decodeModel(id, data));
    });
  }

  private loadFramemap(id: number): Promise<Framemap | undefined> {
    return this.load(`fm${id}`, async () => {
      const data = await this.reader.file(Archive.Framemaps, id, 0);
      if (!data) return undefined;
      const map = decodeFramemap(id, data);
      this.framemaps.set(id, map);
      return map;
    });
  }

  private loadFrameGroup(group: number): Promise<void> {
    return this.load(`f${group}`, async () => {
      const files = await this.reader.files(Archive.Frames, group);
      if (!files) return;
      await Promise.all(
        [...files].map(async ([file, data]) => {
          const map = await this.loadFramemap(frameFramemapId(data));
          if (!map) throw new Error(`frame ${group}/${file}: framemap ${frameFramemapId(data)} missing`);
          const frameId = (group << 16) | file;
          this.frames.set(frameId, decodeFrame(frameId, data, map));
        }),
      );
    });
  }

  private loadSkeletal(id: number): Promise<void> {
    return this.load(`sk${id}`, async () => {
      const data = await this.reader.file(Archive.Skeletal, id >> 16, id & 0xffff);
      if (!data) return;
      const header = decodeSkeletalAnim(id, data);
      this.skeletal.set(id, header);
      await this.loadFramemap(header.skeletonId);
    });
  }

  private loadSprite(id: number): Promise<void> {
    return this.load(`s${id}`, async () => {
      const data = await this.reader.group(Archive.Sprites, id);
      if (data) this.sprites.set(id, decodeSprite(id, data));
    });
  }

  private loadFont(id: number): Promise<void> {
    return this.load(`font${id}`, async () => {
      const data = await this.reader.group(Archive.Fonts, id);
      const info = this.reader.table(Archive.Fonts)?.groups.get(id);
      if (!data || !info || data.length !== 257) return;
      // Glyphs are the sprite group with the same name (archive 8 is named).
      let spriteId = -1;
      for (const g of this.reader.table(Archive.Sprites)?.groups.values() ?? [])
        if (g.nameHash === info.nameHash) spriteId = g.id;
      if (spriteId < 0) return;
      await this.loadSprite(spriteId);
      const glyphs = this.sprites.get(spriteId);
      if (glyphs) this.fonts.set(id, { id, glyphs, advances: data.slice(0, 256), ascent: data[256]! });
    });
  }

  private loadTextureDefs(): Promise<void> {
    return this.load('textures', async () => {
      const files = await this.reader.files(Archive.Textures, 0);
      if (!files) return;
      for (const [id, data] of files) {
        const t = decodeTexture(id, data);
        this.textureById.set(id, t);
      }
      this.textureDefs = [...this.textureById.values()].sort((a, b) => a.id - b.id);
    });
  }

  private loadRegion(regionId: number): Promise<void> {
    return this.load(`r${regionId}`, async () => {
      const files = await this.reader.files(Archive.Maps, regionId);
      const terrain = files?.get(0);
      if (!files || !terrain) return;
      const locData = files.get(1);
      this.squares.set(regionId, { ...decodeTerrain(regionId, terrain), locs: locData ? decodeLocs(regionId, locData) : [] });
    });
  }

  private loadSound(id: number): Promise<void> {
    return this.load(`snd${id}`, async () => {
      // File 0 is a synth; a group with only file 1 is the client's Vorbis format, which the synth cannot read
      // (decoded as a synth it is ~2 minutes of noise and up to ~0.9 s of work on its first play): left silent.
      const info = this.reader.table(Archive.Sounds)?.groups.get(id);
      if (info && !info.fileIds.includes(0)) return;
      const data = await this.reader.file(Archive.Sounds, id, 0);
      if (data) this.sounds.set(id, data);
    });
  }

  async require(manifest: AssetManifest, onProgress?: (p: LoadProgress) => void): Promise<void> {
    let done = 0;
    let total = 0;
    const startBytes = this.source.stats.bytes;
    const report = (): void => onProgress?.({ done, total, bytes: this.source.stats.bytes - startBytes });
    const track = <T>(p: Promise<T>): Promise<T> => {
      total++;
      report();
      return p.finally(() => {
        done++;
        report();
      });
    };
    const all = <T>(items: Iterable<T>, fn: (item: T) => Promise<unknown>): Promise<unknown[]> =>
      Promise.all([...items].map((i) => track(fn(i))));

    await track(this.reader.init());

    // 1. Defs named by the manifest, and the map squares.
    const groups = new Set<keyof Decoders>();
    for (const sq of manifest.squares ?? []) this.squares.set(sq.regionId, sq);
    const regionIds = [...(manifest.regions ?? []), ...(manifest.squares ?? []).map((sq) => sq.regionId)];
    if (manifest.npcs?.length) groups.add(ConfigGroup.Npc);
    if (manifest.seqs?.length || manifest.npcs?.length || manifest.spotAnims?.length || regionIds.length)
      groups.add(ConfigGroup.Seq);
    if (manifest.spotAnims?.length) groups.add(ConfigGroup.SpotAnim);
    // Players (kits) also need it for the hand items of their seqs (below).
    if (manifest.objs?.length || manifest.icons || manifest.kits?.length) groups.add(ConfigGroup.Obj);
    if (manifest.kits?.length) groups.add(ConfigGroup.Identkit);
    if (regionIds.length) [ConfigGroup.Underlay, ConfigGroup.Overlay, ConfigGroup.Loc].forEach((g) => groups.add(g));
    const places = manifest.places ?? [];
    const floorIds = [...new Set([...(manifest.floors ?? []), ...places.flatMap((p) => regionsUnder(p.from, p.w, p.h))])];
    if (floorIds.length) groups.add(ConfigGroup.Underlay).add(ConfigGroup.Overlay).add(ConfigGroup.Loc);
    if (manifest.locs?.length) groups.add(ConfigGroup.Loc).add(ConfigGroup.Seq);
    if (manifest.hitsplats) groups.add(ConfigGroup.Hitsplat);
    if (manifest.healthbars) groups.add(ConfigGroup.Healthbar);
    await Promise.all([all(groups, (g) => this.config(g)), all([...(manifest.regions ?? []), ...floorIds], (r) => this.loadRegion(r))]);

    // 2. Walk defs to models, seqs and textures.
    const models = new Set<number>(manifest.models ?? []);
    const seqs = new Set<number>(manifest.seqs ?? []);
    const textures = new Set<number>();
    const addAll = (into: Set<number>, ids: readonly number[]): void => ids.forEach((i) => valid(i) && into.add(i));
    for (const id of manifest.npcs ?? []) {
      const n = this.npc(id);
      if (!n) continue;
      addAll(models, n.models);
      addAll(seqs, [n.standSeq, n.walkSeq, n.walkBackSeq, n.walkLeftSeq, n.walkRightSeq, n.runSeq]);
      addAll(seqs, [n.idleRotateLeftSeq, n.idleRotateRightSeq]);
      addRetextures(textures, n.retexture);
    }
    for (const id of manifest.spotAnims ?? []) {
      const s = this.spotAnim(id);
      if (!s) continue;
      addAll(models, [s.model]);
      addAll(seqs, [s.seq]);
      addRetextures(textures, s.retexture);
    }
    for (const id of manifest.objs ?? []) {
      const o = this.obj(id);
      if (!o) continue;
      addAll(models, [o.inventoryModel, ...o.male.models, ...o.female.models, ...o.maleHead, ...o.femaleHead]);
      addRetextures(textures, o.retexture);
    }
    // A player seq's hand items (op 6 / 7, obj id + 512) are drawn in place of the worn shield / weapon while it plays.
    if (manifest.objs?.length || manifest.kits?.length) {
      for (const id of manifest.seqs ?? []) {
        const s = this.seq(id);
        for (const v of s ? [s.leftHandItem, s.rightHandItem] : []) {
          const o = v >= 512 ? this.obj(v - 512) : undefined;
          if (!o) continue;
          addAll(models, [...o.male.models, ...o.female.models]);
          addRetextures(textures, o.retexture);
        }
      }
    }
    for (const id of manifest.icons ?? []) {
      const o = this.obj(id);
      if (!o) continue;
      addAll(models, [o.inventoryModel]);
      addRetextures(textures, o.retexture);
    }
    for (const id of manifest.kits ?? []) {
      const k = this.kit(id);
      if (!k) continue;
      addAll(models, k.models);
      addRetextures(textures, k.retexture);
    }
    for (const id of manifest.locs ?? []) {
      const loc = this.loc(id);
      if (!loc) continue;
      addAll(models, loc.models.map((m) => m.model));
      addAll(seqs, [loc.anim]);
      addRetextures(textures, loc.retexture);
    }
    for (const r of regionIds) {
      const sq = this.squares.get(r);
      if (!sq) continue;
      for (const id of new Set(sq.locs.map((l) => l.id))) {
        const loc = this.loc(id);
        if (!loc) continue;
        addAll(models, loc.models.map((m) => m.model));
        addAll(seqs, [loc.anim]);
        addRetextures(textures, loc.retexture);
      }
      for (const o of sq.overlays) {
        const t = o > 0 ? this.overlay(o - 1)?.texture : undefined;
        if (t !== undefined && t >= 0) textures.add(t);
      }
    }
    // A floor: its overlay textures and its ground decoration (shape 22: floor planes, cracks, flowers).
    for (const r of floorIds) {
      const sq = this.squares.get(r);
      for (const o of new Set(sq?.overlays ?? [])) {
        const t = o > 0 ? this.overlay(o - 1)?.texture : undefined;
        if (t !== undefined && t >= 0) textures.add(t);
      }
      for (const id of new Set((sq?.locs ?? []).filter((l) => l.shape === GROUND_DECOR_SHAPE).map((l) => l.id))) {
        const loc = this.loc(id);
        if (!loc) continue;
        addAll(models, loc.models.map((m) => m.model));
        addRetextures(textures, loc.retexture);
      }
    }
    // A real place: every loc inside its rectangle (walls, objects; roofs left out).
    for (const p of places) {
      const ids = new Set<number>();
      for (const r of regionsUnder(p.from, p.w, p.h)) {
        const sq = this.squares.get(r);
        for (const l of sq?.locs ?? []) if (inPlace(p, l, sq!)) ids.add(l.id);
      }
      for (const id of ids) {
        // A multiloc draws the form it shows by default (`shownLoc`).
        const loc = this.loc(shownLoc(this.loc(id), id));
        if (!loc) continue;
        // An animated object of the place plays its own anim (stageGround.ts `live`).
        addAll(seqs, [loc.anim]);
        addAll(models, loc.models.map((m) => m.model));
        addRetextures(textures, loc.retexture);
      }
    }

    // 3. Models, seq frames (and their framemaps), skeletal headers, sprites, fonts, sounds.
    const frameGroups = new Set<number>();
    const skeletal = new Set<number>();
    // Seq frame sounds load with their seq (the engine plays them, src/engine/seqsound.ts).
    const sounds = new Set<number>(manifest.sounds ?? []);
    for (const id of seqs) {
      const s = this.seq(id);
      if (!s) continue;
      for (const f of s.frameIds) frameGroups.add(f >>> 16);
      if (s.animMayaId >= 0) skeletal.add(s.animMayaId);
      for (const x of s.sounds) sounds.add(x.soundId);
    }
    const wantTextures = manifest.textures !== false;
    await Promise.all([
      all(models, (m) => this.loadModel(m)),
      all(frameGroups, (g) => this.loadFrameGroup(g)),
      all(skeletal, (s) => this.loadSkeletal(s)),
      all(manifest.sprites ?? [], (s) => this.loadSprite(s)),
      all(manifest.fonts ?? [], (f) => this.loadFont(f)),
      all(sounds, (id) => this.loadSound(id)),
      wantTextures ? track(this.loadTextureDefs()) : Promise.resolve(),
    ]);

    // 4. Texture pixels for every texture the loaded models and overlays use.
    if (wantTextures) {
      for (const id of models) {
        const m = this.models.get(id);
        if (m?.faceTextures) for (const t of m.faceTextures) if (t >= 0) textures.add(t);
      }
      const spriteIds = new Set<number>();
      for (const t of textures) {
        const def = this.textureById.get(t);
        if (def) spriteIds.add(def.spriteId);
      }
      await all(spriteIds, (s) => this.loadSprite(s));
    }
  }

  // --- getters -------------------------------------------------------------------------------------------

  npc(id: number): NpcDef | undefined {
    return this.def(ConfigGroup.Npc, id);
  }
  seq(id: number): SeqDef | undefined {
    return this.def(ConfigGroup.Seq, id);
  }
  spotAnim(id: number): SpotAnimDef | undefined {
    return this.def(ConfigGroup.SpotAnim, id);
  }
  obj(id: number): ObjDef | undefined {
    return this.def(ConfigGroup.Obj, id);
  }
  loc(id: number): LocDef | undefined {
    return this.def(ConfigGroup.Loc, id);
  }
  kit(id: number): KitDef | undefined {
    return this.def(ConfigGroup.Identkit, id);
  }
  underlay(id: number): UnderlayDef | undefined {
    return this.def(ConfigGroup.Underlay, id);
  }
  overlay(id: number): OverlayDef | undefined {
    return this.def(ConfigGroup.Overlay, id);
  }
  hitsplat(id: number): HitsplatDef | undefined {
    return this.def(ConfigGroup.Hitsplat, id);
  }
  healthbar(id: number): HealthbarDef | undefined {
    return this.def(ConfigGroup.Healthbar, id);
  }
  model(id: number): ModelData | undefined {
    return this.models.get(id);
  }
  frame(frameId: number): FrameData | undefined {
    return this.frames.get(frameId);
  }
  framemap(id: number): Framemap | undefined {
    return this.framemaps.get(id);
  }
  skeletalHeader(id: number): SkeletalAnim | undefined {
    return this.skeletal.get(id);
  }
  texture(id: number): TextureDef | undefined {
    return this.textureById.get(id);
  }
  textures(): readonly TextureDef[] {
    return this.textureDefs;
  }
  sprite(id: number): Sprite | undefined {
    return this.sprites.get(id);
  }
  font(id: number): BitmapFont | undefined {
    return this.fonts.get(id);
  }
  mapSquare(regionId: number): MapSquare | undefined {
    return this.squares.get(regionId);
  }
  soundBytes(id: number): Uint8Array | undefined {
    return this.sounds.get(id);
  }
}
