// ArchiveReader over a CacheSource + GroupStore: master index, reference tables, CRC/size-checked groups.
// Store keys (docs/cache.md 15): "<a>/<g>/<crc>" so unchanged groups are reused across cache ids; archive 7
// has no table loaded (its 525 KB table is skipped) and uses "7/<g>/c<cacheId>". A new cache id sweeps
// the entries it cannot use (see sweep()).

import type { ArchiveReader, CacheSource, GroupStore, ReferenceTable } from '../shared';
import { Archive } from '../shared';
import { decompress } from './container';
import { crc32 } from './crc32';
import { decodeMasterIndex, decodeReferenceTable, nameHash, splitGroup } from './reftable';
import { type KeyLock, webLock } from './lock';
import { isSweepable } from './store';

const SWEEP_MARKER = 'meta/cacheId';

/** Archives whose reference tables init() loads (docs/cache.md 14; models are group = id, 1 file). */
export const DEFAULT_TABLES: readonly number[] = [
  Archive.Frames,
  Archive.Framemaps,
  Archive.Configs,
  Archive.Sounds,
  Archive.Maps,
  Archive.Sprites,
  Archive.Textures,
  Archive.Fonts,
  Archive.Skeletal,
];

export class CacheArchiveReader implements ArchiveReader {
  private master: { crc: number; version: number }[] = [];
  private readonly tables = new Map<number, ReferenceTable>();
  private readonly inflight = new Map<string, Promise<Uint8Array | null>>();
  private ready: Promise<void> | null = null;

  constructor(
    readonly cacheId: number,
    private readonly source: CacheSource,
    private readonly store: GroupStore,
    private readonly tableArchives: readonly number[] = DEFAULT_TABLES,
    private readonly lock: KeyLock = webLock,
  ) {}

  init(): Promise<void> {
    this.ready ??= this.load();
    return this.ready;
  }

  private async load(): Promise<void> {
    const masterRaw = await this.raw(`255/255/c${this.cacheId}`, () => this.source.fetchGroup(255, 255), null);
    if (!masterRaw) throw new Error(`cache ${this.cacheId}: no master index`);
    this.master = decodeMasterIndex(await decompress(masterRaw));
    await Promise.all(
      this.tableArchives.map(async (a) => {
        const entry = this.master[a];
        if (!entry || (entry.crc === 0 && entry.version === 0)) return;
        const raw = await this.raw(`255/${a}/${entry.crc}`, () => this.source.fetchGroup(255, a), {
          crc: entry.crc,
          size: -1,
        });
        if (!raw) throw new Error(`cache ${this.cacheId}: no reference table for archive ${a}`);
        this.tables.set(a, decodeReferenceTable(a, await decompress(raw)));
      }),
    );
    await this.sweep();
  }

  /**
   * Once per cache id bump (marker key "meta/cacheId"): delete stored entries this cache cannot use -
   * "c<other id>" keys, and crc keys whose crc is not the current table's (or master's) crc.
   */
  private async sweep(): Promise<void> {
    const store = this.store;
    if (!isSweepable(store)) return;
    try {
      const marker = await store.get(SWEEP_MARKER);
      const id = this.cacheId >>> 0;
      if (marker && marker.length === 4 && ((marker[0]! << 24) | (marker[1]! << 16) | (marker[2]! << 8) | marker[3]!) >>> 0 === id)
        return;
      const stale = (await store.keys()).filter((k) => k !== SWEEP_MARKER && this.isStale(k));
      await store.delete(stale);
      await store.put(SWEEP_MARKER, Uint8Array.of(id >>> 24, (id >>> 16) & 255, (id >>> 8) & 255, id & 255));
    } catch {
      // fail soft: a missed sweep only costs space
    }
  }

  private isStale(key: string): boolean {
    const [as, gs, rest] = key.split('/');
    if (as === undefined || gs === undefined || rest === undefined) return false;
    if (rest.startsWith('c')) return rest !== `c${this.cacheId}`;
    const a = Number(as);
    const g = Number(gs);
    const crc = Number(rest);
    if (a === 255) return this.master[g]?.crc !== crc;
    const table = this.tables.get(a);
    if (!table) return false; // table not loaded here: cannot judge
    return table.groups.get(g)?.crc !== crc;
  }

  /** Store lookup, else fetch; verifies crc/size when known and stores what passed. */
  private async raw(
    key: string,
    fetchIt: () => Promise<Uint8Array | null>,
    check: { crc: number; size: number } | null,
  ): Promise<Uint8Array | null> {
    const ok = (b: Uint8Array): boolean =>
      !check || (crc32(b) === check.crc && (check.size < 0 || b.length === check.size));
    const cached = await this.store.get(key);
    if (cached && ok(cached)) return cached;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = this.lock(key, async () => {
      // Another frame may have stored it while this one waited for the lock.
      const stored = await this.store.get(key);
      if (stored && ok(stored)) return stored;
      const b = await fetchIt();
      if (!b) return null;
      if (!ok(b)) throw new Error(`${key}: CRC/size mismatch (got crc ${crc32(b)}, ${b.length} B)`);
      await this.store.put(key, b);
      return b;
    });
    this.inflight.set(key, p);
    try {
      return await p;
    } finally {
      this.inflight.delete(key);
    }
  }

  table(archive: number): ReferenceTable | null {
    return this.tables.get(archive) ?? null;
  }

  private rawGroup(archive: number, group: number): Promise<Uint8Array | null> {
    const fetchIt = (): Promise<Uint8Array | null> => this.source.fetchGroup(archive, group);
    const table = this.tables.get(archive);
    if (!table) return this.raw(`${archive}/${group}/c${this.cacheId}`, fetchIt, null);
    const info = table.groups.get(group);
    if (!info) return Promise.resolve(null);
    return this.raw(`${archive}/${group}/${info.crc}`, fetchIt, {
      crc: info.crc,
      size: info.compressedSize > 0 ? info.compressedSize : -1,
    });
  }

  async group(archive: number, group: number): Promise<Uint8Array | null> {
    const raw = await this.rawGroup(archive, group);
    return raw ? decompress(raw) : null;
  }

  async files(archive: number, group: number): Promise<ReadonlyMap<number, Uint8Array> | null> {
    const data = await this.group(archive, group);
    if (!data) return null;
    const info = this.tables.get(archive)?.groups.get(group);
    return splitGroup(data, info ? info.fileIds : Int32Array.of(0));
  }

  async file(archive: number, group: number, file: number): Promise<Uint8Array | null> {
    return (await this.files(archive, group))?.get(file) ?? null;
  }

  groupByName(archive: number, name: string): number | null {
    const table = this.tables.get(archive);
    if (!table) return null;
    const h = nameHash(name);
    for (const g of table.groups.values()) if (g.nameHash === h) return g.id;
    return null;
  }
}
