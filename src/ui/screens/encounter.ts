// Encounters dialog (list + Configure / Enter) and the encounter setup modal (docs/setup-ui.md 3): the character
// column (equipment, inventory, rune pouch, spellbook, presets and import / export), the middle tabs (Items - the
// bank-style item grid - then skills, quick prayers, style, magic) with the setup summary, and the boss's options.

import {
  INVENTORY_SIZE, PRAYERS, RUNE_POUCH_IDS, SPELLBOOKS, spellRow,
  type Assets, type EncounterInfo, type EncounterOptionDef, type EncounterVariant, type EncounterOptions, type EquipSlot, type ItemStack,
  type ItemTables, type Loadout, type Prayer, type Renderer, type Skill, type StartRequest,
} from '../../shared';
import { PRAYER_GLOW, PRAYER_ICON, SKILL_ICON, TAB_ICON, WORN_ICON } from '../draw/ids';
import { createSpriteCache, type SpriteCache } from '../draw/sprites';
import { asExternal, boostDetail, buildCatalogue, enumerateObjs, nameWords, normalise, search, searchExternal, type CatalogueEntry } from './catalogue';
import { achievementStore } from '../../achievements/store';
import { ACHIEVEMENTS } from '../../content/achievements';
import { createTaskList } from './achievements';
import { h } from './dom';
import { autocastChoices, clampPouchQty, POUCH_MAX, POUCH_RUNES, pouchTypes, runeLabel, withAutocast, withPouch, withSpellbook } from './magicSetup';
import { boostedLevels, boostGroups, clampLevel, combatLevel, setQuantity, setupWarnings, wornTotals } from './loadoutCalc';
import { readSaved, removeSaved, saveLoadout, toLoadout, type KeyStore } from './savedLoadouts';
import { DOLL, encounterLoadouts, loadoutItemIds, takeOff, wear } from './bank';
import { bankFacts } from './bankItems';
import { createGear, type SlotRef } from './bankScreen';
import { exportSetup, importSetup, slotForWearPos, unknownIds, withAllStats } from './setups';

/** window.localStorage, or null where the page may not use it. */
function localStore(): KeyStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Defaults of an encounter's options. */
export function defaultOptions(info: EncounterInfo): EncounterOptions {
  return Object.fromEntries(info.options.map((o) => [o.id, o.default]));
}

/**
 * What the setup screen shows once a variant is chosen: that variant's presets and the options it keeps, and
 * a start request that carries the variant's value.
 */
export function variantInfo(info: EncounterInfo, v: EncounterVariant): EncounterInfo {
  const optionId = info.variants?.optionId;
  const hide = new Set([...(v.hide ?? []), ...(optionId ? [optionId] : [])]);
  const { variants: _, ...rest } = info;
  return { ...rest, subtitle: v.subtitle ?? `${v.label} - ${info.subtitle}`, presets: v.presets, options: info.options.filter((o) => !hide.has(o.id)) };
}

/** Options with the chosen variant's value set (start request, replays and restart keep it). */
export function withVariant(info: EncounterInfo, v: EncounterVariant, options: EncounterOptions): EncounterOptions {
  return info.variants ? { ...options, [info.variants.optionId]: v.value } : options;
}

/** Each setup screen an encounter can show: one per variant, or the encounter itself. */
export function setupViews(info: EncounterInfo): EncounterInfo[] {
  return info.variants ? info.variants.list.map((v) => variantInfo(info, v)) : [info];
}

/** The variant a key picks in the chooser, if any. */
export function variantForKey(info: EncounterInfo, key: string): EncounterVariant | undefined {
  return info.variants?.list.find((v) => v.key.toLowerCase() === key.toLowerCase());
}

/**
 * The variant chooser shown before the setup screen (Ocellus "Phase 1" / "Phase 4"): one button per variant,
 * its key picks it; Esc closes through the ui's close key. done(null) = cancelled.
 */
export function createVariantChooser(info: EncounterInfo, done: (v: EncounterVariant | null) => void): HTMLElement {
  const list = info.variants?.list ?? [];
  const id = `rl-setup-${++uid}`;
  const modal = h(
    'div',
    { class: 'rl-setup chooser', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `${id}-title`, tabindex: -1 },
    h(
      'header',
      {},
      h('h2', { id: `${id}-title`, text: info.name }),
      h('span', { class: 'sub', text: info.variants?.title ?? '' }),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn icon close', text: 'X', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => done(null) }),
    ),
    h(
      'div',
      { class: 'picks' },
      ...list.map((v) =>
        h(
          'button',
          { class: 'pick', title: `${v.label} (${v.key})`, onclick: () => done(v) },
          h('span', { class: 'key', text: v.key }),
          h('span', { class: 'nm' }, h('b', { text: v.label }), v.help ? h('span', { text: v.help }) : null),
        ),
      ),
    ),
  );
  modal.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const v = variantForKey(info, e.key);
    if (!v) return;
    e.preventDefault();
    e.stopPropagation();
    done(v);
  });
  setTimeout(() => modal.isConnected && modal.focus(), 0);
  return h('div', { class: 'rl-setup-backdrop' }, modal);
}

/** Option sections in display order with their plain titles. */
export const OPTION_SECTIONS: readonly { readonly id: EncounterOptionDef['section']; readonly title: string }[] = [
  { id: 'preparation', title: 'Fight start' },
  { id: 'mechanics', title: 'Boss mechanics' },
  { id: 'extra', title: 'Extra' },
];

/** Non-empty sections; in each, the choices come first so the toggles pair up two to a row with no gaps. */
export function optionSections(opts: readonly EncounterOptionDef[], extraTitle?: string): { id: EncounterOptionDef['section']; title: string; choices: EncounterOptionDef[]; toggles: EncounterOptionDef[] }[] {
  return OPTION_SECTIONS.map((s) => {
    const list = opts.filter((o) => o.section === s.id);
    return { id: s.id, title: s.id === 'extra' && extraTitle ? extraTitle : s.title, choices: list.filter((o) => o.kind === 'choice'), toggles: list.filter((o) => o.kind === 'toggle') };
  }).filter((s) => s.choices.length + s.toggles.length > 0);
}

/** A choice short enough to share its row with another (Sol's modifier tiers: Off / I / II / III). */
export function compactChoice(o: EncounterOptionDef): boolean {
  return o.kind === 'choice' && o.label.length <= 11 && o.choices.length <= 4 && o.choices.every((c) => c.length <= 3);
}

/** How many of the rows (their bottom edges) end below a scroll box's visible bottom: the scroll cue's count. */
export function rowsBelow(viewBottom: number, bottoms: readonly number[]): number {
  return bottoms.filter((b) => b > viewBottom + 1).length;
}

/**
 * A scroll cue at the foot of a scroll box: a fade with "N more below" while rows are hidden under it, gone at the
 * end. The cue is a sticky last child, so it stays on the box's bottom edge and takes no room.
 */
