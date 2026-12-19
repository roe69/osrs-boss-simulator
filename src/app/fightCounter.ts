// The global counters: an optional votes-style endpoint set at build time (VITE_COUNTER_URL), one route,
// POST votes/sim. Body { choice: 'view' } counts this page load (once per document: returning to the boss
// select is not a load), { choice: 'view', boss: <id> } one fight started; every answer holds the totals,
// { success, results: { total, bosses: { <id>: n }, views } }. Unset: no requests, nothing shown.
// Nothing here may delay or break a fight: every failure is ignored.

export interface FightTotals {
  readonly total: number;
  readonly bosses: Readonly<Record<string, number>>;
  /** Page loads. */
  readonly views: number;
}

/** The totals from a votes answer, else null. */
export function fightTotalsOf(body: unknown): FightTotals | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { success?: unknown; results?: unknown };
  if (b.success !== true || !b.results || typeof b.results !== 'object') return null;
  const r = b.results as { total?: unknown; bosses?: unknown; views?: unknown };
  const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!n(r.total) || !n(r.views) || !r.bosses || typeof r.bosses !== 'object') return null;
  const bosses: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.bosses as Record<string, unknown>)) if (n(v)) bosses[k] = v;
  return { total: r.total, bosses, views: r.views };
}

export interface FightCounter {
  readonly enabled: boolean;
  /** The totals once known. */
  totals(): FightTotals | null;
  /** Called whenever the totals change; returns the unsubscribe. */
  listen(f: () => void): () => void;
  /** Counts this page load and takes the totals from the answer; any later call does nothing. */
  load(): Promise<void>;
  /** Counts one fight started against a boss. */
  count(id: string): Promise<void>;
}

export function createFightCounter(base: string | undefined, doFetch: typeof fetch = (...a) => fetch(...a)): FightCounter {
  const root = base?.trim().replace(/\/+$/, '') || null;
  let totals: FightTotals | null = null;
  let loaded: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const take = (t: FightTotals | null): void => {
    if (!t) return;
    totals = t;
    listeners.forEach((f) => f());
  };
  const post = async (body: { choice: 'view'; boss?: string }): Promise<void> => {
    const res = await doFetch(`${root}/votes/sim`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) take(fightTotalsOf(await res.json()));
  };
  return {
    enabled: !!root,
    totals: () => totals,
    listen(f) {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    load() {
      if (!root) return Promise.resolve();
      loaded ??= post({ choice: 'view' }).catch(() => undefined);
      return loaded;
    },
    async count(id) {
      if (!root || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)) return;
      await post({ choice: 'view', boss: id }).catch(() => undefined);
    },
  };
}
