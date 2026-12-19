import { describe, expect, it } from 'vitest';
import { createFightCounter, fightTotalsOf } from './fightCounter';

const answer = (results: unknown) => ({ ok: true, json: async () => ({ success: true, results }) }) as Response;

describe('fight counter', () => {
  it('reads totals and drops malformed rows', () => {
    expect(fightTotalsOf({ success: true, results: { total: 3, bosses: { jad: 2, zuk: 1, bad: -1, s: 'x' }, views: 9 } }))
      .toEqual({ total: 3, bosses: { jad: 2, zuk: 1 }, views: 9 });
    expect(fightTotalsOf({ success: true, results: { total: 3, bosses: {} } })).toBeNull();
    expect(fightTotalsOf({ success: false, results: { total: 1, bosses: {}, views: 1 } })).toBeNull();
    expect(fightTotalsOf({ success: true, results: { total: '1', bosses: {}, views: 1 } })).toBeNull();
    expect(fightTotalsOf(null)).toBeNull();
  });

  it('makes no request without a base', async () => {
    let calls = 0;
    const c = createFightCounter(undefined, async () => (calls++, answer({ total: 0, bosses: {}, views: 0 })));
    await c.load();
    await c.count('jad');
    expect(c.enabled).toBe(false);
    expect(calls).toBe(0);
    expect(c.totals()).toBeNull();
  });

  it('one route: the page load once, then fights by boss, taking each answer', async () => {
    const seen: string[] = [];
    let n = 0;
    const c = createFightCounter('https://x.test/', async (url, init) => {
      seen.push(`${init?.method} ${String(url)} ${String(init?.body)}`);
      return answer({ total: n, bosses: { jad: n }, views: 5 });
    });
    let heard = 0;
    c.listen(() => heard++);
    await Promise.all([c.load(), c.load()]);
    await c.load();
    n = 1;
    await c.count('jad');
    await c.count('Not An Id');
    expect(seen).toEqual([
      'POST https://x.test/votes/sim {"choice":"view"}',
      'POST https://x.test/votes/sim {"choice":"view","boss":"jad"}',
    ]);
    expect(c.totals()).toEqual({ total: 1, bosses: { jad: 1 }, views: 5 });
    expect(heard).toBe(2);
  });

  it('ignores failures', async () => {
    const c = createFightCounter('https://x.test', async () => {
      throw new Error('offline');
    });
    await c.load();
    await c.count('jad');
    expect(c.totals()).toBeNull();
  });
});
