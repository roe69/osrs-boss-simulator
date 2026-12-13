// What the Settings drawer, the Plugins drawer and the All Settings window show: one row per setting leaf, in the
// order and with the labels of docs/ux.md 5-6. Defaults come from DEFAULT_SETTINGS via the path.

import type { SimAddon } from '../../shared';

export type RowKind =
  | { readonly kind: 'toggle' }
  | { readonly kind: 'choice'; readonly choices: readonly { readonly value: string | number; readonly label: string }[] }
  | { readonly kind: 'range'; readonly min: number; readonly max: number; readonly step: number; readonly unit?: '%' | 'ms' | 'px/s' | 'x' }
  | { readonly kind: 'number'; readonly min: number; readonly max: number; readonly step: number }
  | { readonly kind: 'color' }
  | { readonly kind: 'colors' }
  /** A button showing a key (KeyboardEvent.code, '' = none) that captures the next key press. */
  | { readonly kind: 'key' }
  /** A button that resets the path (state the player sets elsewhere, such as Alt + drag positions). */
  | { readonly kind: 'reset'; readonly button: string };

export type SettingRow = RowKind & {
  /** Dotted settings path ("graphics.fpsCap"). */
  readonly path: string;
  readonly label: string;
  readonly help?: string;
};

export interface RowGroup {
  readonly title: string;
  /** Plugins: the path of the plugin's on/off toggle. */
  readonly toggle?: string;
  readonly help?: string;
  readonly rows: readonly SettingRow[];
}

const toggle = (path: string, label: string, help?: string): SettingRow => ({ kind: 'toggle', path, label, help });
const range = (path: string, label: string, min: number, max: number, step: number, unit?: '%' | 'ms' | 'px/s' | 'x'): SettingRow => ({
  kind: 'range', path, label, min, max, step, unit,
});
const num = (path: string, label: string, min: number, max: number, step = 1): SettingRow => ({ kind: 'number', path, label, min, max, step });
const color = (path: string, label: string): SettingRow => ({ kind: 'color', path, label });
const key = (path: string, label: string): SettingRow => ({ kind: 'key', path, label });
function choice(path: string, label: string, choices: readonly (readonly [string | number, string])[], help?: string): SettingRow {
  return { kind: 'choice', path, label, help, choices: choices.map(([value, l]) => ({ value, label: l })) };
}

