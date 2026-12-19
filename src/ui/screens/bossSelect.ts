// The boss select screen (docs/ux.md 2): the DOM over the ring of bosses - hero text at the top left (kicker,
// name, detail, Set up fight and Quick start), previous / next buttons at the stage's sides, and the dock of
// portrait cards along the bottom grouped under the group names, every boss on screen at once (groups wrap onto
// further lines, it never scrolls). The ring itself is the app's; the dock and the
// hero follow its front boss (setFront). Geometry comes from bossSelectLayout.ts; the front boss is kept in
// localStorage. A click on a card turns the ring to its boss; a click on the front boss's card sets up its fight.
// Hovering a card does nothing.

import { h } from './dom';
import {
  chevronLayout, dockLayout, estimateLabel, stageLayout, type Box,
} from './bossSelectLayout';


/** One selectable boss. */
export interface SelectEntry {
  readonly id: string;
  readonly name: string;
  /** Muted line under the name (subtitle, combat level). */
  readonly detail: string;
  /** An encounter tagged Unfinished: its card says so. */
  readonly unfinished?: boolean;
}

export interface SelectGroupView {
  readonly name: string;
  readonly entries: readonly SelectEntry[];
}

export interface BossSelectHandlers {
  /** Turn the ring to a boss (a card clicked). */
  focus(id: string): void;
  setup(id: string): void;
  quick(id: string): void;
  /** Previous / next boss (the stage's side buttons). */
  step(delta: -1 | 1): void;
}

export interface BossSelect {
  readonly el: HTMLElement;
  /** The front boss. */
  readonly selected: string;
  /** The ring's front boss changed: mark its card, cross-fade the hero text, remember it. */
  setFront(id: string): void;
  /** Place the hero, side buttons and dock for a window (CSS px); returns the stage the front boss is fitted into. */
  layout(width: number, height: number): Box;
  /** A boss's portrait (drawn once at boot); cards without one stay dark. */
  setPortrait(id: string, image: HTMLCanvasElement): void;
  /** Fights simulated by everyone (the counter's totals); null or never called: no line. */
  setCounts(counts: FightCounts | null): void;
  show(on: boolean): void;
}

/** Fights simulated: all of them and per boss id. */
export interface FightCounts {
  readonly total: number;
  readonly bosses: Readonly<Record<string, number>>;
  /** Page loads. */
  readonly views: number;
}

/** The line under the count line: "1 view", "12,345 views". */
export const viewsLine = (counts: FightCounts): string => `${counts.views.toLocaleString('en-US')} ${counts.views === 1 ? 'view' : 'views'}`;

