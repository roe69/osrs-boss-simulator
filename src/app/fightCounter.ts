// The global fight counter: an optional votes-style endpoint set at build time (VITE_COUNTER_URL). POST
// votes/sim-<encounter id> counts one fight started; GET votes/sim (and every POST's answer) holds the totals,
// { success, results: { total, bosses: { <id>: n } } }. Unset: no requests, nothing shown.
// Nothing here may delay or break a fight: every failure is ignored.

export interface FightTotals {
  readonly total: number;
  readonly bosses: Readonly<Record<string, number>>;
}

/** The totals from a votes answer, else null. */
export function fightTotalsOf(body: unknown): FightTotals | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { success?: unknown; results?: unknown };
  if (b.success !== true || !b.results || typeof b.results !== 'object') return null;
  const r = b.results as { total?: unknown; bosses?: unknown };
  const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!n(r.total) || !r.bosses || typeof r.bosses !== 'object') return null;
  const bosses: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.bosses as Record<string, unknown>)) if (n(v)) bosses[k] = v;
  return { total: r.total, bosses };
}

export interface FightCounter {
  readonly enabled: boolean;
  /** The totals once known. */
  totals(): FightTotals | null;
  /** Called whenever the totals change; returns the unsubscribe. */
  listen(f: () => void): () => void;
  /** Asks the totals once. */
  load(): Promise<void>;
  /** Counts one fight started against a boss. */
  count(id: string): Promise<void>;
}

export function createFightCounter(base: string | undefined, doFetch: typeof fetch = (...a) => fetch(...a)): FightCounter {
  const root = base?.trim().replace(/\/+$/, '') || null;
  let totals: FightTotals | null = null;
  let asked: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const take = (t: FightTotals | null): void => {
    if (!t) return;
    totals = t;
    listeners.forEach((f) => f());
  };
  const call = async (poll: string, post: boolean): Promise<unknown> => {
    const res = await doFetch(`${root}/votes/${poll}`, {
      method: post ? 'POST' : 'GET',
      credentials: 'omit',
      ...(post ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice: 'view' }) } : {}),
    });
    return res.ok ? res.json() : null;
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
      asked ??= call('sim', false).then((b) => take(fightTotalsOf(b))).catch(() => undefined);
      return asked;
    },
    async count(id) {
      if (!root || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)) return;
      try {
        take(fightTotalsOf(await call(`sim-${id}`, true)));
      } catch {
        // the fight never hears of it
      }
    },
  };
}
