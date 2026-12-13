// One DOM control per settings row, kept in sync with the store in place (so a slider being dragged is
// never rebuilt). Each row has a "Reset to default" button shown only when the value differs.

import { KEY_ACTIONS, type KeyAction, type SettingsStore } from '../../shared';
import { createKeyCapture, keyCodeText, keyText, type SettingsHooks } from '../hud/settingsUi';
import { rebind } from '../input/keys';
import { ACTION_LABEL } from '../settings/osrs';
import type { RowGroup, SettingRow } from '../settings/schema';
import { h, isChanged, readSetting, writeSetting } from './dom';

export interface RowsView {
  readonly el: HTMLElement;
  sync(): void;
  filter(query: (label: string) => boolean): void;
}

function formatValue(row: SettingRow, v: unknown): string {
  if (row.kind !== 'range' || typeof v !== 'number') return '';
  if (row.unit === '%') return `${Math.round(v * 100)}%`;
  if (row.unit === 'ms') return `${v} ms`;
  if (row.unit === 'px/s') return `${v} px/s`;
  return v.toFixed(2);
}

function control(row: SettingRow, store: SettingsStore, hooks?: SettingsHooks): { el: HTMLElement; sync(): void } {
  const get = (): unknown => readSetting(store, row.path);
  const set = (v: unknown): void => writeSetting(store, row.path, v);
  switch (row.kind) {
    case 'toggle': {
      const box = h('input', { type: 'checkbox', onchange: () => set(box.checked) });
      return { el: box, sync: () => void (box.checked = get() === true) };
    }
    case 'choice': {
      const buttons = row.choices.map((c) => h('button', { text: c.label, onclick: () => set(c.value) }));
      if (row.choices.length > 3) {
        const sel = h('select', { onchange: () => set(row.choices[sel.selectedIndex]?.value) }, ...row.choices.map((c) => h('option', { text: c.label })));
        return { el: sel, sync: () => void (sel.selectedIndex = row.choices.findIndex((c) => c.value === get())) };
      }
      const seg = h('span', { class: 'rl-seg' }, ...buttons);
      return { el: seg, sync: () => buttons.forEach((b, i) => b.classList.toggle('on', row.choices[i]?.value === get())) };
    }
    case 'range': {
      const val = h('span', { class: 'val' });
      const input = h('input', { type: 'range', min: row.min, max: row.max, step: row.step, oninput: () => set(Number(input.value)) });
      return {
        el: h('span', { class: 'ctl' }, input, val),
        sync: () => {
          const v = get();
          if (document.activeElement !== input) input.value = String(v);
          val.textContent = formatValue(row, v);
        },
      };
    }
    case 'number': {
      const input = h('input', {
        type: 'number', min: row.min, max: row.max, step: row.step, style: 'width:70px',
        onchange: () => set(Math.max(row.min, Math.min(row.max, Number(input.value) || row.min))),
      });
      return { el: input, sync: () => void (input.value = String(get())) };
    }
    case 'color': {
      const input = h('input', { type: 'color', oninput: () => set(input.value) });
      return { el: input, sync: () => void (input.value = String(get())) };
    }
    case 'colors': {
      const inputs = [0, 1, 2, 3, 4].map((i) =>
        h('input', {
          type: 'color',
          style: 'width:26px;padding:0',
          oninput: () => {
            const list = [...((get() as string[]) ?? [])];
            list[i] = inputs[i]!.value;
            set(list);
          },
        }),
      );
      return { el: h('span', { class: 'ctl' }, ...inputs), sync: () => inputs.forEach((inp, i) => (inp.value = (get() as string[])[i] ?? '#ffffff')) };
    }
    case 'key': {
      let waiting = false;
      const b = h('button', {
        title: 'Click, then press a key (Backspace clears, Escape cancels)',
        style: 'min-width:90px',
        onclick: () => {
          if (!hooks?.captureKey) return;
          b.blur(); // Enter or Space goes to the capture, not to a second click
          waiting = true;
          sync();
          hooks.captureKey((chord) => {
            waiting = false;
            if (chord !== null) set(chord === 'Backspace' ? '' : (chord.split('+').at(-1) ?? ''));
            sync();
          });
        },
      });
      const sync = (): void => void (b.textContent = keyCodeText(get(), waiting));
      return { el: b, sync };
    }
    case 'reset': {
      const b = h('button', { text: row.button, onclick: () => store.reset(row.path) });
      return { el: b, sync: () => void (b.disabled = !isChanged(store, row.path)) };
    }
  }
}

