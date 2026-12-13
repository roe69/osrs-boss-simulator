// Tiny DOM helpers and the chrome stylesheet (drawers, modals, top bar), injected once.

import type { SettingsSection, SettingsStore } from '../../shared';
import { getPath, setPath } from '../settings/store';
import { ACHIEVEMENT_CSS } from './achievementsCss';
import { SETUP_CSS } from './setupCss';
import { SELECT_CSS } from './bossSelectCss';
import { BANK_CSS } from './bankCss';

type Attrs = Record<string, string | number | boolean | ((e: Event) => void) | undefined>;
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** Write one dotted settings path ("plugins.tileGrid.on"). */
export function writeSetting(store: SettingsStore, path: string, value: unknown): void {
  const [section, ...rest] = path.split('.') as [SettingsSection, ...string[]];
  const current = store.get()[section];
  store.set(section, rest.length ? setPath(current, rest.join('.'), value) : (value as typeof current));
}

export function readSetting(store: SettingsStore, path: string): unknown {
  return getPath(store.get(), path);
}

export function isChanged(store: SettingsStore, path: string): boolean {
  return JSON.stringify(getPath(store.get(), path)) !== JSON.stringify(getPath(store.defaults(), path));
}

let injected = false;
export function injectStyles(): void {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  document.head.append(h('style', { text: CSS + SETUP_CSS + BANK_CSS + ACHIEVEMENT_CSS + SELECT_CSS }));
}