/** Settings drawer (ux.md 5). */
export const SETTINGS_GROUPS: readonly RowGroup[] = [
  {
    title: 'Simulation',
    rows: [
      choice('simulation.playbackSpeed', 'Playback speed', [[0.5, '0.5x'], [1, '1x'], [2, '2x']]),
      range('simulation.tickLengthMs', 'Tick Length', 300, 2400, 60, 'ms'),
      range('simulation.inputLagMs', 'Input Lag', 0, 1000, 10, 'ms'),
    ],
  },
  {
    title: 'Start of fight countdown',
    rows: [
      toggle('countdown.enabled', 'Countdown'),
      num('countdown.lengthTicks', 'Length (ticks)', 1, 5),
      toggle('countdown.pauseWhenUnfocused', 'Pause simulator when unfocused'),
    ],
  },
  {
    title: 'Graphics & Performance',
    rows: [
      range('graphics.brightness', 'Brightness', 0.4, 1.2, 0.05),
      range('graphics.contrast', 'Contrast', 0.5, 2, 0.05),
      range('graphics.saturation', 'Saturation', 0, 2, 0.05),
      range('graphics.renderScale', '3D render scale', 0.25, 1, 0.05),
      choice('graphics.fpsCap', 'FPS cap', [[0, 'Uncapped'], [144, '144 FPS'], [120, '120 FPS'], [90, '90 FPS'], [60, '60 FPS'], [30, '30 FPS']]),
      choice('graphics.antiAliasing', 'Anti-aliasing', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']], 'Auto is off without hardware acceleration. Needs a reload.'),
      choice('graphics.banding', 'Colour banding', [['game', 'Game'], ['smooth', 'Smooth']]),
      toggle('graphics.smoothAnimations', 'Smooth animations'),
      toggle('graphics.removeVertexSnapping', 'Remove vertex snapping'),
      num('graphics.drawDistance', 'Draw distance (tiles, 0 = all)', 0, 184),
      num('graphics.fogDepth', 'Fog depth (0 = off)', 0, 100),
    ],
  },
  {
    title: 'Interface',
    rows: [
      choice('interface.layout', 'Layout', [['fixed', 'Fixed'], ['resizable-classic', 'Classic'], ['resizable-modern', 'Modern']], 'Fixed, Resizable - Classic or Resizable - Modern.'),
      range('interface.uiScale', 'Interface scaling', 1, 3, 1 / 6, '%'),
      toggle('interface.infoboxOutline', 'Infobox text outline'),
      toggle('interface.alwaysShowNpcHealth', 'Always show npc health bars'),
      toggle('interface.transparentSidePanel', 'Transparent side panel'),
      toggle('interface.hotkeysCloseSidePanel', 'Hotkeys close side panel'),
      toggle('interface.transparentChatbox', 'Transparent chatbox'),
      toggle('interface.clickThroughChatbox', 'Click through transparent chatbox'),
      {
        kind: 'reset', path: 'interface.hudPositions', label: 'Interface positions', button: 'Reset',
        help: 'Hold Alt and drag the minimap, chatbox, side panel or Plugins panel to move it (Alt + right-click resets one).',
      },
    ],
  },
];

/** Audio rows (ux.md 4): the Settings drawer and the All Settings window. */
export const AUDIO_ROWS: readonly SettingRow[] = [
  range('audio.master', 'Master Volume', 0, 1, 0.01, '%'),
  toggle('audio.muteWhenUnfocused', 'Mute when unfocused'),
  range('audio.soundEffects', 'Sound Effects', 0, 1, 0.01, '%'),
  range('audio.areaSounds', 'Area Sounds', 0, 1, 0.01, '%'),
];

const tile = (key: 'trueTile' | 'hoverTile' | 'destinationTile', label: string): SettingRow[] => {
  const p = `plugins.tileIndicators.${key}`;
  return [toggle(`${p}.on`, label), color(`${p}.color`, `${label} colour`), range(`${p}.width`, `${label} width`, 0.5, 5, 0.5), toggle(`${p}.cornersOnly`, `${label} corners only`)];
};

const CHANGE_MODES = [['always', 'Always'], ['boosted', 'Boosted'], ['never', 'Never']] as const;
const BAR_MODES = [['disabled', 'Disabled'], ['hitpoints', 'Hitpoints'], ['prayer', 'Prayer'], ['runEnergy', 'Run Energy'], ['specialAttack', 'Special Attack']] as const;

/** Plugins drawer (ux.md 6), only the plugins the Settings contract carries. */
export const PLUGIN_GROUPS: readonly RowGroup[] = [
  {
    title: 'Anti Drag',
    toggle: 'plugins.antiDrag.on',
    rows: [
      toggle('plugins.antiDrag.requireShift', 'Require Shift to drag'),
      toggle('plugins.antiDrag.ctrlDragsNow', 'Ctrl to drag immediately'),
      range('plugins.antiDrag.delayMs', 'Drag delay', 0, 1000, 10, 'ms'),
    ],
  },
  {
    title: 'Attack Timer Metronome',
    toggle: 'plugins.attackTimer.on',
    rows: [toggle('plugins.attackTimer.bar', 'Show Attack Bar'), toggle('plugins.attackTimer.cooldownTicks', 'Show Attack Cooldown Ticks')],
  },
  {
    title: 'Boss Health Bar',
    toggle: 'plugins.bossHealthBar.on',
    rows: [
      toggle('plugins.bossHealthBar.name', 'Show boss name'),
      toggle('plugins.bossHealthBar.hitpoints', 'Show hitpoints'),
      toggle('plugins.bossHealthBar.percent', 'Show percentage'),
    ],
  },
  {
    title: 'Camera',
    toggle: 'plugins.camera.on',
    rows: [
      toggle('plugins.camera.expandPitch', 'Expand pitch limit'),
      toggle('plugins.camera.invertYaw', 'Invert yaw'),
      toggle('plugins.camera.invertPitch', 'Invert pitch'),
      toggle('plugins.camera.rightClickMoves', 'Right-click moves camera'),
      num('plugins.camera.keySpeed', 'Keyboard speed', 1, 10),
      {
        ...range('plugins.camera.dragSpeed', 'Middle-mouse drag speed', 0.25, 2, 0.05, 'x'),
        help: 'Game px per screen px of middle drag. 1 matches the game unstretched; stretched mode at scale s turns like 1 / s.',
      },
      toggle('plugins.camera.innerLimit', 'Expand inner zoom limit', 'Zoom in up to 1400 instead of 896.'),
      { ...num('plugins.camera.outerLimit', 'Expand outer zoom limit', -400, 400), help: 'How much further out than the game you can zoom (negative: less).' },
      num('plugins.camera.zoomSpeed', 'Zoom speed', 1, 100),
    ],
  },
  {
    title: 'Ground Markers',
    toggle: 'plugins.groundMarkers.on',
    help: 'Shift + right-click a tile to mark it. Import takes the list RuneLite exports from the World Map orb.',
    rows: [
      color('plugins.groundMarkers.color', 'Tile color'),
      range('plugins.groundMarkers.borderWidth', 'Border width', 0.5, 5, 0.5),
      num('plugins.groundMarkers.fillOpacity', 'Fill opacity (0-255)', 0, 255),
    ],
  },
  {
    title: 'Key Remapping',
    toggle: 'plugins.keyRemapping.on',
    help: 'A key press acts as the key it replaces. The simulator has no chat typing, so the remaps apply whenever the plugin is on.',
    rows: [
      toggle('plugins.keyRemapping.remapCamera', 'Remap camera'),
      key('plugins.keyRemapping.up', 'Camera up key'),
      key('plugins.keyRemapping.down', 'Camera down key'),
      key('plugins.keyRemapping.left', 'Camera left key'),
      key('plugins.keyRemapping.right', 'Camera right key'),
      toggle('plugins.keyRemapping.remapFKeys', 'Remap F-keys'),
      ...Array.from({ length: 12 }, (_, i) => key(`plugins.keyRemapping.f${i + 1}`, `F${i + 1}`)),
      key('plugins.keyRemapping.esc', 'ESC'),
    ],
  },
  {
    title: 'Timers & Buffs',
    toggle: 'plugins.timers.on',
    help: 'An infobox with a countdown for each running potion effect, Death Charge and thrall. Only the timers the simulator models.',
    rows: [
      toggle('plugins.timers.stamina', 'Stamina timer'),
      toggle('plugins.timers.overload', 'Overload timer'),
      toggle('plugins.timers.prayerEnhance', 'Prayer enhance timer'),
      toggle('plugins.timers.surge', 'Surge potion timer'),
      toggle('plugins.timers.antipoison', 'Antipoison/venom timers'),
      toggle('plugins.timers.arceuus', 'Arceuus spells duration'),
      toggle('plugins.timers.arceuusCooldown', 'Arceuus spells cooldown'),
    ],
  },
  {
    title: 'Boosts Information',
    toggle: 'plugins.boosts.on',
    help: 'An infobox per boosted or drained skill, and the time to the next stat step.',
    rows: [
      choice('plugins.boosts.displayBoosts', 'Display boosts', [['none', 'None'], ['combat', 'Combat'], ['nonCombat', 'Non-combat'], ['both', 'Both']], 'Configures which skill boosts to display.'),
      { ...toggle('plugins.boosts.relativeBoost', 'Show relative boosts'), help: 'Show the boost (+5) instead of the level.' },
      toggle('plugins.boosts.displayInfoboxes', 'Display infoboxes'),
      choice('plugins.boosts.nextBuffChange', 'Next buff change', CHANGE_MODES, 'When to show the time until boosted stats drain a level.'),
      choice('plugins.boosts.nextDebuffChange', 'Next debuff change', CHANGE_MODES, 'When to show the time until drained stats restore a level.'),
      { ...num('plugins.boosts.boostThreshold', 'Boost threshold', 0, 99), help: 'Number of levels above your base level at which boosted levels will be displayed in a different color.' },
    ],
  },
  {
    title: 'DPS Counter',
    toggle: 'plugins.dpsCounter.on',
    help: 'Your damage and DPS on npcs in a panel at the top left; hover it for the fight time. Time is counted in game ticks.',
    rows: [
      { ...toggle('plugins.dpsCounter.showDamage', 'Show damage'), help: 'Show total damage instead of DPS.' },
      { ...toggle('plugins.dpsCounter.autoPause', 'Auto pause'), help: 'Pause the DPS tracker when a boss dies.' },
      { ...toggle('plugins.dpsCounter.autoReset', 'Auto reset'), help: 'Reset the DPS tracker when a boss dies.' },
      { ...toggle('plugins.dpsCounter.bossDamage', 'Only boss damage'), help: 'Only count damage done to the boss, and not to other NPCs.' },
    ],
  },
  {
    title: 'Special Attack Counter',
    toggle: 'plugins.specialCounter.on',
    help: 'Counts the special attacks of each weapon on the npc: hits for most, damage for Bandos godsword, Tonalztics and the like. Cleared when the npc dies or the fight restarts.',
    rows: [{ ...toggle('plugins.specialCounter.infobox', 'Infobox'), help: 'Adds an infobox counting special attacks.' }],
  },
  {
    title: 'Status Bars',
    toggle: 'plugins.statusBars.on',
    help: 'Bars beside the side panel for hitpoints, prayer, run energy or special attack. Shown while the side panel is open.',
    rows: [
      toggle('plugins.statusBars.counters', 'Show counters'),
      toggle('plugins.statusBars.icons', 'Show icons'),
      choice('plugins.statusBars.left', 'Left bar', BAR_MODES),
      choice('plugins.statusBars.right', 'Right bar', BAR_MODES),
      { ...num('plugins.statusBars.barWidth', 'Bar width', 3, 40), help: 'The width of the status bars in the modern resizable layout.' },
    ],
  },
  {
    title: 'Metronome',
    toggle: 'plugins.metronome.on',
    help: 'Plays a sound on a chosen tick to count the game ticks. The volumes scale the Sound Effects volume.',
    rows: [
      { ...num('plugins.metronome.tickCount', 'Tick count', 0, 100), help: 'The tick on which a sound will be played. 0 plays none.' },
      { ...num('plugins.metronome.tickVolume', 'Tick volume', 0, 127), help: 'A value of 0 will disable tick sounds.' },
      { ...num('plugins.metronome.tockVolume', 'Tock volume', 0, 127), help: 'A value of 0 will disable tock sounds.' },
    ],
  },
  {
    title: 'Mouse Tooltips',
    toggle: 'plugins.mouseTooltips.on',
    help: 'What a left click does, in a box under the cursor (the game also shows it at the top left).',
    rows: [],
  },
  {
    title: 'Defence Tracker',
    toggle: 'plugins.defenceTracker.on',
    help: "The Defence level an npc has left once something has drained it, over its head and as an infobox.",
    rows: [toggle('plugins.defenceTracker.overhead', 'Show over the npc'), toggle('plugins.defenceTracker.infobox', 'Show infobox')],
  },
  {
    title: 'Tick Counter',
    toggle: 'plugins.tickCounter.on',
    rows: [
      toggle('plugins.tickCounter.infobox', 'Show Infobox'),
      toggle('plugins.tickCounter.aboveHead', 'Show Above Head'),
      num('plugins.tickCounter.cycleLength', 'Cycle Length', 1, 10),
      { kind: 'colors', path: 'plugins.tickCounter.colors', label: 'Colors (all, 1, 2, 3, 4)' },
    ],
  },
  {
    title: 'Tile Grid',
    toggle: 'plugins.tileGrid.on',
    rows: [color('plugins.tileGrid.color', 'Color'), range('plugins.tileGrid.opacity', 'Opacity', 0, 1, 0.05, '%'), range('plugins.tileGrid.width', 'Line width', 0.5, 5, 0.5)],
  },
  {
    title: 'Tile Indicators',
    toggle: 'plugins.tileIndicators.on',
    rows: [...tile('trueTile', 'True Tile'), ...tile('hoverTile', 'Hover Tile'), ...tile('destinationTile', 'Destination Tile')],
  },
  {
    title: 'NPC Highlights',
    toggle: 'plugins.npcHighlight.on',
    rows: [toggle('plugins.npcHighlight.trueTile', 'True Tile')],
  },
  {
    title: 'XP Drops',
    toggle: 'plugins.xpDrops.on',
    rows: [
      toggle('plugins.xpDrops.predictedHit', 'Show predicted hit'),
      toggle('plugins.xpDrops.group', 'Group XP drops'),
      toggle('plugins.xpDrops.icons', 'Show skill icons'),
      range('plugins.xpDrops.speed', 'Speed', 10, 200, 1, 'px/s'),
    ],
  },
];

/** The Plugins drawer's groups: the built-in ones with each add-on plugin's placed before its `drawerBefore`. */
export function pluginGroups(addon: SimAddon | null): readonly RowGroup[] {
  const extra = addon?.plugins ?? [];
  if (extra.length === 0) return PLUGIN_GROUPS;
  const out = [...PLUGIN_GROUPS];
  for (const p of extra) {
    const i = p.drawerBefore ? out.findIndex((g) => g.title === p.drawerBefore) : -1;
    out.splice(i < 0 ? out.length : i, 0, p.group);
  }
  return out;
}

/** Every path a row (or a plugin toggle) edits. */
export function allRowPaths(): string[] {
  const out: string[] = [];
  for (const g of [...SETTINGS_GROUPS, ...PLUGIN_GROUPS]) {
    if (g.toggle) out.push(g.toggle);
    for (const r of g.rows) out.push(r.path);
  }
  for (const r of AUDIO_ROWS) out.push(r.path);
  return out;
}

/** Typo-tolerant match for the drawer search: every query word is a substring or 1 edit from a label word. */
export function matchesSearch(label: string, query: string): boolean {
  const words = label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const hay = label.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((q) => hay.includes(q) || words.some((w) => withinOneEdit(w.slice(0, q.length + 1), q) || withinOneEdit(w, q)));
}

function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