export function addScrollCue(box: HTMLElement, rows: () => readonly HTMLElement[]): void {
  const cue = h('div', { class: 'cue', 'aria-hidden': 'true' }, h('span'));
  box.append(cue);
  const update = (): void => {
    const bottom = box.getBoundingClientRect().bottom;
    const n = rowsBelow(bottom, rows().map((r) => r.getBoundingClientRect().bottom));
    cue.classList.toggle('on', n > 0);
    cue.firstElementChild!.textContent = n > 0 ? `${n} more below - scroll` : '';
  };
  box.addEventListener('scroll', update, { passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(update).observe(box);
  requestAnimationFrame(update);
}

/** Ids of the options whose value differs from the default. */
export function changedOptions(info: EncounterInfo, options: EncounterOptions): string[] {
  return info.options.filter((o) => options[o.id] !== undefined && options[o.id] !== o.default).map((o) => o.id);
}

/** Hover text of an option: what it does, then its default. */
export function optionTip(o: EncounterOptionDef): string {
  const def = o.kind === 'toggle' ? (o.default ? 'On' : 'Off') : o.default;
  return `${o.help ? `${o.help} ` : ''}Default: ${def}.`;
}

/** An empty loadout with 99s (used when an encounter has no presets). */
export function emptyLoadout(): Loadout {
  return withAllStats({ name: 'Empty', equipment: {}, inventory: new Array(INVENTORY_SIZE).fill(null), stats: {} as Loadout['stats'], unlocks: { deadeyeMysticVigour: false } }, 99);
}

/** Item ids in the encounter's presets and the current loadout (listed first on an empty search). */
export function presetItemIds(info: EncounterInfo, current: Loadout): Set<number> {
  const ids = new Set<number>();
  for (const l of [...info.presets, current]) {
    for (const s of Object.values(l.equipment)) if (s) ids.add(s.id);
    for (const s of l.inventory) if (s) ids.add(s.id);
  }
  return ids;
}

export { DOLL };

/** Prayer book cells in book order; with the unlock, Deadeye and Mystic Vigour take Eagle Eye's and Mystic Might's cells. */
export function prayerBook(unlocked: boolean): Prayer[] {
  const book = PRAYERS.filter((p) => p !== 'deadeye' && p !== 'mystic_vigour') as Prayer[];
  return unlocked ? book.map((p) => (p === 'eagle_eye' ? 'deadeye' : p === 'mystic_might' ? 'mystic_vigour' : p)) : book;
}

// Quick prayer exclusivity [WIKI Prayer]: two prayers clash when their groups intersect (A attack, S strength,
// D defence, R ranged, M magic, O overhead). Ranged and magic prayers also turn off melee attack/strength ones.
const PRAYER_GROUPS: Partial<Record<Prayer, string>> = {
  thick_skin: 'D', rock_skin: 'D', steel_skin: 'D',
  clarity_of_thought: 'A', improved_reflexes: 'A', incredible_reflexes: 'A',
  burst_of_strength: 'S', superhuman_strength: 'S', ultimate_strength: 'S',
  sharp_eye: 'ASRM', hawk_eye: 'ASRM', eagle_eye: 'ASRM', deadeye: 'ASRM',
  mystic_will: 'ASRM', mystic_lore: 'ASRM', mystic_might: 'ASRM', mystic_vigour: 'ASRM',
  chivalry: 'ASDRM', piety: 'ASDRM', rigour: 'ASDRM', augury: 'ASDRM',
  protect_from_magic: 'O', protect_from_missiles: 'O', protect_from_melee: 'O', retribution: 'O', redemption: 'O', smite: 'O',
};

/** Toggle a quick prayer, turning off the ones it clashes with. */
export function toggleQuickPrayer(list: readonly Prayer[], p: Prayer): Prayer[] {
  if (list.includes(p)) return list.filter((x) => x !== p);
  const g = PRAYER_GROUPS[p] ?? '';
  return [...list.filter((x) => !(PRAYER_GROUPS[x] ?? '').split('').some((c) => g.includes(c))), p];
}

/** Unarmed combat styles [WIKI Combat_Options]. */
const UNARMED: readonly { name: string; sub: string }[] = [
  { name: 'Punch', sub: 'Crush, Accurate' }, { name: 'Kick', sub: 'Crush, Aggressive' }, { name: 'Block', sub: 'Crush, Defensive' },
];

const SKILL_NAME: Record<Skill, string> = {
  attack: 'Attack', strength: 'Strength', defence: 'Defence', ranged: 'Ranged', magic: 'Magic', prayer: 'Prayer', hitpoints: 'Hitpoints', agility: 'Agility',
};
/** Two columns, row by row: Attack Strength / Defence Ranged / Magic Prayer / Hitpoints Agility. */
const SKILL_ORDER: readonly Skill[] = ['attack', 'strength', 'defence', 'ranged', 'magic', 'prayer', 'hitpoints', 'agility'];

interface IconDeps {
  readonly renderer: Renderer;
  readonly assets: Assets;
  readonly items: ItemTables;
  /** Heading of the 'extra' section (the add-on's); absent = Extra. */
  readonly extraTitle?: string;
  /** Every registered encounter: their presets fill the bank's "In loadouts" section (absent = this one). */
  readonly encounters?: readonly EncounterInfo[];
}

// --- catalogue (built once per assets + item tables) -------------------------------------------------------

const built = new WeakMap<Assets, WeakMap<ItemTables, Promise<CatalogueEntry[]>>>();

function loadCatalogue(d: IconDeps, extra: Iterable<number>): Promise<CatalogueEntry[]> {
  let inner = built.get(d.assets);
  if (!inner) built.set(d.assets, (inner = new WeakMap()));
  let p = inner.get(d.items);
  if (!p) {
    p = (async () => {
      // Any obj id pulls in the whole obj config group (whip 4151).
      await d.assets.require({ objs: [4151], textures: false }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 0));
      const objs = new Map(enumerateObjs((id) => d.assets.obj(id)).map((o) => [o.id, o]));
      for (const id of [...d.items.ids(), ...extra]) {
        const o = d.assets.obj(id);
        if (o && !objs.has(id)) objs.set(id, o);
      }
      return buildCatalogue(objs.values(), d.items);
    })();
    inner.set(d.items, p);
  }
  return p;
}

// --- icons ----------------------------------------------------------------------------------------------

interface Painter {
  readonly canvas: HTMLCanvasElement;
  readonly objId?: number;
  paint(): boolean;
}

/** Paints item icons and sprites into canvases; loads missing objs in one batch per 100 ms and retries. */
function createIcons(d: IconDeps) {
  const sprites: SpriteCache = createSpriteCache(d.assets);
  const pending = new Set<Painter>();
  const want = new Set<number>();
  let batch: ReturnType<typeof setTimeout> | null = null;
  let retry: ReturnType<typeof setInterval> | null = null;
  const run = (): void => {
    for (const p of [...pending]) if (!p.canvas.isConnected || p.paint()) pending.delete(p);
    if (!pending.size && retry) {
      clearInterval(retry);
      retry = null;
    }
  };
  // Icons load per cell drawn (def + inventory model only); a failed batch is asked again up to 3 times.
  const tries = new Map<number, number>();
  const queue = (p: Painter, objId?: number): void => {
    pending.add(p);
    if (objId !== undefined && (tries.get(objId) ?? 0) < 3) want.add(objId);
    batch ??= setTimeout(() => {
      batch = null;
      const icons = [...want];
      want.clear();
      if (!icons.length) return;
      for (const i of icons) tries.set(i, (tries.get(i) ?? 0) + 1);
      void d.assets.require({ icons }).then(run, () => {
        run();
        for (const p of pending) if (p.objId !== undefined && icons.includes(p.objId)) queue(p, p.objId);
      });
    }, 100);
    retry ??= setInterval(run, 500);
  };
  const sprite = (id: number, index = 0, alpha = 1): HTMLCanvasElement => {
    const c = h('canvas', { width: 1, height: 1 });
    const p: Painter = {
      canvas: c,
      paint: () => {
        const f = sprites.frame(id, index);
        if (!f) return false;
        c.width = f.width;
        c.height = f.height;
        const g = c.getContext('2d');
        if (g) {
          g.globalAlpha = alpha;
          g.drawImage(f, 0, 0);
        }
        return true;
      },
    };
    if (!p.paint()) queue(p);
    return c;
  };
  /** 36x32 item icon; the silhouette sprite (dim) until it loads, else a faint box. */
  const item = (id: number, qty: number, silhouette?: number): HTMLCanvasElement => {
    const c = h('canvas', { width: 36, height: 32 });
    const g = c.getContext('2d');
    const p: Painter = {
      canvas: c,
      objId: id,
      paint: () => {
        const icon = d.renderer.itemIcon(id, qty);
        if (!g) return true;
        g.clearRect(0, 0, 36, 32);
        c.classList.toggle('sil', !icon);
        if (icon) {
          g.globalAlpha = 1;
          g.drawImage(icon, 0, 0);
          return true;
        }
        const f = silhouette !== undefined ? sprites.frame(silhouette) : null;
        if (f) {
          g.globalAlpha = 0.45;
          g.drawImage(f, Math.round((36 - f.width) / 2), Math.round((32 - f.height) / 2));
        } else {
          g.globalAlpha = 1;
          g.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          g.strokeRect(9.5, 7.5, 17, 17);
        }
        return false;
      },
    };
    if (!p.paint()) queue(p, id);
    return c;
  };
  /** Worn-slot outline, brightened by CSS (the cache sprite is dark grey). */
  const silhouette = (id: number, alpha = 0.45): HTMLCanvasElement => {
    const c = sprite(id, 0, alpha);
    c.classList.add('sil');
    return c;
  };
  const prefetch = (ids: readonly number[]): void => {
    if (ids.length) void d.assets.require({ icons: ids }).catch(() => undefined);
  };
  return { sprite, silhouette, item, prefetch };
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function glyph(path: string): SVGSVGElement {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('width', '16');
  s.setAttribute('height', '16');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.6');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  s.append(p);
  return s;
}
const ICON_IMPORT = 'M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 13.5h11';
const ICON_EXPORT = 'M8 10V2M4.5 5.5 8 2l3.5 3.5M2.5 13.5h11';
const ICON_CHEVRON = 'M4 6l4 4 4-4';

// --- encounters dialog ------------------------------------------------------------------------------------

/** Menu > Encounters: pick a boss; Enter starts with the last loadout, Configure opens the modal. */
export function createEncountersDialog(
  encounters: readonly EncounterInfo[],
  handlers: { enter(info: EncounterInfo): void; configure(info: EncounterInfo): void; lobby(): void; close(): void },
): HTMLElement {
  const detail = h('div', { style: 'padding:12px 18px' });
  const show = (info: EncounterInfo): void => {
    detail.replaceChildren(
      h('h2', { text: info.name, style: 'margin:0;color:#e8c88a' }),
      h('div', { class: 'rl-hint', text: info.subtitle }),
      h('div', { style: 'display:flex;gap:6px;margin:8px 0' }, ...info.tags.map((t) => h('span', { class: 'rl-tag', text: t.toUpperCase() }))),
      h('div', { style: 'display:flex;gap:8px;margin-top:16px' }, h('button', { text: 'Configure', onclick: () => handlers.configure(info) }), h('button', { class: 'primary', text: 'Enter', onclick: () => handlers.enter(info) })),
    );
  };
  // The picked boss stays highlighted; a double click enters it at once.
  const rows = encounters.map((e) =>
    h('button', { title: 'Double-click to enter', onclick: () => pick(e), ondblclick: () => handlers.enter(e) }, h('div', { text: e.name }), h('div', { class: 'rl-hint', text: e.subtitle })),
  );
  const pick = (info: EncounterInfo): void => {
    rows.forEach((r, i) => r.classList.toggle('on', encounters[i] === info));
    show(info);
  };
  const first = encounters[0];
  if (first) pick(first);
  const list = h(
    'div',
    { class: 'rl-list', style: 'padding:12px' },
    h('div', { class: 'rl-label', text: 'Bosses' }),
    ...rows,
    h('button', { text: 'Return to boss select', onclick: handlers.lobby }),
  );
  return h(
    'div',
    { class: 'rl-backdrop', onclick: (e: Event) => e.target === e.currentTarget && handlers.close() },
    h(
      'div',
      { class: 'rl-modal' },
      h('header', {}, h('h2', { text: 'Encounters' }), h('button', { class: 'x', text: 'X', onclick: handlers.close })),
      h('div', { class: 'cols', style: 'grid-template-columns:260px 1fr' }, list, detail),
    ),
  );
}

// --- the setup modal ---------------------------------------------------------------------------------------

let uid = 0;

/** The encounter modal. Resolves through done(): the start request, or null on Cancel / close. */
export function createEncounterModal(info: EncounterInfo, last: Loadout | null, deps: IconDeps, done: (req: StartRequest | null) => void): HTMLElement {
  const id = `rl-setup-${++uid}`;
  const icons = createIcons(deps);
  const nameOf = (i: number): string => deps.assets.obj(i)?.name ?? `Item ${i}`;
  const slotOf = (i: number): EquipSlot | null => {
    const c = deps.items.combat(i);
    if (c) return c.slot;
    const pos = deps.assets.obj(i)?.wearPos1;
    return pos !== undefined && pos >= 0 ? slotForWearPos(pos) : null;
  };

  let loadout: Loadout = last ?? info.presets[0] ?? emptyLoadout();
  let presetName: string | null = info.presets.some((p) => p === loadout) ? loadout.name : last ? null : loadout.name;
  let edited = false;
  const options: Record<string, boolean | string> = { ...defaultOptions(info) };
  let boosts = new Set<number>();
  let catalogue: CatalogueEntry[] | null = null;
  const ext = asExternal(deps.items);
  const memo = new Map<number, CatalogueEntry>();
  let playerTab: 'items' | 'skills' | 'prayers' | 'style' | 'magic' = 'items';
  let popover: HTMLElement | null = null;

  const setLoadout = (l: Loadout, isEdit = true): void => {
    loadout = l;
    if (isEdit) edited = true;
    renderGear();
    renderPlayer();
    renderSummary();
  };
  const status = h('div', { class: 'status', role: 'status' });
  const say = (text: string): void => void (status.textContent = text);

  const closePopover = (): boolean => {
    if (!popover) return false;
    popover.remove();
    popover = null;
    return true;
  };
  /** Place a popover menu under (or beside) an anchor, inside the modal. */
  const openPopover = (el: HTMLElement, anchor: HTMLElement, below = true): void => {
    closePopover();
    popover = el;
    modal.append(el);
    const m = modal.getBoundingClientRect();
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const hgt = el.offsetHeight;
    const left = below ? r.left - m.left : r.right - m.left + 4;
    const top = below ? r.bottom - m.top + 4 : r.top - m.top;
    el.style.left = `${Math.max(8, Math.min(left, m.width - w - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(top, m.height - hgt - 8))}px`;
    (el.querySelector('button, input') as HTMLElement | null)?.focus();
  };

  // --- panel A: gear ------------------------------------------------------------------------------------

  const nameBox = h('div', { class: 'lname' });
  const renderName = (): void => {
    const btn = h('button', { text: loadout.name, title: 'Rename loadout' });
    btn.onclick = () => {
      const input = h('input', { value: loadout.name, 'aria-label': 'Loadout name', maxlength: 40 });
      const commit = (): void => {
        const v = input.value.trim();
        if (v && v !== loadout.name) loadout = { ...loadout, name: v };
        renderName();
      };
      input.onblur = commit;
      input.onkeydown = (e) => {
        if (e.key === 'Enter') input.blur();
        if (e.key === 'Escape') {
          e.stopPropagation();
          input.value = loadout.name;
          input.blur();
        }
      };
      nameBox.replaceChildren(input, h('small', { text: `Combat ${combatLevel(loadout.stats)}` }));
      input.focus();
      input.select();
    };
    nameBox.replaceChildren(
      h('div', { style: 'display:flex;align-items:baseline;gap:4px;min-width:0' }, btn, edited && presetName ? h('span', { class: 'edited', text: '(edited)' }) : null),
      h('small', { text: `Combat ${combatLevel(loadout.stats)}` }),
    );
  };

  const presetsBtn = h('button', { class: 'btn presets-btn', 'aria-haspopup': 'menu', title: 'Load a preset' }, h('span', { text: 'Presets' }), glyph(ICON_CHEVRON));
  const presetRow = (l: Loadout, label: string): HTMLElement => {
    const w = l.equipment.weapon;
    const sub = [l.equipment.body, l.equipment.ammo].filter((s): s is ItemStack => !!s).map((s) => nameOf(s.id)).join(', ');
    return h(
      'button',
      {
        role: 'menuitem',
        onclick: () => {
          closePopover();
          presetName = l.name;
          edited = false;
          boosts = new Set();
          setLoadout(l, false);
          say(`Loaded preset ${l.name}.`);
        },
      },
      w ? icons.item(w.id, w.qty, WORN_ICON.weapon) : icons.silhouette(WORN_ICON.weapon),
      h('div', { class: 'nm' }, h('div', { text: label }), h('span', { text: sub || 'No body or ammo' })),
      presetName === l.name && !edited ? h('span', { class: 'tick', text: 'v', 'aria-label': 'loaded' }) : null,
    );
  };
  const openPresets = (): void => {
    const lastUsed = last && !info.presets.includes(last) ? [{ l: last, label: 'Last used' }] : [];
    const rows = [...lastUsed, ...info.presets.map((l) => ({ l, label: l.name })), { l: { ...emptyLoadout(), name: 'Empty' }, label: 'Empty, all 99' }];
    const mine = saved.map((s) =>
      h(
        'div',
        { class: 'saved' },
        presetRow(toLoadout(s, loadout), s.name),
        h('button', {
          class: 'rm', text: 'x', title: `Remove ${s.name}`, 'aria-label': `Remove ${s.name}`,
          onclick: () => {
            saved = removeSaved(localStore(), s.name);
            refreshFeatured();
            say(`Removed ${s.name} from your loadouts.`);
            openPresets();
          },
        }),
      ),
    );
    const menu = h(
      'div',
      { class: 'menu presets', role: 'menu' },
      ...(mine.length ? [h('div', { class: 'mgrp', text: 'Your loadouts' }), ...mine, h('div', { class: 'mgrp', text: 'Presets' })] : []),
      ...rows.map(({ l, label }) => presetRow(l, label)),
    );
    openPopover(menu, presetsBtn);
  };
  presetsBtn.onclick = () => (popover?.classList.contains('presets') ? void closePopover() : openPresets());

  // Import: a paste box (a framed page may not read the clipboard); a clipboard read only prefills it.
  let saved = readSaved(localStore());
  const importText = (text: string): boolean => {
    const l = importSetup(text, loadout);
    if (!l) {
      say('That is not a wiki loadout or an Inventory Setups export.');
      return false;
    }
    closePopover();
    saved = saveLoadout(localStore(), l);
    refreshFeatured();
    presetName = l.name;
    edited = false;
    setLoadout(l, false);
    const unknown = unknownIds(l, deps.items);
    say(unknown.length
      ? `Imported ${l.name}; not in the sim's items (no effect): ${unknown.map((i) => { const n = deps.assets.obj(i)?.name; return n ? `${n} (${i})` : `item ${i}`; }).join(', ')}.`
      : `Imported ${l.name} and saved it to your loadouts.`);
    return true;
  };
  const importTitle = 'Import a wiki DPS calculator loadout or an Inventory Setups export';
  const importBtn = h('button', { class: 'btn icon import-btn', title: importTitle, 'aria-label': importTitle }, glyph(ICON_IMPORT));
  importBtn.onclick = () => {
    if (popover?.classList.contains('import')) return void closePopover();
    const area = h('textarea', { id: `${id}-paste`, spellcheck: 'false', placeholder: '{"setup":{"inv":[...],"eq":[...],"name":"..."}}' });
    area.onpaste = () => setTimeout(() => importText(area.value), 0);
    area.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        e.stopPropagation();
        importText(area.value);
      }
    };
    const box = h(
      'div',
      { class: 'menu import', role: 'dialog', 'aria-label': 'Import loadout' },
      h('label', { for: `${id}-paste`, text: 'Paste a wiki loadout or Inventory Setups export' }),
      area,
      h('div', { class: 'row' }, h('span', { text: 'Ctrl+Enter' }), h('button', { text: 'Import', onclick: () => importText(area.value) })),
    );
    openPopover(box, importBtn);
    area.focus();
    void Promise.resolve()
      .then(() => navigator.clipboard.readText())
      .then((t) => {
        if (!area.value && importSetup(t, loadout)) area.value = t;
      })
      .catch(() => undefined);
  };
  const exportBtn = h('button', { class: 'btn icon', title: 'Export to clipboard', 'aria-label': 'Export to clipboard' }, glyph(ICON_EXPORT));
  exportBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(exportSetup(loadout));
      say(`Copied ${loadout.name} as an Inventory Setup.`);
    } catch {
      say('Clipboard access was refused.');
    }
  };

  /** Rune pouch contents: up to 3 (rune pouch) or 4 (divine) runes with a quantity each, saved on `loadout.runePouch`. */
  const pouchEditor = (anchor: HTMLElement, pouchId: number): void => {
    const types = pouchTypes(pouchId);
    const cur = loadout.runePouch ?? [];
    const rows = Array.from({ length: types }, (_, i) => {
      const sel = h('select', { 'aria-label': `Rune ${i + 1}` }, h('option', { value: '0', text: 'Empty' }), ...POUCH_RUNES.map((r) => h('option', { value: String(r), text: runeLabel(r) })));
      sel.value = String(cur[i]?.id ?? 0);
      const qty = h('input', { type: 'text', inputmode: 'numeric', value: cur[i]?.qty ?? '', 'aria-label': `Rune ${i + 1} quantity`, placeholder: 'Qty' });
      return { sel, qty };
    });
    const save = (): void => {
      const list = rows.map((r) => ({ id: Number(r.sel.value), qty: clampPouchQty(Number(r.qty.value.replace(/[^0-9]/g, '')) || POUCH_MAX) }));
      closePopover();
      setLoadout(withPouch(loadout, list.filter((r) => r.id > 0), types));
      say('Rune pouch updated.');
    };
    const body = h('div', { class: 'menu rp', role: 'dialog', 'aria-label': 'Rune pouch' }, h('div', { class: 'dim', style: 'padding:4px 10px;font-size:12px', text: `Up to ${types} runes, ${POUCH_MAX.toLocaleString('en-US')} each` }));
    for (const r of rows) {
      r.qty.onkeydown = (e) => e.key === 'Enter' && (e.preventDefault(), e.stopPropagation(), save());
      body.append(h('div', { class: 'qty' }, r.sel, r.qty));
    }
    body.append(h('div', { class: 'qty' }, h('button', { class: 'btn sm', text: 'Save', style: 'width:auto', onclick: save }), h('button', { class: 'btn sm', text: 'Cancel', style: 'width:auto', onclick: () => closePopover() })));
    openPopover(body, anchor, false);
  };

  const wearRules = {
    slotOf,
    isTwoHanded: (i: number) => deps.items.combat(i)?.twoHanded ?? deps.assets.obj(i)?.wearPos2 === 5,
  };
  const slotMenu = (t: Exclude<SlotRef, { kind: 'pouch' }>, anchor: HTMLElement): void => {
    const stack = t.kind === 'equip' ? loadout.equipment[t.slot] : loadout.inventory[t.index];
    if (!stack) return gear.select(t);
    const stackable = deps.assets.obj(stack.id)?.stackable ?? false;
    const items: HTMLElement[] = [
      h('div', { class: 'dim', style: 'padding:4px 10px;font-size:12px', text: nameOf(stack.id) }),
      ...(RUNE_POUCH_IDS.has(stack.id)
        ? [
            h('div', { class: 'dim', style: 'padding:0 10px 4px;font-size:12px', text: loadout.runePouch?.length ? loadout.runePouch.map((r) => `${nameOf(r.id)} x${r.qty}`).join(', ') : 'Empty' }),
            h('button', { text: 'Edit runes...', onclick: () => pouchEditor(anchor, stack.id) }),
          ]
        : []),
      h('button', { text: 'Replace...', onclick: () => (closePopover(), gear.select(t)) }),
      h('button', { text: 'Remove', onclick: () => (closePopover(), setLoadout(setQuantity(loadout, t, 0)), say(`${nameOf(stack.id)} removed.`)) }),
    ];
    const edit = (r: { loadout: Loadout; note: string | null }): void => {
      closePopover();
      setLoadout(r.loadout);
      say(r.note ?? '');
    };
    if (t.kind === 'equip') items.push(h('button', { text: 'Take off', onclick: () => edit(takeOff(loadout, t.slot, (i) => deps.assets.obj(i)?.stackable ?? false)) }));
    else if (slotOf(stack.id)) items.push(h('button', { text: 'Wear', onclick: () => edit(wear(loadout, { kind: 'inventory', index: t.index }, wearRules)) }));
    else {
      items.push(
        h('button', {
          text: 'Fill empty inventory slots',
          onclick: () => {
            closePopover();
            setLoadout({ ...loadout, inventory: loadout.inventory.map((s) => s ?? { id: stack.id, qty: 1 }) });
          },
        }),
      );
    }
    if (stackable) {
      const q = h('input', { type: 'text', inputmode: 'numeric', value: stack.qty, 'aria-label': 'Quantity' });
      const set = (): void => {
        const n = Number(q.value.replace(/[^0-9]/g, ''));
        closePopover();
        if (n > 0) setLoadout(setQuantity(loadout, t, n));
      };
      q.onkeydown = (e) => e.key === 'Enter' && (e.preventDefault(), e.stopPropagation(), set());
      items.push(h('div', { class: 'qty' }, h('span', { text: 'Quantity' }), q, h('button', { class: 'btn sm', text: 'Set', style: 'width:auto', onclick: set })));
    }
    openPopover(h('div', { class: 'menu', role: 'menu' }, ...items), anchor, false);
  };

  // The item grid lists every catalogue entry plus the encounters' own items (Other); ids collapsed into a listed
  // entry (LMS copies of the whip) count as that entry.
  const canon = (i: number): number => ext?.entry?.(i)?.id ?? i;
  const featuredIds = (): Set<number> => new Set([...loadoutItemIds([...encounterLoadouts(deps.encounters ?? [info]), ...info.presets, ...saved])].map(canon));
  let featured = featuredIds();
  let listed: { featured: ReadonlySet<number>; entries: CatalogueEntry[] } | null = null;
  const otherEntry = (i: number): CatalogueEntry => {
    const name = nameOf(i);
    return { id: i, base: name, variant: '', name, category: 'other', slot: null, twoHanded: false, stackable: deps.assets.obj(i)?.stackable ?? false, known: false, detail: 'An encounter item', words: nameWords(name), norm: normalise(name) };
  };
  const entries = (): CatalogueEntry[] | null => {
    if (listed?.featured === featured) return listed.entries;
    const all = { category: 'all' as const, slot: null };
    const found = ext ? searchExternal(ext, deps.items, '', all, memo).entries : catalogue ? search(catalogue, '', all).entries : null;
    if (!found) return null;
    const have = new Set(found.map((e) => e.id));
    listed = { featured, entries: [...found, ...[...featured].filter((i) => !have.has(i) && deps.assets.obj(i)).map(otherEntry)] };
    return listed.entries;
  };
  let warnings = setupWarnings(loadout, deps.items, nameOf);
  const gear = createGear({
    loadout: () => loadout,
    set: (l, note) => {
      setLoadout(l);
      say(note ?? '');
    },
    say,
    icons,
    entries,
    facts: (e) => bankFacts(deps.items, e.id),
    featured: () => featured,
    nameOf,
    ...wearRules,
    stackable: (i) => deps.assets.obj(i)?.stackable ?? false,
    slotWarnings: (slot) => warnings.filter((w) => w.slot === slot).map((w) => w.text),
    slotMenu,
    openMenu: (el, anchor) => openPopover(el, anchor, false),
    closeMenu: closePopover,
    layer: () => modal,
    showItems: () => {
      if (playerTab !== 'items') showTab('items');
    },
  });
  const refreshFeatured = (): void => {
    featured = featuredIds();
    gear.refresh();
  };
  const renderGear = (): void => {
    warnings = setupWarnings(loadout, deps.items, nameOf);
    renderName();
    gear.update();
  };

  const gearPanel = h(
    'section',
    { class: 'panel gearpanel', 'aria-label': 'Character' },
    h('div', { class: 'phead gear' }, nameBox, presetsBtn, importBtn, exportBtn),
    gear.character,
  );

  // --- panel B: player ----------------------------------------------------------------------------------

  const playerBody = h('div', { class: 'pbody' });
  const tabBtn = (t: typeof playerTab, label: string, spriteId: number): HTMLButtonElement => {
    const b = h('button', { role: 'tab', 'data-tab': t, title: label, 'aria-label': label, 'aria-selected': t === playerTab ? 'true' : 'false', class: t === playerTab ? 'on' : '' }, icons.sprite(spriteId), h('span', { text: label }));
    b.onclick = () => showTab(t);
    return b;
  };
  const tabs = h(
    'div',
    { class: 'tabs', role: 'tablist' },
    tabBtn('items', 'Items', TAB_ICON.inventory), tabBtn('skills', 'Skills', TAB_ICON.skills), tabBtn('prayers', 'Prayers', TAB_ICON.prayer), tabBtn('style', 'Style', TAB_ICON.combat), tabBtn('magic', 'Magic', TAB_ICON.spellbook),
  );
  function showTab(t: typeof playerTab): void {
    playerTab = t;
    tabs.querySelectorAll<HTMLElement>('button').forEach((x) => {
      x.classList.toggle('on', x.dataset.tab === t);
      x.setAttribute('aria-selected', x.dataset.tab === t ? 'true' : 'false');
    });
    renderPlayer();
  }

  const skillsTab = (): HTMLElement[] => {
    const cur = boostedLevels(loadout.stats, [...boosts], deps.items);
    const quick = (n: number): HTMLElement => h('button', { class: 'btn sm', text: `All ${n}`, onclick: () => setLoadout(withAllStats(loadout, n)) });
    const cells = SKILL_ORDER.map((s) => {
      const base = loadout.stats[s];
      const c = cur[s];
      const box = h('input', { type: 'text', inputmode: 'numeric', value: base, 'aria-label': `${SKILL_NAME[s]} base level`, maxlength: 3 });
      const commit = (v: number): void => {
        const n = clampLevel(v);
        if (String(n) !== box.value) {
          box.classList.add('clamped');
          setTimeout(() => box.classList.remove('clamped'), 600);
        }
        box.value = String(n);
        if (n !== loadout.stats[s]) {
          loadout = { ...loadout, stats: { ...loadout.stats, [s]: n } };
          edited = true;
          renderName();
          renderSummary();
          const curNow = boostedLevels(loadout.stats, [...boosts], deps.items)[s];
          curEl.textContent = String(curNow);
          curEl.className = `cur${curNow > n ? ' up' : curNow < n ? ' down' : ''}`;
          if (s === 'prayer') renderPrayerLevelDependents();
        }
      };
      box.onchange = () => commit(Number(box.value));
      box.onkeydown = (e) => {
        const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : e.key === 'PageUp' ? 10 : e.key === 'PageDown' ? -10 : 0;
        if (!step) return;
        e.preventDefault();
        commit(clampLevel(Number(box.value) || base) + step);
        box.select();
      };
      const curEl = h('span', { class: `cur${c > base ? ' up' : c < base ? ' down' : ''}`, text: c, title: 'Current level' });
      return h('div', { class: 'skill', title: SKILL_NAME[s] }, h('span', { class: 'ic' }, icons.sprite(SKILL_ICON[s])), h('span', { class: 'nm' }), curEl, h('span', { class: 'dim', text: '/' }), box);
    });
    const pots = boostGroups(deps.items, nameOf);
    const boostRows = pots.map((g) => {
      const pid = g.id;
      const on = boosts.has(pid);
      const eff = boostDetail(deps.items.consumable(pid));
      const tip = `${g.label}: ${eff}\n${on ? 'Click to drop this preview' : 'Click to preview this boost (levels only; the fight starts boosted by Auto-Prepot)'}${g.also.length ? `\nSame effect: ${g.also.join(', ')}` : ''}`;
      const b = h(
        'button',
        { role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': g.label, title: tip },
        h('span', { class: 'ic' }, icons.item(pid, 1)),
        h('span', { class: 'nm' }, h('span', { text: g.label }), h('span', { class: 'eff', text: eff })),
        h('span', { class: `check${on ? ' on' : ''}` }),
      );
      b.onclick = () => {
        if (on) boosts.delete(pid);
        else boosts.add(pid);
        renderPlayer();
      };
      return b;
    });
    const out: HTMLElement[] = [
      h('div', { class: 'rowh' }, h('span', { class: 'lbl', text: 'Levels' }), h('span', { class: 'qs' }, quick(70), quick(90), quick(99))),
      h('div', { class: 'skills' }, ...cells),
    ];
    if (pots.length) {
      out.push(
        h('div', { class: 'rowh' }, h('span', { class: 'lbl', text: 'Boost preview' }), h('span', { class: 'dim', style: 'font-size:11px', text: 'Preview only - Auto-Prepot drinks the inventory' })),
        h('div', { class: 'boosts' }, ...boostRows),
      );
      addScrollCue(out[out.length - 1]!, () => boostRows);
    }
    return out;
  };

  let renderPrayerLevelDependents = (): void => undefined;
  const prayersTab = (): HTMLElement[] => {
    const grid = h('div', { class: 'pray', role: 'group', 'aria-label': 'Quick prayers' });
    const fill = (): void => {
      grid.replaceChildren(
        ...prayerBook(loadout.unlocks.deadeyeMysticVigour).map((p) => {
          const def = PRAYER_ICON[p];
          const usable = loadout.stats.prayer >= def.level;
          const on = (loadout.quickPrayers ?? []).includes(p) && usable;
          const label = p.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
          const b = h(
            'button',
            { title: usable ? label : `${label}: needs ${def.level} Prayer`, 'aria-label': label, 'aria-pressed': on ? 'true' : 'false', disabled: !usable },
            on ? h('span', { class: 'glow' }, icons.sprite(PRAYER_GLOW)) : null,
            icons.sprite(usable ? def.on : def.off),
          );
          b.onclick = () => {
            loadout = { ...loadout, quickPrayers: toggleQuickPrayer(loadout.quickPrayers ?? [], p) };
            edited = true;
            renderName();
            fill();
          };
          return b;
        }),
      );
    };
    renderPrayerLevelDependents = fill;
    fill();
    const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': loadout.unlocks.deadeyeMysticVigour ? 'true' : 'false', 'aria-label': 'Deadeye and Mystic Vigour unlocked' });
    sw.onclick = () => {
      const unlocked = !loadout.unlocks.deadeyeMysticVigour;
      const swap: Partial<Record<Prayer, Prayer>> = unlocked ? { eagle_eye: 'deadeye', mystic_might: 'mystic_vigour' } : { deadeye: 'eagle_eye', mystic_vigour: 'mystic_might' };
      loadout = { ...loadout, unlocks: { deadeyeMysticVigour: unlocked }, quickPrayers: (loadout.quickPrayers ?? []).map((p) => swap[p] ?? p) };
      edited = true;
      sw.setAttribute('aria-checked', unlocked ? 'true' : 'false');
      fill();
    };
    return [
      h('div', { class: 'rowh' }, h('span', { class: 'lbl', text: 'Quick prayers at start' }), h('button', { class: 'btn sm', text: 'Clear', onclick: () => ((loadout = { ...loadout, quickPrayers: [] }), fill()) })),
      grid,
      h('div', { class: 'toggle' }, h('span', {}, 'Deadeye and Mystic Vigour', helpBtn('Account unlocks: they replace Eagle Eye and Mystic Might in the prayer book.')), sw),
    ];
  };

  const styleTab = (): HTMLElement[] => {
    const w = loadout.equipment.weapon;
    const styles = w ? deps.items.combat(w.id)?.weapon?.styles : undefined;
    const list = styles
      ? styles.map((s) => ({ name: s.name, sub: `${(s.meleeType ?? s.style).replace(/^./, (c) => c.toUpperCase())}, ${s.stance.replace(/^./, (c) => c.toUpperCase())}` }))
      : w ? [] : UNARMED;
    const at = loadout.styleIndex ?? 0;
    return [
      h('div', { class: 'rowh' }, h('span', { class: 'lbl', text: w ? `Style for ${nameOf(w.id)}` : 'Unarmed' })),
      list.length
        ? h(
            'div',
            { class: 'styles', role: 'radiogroup', 'aria-label': 'Combat style' },
            ...list.map((s, i) => {
              const b = h('button', { role: 'radio', 'aria-checked': i === at ? 'true' : 'false', class: i === at ? 'on' : '' }, h('span', { class: 'nm' }, h('b', { text: s.name }), h('span', { text: s.sub })), h('span', { class: `check${i === at ? ' on' : ''}` }));
              b.onclick = () => setLoadout({ ...loadout, styleIndex: i });
              return b;
            }),
          )
        : h('div', { class: 'dim', text: 'The sim has no combat styles for this weapon; it attacks with the first style.' }),
    ];
  };

  const magicTab = (): HTMLElement[] => {
    const book = loadout.spellbook ?? 'standard';
    const w = loadout.equipment.weapon;
    const spells = autocastChoices(loadout, w ? deps.items.combat(w.id)?.weapon?.category ?? null : null);
    const at = loadout.autocast?.spell ?? null;
    const pick = h('select', { 'aria-label': 'Autocast spell', class: 'acast' }, h('option', { value: '0', text: 'None' }), ...spells.map((id) => h('option', { value: String(id), text: `${spellRow(id)?.name ?? id} (level ${spellRow(id)?.level ?? '?'})` })));
    pick.value = String(at ?? 0);
    pick.disabled = !spells.length;
    pick.onchange = () => setLoadout(withAutocast(loadout, Number(pick.value) || null));
    const note = !w ? 'Wield a staff to autocast.' : spells.length ? '' : `${nameOf(w.id)} cannot autocast from this spellbook.`;
    return [
      h('div', { class: 'rowh' }, h('span', { class: 'lbl', text: 'Spellbook' })),
      h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Spellbook' }, ...SPELLBOOKS.map((b) => {
        const el = h('button', { role: 'radio', 'aria-checked': b === book ? 'true' : 'false', class: b === book ? 'on' : '', text: b.charAt(0).toUpperCase() + b.slice(1) });
        el.onclick = () => setLoadout(withSpellbook(loadout, b));
        return el;
      })),
      h('div', { class: 'rowh' }, h('span', { class: 'lbl', text: 'Autocast' })),
      pick,
      h('div', { class: 'dim', style: 'font-size:12px', text: note }),
      h('div', { class: 'dim', style: 'font-size:11px', text: 'Spells use the runes in the inventory and the rune pouch (right-click a pouch).' }),
    ];
  };

  const renderPlayer = (): void => {
    renderPrayerLevelDependents = () => undefined;
    playerBody.classList.toggle('items', playerTab === 'items');
    playerBody.classList.toggle('stack', playerTab === 'skills');
    // The Items tab is one element kept for the whole modal (its grid, search and scroll stay put).
    if (playerTab === 'items') return void (playerBody.firstChild !== gear.items && playerBody.replaceChildren(gear.items));
    const keep = playerBody.querySelector('.boosts')?.scrollTop ?? 0;
    playerBody.replaceChildren(...(playerTab === 'skills' ? skillsTab() : playerTab === 'prayers' ? prayersTab() : playerTab === 'magic' ? magicTab() : styleTab()));
    const list = playerBody.querySelector('.boosts');
    if (list) list.scrollTop = keep;
  };
  // --- panel C: encounter options ------------------------------------------------------------------------

  // One floating tip in the modal, so no panel's scroll box clips it.
  const tipEl = h('div', { class: 'tip', role: 'tooltip' });
  /** Tip under (or over) a help button; left of an option row, so it never hides the options. */
  const showTip = (btn: HTMLElement, tip: string): void => {
    tipEl.textContent = tip;
    modal.append(tipEl);
    const m = modal.getBoundingClientRect();
    const r = btn.getBoundingClientRect();
    const w = tipEl.offsetWidth;
    const hgt = tipEl.offsetHeight;
    if (btn.classList.contains('opt')) {
      tipEl.style.left = `${Math.max(8, r.left - m.left - w - 10)}px`;
      tipEl.style.top = `${Math.max(8, Math.min(r.top + r.height / 2 - hgt / 2 - m.top, m.height - hgt - 8))}px`;
      return;
    }
    const below = r.bottom + 4 + hgt <= m.bottom - 8;
    tipEl.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2 - m.left, m.width - w - 8))}px`;
    tipEl.style.top = `${below ? r.bottom - m.top + 4 : r.top - m.top - hgt - 4}px`;
  };
  const hideTip = (): void => tipEl.remove();
  function helpBtn(tip: string): HTMLElement {
    return h('button', {
      class: 'help', type: 'button', 'aria-label': tip, text: '?',
      onmouseenter: (e) => showTip(e.currentTarget as HTMLElement, tip), onfocus: (e) => showTip(e.currentTarget as HTMLElement, tip),
      onmouseleave: hideTip, onblur: hideTip,
    });
  }

  // Every option is one row: the whole row is the target, hover or focus shows what it does and its default,
  // a changed value marks the row. Toggling only flips classes, so nothing moves.
  const resetBtn = h('button', { class: 'btn sm reset-opts', text: 'Reset to defaults', title: 'Every option back to its default' });
  const syncChanged = (): void => {
    const changed = new Set(changedOptions(info, options));
    for (const row of opts.querySelectorAll<HTMLElement>('.opt')) row.classList.toggle('changed', changed.has(row.dataset.id ?? ''));
    resetBtn.disabled = changed.size === 0;
  };
  const withTip = <E extends HTMLElement>(row: E, o: EncounterOptionDef): E => {
    const tip = optionTip(o);
    row.dataset.id = o.id;
    row.addEventListener('mouseenter', () => showTip(row, tip));
    row.addEventListener('mouseleave', hideTip);
    row.addEventListener('focusin', () => showTip(row, tip));
    row.addEventListener('focusout', hideTip);
    return row;
  };
  const optionControl = (o: EncounterOptionDef): HTMLElement => {
    if (o.kind === 'toggle') {
      const row = h('button', { class: 'opt toggle', type: 'button', role: 'switch', 'aria-checked': options[o.id] === true ? 'true' : 'false' }, h('span', { class: 'nm', text: o.label }), h('span', { class: 'switch', 'aria-hidden': 'true' }));
      row.onclick = () => {
        options[o.id] = options[o.id] !== true;
        row.setAttribute('aria-checked', options[o.id] === true ? 'true' : 'false');
        syncChanged();
      };
      return withTip(row, o);
    }
    const buttons = o.choices.map((c) =>
      h('button', { type: 'button', text: c, class: `${options[o.id] === c ? 'on' : ''}${c === o.default ? ' def' : ''}`, 'aria-pressed': options[o.id] === c ? 'true' : 'false' }),
    );
    buttons.forEach(
      (b, i) =>
        (b.onclick = () => {
          options[o.id] = o.choices[i]!;
          buttons.forEach((x, j) => {
            x.classList.toggle('on', i === j);
            x.setAttribute('aria-pressed', i === j ? 'true' : 'false');
          });
          syncChanged();
        }),
    );
    return withTip(h('div', { class: `opt choice${compactChoice(o) ? ' half' : ''}` }, h('span', { class: 'nm', text: o.label }), h('div', { class: 'seg', role: 'group', 'aria-label': o.label }, ...buttons)), o);
  };

  const opts = h('div', { class: 'opts' });
  const renderOptions = (): void => {
    const sections = optionSections(info.options, deps.extraTitle);
    opts.replaceChildren(
      ...(sections.length
        ? sections.map((s) => {
            if (s.id !== 'extra') return h('div', { class: 'grp' }, h('div', { class: 'lbl', text: s.title }), ...s.choices.map(optionControl), ...s.toggles.map(optionControl));
            // The extra options: three to a row in their own scroll box, which takes what height the other sections leave.
            const rows = [...s.choices.map(optionControl), ...s.toggles.map(optionControl)];
            const box = h('div', { class: 'hbox' }, h('div', { class: 'hgrid' }, ...rows));
            addScrollCue(box, () => rows);
            return h('div', { class: 'grp extra' }, h('div', { class: 'lbl', text: s.title }), box);
          })
        : [h('div', { class: 'dim', text: 'This encounter has no options.' })]),
    );
    syncChanged();
  };
  resetBtn.onclick = () => {
    Object.assign(options, defaultOptions(info));
    renderOptions();
    say('Options reset to their defaults.');
  };

  const summary = h('div', { class: 'summary', 'aria-label': 'Your setup' });
  const renderSummary = (): void => {
    const t = wornTotals(loadout, deps.items);
    const b = t.bonuses;
    const sign = (n: number): string => (n > 0 ? `+${n}` : String(n));
    const five = (x: typeof b.attack): string[] => [x.stab, x.slash, x.crush, x.magic, x.ranged].map(sign);
    const ws = setupWarnings(loadout, deps.items, nameOf);
    // Compact: a 5-column table (offence, defence) and one line for the rest, so the item grid keeps its rows.
    summary.replaceChildren(
      h(
        'div',
        { class: 'shead' },
        h('span', { class: 'lbl', text: 'Your setup' }),
        ws.length ? h('span', { class: 'warns', title: ws.map((w) => w.text).join('\n'), text: ws.length > 1 ? `${ws[0]!.text} (+${ws.length - 1} more)` : ws[0]!.text }) : null,
      ),
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th'), ...['Stab', 'Slash', 'Crush', 'Magic', 'Ranged'].map((x) => h('th', { text: x })))),
        h(
          'tbody',
          {},
          h('tr', {}, h('td', { class: 'k', text: 'Offence' }), ...five(b.attack).map((v) => h('td', { class: 'v', text: v }))),
          h('tr', {}, h('td', { class: 'k', text: 'Defence' }), ...five(b.defence).map((v) => h('td', { class: 'v', text: v }))),
        ),
      ),
      h(
        'div',
        { class: 'other' },
        ...([['Str', sign(b.strength)], ['Ranged str', sign(b.rangedStrength)], ['Magic dmg', `${sign(b.magicDamage)}%`], ['Prayer', sign(b.prayer)], ['Speed', `${t.speed}t`]] as const).map(([k, v]) =>
          h('span', {}, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v })),
        ),
      ),
    );
  };

  const encPanel = h(
    'section',
    { class: 'panel encpanel', 'aria-label': 'Encounter options' },
    h('div', { class: 'phead' }, h('h3', { text: 'Encounter options' }), h('span', { class: 'phint', text: 'Hover for details' }), resetBtn),
    h('div', { class: 'pbody' }, opts),
  );
  // The setup totals sit under the middle tabs so the options get the whole third panel.
  const playerPanel = h('section', { class: 'panel playpanel', 'aria-label': 'Items and player' }, h('div', { class: 'phead' }, tabs), playerBody, summary);

  // --- frame ------------------------------------------------------------------------------------------------

  const start = (): void => close({ encounterId: info.id, loadout, options: { ...options } });
  const close = (req: StartRequest | null): void => {
    closePopover();
    done(req);
  };

  // The encounter's combat achievements: a list over the modal, with what is done so far.
  const tasks = ACHIEVEMENTS[info.id]?.tasks;
  const tasksButton = (): HTMLElement | null => {
    if (!tasks?.length) return null;
    const store = achievementStore();
    const done = (): number => tasks.filter((t) => store.isDone(info.id, t.id)).length;
    const btn = h('button', { class: 'btn tasks-btn', text: 'Tasks', title: 'Combat achievements' });
    const label = (): void => void (btn.textContent = 'Tasks ' + done() + '/' + tasks.length);
    btn.addEventListener('click', () => {
      if (popover) return void closePopover();
      popover = createTaskList(tasks, store.doneIds(info.id), store.kills(info.id), () => void closePopover());
      modal.append(popover);
      label();
    });
    label();
    return btn;
  };

  const modal = h(
    'div',
    { class: 'rl-setup', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `${id}-title`, tabindex: -1 },
    h(
      'header',
      {},
      h('h2', { id: `${id}-title`, text: info.name }),
      h('span', { class: 'sub', text: info.subtitle }),
      ...info.tags.map((t) => h('span', { class: `chip-tag${t.toLowerCase() === 'available' ? ' ok' : t.toLowerCase() === 'unfinished' ? ' warn' : ''}`, text: t.toUpperCase() })),
      h('span', { class: 'grow' }),
      info.wikiUrl ? h('a', { class: 'btn wiki', href: info.wikiUrl, target: '_blank', rel: 'noopener', text: 'Wiki' }) : null,
      h('button', { class: 'btn icon close', text: 'X', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => close(null) }),
    ),
    h('div', { class: 'body' }, gearPanel, playerPanel, encPanel),
    h('footer', {}, status, tasksButton(), h('button', { class: 'btn', text: 'Cancel', onclick: () => close(null) }), h('button', { class: 'btn primary', text: 'Start encounter', onclick: start })),
  );

  modal.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA';
    if (e.key === 'Escape' && closePopover()) {
      e.stopPropagation();
      return;
    }
    if (e.key === '/' && !typing) {
      e.preventDefault();
      e.stopPropagation();
      gear.focusSearch();
    } else if (e.key === 'Enter' && !typing && t.tagName !== 'BUTTON' && t.tagName !== 'A') {
      e.preventDefault();
      e.stopPropagation();
      start();
    }
  });
  modal.addEventListener('mousedown', (e) => {
    if (popover && !popover.contains(e.target as Node) && !(e.target as HTMLElement).closest('.presets-btn, .import-btn, .tasks-btn')) closePopover();
  });

  renderGear();
  renderPlayer();
  renderOptions();
  renderSummary();
  say('Click a slot, then an item, to fill it. Drag items onto slots. Shift-click wears. Right-click for more.');
  // UI sprites are loaded at boot; ask again in case this screen opens first (cheap when loaded).
  void deps.assets.require({ sprites: [PRAYER_GLOW, ...Object.values(SKILL_ICON), ...Object.values(WORN_ICON), ...Object.values(TAB_ICON), ...Object.values(PRAYER_ICON).flatMap((p) => [p.on, p.off])], textures: false }).catch(() => undefined);
  if (!ext) {
    void loadCatalogue(deps, presetItemIds(info, loadout)).then((c) => {
      catalogue = c;
      gear.refresh();
    });
  }
  // The obj configs (names of the encounters' own items) load with any obj; list again once they are in.
  void deps.assets.require({ objs: [...presetItemIds(info, loadout), 2444, 385], textures: false }).then(() => {
    listed = null;
    gear.refresh();
  }, () => undefined);
  const backdrop = h('div', { class: 'rl-setup-backdrop' }, modal);
  setTimeout(() => modal.isConnected && modal.focus(), 0);
  return backdrop;
}
