import { describe, expect, it } from 'vitest';
import { PLUGIN_GROUPS, type RowGroup } from '../settings/schema';
import { backToList, filterEntries, LIST_VIEW, onSearch, openPage, pluginEntries, resetPaths } from './pluginList';

const entries = pluginEntries(PLUGIN_GROUPS);
const byTitle = (t: string) => entries.find((e) => e.title === t)!;

describe('plugin list', () => {
  it('is alphabetical and holds every plugin once', () => {
    const titles = entries.map((e) => e.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
    expect(entries).toHaveLength(PLUGIN_GROUPS.length);
    expect(new Set(entries.map((e) => e.key)).size).toBe(entries.length);
  });

  it('shows a gear only for plugins with rows or an extra control', () => {
    expect(byTitle('Mouse Tooltips').configurable).toBe(false);
    expect(byTitle('Camera').configurable).toBe(true);
    const bare = pluginEntries(PLUGIN_GROUPS, new Set(['plugins.mouseTooltips.on']));
    expect(bare.find((e) => e.title === 'Mouse Tooltips')!.configurable).toBe(true);
  });

  it('searches titles and setting labels', () => {
    expect(filterEntries(entries, '')).toHaveLength(entries.length);
    expect(filterEntries(entries, 'zoom').map((e) => e.title)).toContain('Camera');
    expect(filterEntries(entries, 'xp').map((e) => e.title)).toContain('XP Drops');
    expect(filterEntries(entries, 'qqqqzzzz')).toEqual([]);
  });

  it('lists the keybinds plugin with no switch, a page and its action labels searchable', () => {
    const k = byTitle('Key Remapping');
    expect(k.group.toggle).toBeUndefined();
    expect(k.key).toBe('Key Remapping');
    expect(k.configurable).toBe(true);
    expect(filterEntries(entries, 'inventory').map((e) => e.title)).toContain('Key Remapping');
  });

  it('puts an add-on plugin in the list like any other', () => {
    const group: RowGroup = { title: 'Aardvark', toggle: 'plugins.aardvark.on', rows: [] };
    const all = pluginEntries([...PLUGIN_GROUPS, group]);
    expect(all[0]!.title).toBe('Aardvark');
    expect(all[0]!.configurable).toBe(false);
  });
});

describe('panel view', () => {
  const camera = byTitle('Camera');

  it('opens a page and returns to the list scroll', () => {
    const v = openPage(LIST_VIEW, camera, 120);
    expect(v).toEqual({ page: camera.key, scroll: 120 });
    expect(backToList(v)).toEqual({ page: null, scroll: 120 });
  });

  it('does not open a plugin with no page', () => {
    expect(openPage(LIST_VIEW, byTitle('Mouse Tooltips'), 50)).toBe(LIST_VIEW);
  });

  it('searching leaves a page for the list; a blank search does not', () => {
    const v = openPage(LIST_VIEW, camera, 10);
    expect(onSearch(v, 'zoom').page).toBeNull();
    expect(onSearch(v, ' ')).toBe(v);
  });

  it('resets every row path and leaves the toggle', () => {
    const paths = resetPaths(camera.group);
    expect(paths).toHaveLength(camera.group.rows.length);
    expect(paths).not.toContain(camera.group.toggle);
  });

  it('resets every keybind for the keybinds page', () => {
    expect(resetPaths(byTitle('Key Remapping').group)).toEqual(['keybinds']);
  });
});
