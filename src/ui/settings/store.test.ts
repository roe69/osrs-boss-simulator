import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_VERSION, clockSpeed, type Settings, type SimAddon } from '../../shared';
import { getPath, makeSettingsStore, mergeOverDefaults, migrateStored, settingsDefaults, type KeyValueStorage } from './store';

function memory(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('settings store', () => {
  it('starts from the defaults', () => {
    const s = makeSettingsStore('k', memory()).get();
    expect(s).toEqual(DEFAULT_SETTINGS);
    expect(s.graphics.fpsCap).toBe(144);
    expect(s.countdown.lengthTicks).toBe(3);
    expect(s.interface.layout).toBe('resizable-modern');
    expect(s.keybinds['tab.settings']).toBe('F11');
  });

  it('persists a change and reloads it', () => {
    const mem = memory();
    makeSettingsStore('k', mem).set('graphics', { fpsCap: 60 });
    const again = makeSettingsStore('k', mem).get();
    expect(again.graphics.fpsCap).toBe(60);
    expect(again.graphics.brightness).toBe(0.8);
  });

  it('ignores corrupt json and wrongly typed leaves', () => {
    expect(makeSettingsStore('k', memory({ k: '{not json' })).get()).toEqual(DEFAULT_SETTINGS);
    const stored = JSON.stringify({ graphics: { fpsCap: 'fast', brightness: 0.9 }, bogus: 1 });
    const s = makeSettingsStore('k', memory({ k: stored })).get();
    expect(s.graphics.fpsCap).toBe(144);
    expect(s.graphics.brightness).toBe(0.9);
    expect('bogus' in s).toBe(false);
  });

  it('survives storage that throws', () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    const store = makeSettingsStore('k', broken);
    store.set('audio', { master: 0.5 });
    expect(store.get().audio.master).toBe(0.5);
  });

  it('resets one dotted path, a section, or everything', () => {
    const store = makeSettingsStore('k', memory());
    store.set('graphics', { fpsCap: 30, brightness: 1 });
    store.reset('graphics.fpsCap');
    expect(store.get().graphics.fpsCap).toBe(144);
    expect(store.get().graphics.brightness).toBe(1);
    store.set('plugins', { tileGrid: { ...store.get().plugins.tileGrid, on: true } });
    store.reset('plugins.tileGrid.on');
    expect(store.get().plugins.tileGrid.on).toBe(false);
    store.reset('graphics');
    expect(store.get().graphics).toEqual(DEFAULT_SETTINGS.graphics);
    store.set('keybinds', { 'tab.inventory': 'KeyQ' });
    store.reset('keybinds');
    expect(store.get().keybinds).toEqual(DEFAULT_SETTINGS.keybinds);
    store.set('audio', { master: 1 });
    store.reset();
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('notifies subscribers until unsubscribed', () => {
    const store = makeSettingsStore('k', memory());
    const seen: number[] = [];
    const off = store.subscribe((s) => seen.push(s.graphics.fpsCap));
    store.set('graphics', { fpsCap: 90 });
    off();
    store.set('graphics', { fpsCap: 30 });
    expect(seen).toEqual([90]);
  });

  it('merge keeps arrays only at the default length', () => {
    const d = { a: [1, 2] };
    expect(mergeOverDefaults(d, { a: [3, 4] })).toEqual({ a: [3, 4] });
    expect(mergeOverDefaults(d, { a: [3] })).toEqual({ a: [1, 2] });
  });

  it('migrates unversioned near-silent audio to the new defaults once', () => {
    const old = { audio: { master: 0.1, muteWhenUnfocused: false, soundEffects: 0.1, areaSounds: 0.1 }, graphics: { fpsCap: 60 } };
    const mem = memory({ k: JSON.stringify(old) });
    const s = makeSettingsStore('k', mem).get();
    expect(s.audio).toEqual({ ...DEFAULT_SETTINGS.audio, muteWhenUnfocused: false });
    expect(s.graphics.fpsCap).toBe(60);
    expect(JSON.parse(mem.data.k!).version).toBe(SETTINGS_VERSION);
    // A later quiet choice survives the next load.
    makeSettingsStore('k', mem).set('audio', { master: 0.1 });
    expect(makeSettingsStore('k', mem).get().audio.master).toBe(0.1);
    expect('version' in makeSettingsStore('k', mem).get()).toBe(false);
  });

  it('turns the attack timer on once for settings saved before version 3', () => {
    const old = { version: 2, plugins: { attackTimer: { on: false, bar: false, cooldownTicks: true } } };
    const mem = memory({ k: JSON.stringify(old) });
    expect(makeSettingsStore('k', mem).get().plugins.attackTimer).toEqual({ on: true, bar: false, cooldownTicks: true });
    makeSettingsStore('k', mem).set('plugins', { attackTimer: { on: false, bar: false, cooldownTicks: true } });
    expect(makeSettingsStore('k', mem).get().plugins.attackTimer.on).toBe(false);
  });

  it("keeps an add-on plugin's values under plugins, over its defaults", () => {
    const addon: SimAddon = { plugins: [{ key: 'extraPlugin', defaults: { on: true, size: 2 }, group: { title: 'Extra', toggle: 'plugins.extraPlugin.on', rows: [] } }] };
    const defaults = settingsDefaults(addon);
    expect(getPath(defaults, 'plugins.extraPlugin.size')).toBe(2);
    expect(settingsDefaults(null)).toBe(DEFAULT_SETTINGS);
    const mem = memory();
    const store = makeSettingsStore('k', mem, defaults);
    expect(store.defaults()).toBe(defaults);
    store.reset();
    store.set('plugins', { ...store.get().plugins, extraPlugin: { on: false, size: 2 } } as Settings['plugins']);
    expect(getPath(makeSettingsStore('k', mem, defaults).get(), 'plugins.extraPlugin')).toEqual({ on: false, size: 2 });
    // Without the add-on its values are dropped, the rest kept.
    expect(getPath(makeSettingsStore('k', mem).get(), 'plugins.extraPlugin')).toBeUndefined();
  });

  it('turns the tick length and playback speed into one clock speed', () => {
    const at = (playbackSpeed: 0.5 | 1 | 2, tickLengthMs: number) => clockSpeed({ playbackSpeed, tickLengthMs });
    expect(DEFAULT_SETTINGS.simulation.tickLengthMs).toBe(600);
    expect(at(1, 600)).toBe(1);
    expect(at(1, 1200)).toBe(0.5);
    expect(at(1, 300)).toBe(2);
    expect(at(2, 1200)).toBe(1);
    expect(at(1, 10)).toBe(2);
    expect(at(1, 99999)).toBe(0.25);
    expect(at(1, NaN)).toBe(1);
  });

  it('defaults input lag to 30 ms', () => {
    expect(DEFAULT_SETTINGS.simulation.inputLagMs).toBe(30);
    expect(makeSettingsStore('k', memory()).get().simulation.inputLagMs).toBe(30);
  });

  it('moves a saved 0 ms input lag (the old default) to 30 ms once, keeping a chosen value', () => {
    const mem = memory({ k: JSON.stringify({ version: 4, simulation: { playbackSpeed: 2, inputLagMs: 0 } }) });
    expect(makeSettingsStore('k', mem).get().simulation).toEqual({ playbackSpeed: 2, tickLengthMs: 600, inputLagMs: 30 });
    makeSettingsStore('k', mem).set('simulation', { inputLagMs: 0 });
    expect(makeSettingsStore('k', mem).get().simulation.inputLagMs).toBe(0);
    const chosen = memory({ k: JSON.stringify({ version: 4, simulation: { inputLagMs: 120 } }) });
    expect(makeSettingsStore('k', chosen).get().simulation.inputLagMs).toBe(120);
  });

  it('drops settings removed from the menu from what an older build saved', () => {
    const old = { version: 4, graphics: { viewMode: '2d', fpsCap: 60 }, interface: { deviceMode: 'mobile', npcAttackOption: 'depends', uiScale: 2 }, plugins: { debug: { packetLog: true } } };
    const mem = memory({ k: JSON.stringify(old) });
    const s = makeSettingsStore('k', mem).get();
    expect(s.graphics.fpsCap).toBe(60);
    expect(s.interface.uiScale).toBe(2);
    const saved = JSON.parse(mem.data.k!);
    expect('viewMode' in saved.graphics || 'deviceMode' in saved.interface || 'npcAttackOption' in saved.interface || 'debug' in saved.plugins).toBe(false);
  });

  it('defaults the camera to the Camera plugin limits, with no mouse speed', () => {
    const cam = DEFAULT_SETTINGS.plugins.camera;
    expect([cam.on, cam.expandPitch, cam.innerLimit, cam.outerLimit, cam.zoomSpeed]).toEqual([true, true, true, 400, 25]);
    expect('mouseSpeed' in cam).toBe(false);
  });

  it('expands the pitch limit once for settings saved before version 6, drops mouse speed and the old zoom offsets', () => {
    const old = { version: 5, plugins: { camera: { expandPitch: false, keySpeed: 3, mouseSpeed: 2, zoomInner: 500, zoomOuter: 20 } } };
    const mem = memory({ k: JSON.stringify(old) });
    const cam = makeSettingsStore('k', mem).get().plugins.camera;
    expect([cam.expandPitch, cam.keySpeed, cam.innerLimit, cam.outerLimit]).toEqual([true, 3, true, 400]);
    const saved = JSON.parse(mem.data.k!).plugins.camera;
    expect('mouseSpeed' in saved || 'zoomInner' in saved || 'zoomOuter' in saved).toBe(false);
    makeSettingsStore('k', mem).set('plugins', { camera: { ...cam, expandPitch: false } });
    expect(makeSettingsStore('k', mem).get().plugins.camera.expandPitch).toBe(false);
  });

  it('does not pause on focus loss by default, and turns a pre-7 saved on off once', () => {
    expect(DEFAULT_SETTINGS.countdown.pauseWhenUnfocused).toBe(false);
    const mem = memory({ k: JSON.stringify({ version: 6, countdown: { enabled: true, lengthTicks: 4, pauseWhenUnfocused: true } }) });
    const cd = makeSettingsStore('k', mem).get().countdown;
    expect([cd.pauseWhenUnfocused, cd.lengthTicks]).toEqual([false, 4]);
    makeSettingsStore('k', mem).set('countdown', { ...cd, pauseWhenUnfocused: true });
    expect(makeSettingsStore('k', mem).get().countdown.pauseWhenUnfocused).toBe(true);
  });

  it('moves a pre-8 saved brightness 0.6 to the game default 0.8 and clamps others to 0.5-1.0', () => {
    expect(DEFAULT_SETTINGS.graphics.brightness).toBe(0.8);
    const load = (b: number): number => makeSettingsStore('k', memory({ k: JSON.stringify({ version: 7, graphics: { brightness: b } }) })).get().graphics.brightness;
    expect([load(0.6), load(0.4), load(1.2), load(0.7)]).toEqual([0.8, 0.5, 1, 0.7]);
    const mem = memory({ k: JSON.stringify({ version: 7, graphics: { brightness: 0.6 } }) });
    makeSettingsStore('k', mem).set('graphics', { brightness: 0.6 });
    expect(makeSettingsStore('k', mem).get().graphics.brightness).toBe(0.6);
  });

  it('leaves current-version data alone', () => {
    const cur = { version: SETTINGS_VERSION, audio: { master: 0.2, soundEffects: 0.3 } };
    expect(migrateStored(cur)).toBe(cur);
    expect(makeSettingsStore('k', memory({ k: JSON.stringify(cur) })).get().audio.soundEffects).toBe(0.3);
  });
});