export const CSS = `
.rl-ui { --bg:#17130f; --panel:#1f1a14; --line:#3a3226; --text:#d8c8a8; --dim:#8c7d64; --gold:#c8a25a; --red:#c0503c;
  font: 13px Tahoma, Verdana, sans-serif; color: var(--text); }
.rl-ui button { font: inherit; color: var(--text); background: #2a231b; border: 1px solid var(--line); padding: 5px 10px; cursor: pointer; }
.rl-ui button:hover { border-color: var(--gold); }
.rl-ui button.primary { border-color: var(--gold); color: #f0d9a8; background: #3a2f20; }
.rl-ui button.on { border-color: var(--gold); background: #3a2f20; color: #f0d9a8; }
.rl-ui button:disabled { opacity: .45; cursor: default; }
.rl-ui input, .rl-ui select { font: inherit; color: var(--text); background: #120f0c; border: 1px solid var(--line); padding: 3px 5px; }
.rl-ui input[type=checkbox] { accent-color: var(--gold); }
.rl-ui input[type=range] { accent-color: var(--gold); width: 130px; }
.rl-topbar { position: absolute; top: 4px; left: 4px; display: flex; gap: 4px; }
.rl-topbar button { background: #1d1813e6; color: #e8c88a; font-weight: bold; }
.rl-topbar button.on { border-color: var(--gold); }
.rl-hint { color: var(--dim); font-size: 11px; }
.rl-drawer { position: absolute; top: 0; bottom: 0; width: 340px; background: #17130f; border-right: 1px solid var(--line); display: flex; flex-direction: column; }
.rl-drawer.right { right: 0; border-right: 0; border-left: 1px solid var(--line); }
.rl-drawer header { display: flex; gap: 6px; padding: 8px; border-bottom: 1px solid var(--line); align-items: center; }
.rl-drawer header input { flex: 1; }
.rl-drawer .body { overflow-y: auto; padding: 4px 10px 20px; }
.rl-drawer.floating { top: 40px; bottom: auto; left: 4px; right: auto; max-height: calc(100% - 48px); border: 1px solid var(--line); }
.rl-drawer.floating .body { min-height: 0; }
.rl-drawer.plugins { width: 340px; height: min(560px, calc(100% - 48px)); }
.rl-drawer.plugins .body { flex: 1; padding: 4px 6px 12px; }
.rl-pl-row { display: flex; align-items: center; gap: 4px; height: 30px; padding: 0 4px 0 8px; border: 1px solid transparent; }
.rl-pl-row:hover { background: #2a231b; border-color: var(--line); }
.rl-pl-row .rl-pl-name { flex: 1; min-width: 0; height: 100%; text-align: left; background: transparent; border: 0; padding: 0; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rl-pl-row .rl-pl-name:hover { color: #f0d9a8; }
.rl-pl-row .rl-pl-name.plain { display: flex; align-items: center; cursor: default; }
.rl-pl-row .rl-pl-gear { width: 26px; height: 24px; padding: 0; display: flex; align-items: center; justify-content: center; background: transparent; border-color: transparent; }
.rl-pl-row .rl-pl-gear:hover { border-color: var(--gold); }
.rl-pl-row .rl-pl-gear.none { visibility: hidden; }
.rl-pl-none { padding: 12px 8px; }
.rl-pp-head { display: flex; align-items: center; gap: 8px; height: 34px; border-bottom: 1px solid var(--line); margin-bottom: 4px; }
.rl-pp-head .rl-pp-title { flex: 1; min-width: 0; color: #e8c88a; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rl-pp-back { display: flex; align-items: center; gap: 4px; padding: 3px 8px 3px 4px; }
.rl-pp-page .rl-hint { margin: 4px 2px 6px; }
.rl-pp-page .rl-row { padding: 0 4px; }
.rl-pp-page .rl-row input[type=range] { width: 90px; }
.rl-pp-foot { display: flex; justify-content: flex-end; margin-top: 12px; padding: 0 4px; }
.rl-ui .chev { display: inline-block; width: 7px; height: 7px; border-top: 2px solid var(--gold); border-right: 2px solid var(--gold); transform: rotate(45deg); margin-right: 3px; }
.rl-ui .chev.left { transform: rotate(-135deg); margin: 0 0 0 3px; }
.rl-ui input.rl-switch { appearance: none; -webkit-appearance: none; flex: none; position: relative; width: 30px; height: 16px; padding: 0; margin: 0; border: 1px solid var(--line); background: #120f0c; cursor: pointer; }
.rl-ui input.rl-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px; background: var(--dim); }
.rl-ui input.rl-switch:checked { border-color: var(--gold); background: #3a2f20; }
.rl-ui input.rl-switch:checked::after { left: 16px; background: var(--gold); }
.rl-ui input.rl-switch:focus-visible, .rl-pl-row button:focus-visible { outline: 1px solid var(--gold); outline-offset: 1px; }
.rl-build { color: var(--dim); font-size: 11px; margin: 14px 0 0; user-select: text; }
.rl-stale { position: absolute; top: 4px; left: 50%; transform: translateX(-50%); z-index: 12; display: flex; gap: 8px; align-items: center; padding: 6px 10px; background: #3a1410; border: 1px solid var(--gold); color: #ffd9a0; }
.rl-group h3 { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--gold); margin: 14px 0 6px; display: flex; justify-content: space-between; align-items: center; }
.rl-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 28px; }
.rl-row label { flex: 1; }
.rl-row .ctl { display: flex; align-items: center; gap: 6px; }
.rl-row .val { min-width: 44px; text-align: right; color: var(--dim); font-size: 12px; }
.rl-row .reset { padding: 0 6px; font-size: 11px; visibility: hidden; }
.rl-row .reset.shown { visibility: visible; }
.rl-seg { display: inline-flex; flex-wrap: wrap; max-width: 100%; row-gap: 2px; padding-left: 1px; }
.rl-seg button { position: relative; padding: 3px 7px; margin-left: -1px; white-space: nowrap; }
.rl-seg button:hover, .rl-seg button.on { z-index: 1; }
.rl-backdrop { position: absolute; inset: 0; background: #000a; display: flex; align-items: center; justify-content: center; }
.rl-modal { background: var(--panel); border: 1px solid var(--line); width: min(820px, calc(100vw - 32px)); max-height: calc(100vh - 60px); display: flex; flex-direction: column; }
.rl-modal > header { padding: 14px 18px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 10px; }
.rl-modal > header h2 { margin: 0; font-size: 18px; color: #e8c88a; }
.rl-modal > header .x { margin-left: auto; }
.rl-modal > footer { padding: 12px 18px; border-top: 1px solid var(--line); display: flex; justify-content: flex-end; gap: 8px; }
.rl-modal .cols { display: grid; grid-template-columns: 1fr 240px; overflow: hidden; min-height: 0; }
.rl-modal .cols > div { overflow-y: auto; padding: 12px 18px; }
.rl-modal .cols > div + div { border-left: 1px solid var(--line); }
.rl-tag { font-size: 10px; letter-spacing: .1em; border: 1px solid var(--red); color: var(--red); padding: 2px 6px; }
.rl-tag.ok { border-color: #5fa055; color: #5fa055; }
.rl-label { font-size: 11px; letter-spacing: .12em; color: var(--dim); text-transform: uppercase; margin: 12px 0 6px; }
.rl-presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 6px; }
.rl-presets button { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px; }
.rl-icons { display: flex; gap: 4px; min-height: 32px; }
.rl-slot { width: 40px; height: 36px; border: 1px solid var(--line); background: #120f0c; display: flex; align-items: center; justify-content: center; position: relative; cursor: pointer; font-size: 9px; color: var(--dim); text-align: center; overflow: hidden; }
.rl-slot:hover { border-color: var(--gold); }
.rl-slot canvas { image-rendering: pixelated; }
.rl-slot .cap { position: absolute; top: 1px; left: 0; right: 0; font-size: 8px; text-transform: uppercase; }
.rl-doll { display: grid; grid-template-columns: repeat(3, 42px); gap: 4px; justify-content: center; }
.rl-inv { display: grid; grid-template-columns: repeat(4, 42px); gap: 4px; justify-content: center; }
.rl-editor { display: flex; gap: 24px; justify-content: center; border: 1px solid var(--line); padding: 10px; }
.rl-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.rl-stats label { display: flex; flex-direction: column; font-size: 11px; color: var(--dim); }
.rl-stats input { width: 56px; }
.rl-picker { position: absolute; background: var(--panel); border: 1px solid var(--gold); width: 280px; max-height: 320px; display: flex; flex-direction: column; padding: 8px; gap: 6px; z-index: 5; }
.rl-picker .list { overflow-y: auto; display: flex; flex-direction: column; }
.rl-picker .list button { border: 0; text-align: left; background: transparent; }
.rl-picker .list button:hover { background: #2a231b; }
.rl-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; pointer-events: none; }
.rl-center > * { pointer-events: auto; }
.rl-ui .rl-passthrough, .rl-ui .rl-passthrough * { pointer-events: none !important; }
.rl-title-small { letter-spacing: .4em; font-size: 13px; color: #e8d8b8; font-weight: bold; }
.rl-title-big { font-size: 44px; letter-spacing: .06em; color: #e8d0a0; font-weight: bold; text-shadow: 2px 2px 0 #000; }
.rl-count { font-size: 40px; color: #e8d0a0; font-weight: bold; text-shadow: 2px 2px 0 #000; }
.rl-track span { margin: 0 6px; color: var(--dim); font-weight: bold; }
.rl-track span.now { color: #f0d9a8; }
.rl-death { background: #000b; inset: 0; position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; }
.rl-death .big { font-size: 40px; font-weight: bold; color: #d06050; letter-spacing: .08em; text-shadow: 2px 2px 0 #000; }
.rl-death .big.won { color: #7fc070; }
.rl-death table { border-collapse: collapse; min-width: 380px; }
.rl-death .box { border: 1px solid var(--line); background: #17130fe6; padding: 10px 14px; max-height: 260px; overflow-y: auto; }
.rl-death td, .rl-death th { padding: 4px 8px; text-align: left; font-size: 12px; }
.rl-death th { color: var(--dim); font-weight: normal; font-size: 11px; letter-spacing: .1em; }
.rl-death td.hit { color: #e07060; text-align: right; }
.rl-toast { position: absolute; top: 48px; left: 50%; transform: translateX(-50%); background: var(--panel); border: 1px solid var(--gold); padding: 10px 14px; max-width: 460px; }
.rl-pill { position: absolute; bottom: 6px; left: 50%; transform: translateX(-50%); background: #17130fe6; border: 1px solid var(--line); padding: 4px 12px; font-size: 11px; }
.rl-practice { position: absolute; top: 36px; left: 4px; width: 260px; background: #17130ff2; border: 1px solid var(--line); padding: 8px 10px; }
.rl-list { display: flex; flex-direction: column; gap: 4px; }
`;