export function rowView(row: SettingRow, store: SettingsStore, hooks?: SettingsHooks): { el: HTMLElement; sync(): void; label: string } {
  const c = control(row, store, hooks);
  const reset = h('button', { class: 'reset', title: 'Reset to default', text: 'Reset', onclick: () => store.reset(row.path) });
  const el = h('div', { class: 'rl-row', title: row.help }, h('label', { text: row.label }), h('span', { class: 'ctl' }, c.el, reset));
  return {
    el,
    label: row.label,
    sync: () => {
      c.sync();
      reset.classList.toggle('shown', row.kind !== 'reset' && isChanged(store, row.path));
    },
  };
}

/** Groups with headings; a plugin group's heading carries its on/off toggle. */
export function renderGroups(groups: readonly RowGroup[], store: SettingsStore, hooks?: SettingsHooks): RowsView {
  const syncs: (() => void)[] = [];
  const filters: ((q: (label: string) => boolean) => void)[] = [];
  const el = h('div');
  for (const g of groups) {
    const rows = g.rows.map((r) => rowView(r, store, hooks));
    let head: HTMLElement = h('h3', { text: g.title });
    if (g.toggle) {
      const t = rowView({ kind: 'toggle', path: g.toggle, label: g.title }, store);
      syncs.push(t.sync);
      head = h('h3', {}, t.el);
    }
    const groupEl = h('div', { class: 'rl-group' }, head, g.help ? h('div', { class: 'rl-hint', text: g.help }) : null, ...rows.map((r) => r.el));
    el.append(groupEl);
    syncs.push(...rows.map((r) => r.sync));
    filters.push((q) => {
      const titleHit = q(g.title);
      let any = titleHit;
      for (const r of rows) {
        const show = titleHit || q(r.label);
        r.el.style.display = show ? '' : 'none';
        any ||= show;
      }
      groupEl.style.display = any ? '' : 'none';
    });
  }
  const view: RowsView = {
    el,
    sync: () => syncs.forEach((s) => s()),
    filter: (q) => filters.forEach((f) => f(q)),
  };
  view.sync();
  store.subscribe(() => view.sync());
  return view;
}

/**
 * Keybind capture for the drawer: the All Settings window's capture (next chord rebinds, Backspace clears,
 * Escape cancels), calling `changed` when it starts and ends so the button shows "Press a key".
 */
export function createDrawerCapture(store: SettingsStore, hooks: SettingsHooks, changed: () => void): { start(a: KeyAction): void; text(a: KeyAction): string } {
  const captureKey = hooks.captureKey;
  const wrapped: SettingsHooks = captureKey ? { captureKey: (done) => captureKey((c) => (done(c), changed())) } : {};
  const capture = createKeyCapture(store, wrapped, rebind);
  return {
    start: (a) => (capture.start(a), changed()),
    text: (a) => keyText(store, a, capture.waiting),
  };
}

/** The Keybinds group: one rebind button per action, on the same store as the All Settings window. */
export function renderKeybinds(store: SettingsStore, hooks: SettingsHooks): RowsView {
  const title = 'Keybinds';
  const buttons = new Map<KeyAction, HTMLButtonElement>();
  const sync = (): void => buttons.forEach((b, a) => void (b.textContent = capture.text(a)));
  const capture = createDrawerCapture(store, hooks, sync);
  const rows = KEY_ACTIONS.map((a) => {
    const b = h('button', {
      title: 'Click, then press a key (Backspace clears, Escape cancels)',
      style: 'min-width:90px',
      // Blurred so Enter or Space goes to the capture, not to a second click.
      onclick: () => (b.blur(), capture.start(a)),
    });
    buttons.set(a, b);
    return { label: ACTION_LABEL[a], el: h('div', { class: 'rl-row' }, h('label', { text: ACTION_LABEL[a] }), h('span', { class: 'ctl' }, b)) };
  });
  const el = h('div', { class: 'rl-group' }, h('h3', { text: title }), ...rows.map((r) => r.el));
  sync();
  store.subscribe(sync);
  return {
    el,
    sync,
    filter: (q) => {
      const titleHit = q(title);
      let any = titleHit;
      for (const r of rows) {
        const show = titleHit || q(r.label);
        r.el.style.display = show ? '' : 'none';
        any ||= show;
      }
      el.style.display = any ? '' : 'none';
    },
  };
}