/** "1 fight", "12,345 fights". */
export const fightsText = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'fight' : 'fights'}`;

/** The hero's count line for a boss: "12 simulated, 3,456 total". */
export function countLine(counts: FightCounts, id: string): string {
  return `${(counts.bosses[id] ?? 0).toLocaleString('en-US')} simulated, ${counts.total.toLocaleString('en-US')} total`;
}

/** localStorage key of the front boss. */
export const SELECTED_KEY = 'sim.bossSelect';

/** The saved boss when it is still selectable, else the first. */
export function savedBoss(ids: readonly string[], read: () => string | null): string {
  let v: string | null = null;
  try {
    v = read();
  } catch {
    // Storage blocked: the default.
  }
  return v && ids.includes(v) ? v : ids[0] ?? '';
}

/**
 * `start` (stage embed): begin on that boss (else the first) and keep nothing in localStorage. `counted`: the build
 * has the counters, so the hero keeps room for their two lines from the start (the buttons never move when they land).
 */
export function createBossSelect(
  groups: readonly SelectGroupView[], handlers: BossSelectHandlers, start?: string | null, counted = false,
): BossSelect {
  const entries = groups.flatMap((g) => g.entries.map((e) => ({ ...e, group: g.name })));
  const ids = entries.map((e) => e.id);
  const remember = start === undefined;
  let current = savedBoss(ids, () => (remember ? localStorage.getItem(SELECTED_KEY) : start));

  // Hero: two stacked text layers cross-fade; the buttons stay put.
  const layer = (): { el: HTMLElement; kicker: HTMLElement; name: HTMLElement; detail: HTMLElement; count: HTMLElement; views: HTMLElement } => {
    const kicker = h('div', { class: 'kicker' }), name = h('h1', { class: 'name' }), detail = h('div', { class: 'detail' });
    const count = h('div', { class: 'count' }), views = h('div', { class: 'count' });
    return { el: h('div', { class: 'text' }, kicker, name, detail, count, views), kicker, name, detail, count, views };
  };
  let counts: FightCounts | null = null;
  const texts = [layer(), layer()];
  let shown = 0;
  const setup = h('button', { class: 'primary big', text: 'Set up fight', title: 'Pick gear and options (Enter)', onclick: () => handlers.setup(current) });
  const quick = h('button', { class: 'big', text: 'Quick start', title: 'Start at once with the last setup', onclick: () => handlers.quick(current) });
  const hero = h('div', { class: counted ? 'rl-sel-hero counted' : 'rl-sel-hero' }, h('div', { class: 'texts' }, texts[0]!.el, texts[1]!.el), h('div', { class: 'actions' }, setup, quick));

  const prev = h('button', { class: 'rl-sel-chev prev', title: 'Previous boss (Left)', 'aria-label': 'Previous boss', onclick: () => handlers.step(-1) });
  const next = h('button', { class: 'rl-sel-chev next', title: 'Next boss (Right)', 'aria-label': 'Next boss', onclick: () => handlers.step(1) });

  // Dock: a label per group and a portrait card per boss, all of them on screen.
  const labels = groups.map((g) => h('div', { class: 'rl-sel-group', text: g.name }));
  const cards = entries.map((e) =>
    h('button', {
      class: e.unfinished ? 'rl-sel-card unfinished' : 'rl-sel-card', title: e.unfinished ? `${e.name} (unfinished)` : e.name,
      'aria-label': e.name,
      onclick: () => {
        if (e.id === current) handlers.setup(e.id);
        else handlers.focus(e.id);
      },
    }),
  );
  const dock = h('div', { class: 'rl-sel-dock' }, ...labels, ...cards);
  // The root lets clicks on the stage through to the game canvas (inline beats the "#ui > *" rule).
  const el = h('div', { class: 'rl-sel', style: 'pointer-events:none' }, hero, prev, next, dock);

  const paint = (id: string, fade: boolean): void => {
    const i = ids.indexOf(id);
    const e = entries[i];
    if (!e) return;
    const t = texts[fade ? 1 - shown : shown]!;
    t.kicker.textContent = e.group;
    t.name.textContent = e.name;
    t.detail.textContent = e.detail;
    t.count.textContent = counts ? countLine(counts, id) : '';
    t.views.textContent = counts ? viewsLine(counts) : '';
    if (fade) shown = 1 - shown;
    texts.forEach((x, k) => x.el.classList.toggle('on', k === shown));
    cards.forEach((c, k) => {
      c.classList.toggle('on', k === i);
      c.setAttribute('aria-current', k === i ? 'true' : 'false');
    });
  };
  paint(current, false);

  return {
    el,
    get selected() {
      return current;
    },
    setFront(id) {
      if (id === current || !ids.includes(id)) return;
      current = id;
      try {
        if (remember) localStorage.setItem(SELECTED_KEY, id);
      } catch {
        // Not kept: fine.
      }
      paint(id, true);
    },
    layout(width, height) {
      // Label widths as drawn (0 while hidden: the estimate).
      const specs = groups.map((g, i) => ({ count: g.entries.length, label: labels[i]!.scrollWidth || estimateLabel(g.name) }));
      const d = dockLayout(width, height, specs);
      dock.style.height = `${d.view}px`;
      d.groups.forEach((g, i) => Object.assign(labels[i]!.style, { left: `${g.x}px`, top: `${g.y}px` }));
      d.cards.forEach((c, i) => Object.assign(cards[i]!.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${d.card}px`, height: `${d.card}px` }));
      const { text: box, stage } = stageLayout(width, height, d.view);
      Object.assign(hero.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px` });
      const ch = chevronLayout(stage);
      for (const [b, r] of [[prev, ch.prev], [next, ch.next]] as const) {
        Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      }
      return stage;
    },
    setPortrait(id, image) {
      const card = cards[ids.indexOf(id)];
      if (!card) return;
      image.className = 'portrait';
      card.replaceChildren(image);
    },
    setCounts(c) {
      counts = c;
      texts[shown]!.count.textContent = c ? countLine(c, current) : '';
      texts[shown]!.views.textContent = c ? viewsLine(c) : '';
      entries.forEach((e, k) => {
        const base = e.unfinished ? `${e.name} (unfinished)` : e.name;
        cards[k]!.title = c ? `${base} - ${fightsText(c.bosses[e.id] ?? 0)}` : base;
      });
    },
    show(on) {
      el.style.display = on ? '' : 'none';
    },
  };
}
