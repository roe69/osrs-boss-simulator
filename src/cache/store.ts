// Raw-group stores: IndexedDB (db "sim-cache", store "groups") with an in-memory fallback. Every call fails
// soft: a broken or blocked IndexedDB only costs a re-download.

import type { GroupStore } from '../shared';

/** A store the archive reader can sweep after a cache id bump (both stores here are). */
export interface SweepableStore extends GroupStore {
  keys(): Promise<string[]>;
  delete(keys: readonly string[]): Promise<void>;
}

export const isSweepable = (s: GroupStore): s is SweepableStore =>
  typeof (s as Partial<SweepableStore>).keys === 'function' && typeof (s as Partial<SweepableStore>).delete === 'function';

export class MemoryStore implements SweepableStore {
  private readonly map = new Map<string, Uint8Array>();
  async get(key: string): Promise<Uint8Array | null> {
    return this.map.get(key) ?? null;
  }
  async put(key: string, data: Uint8Array): Promise<void> {
    this.map.set(key, data);
  }
  async keys(): Promise<string[]> {
    return [...this.map.keys()];
  }
  async delete(keys: readonly string[]): Promise<void> {
    for (const k of keys) this.map.delete(k);
  }
}

const DB_NAME = 'sim-cache';
const STORE = 'groups';

// One console note per reason, so a store that never keeps anything is visible (every call still fails soft).
const said = new Set<string>();
const note = (why: string, e?: unknown): void => {
  if (said.has(why)) return;
  said.add(why);
  console.warn(`[sim] cache store ${why}: groups are downloaded again on every load`, e ?? '');
};

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class IndexedDbStore implements SweepableStore {
  private db: Promise<IDBDatabase | null>;

  constructor(factory: IDBFactory) {
    this.db = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const open = factory.open(DB_NAME, 1);
        open.onupgradeneeded = () => {
          if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => (note('unavailable (IndexedDB open failed)', open.error), resolve(null));
        open.onblocked = () => (note('unavailable (IndexedDB open blocked by another tab)'), resolve(null));
      } catch (e) {
        note('unavailable (IndexedDB refused)', e);
        resolve(null);
      }
    });
  }

  async get(key: string): Promise<Uint8Array | null> {
    try {
      const db = await this.db;
      if (!db) return null;
      const v: unknown = await request(db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
      return v instanceof ArrayBuffer ? new Uint8Array(v) : null;
    } catch {
      return null;
    }
  }

  async put(key: string, data: Uint8Array): Promise<void> {
    try {
      const db = await this.db;
      if (!db) return;
      const copy = data.slice().buffer; // store a plain ArrayBuffer of exactly these bytes
      await request(db.transaction(STORE, 'readwrite').objectStore(STORE).put(copy, key));
    } catch (e) {
      // quota or private mode: network-only from here
      note(`write failed (${e instanceof Error ? e.name : 'error'})`, e);
    }
  }

  async keys(): Promise<string[]> {
    try {
      const db = await this.db;
      if (!db) return [];
      const ks = await request(db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys());
      return ks.filter((k): k is string => typeof k === 'string');
    } catch {
      return [];
    }
  }

  async delete(keys: readonly string[]): Promise<void> {
    try {
      const db = await this.db;
      if (!db || keys.length === 0) return;
      const tx = db.transaction(STORE, 'readwrite');
      const os = tx.objectStore(STORE);
      for (const k of keys) os.delete(k);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch {
      // a failed sweep only costs space
    }
  }
}

const PERSIST_FLAG = 'sim.persistAsked';

const localFlags = (): Pick<Storage, 'getItem' | 'setItem'> | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

/**
 * Asks the browser once per profile to keep the cache (no eviction under storage pressure). The ask is
 * remembered either way, so a refusal is not repeated on every load (Firefox shows a prompt for it).
 */
export async function requestPersistence(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = typeof navigator === 'undefined' ? undefined : navigator.storage,
  flags: Pick<Storage, 'getItem' | 'setItem'> | undefined = localFlags(),
): Promise<boolean> {
  try {
    if (!storage?.persist || flags?.getItem(PERSIST_FLAG)) return false;
    flags?.setItem(PERSIST_FLAG, '1');
    if (storage.persisted && (await storage.persisted())) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}

/** IndexedDB when available and wanted, else memory. */
export function createStore(useIndexedDb: boolean): GroupStore {
  if (!useIndexedDb) return new MemoryStore();
  let factory: IDBFactory | null = null;
  try {
    factory = typeof indexedDB === 'undefined' ? null : indexedDB;
  } catch (e) {
    note('unavailable (IndexedDB blocked by the browser)', e);
  }
  if (!factory) {
    if (typeof window !== 'undefined') note('unavailable (no IndexedDB)');
    return new MemoryStore();
  }
  void requestPersistence();
  return new IndexedDbStore(factory);
}
