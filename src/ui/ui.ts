// createUi: the overlay canvas HUD, the one input layer and the HTML chrome (docs/ux.md).
// HUD drawing is in ui units (CSS px / uiScale); world overlays use game-canvas CSS px like the renderer.

import { type CreateUi, type EncounterInfo, type KeyAction, type Loadout, type MenuEntry, type SelectPointer, type SideTab, type StartRequest, type Tile, type Ui, type UiDeps, type UiFrame, type WorldSnapshot, trackDevicePixels, visibleOptions } from '../shared';
import { FONT, uiSpriteIds } from './draw/ids';
import { createSpriteCache } from './draw/sprites';
import { createTextRenderer } from './draw/text';
import { createChatbox } from './hud/chatbox';
import type { HudEnv } from './hud/env';
import { createInfoboxes } from './hud/infobox';
import { drawStatusBars } from './hud/statusBars';
import { computeLayout, inside, type HudLayout } from './hud/layout';
import { createHudMover, drawMovable, screenKey } from './hud/move';
import { createTopLayer } from './hud/top';
import { createMinimapPanel } from './hud/minimap';
import { createHudPredictor } from './hud/predict';
import { createSettingsWindow } from './hud/settingsWindow';
import type { SettingsHooks } from './hud/settingsUi';
import { createSidePanel } from './hud/sidePanel';
import { createWorldOverlay } from './hud/world';
import { createCameraMotion } from './input/camera';
import { remapCode, remapKey } from './input/keyRemap';
import { chordLabel, chordOf, HELD_ACTIONS, isTyping, keyPlan, releases, resolveAction } from './input/keys';
import { createInputLayer, eventTime, type Press, type UiPanel } from './input/layer';
import { createContextMenu, drawContextMenu } from './menu/contextMenu';
import { buildCastMenu, buildUseMenu, buildWorldMenu, MARKER_TARGET, type GroundMarkerMenu, type MenuDeps, type UseTarget } from './menu/entries';
import { argbOf, groundMarkerStore } from './settings/groundMarkers';
import { createMarkerControls, createMarkerDialog } from './screens/groundMarkers';
import { createPluginPanel, type PluginPanel } from './screens/pluginPanel';
import { createDrawer, createPracticePanel, createShortcuts, createSoftwareWarning, createTopBar } from './screens/chrome';
import { createStaleBanner, newerBuild, SIM_BUILD } from './screens/build';
import { injectStyles } from './screens/dom';
import { createEncounterModal, createEncountersDialog, createVariantChooser, defaultOptions, emptyLoadout, variantInfo, withVariant } from './screens/encounter';
import { createCountdown, createSummary } from './screens/fight';
import { createGameMenu, escapeTarget } from './screens/gameMenu';

const TAB_ACTIONS: Readonly<Partial<Record<KeyAction, SideTab>>> = {
  'tab.combat': 'combat',
  'tab.skills': 'skills',
  'tab.inventory': 'inventory',
  'tab.equipment': 'equipment',
  'tab.prayer': 'prayer',
  'tab.spellbook': 'spellbook',
  'tab.settings': 'settings',
};

