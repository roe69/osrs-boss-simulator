// The Plugins panel: a search box over one compact row per plugin (name, config button, on/off switch); a click
// on the name or the chevron opens that plugin's page in the same panel (help, its setting rows, Reset).
// List logic is pure and tested in pluginList.ts.

import type { SettingsStore, SimAddon } from '../../shared';
import type { SettingsHooks } from '../hud/settingsUi';
import { pluginGroups } from '../settings/schema';
import { h, readSetting, writeSetting } from './dom';
import {
  backToList, filterEntries, LIST_VIEW, onSearch, openPage, pluginEntries, resetPaths, type PanelView, type PluginEntry,
} from './pluginList';
import { renderKeybinds, rowView } from './rows';

/** Extra controls for a plugin's page, keyed by the plugin's toggle path. */
export type PluginExtras = Readonly<Record<string, () => HTMLElement>>;

export interface PluginPanel {
  readonly el: HTMLElement;
  /** Leave a plugin's page for the list; false when the list is already showing. */
  back(): boolean;
}

function switchFor(entry: PluginEntry, store: SettingsStore): { el: HTMLInputElement; sync(): void } | null {
  const path = entry.group.toggle;
  if (!path) return null;
  const el = h('input', {
    type: 'checkbox', class: 'rl-switch', title: `${entry.title} on / off`, 'aria-label': `${entry.title} on / off`,
    onchange: () => writeSetting(store, path, el.checked),
  });
  return { el, sync: () => void (el.checked = readSetting(store, path) === true) };
}

export function createPluginPanel(store: SettingsStore, addon: SimAddon | null, onClose: () => void, extras: PluginExtras = {}, hooks?: SettingsHooks): PluginPanel {
  const entries = pluginEntries(pluginGroups(addon), new Set(Object.keys(extras)));
  let view: PanelView = LIST_VIEW;
  let sync: () => void = () => undefined;

  const search = h('input', {
    type: 'search', class: 'rl-pp-search', placeholder: 'Search plugins and settings',
    oninput: () => {
      view = onSearch(view, search.value);
      render();
    },
  });
  const body = h('div', { class: 'body' });
  const el = h('aside', { class: 'rl-drawer right plugins' }, h('header', {}, search, h('button', { text: 'X', title: 'Close', onclick: onClose })), body);

  const listRow = (e: PluginEntry, syncs: (() => void)[]): HTMLElement => {
    const open = (): void => {
      view = openPage(view, e, body.scrollTop);
      render();
    };
    const sw = switchFor(e, store);
    if (sw) syncs.push(sw.sync);
    return h(
      'div', { class: 'rl-pl-row', title: e.group.help },
      e.configurable
        ? h('button', { class: 'rl-pl-name', text: e.title, onclick: open })
        : h('span', { class: 'rl-pl-name plain', text: e.title }),
      e.configurable ? h('button', { class: 'rl-pl-gear', title: `${e.title} settings`, 'aria-label': `${e.title} settings`, onclick: open }, h('span', { class: 'chev' })) : h('span', { class: 'rl-pl-gear none' }),
      sw?.el,
    );
  };

  const renderList = (): void => {
    const syncs: (() => void)[] = [];
    const shown = filterEntries(entries, search.value);
    body.replaceChildren(
      h('div', { class: 'rl-pl-list' }, ...shown.map((e) => listRow(e, syncs)), shown.length === 0 ? h('div', { class: 'rl-hint rl-pl-none', text: 'No plugins match.' }) : null),
    );
    sync = () => syncs.forEach((s) => s());
  };

  const renderPage = (e: PluginEntry): void => {
    const syncs: (() => void)[] = [];
    const sw = switchFor(e, store);
    if (sw) syncs.push(sw.sync);
    const rows = e.group.rows.map((r) => rowView(r, store, hooks));
    syncs.push(...rows.map((r) => r.sync));
    const keybinds = e.group.keybinds ? renderKeybinds(store, hooks ?? {}, true) : null;
    if (keybinds) syncs.push(keybinds.sync);
    const reset = h('button', {
      class: 'rl-pp-reset', text: 'Reset', title: 'Reset this plugin\'s settings to their defaults (the on / off switch stays)',
      onclick: () => resetPaths(e.group).forEach((p) => store.reset(p)),
    });
    const extra = extras[e.key]?.();
    body.replaceChildren(
      h(
        'div', { class: 'rl-pp-page' },
        h(
          'div', { class: 'rl-pp-head' },
          h('button', { class: 'rl-pp-back', title: 'Back to the plugin list (Escape)', onclick: back }, h('span', { class: 'chev left' }), 'Back'),
          h('span', { class: 'rl-pp-title', text: e.title }),
          sw?.el,
        ),
        e.group.help ? h('div', { class: 'rl-hint', text: e.group.help }) : null,
        ...rows.map((r) => r.el),
        keybinds?.el,
        extra ?? null,
        h('div', { class: 'rl-pp-foot' }, reset),
      ),
    );
    sync = () => syncs.forEach((s) => s());
  };

  function render(): void {
    const page = view.page === null ? null : entries.find((e) => e.key === view.page);
    if (page) {
      renderPage(page);
      body.scrollTop = 0;
    } else {
      if (view.page !== null) view = backToList(view); // the page's plugin is gone
      renderList();
      body.scrollTop = view.scroll;
    }
    sync();
  }
  function back(): boolean {
    if (view.page === null) return false;
    view = backToList(view);
    render();
    return true;
  }

  render();
  const off = store.subscribe(() => (el.isConnected ? sync() : off()));
  return { el, back };
}
