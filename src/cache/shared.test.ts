// Cache sharing between frames of one origin: single-flight fetches over one store, and the one-time
// persistence request.

import { describe, expect, it } from 'vitest';
import type { CacheSource } from '../shared';
import { CacheArchiveReader } from './archive';
import { crc32 } from './crc32';
import type { KeyLock } from './lock';
import { MemoryStore, requestPersistence } from './store';

const be32 = (v: number): number[] => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const container = (payload: number[]): Uint8Array => Uint8Array.from([0, ...be32(payload.length), ...payload]);

/** Archive 2 with group 5 (one file), as in archive.test.ts; each source counts its own fetches. */
function fakeSource(): CacheSource & { calls: string[] } {
  const group = container([1, 2, 9, ...be32(2), ...be32(-1 >>> 0), 1]);
  const table = container([
    6, ...be32(1), 4, 0, 1, 0, 5,
    ...be32(crc32(group)),
    ...be32(group.length), ...be32(group.length - 5),
    ...be32(1),
    0, 1, 0, 0,
  ]);
  const master = container([...be32(0), ...be32(0), ...be32(0), ...be32(0), ...be32(crc32(table)), ...be32(1)]);
  const groups = new Map([['255/255', master], ['255/2', table], ['2/5', group]]);
  const calls: string[] = [];
  return {
    calls,
    async fetchGroup(a, g) {
      calls.push(`${a}/${g}`);
      await new Promise((r) => setTimeout(r, 5)); // a real fetch yields, so the frames overlap
      return groups.get(`${a}/${g}`) ?? null;
    },
  };
}

/** Serialises tasks per key, like navigator.locks across frames. */
function sharedLock(): KeyLock {
  const tails = new Map<string, Promise<unknown>>();
  return (key, task) => {
    const run = (tails.get(key) ?? Promise.resolve()).then(task, task);
    tails.set(key, run.catch(() => undefined));
    return run;
  };
}

describe('two frames over one store', () => {
  it('download each missing group once', async () => {
    const store = new MemoryStore();
    const lock = sharedLock();
    const s1 = fakeSource();
    const s2 = fakeSource();
    const a = new CacheArchiveReader(1, s1, store, [2], lock);
    const b = new CacheArchiveReader(1, s2, store, [2], lock);
    await Promise.all([a.init(), b.init()]);
    await Promise.all([a.group(2, 5), b.group(2, 5)]);
    const all = [...s1.calls, ...s2.calls].sort();
    expect(all).toEqual(['2/5', '255/2', '255/255']);
  });

  it('would download twice without the lock', async () => {
    const store = new MemoryStore();
    const noop: KeyLock = (_k, t) => t();
    const s1 = fakeSource();
    const s2 = fakeSource();
    await Promise.all([new CacheArchiveReader(1, s1, store, [2], noop).init(), new CacheArchiveReader(1, s2, store, [2], noop).init()]);
    expect(s1.calls.length + s2.calls.length).toBe(4);
  });

  it('a stored group with a wrong crc is fetched again', async () => {
    const store = new MemoryStore();
    const s1 = fakeSource();
    const a = new CacheArchiveReader(1, s1, store, [2], sharedLock());
    await a.init();
    const table = a.table(2)!;
    await store.put(`2/5/${table.groups.get(5)!.crc}`, Uint8Array.of(1, 2, 3));
    expect(await a.group(2, 5)).not.toBeNull();
    expect(s1.calls).toContain('2/5');
  });
});

describe('requestPersistence', () => {
  const flags = (): { map: Map<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void } => {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  };

  it('asks once and remembers', async () => {
    let asked = 0;
    const storage = { persisted: async () => false, persist: async () => (asked++, true) };
    const f = flags();
    expect(await requestPersistence(storage, f)).toBe(true);
    expect(await requestPersistence(storage, f)).toBe(false);
    expect(asked).toBe(1);
  });

  it('does not ask when already persistent, and survives a missing API', async () => {
    let asked = 0;
    expect(await requestPersistence({ persisted: async () => true, persist: async () => (asked++, true) }, flags())).toBe(true);
    expect(asked).toBe(0);
    expect(await requestPersistence(undefined, flags())).toBe(false);
  });
});
