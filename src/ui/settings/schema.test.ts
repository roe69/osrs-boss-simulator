import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared';
import { getPath } from './store';
import { allRowPaths, matchesSearch, PLUGIN_GROUPS, SETTINGS_GROUPS } from './schema';

function leaves(v: unknown, prefix: string, out: string[]): string[] {
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
    for (const [k, c] of Object.entries(v)) leaves(c, prefix ? `${prefix}.${k}` : k, out);
  } else out.push(prefix);
  return out;
}

describe('settings rows', () => {
  it('cover every setting except keybinds (their own rows in the drawer and All Settings)', () => {
    const want = leaves(DEFAULT_SETTINGS, '', []).filter((p) => !p.startsWith('keybinds.'));
    const have = new Set(allRowPaths());
    expect(want.filter((p) => !have.has(p))).toEqual([]);
  });

  it('point only at real settings', () => {
    for (const p of allRowPaths()) expect(getPath(DEFAULT_SETTINGS, p), p).not.toBeUndefined();
  });

  it('carry the defaults of docs/ux.md 5-6', () => {
    expect(getPath(DEFAULT_SETTINGS, 'graphics.fpsCap')).toBe(144);
    expect(getPath(DEFAULT_SETTINGS, 'graphics.brightness')).toBe(0.8);
    expect(getPath(DEFAULT_SETTINGS, 'plugins.antiDrag.delayMs')).toBe(300);
    expect(getPath(DEFAULT_SETTINGS, 'plugins.tileIndicators.hoverTile.color')).toBe('#ed2420');
    expect(getPath(DEFAULT_SETTINGS, 'plugins.xpDrops.speed')).toBe(44);
  });

  it('offer every fps cap choice in ux order', () => {
    const fps = SETTINGS_GROUPS.flatMap((g) => g.rows).find((r) => r.path === 'graphics.fpsCap');
    expect(fps && fps.kind === 'choice' ? fps.choices.map((c) => c.value) : []).toEqual([0, 144, 120, 90, 60, 30]);
  });

  it('offer only settings the sim reads (a property read of the leaf, and of its plugin, outside the settings files)', () => {
    const sources = import.meta.glob<string>(['../../**/*.ts', '!../../**/*.test.ts', '!../../**/dev/**', '!../../shared/settings.ts', '!./schema.ts'], {
      query: '?raw', import: 'default', eager: true,
    });
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const code = Object.values(sources).join('\n');
    const read = (key: string): boolean => new RegExp(`\\.${key}\\b`).test(code);
    const unused = allRowPaths().filter((p) => {
      const parts = p.split('.');
      return !parts.slice(1).every(read);
    });
    expect(unused).toEqual([]);
  });

  it('list each plugin once', () => {
    const titles = PLUGIN_GROUPS.map((g) => g.title);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe('drawer search', () => {
  it('matches substrings and one typo', () => {
    expect(matchesSearch('3D render scale', 'render')).toBe(true);
    expect(matchesSearch('3D render scale', 'rendr')).toBe(true);
    expect(matchesSearch('Brightness', 'brigtness')).toBe(true);
    expect(matchesSearch('Brightness', 'contrast')).toBe(false);
    expect(matchesSearch('FPS cap', 'fps cap')).toBe(true);
  });
});
