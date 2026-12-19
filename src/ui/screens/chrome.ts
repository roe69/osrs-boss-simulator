// HTML chrome over the game: top bar (Menu, Plugins, Boss select, Practice, Actions, Replay), the Settings and
// Plugins drawers, the keyboard shortcuts sheet, the software rendering toast.

import { KEY_ACTIONS, type EncounterInfo, type SettingsStore } from '../../shared';
import { keybindLabel } from '../input/keys';
import { ACTION_LABEL } from '../settings/osrs';
import { AUDIO_ROWS, matchesSearch, SETTINGS_GROUPS } from '../settings/schema';
import { buildLine } from './build';
import { h } from './dom';
import { renderGroups, renderKeybinds } from './rows';
import { softwareTips } from './softwareTips';
import type { SettingsHooks } from '../hud/settingsUi';

/**
 * The Settings drawer (left) with search and close; it ends with the Keybinds, rebound like the All Settings
 * window's (`hooks.captureKey`). The Plugins panel is pluginPanel.ts.
 */
export function createDrawer(title: string, store: SettingsStore, onClose: () => void, extra?: HTMLElement, hooks: SettingsHooks = {}): HTMLElement {
  const rows = renderGroups([...SETTINGS_GROUPS, { title: 'Audio', rows: AUDIO_ROWS }], store);
  const keys = renderKeybinds(store, hooks);
  const search = h('input', {
    type: 'search',
    placeholder: `Search ${title.toLowerCase()} (even with a typo)`,
    oninput: () => {
      const q = (label: string): boolean => matchesSearch(label, search.value);
      rows.filter(q);
      keys.filter(q);
    },
  });
  return h(
    'aside',
    { class: 'rl-drawer left' },
    h('header', {}, search, h('button', { text: 'X', title: 'Close', onclick: onClose })),
    h('div', { class: 'body' }, extra ?? null, rows.el, keys.el, h('p', { class: 'rl-build', text: buildLine() })),
  );
}

/** Keyboard shortcuts sheet (ux.md 7), from the live keybinds. */
export function createShortcuts(store: SettingsStore, onClose: () => void): HTMLElement {
  const kb = store.get().keybinds;
  const row = (label: string, keys: string) => h('div', { class: 'rl-row' }, h('label', { text: label }), h('span', { class: 'val', text: keys }));
  return h(
    'div',
    { class: 'rl-backdrop', onclick: (e: Event) => e.target === e.currentTarget && onClose() },
    h(
      'div',
      { class: 'rl-modal', style: 'width:min(520px, calc(100vw - 32px))' },
      h('header', {}, h('h2', { text: 'Keyboard shortcuts' }), h('button', { class: 'x', text: 'X', onclick: onClose })),
      h(
        'div',
        { style: 'overflow-y:auto;padding:10px 18px' },
        ...KEY_ACTIONS.map((a) => row(ACTION_LABEL[a], keybindLabel(kb, a))),
        h('div', { class: 'rl-label', text: 'Mouse' }),
        row('Invert walk / run', 'Ctrl+Click'),
        row('Rotate camera', 'Middle drag'),
        row('Zoom', 'Scroll'),
        row('Face north', 'Click the compass'),
      ),
    ),
  );
}

/** Top bar. Buttons call back into the ui. */
export interface TopBarHandlers {
  /** Open or close the game menu (gameMenu.ts). */
  menu(): void;
  plugins(): void;
  practice(): void;
  actions(): void;
  lobby(): void;
  /** Absent = the Replay button stays greyed. */
  replay?(): void;
}

export function createTopBar(handlers: TopBarHandlers, menuKey: () => string): { left: HTMLElement; plugins: HTMLElement; setFight(on: boolean): void } {
  const menuBtn = h('button', { text: 'Menu', onclick: handlers.menu, onmouseenter: () => (menuBtn.title = `Menu (${menuKey()})`) });
  const plugins = h('button', { text: 'Plugins', title: 'Plugins (hold Alt and drag the panel to move it)', onclick: handlers.plugins });
  const practice = h('button', { text: 'Practice', onclick: handlers.practice });
  const actions = h('button', { text: 'Actions', onclick: handlers.actions });
  const replay = handlers.replay
    ? h('button', { text: 'Replay', title: 'Watch a replay of this fight', onclick: handlers.replay })
    : h('button', { text: 'Replay', disabled: true, title: 'Replays are not built yet' });
  // One click back to the boss select screen from a fight.
  const lobby = h('button', { text: 'Boss select', title: 'Return to boss select', onclick: handlers.lobby });
  const left = h('div', { class: 'rl-topbar' }, menuBtn, plugins, lobby, practice, actions, replay);
  return {
    left,
    plugins,
    // Boss select shows Menu and Plugins (saved replays are under Menu there).
    setFight(on) {
      for (const b of [lobby, practice, actions, replay]) b.style.display = on ? '' : 'none';
    },
  };
}

/** Practice / Actions panel: the encounter's phase jumps or debug actions. */
export function createPracticePanel(info: EncounterInfo, kind: 'phase' | 'action', run: (id: string) => void, onClose: () => void): HTMLElement {
  const list = info.practice.filter((p) => p.kind === kind);
  return h(
    'div',
    { class: 'rl-practice rl-ui' },
    h('div', { class: 'rl-row' }, h('label', { text: kind === 'phase' ? 'Jump to phase' : 'Actions' }), h('button', { text: 'X', onclick: onClose })),
    h('div', { class: 'rl-list' }, ...(list.length ? list.map((p) => h('button', { text: p.label, onclick: () => run(p.id) })) : [h('span', { class: 'rl-hint', text: 'Nothing for this fight yet.' })])),
  );
}

/** Software rendering toast; dismissing it leaves a pill. */
export function createSoftwareWarning(renderer: string): HTMLElement {
  const wrap = h('div');
  const pill = h('div', { class: 'rl-pill', text: 'Software rendering, reduced performance' });
  const toast = h(
    'div',
    { class: 'rl-toast' },
    h('b', { text: 'Software rendering' }),
    h('div', { class: 'rl-hint', text: `Detected renderer: ${renderer}` }),
    h('ul', {}, ...softwareTips(renderer, navigator.userAgent).map((t) => h('li', { text: t }))),
    h('button', { text: 'Dismiss', onclick: () => wrap.replaceChildren(pill) }),
  );
  wrap.append(toast);
  return wrap;
}
