// Pure logic of the Plugins panel (no DOM): the sorted, searchable plugin list, which plugins open a config
// page, the list / config view state and the paths a page's Reset button restores.

import { KEY_ACTIONS } from '../../shared';
import { ACTION_LABEL } from '../settings/osrs';
import { matchesSearch, type RowGroup } from '../settings/schema';

export interface PluginEntry {
  readonly group: RowGroup;
  /** Stable id: the plugin's toggle path (its title when it has none). */
  readonly key: string;
  readonly title: string;
  /** Has setting rows or an extra control, so the row shows a gear and opens a page. */
  readonly configurable: boolean;
}

/** Every plugin as a list entry, alphabetical by title. `extras` holds the keys that carry extra controls. */
export function pluginEntries(groups: readonly RowGroup[], extras: ReadonlySet<string> = new Set()): PluginEntry[] {
  return groups
    .map((group) => {
      const key = group.toggle ?? group.title;
      return { group, key, title: group.title, configurable: group.rows.length > 0 || group.keybinds === true || extras.has(key) };
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
}

/** The entries whose title or any setting label matches the query (all of them for a blank query). */
export function filterEntries(entries: readonly PluginEntry[], query: string): PluginEntry[] {
  if (!query.trim()) return [...entries];
  return entries.filter(
    (e) =>
      matchesSearch(e.title, query) ||
      e.group.rows.some((r) => matchesSearch(r.label, query)) ||
      (e.group.keybinds === true && KEY_ACTIONS.some((a) => matchesSearch(ACTION_LABEL[a], query))),
  );
}

/** Which view the panel shows: the list (`page` null) or one plugin's page, plus the list's scroll offset. */
export interface PanelView {
  readonly page: string | null;
  readonly scroll: number;
}

export const LIST_VIEW: PanelView = { page: null, scroll: 0 };

/** Open a plugin's page, remembering the list's scroll offset. Plugins with no page do nothing. */
export function openPage(view: PanelView, entry: PluginEntry, listScroll: number): PanelView {
  return entry.configurable && view.page === null ? { page: entry.key, scroll: listScroll } : view;
}

/** Back to the list at the remembered scroll offset. */
export function backToList(view: PanelView): PanelView {
  return { page: null, scroll: view.scroll };
}

/** Typing in the search box shows the list; a blank search leaves the view as it is. */
export function onSearch(view: PanelView, query: string): PanelView {
  return query.trim() && view.page !== null ? backToList(view) : view;
}

/** Paths a page's Reset restores: every setting row (a keybinds page: all keybinds). The on/off toggle is left as the player set it. */
export function resetPaths(group: RowGroup): string[] {
  return group.keybinds ? ['keybinds'] : group.rows.map((r) => r.path);
}