export const createUi: CreateUi = (deps: UiDeps): Ui => {
  const { root, overlay, gameCanvas, renderer, assets, input, settings, actions } = deps;
  const addon = deps.addon ?? null;
  injectStyles();
  root.classList.add('rl-ui');
  const ctx = overlay.getContext('2d');
  // Mouse-over text and the right-click menu: a canvas above the DOM panels (Plugins, Practice), which
  // would otherwise hide the text drawn under them at the top left.
  const top = createTopLayer(root);
  const sprites = createSpriteCache(assets);
  const text = createTextRenderer(assets, ctx);
  assets.require({ fonts: Object.values(FONT), textures: false }).catch(() => undefined);
  // HUD and setup sprites load with the first setup or fight (the boss select draws none; the app awaits them in
  // its setup and fight manifests too). Missing sprites fall back to vector drawing.
  let spritesLoad: Promise<void> | null = null;
  const loadSprites = (): void => {
    spritesLoad ??= assets.require({ sprites: uiSpriteIds(), textures: false }).catch(() => void (spritesLoad = null));
  };

  let snapshot: WorldSnapshot | null = null;
  let lastTick = -1;
  let frameId = 0;
  let pressCtrl = false;
  let layout: HudLayout = computeLayout(settings.get().interface.layout, innerWidth, innerHeight, settings.get().interface.uiScale);
  let baseLayout: HudLayout = layout; // the same without moved parts
  let altHeld = false; // Alt down: movable parts are outlined
  let mouse: { x: number; y: number } | null = null; // css px
  let hoverRow = -1;
  let lastPressCss = { x: 0, y: 0 };
  const camMotion = createCameraMotion();
  const held = new Set<KeyAction>();
  let drag: { x: number; y: number } | null = null;
  const listeners = new Map<KeyAction, Set<() => void>>();
  let capture: ((chord: string | null) => void) | null = null;
  const tabs = { active: 'inventory' as SideTab, open: true };
  const scale = (): number => settings.get().interface.uiScale;

  const message = (t: string): void => chat.add([{ kind: 'system', text: t, tick: snapshot?.tick ?? 0 }]);
  const markers = groundMarkerStore();
  const markerColor = (): string => argbOf(settings.get().plugins.groundMarkers.color);
  const markerDialog = (kind: 'label' | 'color', tile: Tile): void =>
    openLayer('groundMarker', createMarkerDialog(kind, tile, markers, markerColor(), () => closeLayer('groundMarker')), mode !== 'lobby');
  const groundMarkers: GroundMarkerMenu = {
    on: () => settings.get().plugins.groundMarkers.on,
    marked: (tile) => markers.at(tile) !== undefined,
    toggle: (tile) => markers.toggle(tile, markerColor()),
    label: (tile) => markerDialog('label', tile),
    color: (tile) => markerDialog('color', tile),
  };
  const menuDeps: MenuDeps = {
    groundMarkers,
    input,
    npcDef: (id) => assets.npc(id),
    objDef: (id) => assets.obj(id),
    locDef: (id) => assets.loc(id),
    message,
    ctrl: () => pressCtrl,
    frameId: () => frameId,
    ...(addon?.sortWorldMenu ? { sortWorldMenu: addon.sortWorldMenu } : {}),
  };
  const predict = createHudPredictor(() => settings.get().simulation.inputLagMs);
  const spellTarget: { selected: number | null } = { selected: null };
  const useTarget: UseTarget = { selected: null };
  const env: HudEnv = {
    spellTarget,
    useTarget,
    assets, renderer, sprites, text, settings, input, menuDeps, layout: () => layout, snapshot: () => snapshot, tabs, clientMessage: message, predict,
    homeTeleport: () => actions.returnToLobby(),
    mouse: () => (mouse ? { x: mouse.x / scale(), y: mouse.y / scale() } : null),
    weaponCategory: (id) => deps.items.combat(id)?.weapon?.category ?? null,
    weaponStyles: (id) => deps.items.combat(id)?.weapon?.styles ?? null,
  };

  // Alt + drag moves the minimap, chatbox, side panel, plugin overlays and Plugins panel (move.ts).
  const screen = (): string => screenKey(settings.get().interface.layout, overlay.width / (devicePixelRatio || 1), overlay.height / (devicePixelRatio || 1));
  const placePlugins = (_part: 'plugins', o: { dx: number; dy: number }): void => {
    const el = layers.get('plugins');
    if (el) el.style.transform = o.dx || o.dy ? `translate(${o.dx}px, ${o.dy}px)` : '';
  };
  const mover = createHudMover(settings, placePlugins);
  /** Keep the Plugins panel on screen: its offset clamped to the root box. */
  const clampPlugins = (el: HTMLElement, o: { dx: number; dy: number }): { dx: number; dy: number } => {
    const base = root.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cur = new DOMMatrixReadOnly(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform);
    const left = r.left - cur.m41 - base.left;
    const top = r.top - cur.m42 - base.top;
    const clamp = (v: number, lo: number, hi: number): number => Math.round(Math.min(Math.max(v, lo), Math.max(lo, hi)));
    return { dx: clamp(o.dx, -left, base.width - left - r.width), dy: clamp(o.dy, -top, base.height - top - r.height) };
  };
  const pluginsPointerDown = (e: PointerEvent): void => {
    const el = e.currentTarget as HTMLElement;
    if (!e.altKey || !mover.pressDom(screen(), 'plugins', e.clientX, e.clientY, e.button, (o) => clampPlugins(el, o))) return;
    e.preventDefault();
    e.stopPropagation();
    el.setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent): void => mover.move(ev.clientX, ev.clientY);
    const up = (): void => {
      mover.release();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('lostpointercapture', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('lostpointercapture', up);
  };

  // Settings tab (interface 116) and its All Settings window (134): canvas, on the one settings store.
  const settingsHooks: SettingsHooks = {
    captureKey: (done) => {
      capture?.(null); // one capture at a time: a view still waiting is cancelled
      capture = (chord) => {
        capture = null;
        done(chord);
      };
    },
    pickColor: (current, done) => {
      const input = document.createElement('input');
      input.type = 'color';
      input.value = /^#[0-9a-f]{6}$/i.test(current) ? current : '#ffffff';
      Object.assign(input.style, { position: 'fixed', left: '0', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
      input.oninput = () => done(input.value);
      input.onchange = () => input.remove();
      input.onblur = () => input.remove();
      root.append(input);
      try {
        input.showPicker();
      } catch {
        input.click();
      }
    },
  };
  const allSettings = createSettingsWindow(env, { ...settingsHooks, toggled: (on) => setPaused('allSettings', on && mode !== 'lobby') }, addon);
  const side = createSidePanel(env, { ...settingsHooks, openAll: (c) => allSettings.show(c) });
  const minimap = createMinimapPanel(env);
  const chat = createChatbox(env);
  const panels: UiPanel[] = [side, minimap, chat];
  const world = createWorldOverlay(renderer, sprites, text);
  const infoboxes = createInfoboxes(env, addon);
  const menu = createContextMenu((s) => text.width(s, 'b12'));

  /** World entries with client feedback (click cross, map flag) on selection. */
  const withFeedback = (entries: readonly MenuEntry[], tile: Tile | null): MenuEntry[] =>
    entries.map((e) =>
      e.option === 'Cancel' || e.option === 'Examine' || e.target === MARKER_TARGET
        ? e
        : {
            ...e,
            select: (t: number) => {
              e.select(t);
              world.addCross({ ...lastPressCss, kind: e.option === 'Walk here' ? 'walk' : 'act', t: performance.now() });
              if (e.option === 'Walk here' && tile) world.setPendingFlag(tile, snapshot?.tick ?? 0);
            },
          },
    );

  const worldEntries = (p: Press): readonly MenuEntry[] => {
    if (!snapshot) return [];
    const s = scale();
    const pick = renderer.pick({ x: p.x * s, y: p.y * s });
    const mc = { actors: pick.actors, tile: pick.tile, snapshot, shift: p.shift, t: p.t, frameId: pick.frameId };
    if (spellTarget.selected !== null) return withFeedback(buildCastMenu(mc, menuDeps, spellTarget), pick.tile);
    if (useTarget.selected !== null) return withFeedback(buildUseMenu(mc, menuDeps, useTarget), pick.tile);
    const entries = buildWorldMenu(mc, menuDeps);
    return withFeedback(entries, pick.tile);
  };
  const inWorld = (x: number, y: number): boolean => inside(layout.viewport, x, y);
  const layer = createInputLayer({ menu, panels: () => (allSettings.isOpen ? [allSettings, ...panels] : panels), world: worldEntries, inWorld });

  // --- Overlays that pause the sim (modals, drawers, blur) -------------------------------------------
  const pausers = new Set<string>();
  const setPaused = (reason: string, on: boolean): void => {
    const before = pausers.size > 0;
    if (on) pausers.add(reason);
    else pausers.delete(reason);
    if (before !== pausers.size > 0) actions.setMenuPause(pausers.size > 0);
  };

  const layers = new Map<string, HTMLElement>();
  const closeLayer = (id: string): boolean => {
    const el = layers.get(id);
    if (!el) return false;
    el.remove();
    layers.delete(id);
    setPaused(id, false);
    if (id === 'plugins') topBar.plugins.classList.remove('on');
    if (id === 'settings') capture?.(null); // a rebind left waiting must not catch a later key
    return true;
  };
  const openLayer = (id: string, el: HTMLElement, pauses = true): void => {
    closeLayer(id);
    layers.set(id, el);
    root.append(el);
    if (pauses) setPaused(id, true);
  };

  let currentEncounter: EncounterInfo | null = deps.encounters[0] ?? null;
  const lastLoadout = new Map<string, Loadout>();
  let pendingModal: ((r: StartRequest | null) => void) | null = null;

  // A boss with variants (Ocellus' phases) asks for one first in the same layer; the setup then shows that
  // variant's presets and options, and its last loadout is kept per variant.
  const openEncounter = (info: EncounterInfo, last: Loadout | null, direct = false): Promise<StartRequest | null> =>
    new Promise((resolve) => {
      loadSprites();
      pendingModal?.(null);
      currentEncounter = info;
      const finish = (req: StartRequest | null): void => {
        pendingModal = null;
        closeLayer('modal');
        resolve(req);
      };
      pendingModal = finish;
      // The add-on's options join before a variant's hide list applies, so a variant can hide them too.
      const all = visibleOptions(info, addon);
      const setup = (shown: EncounterInfo, key: string, toReq: (r: StartRequest) => StartRequest): void => {
        const loadout = last ?? lastLoadout.get(key) ?? null;
        if (direct) {
          const req = toReq({ encounterId: info.id, loadout: loadout ?? shown.presets[0] ?? emptyLoadout(), options: defaultOptions(shown) });
          lastLoadout.set(key, req.loadout);
          return finish(req);
        }
        openLayer('modal', createEncounterModal(shown, loadout, { renderer, assets, items: deps.items, extraTitle: addon?.extraTitle, encounters: deps.encounters }, (req) => {
          if (req) lastLoadout.set(key, req.loadout);
          finish(req && toReq(req));
        }));
      };
      if (!info.variants) return setup(all, info.id, (r) => r);
      openLayer('modal', createVariantChooser(info, (v) => {
        if (!v) return finish(null);
        setup(variantInfo(all, all.variants?.list.find((x) => x.value === v.value) ?? v), `${info.id}:${v.value}`, (r) => ({ ...r, options: withVariant(info, v, r.options) }));
      }));
    });

  const openEncounters = (): void =>
    openLayer(
      'encounters',
      createEncountersDialog(deps.encounters, {
        enter: (info) => {
          closeLayer('encounters');
          void openEncounter(info, null, true).then((req) => req && actions.start(req));
        },
        configure: (info) => {
          closeLayer('encounters');
          void openEncounter(info, null).then((req) => req && actions.start(req));
        },
        lobby: () => (closeLayer('encounters'), actions.returnToLobby()),
        close: () => closeLayer('encounters'),
      }),
    );

  /** The open Plugins panel: Escape leaves a plugin's page before it closes the panel. */
  let pluginPanel: PluginPanel | null = null;
  const toggleDrawer = (id: 'settings' | 'plugins'): void => {
    if (closeLayer(id)) return;
    const panel =
      id === 'plugins'
        ? createPluginPanel(settings, addon, () => closeLayer('plugins'), { 'plugins.groundMarkers.on': () => createMarkerControls(markers) }, settingsHooks)
        : null;
    pluginPanel = panel;
    const el = panel?.el ?? createDrawer('Settings', settings, () => closeLayer('settings'), restartButton(), settingsHooks);
    openLayer(id, el, mode !== 'lobby');
    if (id === 'plugins') {
      // A panel under the top bar's Plugins button, moved with Alt + drag.
      el.classList.add('floating');
      el.addEventListener('pointerdown', pluginsPointerDown, { capture: true });
      el.addEventListener('contextmenu', (e) => e.altKey && e.preventDefault());
      placePlugins('plugins', clampPlugins(el, mover.plugins(screen())));
      topBar.plugins.classList.add('on');
    }
  };
  const restartButton = (): HTMLElement => {
    const b = document.createElement('button');
    b.textContent = 'Restart Simulation (Ctrl+R)';
    b.style.margin = '10px 0 0';
    b.onclick = () => fire('sim.restart');
    return b;
  };

  const practicePanel = (kind: 'phase' | 'action'): void => {
    const id = kind === 'phase' ? 'practice' : 'actions';
    if (closeLayer(id) || !currentEncounter) return;
    openLayer(id, createPracticePanel(currentEncounter, kind, (a) => actions.practice(a), () => closeLayer(id)), false);
  };

  const toggleGameMenu = (): void => {
    if (closeLayer('menu')) return;
    const kb = settings.get().keybinds;
    const inFight = mode !== 'lobby';
    const then = (fn: () => void) => () => (closeLayer('menu'), fn());
    openLayer(
      'menu',
      createGameMenu(
        { inFight, encounter: currentEncounter?.name ?? null, keys: { close: chordLabel(kb['sim.close']), restart: chordLabel(kb['sim.restart']), quickSearch: chordLabel(kb['sim.quickSearch']) } },
        {
          resume: () => closeLayer('menu'),
          restart: then(() => fire('sim.restart')),
          setup: then(() => currentEncounter && void openEncounter(currentEncounter, null).then((req) => req && actions.start(req))),
          lobby: then(() => actions.returnToLobby()),
          encounters: then(openEncounters),
          settings: then(() => toggleDrawer('settings')),
          shortcuts: then(() => openLayer('shortcuts', createShortcuts(settings, () => closeLayer('shortcuts')))),
          replay: actions.replay && then(() => actions.replay?.()),
        },
      ),
      inFight,
    );
  };

  const topBar = createTopBar(
    {
      menu: toggleGameMenu,
      plugins: () => toggleDrawer('plugins'),
      practice: () => practicePanel('phase'),
      actions: () => practicePanel('action'),
      lobby: () => actions.returnToLobby(),
      replay: actions.replay && (() => actions.replay?.()),
    },
    () => chordLabel(settings.get().keybinds['sim.close']),
  );
  root.append(topBar.left);
  // An old page from a cache: say so, with a reload (build.ts).
  if (typeof location !== 'undefined' && location.protocol.startsWith('http')) {
    void newerBuild(SIM_BUILD, location.href.split('#')[0]!).then((served) => served && openLayer('stale', createStaleBanner(served, () => location.reload()), false));
  }


  // --- Keys -------------------------------------------------------------------------------------------
  const fire = (action: KeyAction): void => {
    const fns = listeners.get(action);
    if (fns && fns.size > 0) return fns.forEach((fn) => fn());
    if (action === 'sim.restart') actions.restart();
    if (action === 'sim.quickSearch') openEncounters();
  };

  /** Arrow keys and Enter on the boss select screen (only while no layer, menu or text field has them). */
  const selectKeyFns = new Set<(key: 'left' | 'right' | 'up' | 'down' | 'enter') => void>();
  /** Boss select stage pointer listeners (onSelectPointer) and whether a press is held. */
  const selectPointerFns = new Set<(e: SelectPointer) => void>();
  const selectPointer = (e: SelectPointer): void => selectPointerFns.forEach((fn) => fn(e));
  let selectPressed = false;
  const SELECT_KEYS: Readonly<Record<string, 'left' | 'right' | 'up' | 'down' | 'enter'>> = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'enter',
  };
  const selectKey = (e: KeyboardEvent): boolean => {
    const k = SELECT_KEYS[e.key];
    if (mode !== 'lobby' || !k || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || menu.open || allSettings.isOpen) return false;
    // A focused button keeps its own Enter / Space; a dock card gives up only the arrows.
    const t = e.target as HTMLElement | null;
    const row = !!t?.closest?.('.rl-sel-dock');
    if (isTyping(t as HTMLInputElement | null) || (t?.tagName === 'BUTTON' && (!row || k === 'enter'))) return false;
    if ([...layers.keys()].some((id) => id !== 'software' && id !== 'stale' && id !== 'countdown')) return false;
    selectKeyFns.forEach((fn) => fn(k));
    return true;
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    altHeld = e.altKey;
    if (e.key === 'Alt') e.preventDefault(); // no browser menu on Alt: it moves the HUD
    const chord = chordOf(e);
    if (capture) {
      e.preventDefault();
      if (chord === 'Escape') capture(null);
      else if (chord) capture(chord);
      return;
    }
    if (allSettings.key(e)) {
      e.preventDefault();
      return;
    }
    if (selectKey(e)) {
      e.preventDefault();
      return;
    }
    const typing = isTyping(e.target as HTMLInputElement | null);
    const pressed = typing ? chord : chordOf(remapKey(e, settings.get().plugins.keyRemapping, mode === 'replay'));
    if (!pressed) return;
    const action = resolveAction(settings.get().keybinds, pressed, mode === 'replay');
    const plan = keyPlan(pressed, action !== null, typing);
    if (plan.prevent) e.preventDefault();
    if (!action || !plan.act) return;
    if (HELD_ACTIONS.has(action)) {
      held.add(action);
      return;
    }
    if (e.repeat) return;
    const tab = TAB_ACTIONS[action];
    if (tab) {
      if (settings.get().interface.hotkeysCloseSidePanel && tabs.active === tab && tabs.open) tabs.open = false;
      else ui.openTab(tab);
      return;
    }
    if (action === 'sim.close') {
      const top = [...layers.keys()].filter((id) => id !== 'software' && id !== 'countdown').at(-1);
      const what = escapeTarget(menu.open, top);
      if (what === 'context') menu.close();
      else if (!top && allSettings.isOpen) allSettings.close();
      else if (top === 'modal') pendingModal?.(null);
      else if (top === 'plugins' && pluginPanel?.back()) {
        // left a plugin's page for the list; the panel stays
      }
      else if (top) closeLayer(top);
      else toggleGameMenu();
    }
    fire(action);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    altHeld = e.altKey;
    const code = remapCode(e.code, settings.get().plugins.keyRemapping, mode === 'replay');
    for (const a of [...held]) if (releases(settings.get().keybinds, a, code)) held.delete(a);
  };

  // --- Pointer ----------------------------------------------------------------------------------------
  const cssPoint = (e: MouseEvent): { x: number; y: number } => {
    const r = gameCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pressOf = (e: PointerEvent): Press => {
    const css = cssPoint(e);
    const s = scale();
    return { x: css.x / s, y: css.y / s, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, t: eventTime(e.timeStamp, performance.now()) };
  };
  const onPointerDown = (e: PointerEvent): void => {
    e.preventDefault();
    lastPressCss = cssPoint(e);
    pressCtrl = e.ctrlKey || e.metaKey;
    // Boss select: a left click is the app's to read (onSelectPointer); nothing drags.
    if (mode === 'lobby') {
      if (e.button !== 0) return;
      selectPressed = true;
      selectPointer({ kind: 'down', x: lastPressCss.x, y: lastPressCss.y, t: performance.now() });
      return;
    }
    if (e.altKey && !menu.open) {
      const p = pressOf(e);
      if (mover.press(baseLayout, layout, screen(), p.x, p.y, e.button, infoboxes.drawn())) {
        gameCanvas.setPointerCapture?.(e.pointerId);
        return;
      }
    }
    const target = layer.press(pressOf(e));
    if (target === 'none' && e.button === 1) {
      drag = lastPressCss;
      camMotion.startDrag(drag.x, drag.y, settings.get().plugins.camera.dragSpeed);
    }
    if (target === 'panel' || drag) gameCanvas.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent): void => {
    const css = cssPoint(e);
    mouse = css;
    altHeld = e.altKey;
    const s = scale();
    if (mode === 'lobby') return;
    if (mover.dragging) return mover.move(css.x / s, css.y / s);
    hoverRow = menu.pointerMove(css.x / s, css.y / s);
    layer.move(css.x / s, css.y / s, eventTime(e.timeStamp, performance.now()), e.ctrlKey || e.metaKey);
    // The drag turns the camera per client cycle in update(), from the latest mouse point.
    if (drag) drag = css;
  };
  /** End a boss select press: pointer up at `at`, or a cancel (no position: never a click). */
  const endSelectPress = (at?: { x: number; y: number }): void => {
    if (!selectPressed) return;
    selectPressed = false;
    selectPointer({ kind: 'up', x: at ? at.x : NaN, y: at ? at.y : NaN, t: performance.now() });
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (mover.dragging) return mover.release();
    endSelectPress(cssPoint(e));
    drag = null;
    pressCtrl = e.ctrlKey || e.metaKey;
    if (mode !== 'lobby') layer.release(pressOf(e));
  };
  const onCancel = (): void => {
    endSelectPress();
    mover.release();
    drag = null;
    layer.cancel();
  };
  const onLeave = (): void => {
    mouse = null;
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const css = cssPoint(e);
    if (mode === 'lobby') {
      if (e.deltaY !== 0) selectPointer({ kind: 'wheel', x: css.x, y: css.y, t: performance.now(), dy: Math.sign(e.deltaY) });
      return;
    }
    if (allSettings.wheel(css.x / scale(), css.y / scale(), e.deltaY)) return;
    // One step per wheel event, applied at once; zoomSpeed 25 is the client's increment (RuneLite
    // CameraPlugin only overrides scrollWheelZoomIncrement when it differs from 25).
    renderer.camera.zoomBy(-Math.sign(e.deltaY) * settings.get().plugins.camera.zoomSpeed);
  };
  const onContext = (e: Event): void => e.preventDefault();
  const onBlur = (): void => {
    held.clear();
    altHeld = false;
    if (settings.get().countdown.pauseWhenUnfocused && mode !== 'lobby') setPaused('blur', true);
  };
  const onFocus = (): void => setPaused('blur', false);

  gameCanvas.addEventListener('pointerdown', onPointerDown);
  gameCanvas.addEventListener('pointermove', onPointerMove);
  gameCanvas.addEventListener('pointerup', onPointerUp);
  gameCanvas.addEventListener('pointerleave', onLeave);
  gameCanvas.addEventListener('pointercancel', onCancel);
  gameCanvas.addEventListener('lostpointercapture', onCancel);
  gameCanvas.addEventListener('wheel', onWheel, { passive: false });
  gameCanvas.addEventListener('contextmenu', onContext);
  root.addEventListener('contextmenu', onContext);
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  addEventListener('blur', onBlur);
  addEventListener('focus', onFocus);

  // --- Frame ------------------------------------------------------------------------------------------
  let mode: 'lobby' | 'countdown' | 'fight' | 'replay' = 'lobby';
  let countdownTimer: ReturnType<typeof setTimeout> | undefined;

  const overlayPixels = trackDevicePixels(gameCanvas);
  const sizeOverlay = (): void => {
    const px = overlayPixels();
    const w = px.w || overlay.width;
    const h = px.h || overlay.height;
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
  };

  const moveCamera = (now: number): void => {
    const cam = settings.get().plugins.camera;
    // Boss select: the arrows pick bosses and the app's ring owns the camera (the motion still runs, idle).
    const select = mode === 'lobby';
    const yaw = select ? 0 : held.has('camera.left') ? -1 : held.has('camera.right') ? 1 : 0;
    const pitch = select ? 0 : held.has('camera.up') ? 1 : held.has('camera.down') ? -1 : 0;
    const [dYaw, dPitch] = camMotion.frame(now, { yaw, pitch }, select ? null : drag, cam.keySpeed);
    if (!select && (dYaw || dPitch)) renderer.camera.rotate(dYaw * (cam.invertYaw ? -1 : 1), dPitch * (cam.invertPitch ? -1 : 1));
  };

  const update = (f: UiFrame): void => {
    snapshot = f.snapshot;
    frameId = f.frame.frameId;
    if (f.snapshot.tick !== lastTick) {
      if (f.snapshot.tick < lastTick) predict.clear(); // a new run
      else predict.reconcile(f.snapshot.tick);
      lastTick = f.snapshot.tick;
      chat.add(f.snapshot.chat);
      world.ingest(f.snapshot);
      infoboxes.ingest(f.snapshot, f.now);
    }
    moveCamera(f.now);
    if (!ctx) return;
    sizeOverlay();
    const s = settings.get();
    const cssW = overlay.width / (devicePixelRatio || 1);
    const cssH = overlay.height / (devicePixelRatio || 1);
    baseLayout = computeLayout(s.interface.layout, cssW, cssH, s.interface.uiScale);
    layout = computeLayout(s.interface.layout, cssW, cssH, s.interface.uiScale, mover.offsets(screenKey(s.interface.layout, cssW, cssH)));
    menu.setBounds(layout.width, layout.height);
    const dpr = devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.imageSmoothingEnabled = false;
    // Boss select: no game HUD (the screen is DOM); the top canvas is cleared too.
    if (mode === 'lobby') {
      top.begin(gameCanvas, overlay.width, overlay.height);
      return;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hoverPress: Press | null = mouse ? { x: mouse.x / s.interface.uiScale, y: mouse.y / s.interface.uiScale, button: 0, shift: false, ctrl: false, t: f.now } : null;
    const hoverEntries = hoverPress && !menu.open ? layer.hover(hoverPress) : [];
    const hoverTile = mouse && hoverPress && s.plugins.tileIndicators.hoverTile.on && inWorld(hoverPress.x, hoverPress.y) ? renderer.pick(mouse).tile : null;
    const v = layout.viewport;
    const u = s.interface.uiScale;
    const worldArgs = {
      snapshot: f.snapshot, anchors: f.frame.anchors, cycle: f.cycle, now: f.now, settings: s,
      hoverTile, mouse, hoverEntries, menuOpen: menu.open,
      clip: { x: v.x * u, y: v.y * u, w: v.w * u, h: v.h * u },
      hoverAt: { x: layout.mouseover.x * u, y: layout.mouseover.y * u },
    };
    world.draw(ctx, worldArgs);

    const k = dpr * s.interface.uiScale;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (layout.frame) {
      // Fixed client: stone everywhere in the 765x503 frame except the 3D viewport.
      const f = layout.frame;
      const v = layout.viewport;
      ctx.fillStyle = '#3e3529';
      ctx.beginPath();
      ctx.rect(f.x, f.y, f.w, f.h);
      ctx.rect(v.x + v.w, v.y, -v.w, v.h);
      ctx.fill('evenodd');
      ctx.strokeStyle = '#1b1712';
      ctx.lineWidth = 2;
      ctx.strokeRect(v.x - 1, v.y - 1, v.w + 2, v.h + 2);
    }
    infoboxes.draw(ctx, f.snapshot, f.now, f.fps);
    for (const p of [...panels].reverse()) p.draw(ctx, f);
    drawStatusBars(ctx, env, env.predict.apply(f.snapshot.hud));
    addon?.drawPanels?.(ctx, env, f.snapshot);
    allSettings.draw(ctx, f);
    if (altHeld || mover.dragging) drawMovable(ctx, layout, mover.dragging, infoboxes.drawn());
    const tctx = top.begin(gameCanvas, overlay.width, overlay.height);
    if (tctx) {
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      world.drawHover(tctx, worldArgs);
      tctx.setTransform(k, 0, 0, k, 0, 0);
      tctx.imageSmoothingEnabled = false;
    }
    if (tctx) drawContextMenu(tctx, menu, hoverRow, f.snapshot.hud.combatLevel, {
      width: (t) => text.width(t, 'b12'),
      draw: (c, t, x, y, color, shadow) => text.draw(c, t, x, y, color, { font: 'b12', shadow }),
    });
  };

  const ui: Ui = {
    menu,
    setMode(m) {
      mode = m;
      topBar.setFight(m !== 'lobby');
      if (m !== 'lobby') {
        loadSprites();
        endSelectPress();
      }
      if (m === 'lobby') {
        menu.close();
        drag = null;
        closeLayer('plugins');
      }
      if (m !== 'countdown') closeLayer('countdown');
      if (m === 'lobby' || m === 'countdown') closeLayer('summary');
    },
    update,
    setEncounter(id) {
      currentEncounter = deps.encounters.find((e) => e.id === id) ?? currentEncounter;
    },
    openEncounter,
    pressPrayer(prayer, on, snap) {
      if (predict.apply(snap.hud).activePrayers.includes(prayer) === on) return false;
      if (predict.pressPrayer(prayer, snap.hud, snap.tick)) return false;
      input.push({ kind: 'prayer', prayer, t: performance.now(), frameId });
      return true;
    },
    showCountdown(ticksLeft) {
      const name = currentEncounter?.name ?? '';
      clearTimeout(countdownTimer); // a restart's countdown must not be closed by the last run's GO
      openLayer('countdown', createCountdown(name, settings.get().countdown.lengthTicks, ticksLeft), false);
      if (ticksLeft <= 0) countdownTimer = setTimeout(() => closeLayer('countdown'), 1200);
    },
    showSummary(summary) {
      openLayer(
        'summary',
        createSummary(summary, settings.get().keybinds['sim.restart'], {
          restart: () => (closeLayer('summary'), fire('sim.restart')),
          lobby: () => (closeLayer('summary'), actions.returnToLobby()),
          replay: actions.replay && (() => (closeLayer('summary'), actions.replay?.())),
        }),
        false,
      );
    },
    showSoftwareWarning(name) {
      openLayer('software', createSoftwareWarning(name), false);
    },
    openTab(tab) {
      tabs.active = tab;
      tabs.open = true;
    },
    onSelectKey(fn) {
      selectKeyFns.add(fn);
      return () => void selectKeyFns.delete(fn);
    },
    onSelectPointer(fn) {
      selectPointerFns.add(fn);
      return () => void selectPointerFns.delete(fn);
    },
    onKey(action, fn) {
      const set = listeners.get(action) ?? new Set<() => void>();
      set.add(fn);
      listeners.set(action, set);
      return () => void set.delete(fn);
    },
    dispose() {
      gameCanvas.removeEventListener('pointerdown', onPointerDown);
      gameCanvas.removeEventListener('pointermove', onPointerMove);
      gameCanvas.removeEventListener('pointerup', onPointerUp);
      gameCanvas.removeEventListener('pointerleave', onLeave);
      gameCanvas.removeEventListener('pointercancel', onCancel);
      gameCanvas.removeEventListener('lostpointercapture', onCancel);
      gameCanvas.removeEventListener('wheel', onWheel);
      gameCanvas.removeEventListener('contextmenu', onContext);
      root.removeEventListener('contextmenu', onContext);
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      removeEventListener('blur', onBlur);
      removeEventListener('focus', onFocus);
      clearTimeout(countdownTimer);
      for (const id of [...layers.keys()]) closeLayer(id);
      topBar.left.remove();
      top.dispose();
    },
  };
  ui.setMode('lobby');
  return ui;
};
