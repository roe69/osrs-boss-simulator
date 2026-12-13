// Where each HUD piece sits, in ui units (CSS px / uiScale). Sizes are the OSRS interface sizes: side
// panel content 190x261, tab stones 33x36, chatbox 519x142 + a 23 px button row, fixed client 765x503.

import { SIDE_TABS, type SideTab } from '../../shared';
import type { Rect } from '../menu/contextMenu';

export type Layout = 'fixed' | 'resizable-classic' | 'resizable-modern';

export interface OrbRects {
  readonly hp: Rect;
  readonly prayer: Rect;
  readonly run: Rect;
  readonly spec: Rect;
}

/** Plugin overlays drawn on the HUD; each moves on its own with Alt + drag, in every layout. */
export type OverlayPart = 'tickCounter' | 'infobox' | 'bossBar' | 'xpCounter' | 'chatCorner' | 'dpsCounter';
export const OVERLAY_PARTS: readonly OverlayPart[] = ['tickCounter', 'infobox', 'bossBar', 'xpCounter', 'chatCorner', 'dpsCounter'];
/** Each overlay's origin (top left) and nominal size, offsets applied. */
export type OverlayRects = { readonly [K in OverlayPart]: Rect };

export interface HudLayout {
  readonly layout: Layout;
  /** ui units of the whole overlay. */
  readonly width: number;
  readonly height: number;
  /** Fixed mode: the 765x503 client frame; null in resizable modes. */
  readonly frame: Rect | null;
  /** 3D view area. */
  readonly viewport: Rect;
  readonly tabs: readonly { readonly tab: SideTab; readonly rect: Rect }[];
  /** Side panel background box (holds the 190x261 content). */
  readonly panel: Rect;
  readonly content: Rect;
  /** Infobox row origin (boxes grow to the right). */
  readonly infobox: Rect;
  readonly minimap: { readonly cx: number; readonly cy: number; readonly r: number };
  readonly compass: Rect;
  readonly orbs: OrbRects;
  /** World map orb (interface 160 child 49). */
  readonly worldMap: Rect;
  /** Minimap frame sprite origin (resizable 161/164 child 32, fixed 548 child 23). */
  readonly minimapFrame: { readonly x: number; readonly y: number };
  readonly chat: Rect;
  readonly chatButtons: Rect;
  /** FPS counter anchor (right-aligned at x). */
  readonly fps: { readonly x: number; readonly y: number };
  /** XP counter box; xp drops rise from below it and vanish at its bottom edge. */
  readonly xpCounter: Rect;
  /** Mouse-over text baseline start: top left of the 3D view (resizable: under the top bar). */
  readonly mouseover: { readonly x: number; readonly y: number };
  readonly overlays: OverlayRects;
}

/** Bottom of the DOM top bar (Menu / Practice / ... buttons) in CSS px; the mouse-over text sits under it. */
export const TOP_BAR_H = 34;

/** HUD groups the player can move with Alt + drag (resizable layouts only). */
export type HudPart = 'side' | 'chat' | 'minimap';
export const HUD_PARTS: readonly HudPart[] = ['side', 'chat', 'minimap'];
/** Offsets from the default spot, ui units. */
export type PartOffsets = { readonly [K in HudPart | OverlayPart]?: { readonly dx: number; readonly dy: number } };

export const FIXED_W = 765;
export const FIXED_H = 503;
export const CONTENT_W = 190;
export const CONTENT_H = 261;
export const TAB_W = 33;
export const TAB_H = 36;
export const ORB_W = 57;
export const ORB_H = 34;
const CHAT_W = 519;
const CHAT_H = 142;
const BUTTONS_H = 23;
// Interface 122: counter box 115 wide, 29 high, with a 25x25 icon at x 2.
const XP_COUNTER_W = 115;
const XP_COUNTER_H = 29;

/** The DPS Counter panel: RuneLite's 129 px minimum text width plus its 10 px offset, a title and one row. */
export const DPS_W = 139;
export const DPS_H = 44;
const BOSS_BAR_W = 230;
const BOSS_BAR_H = 40;
/** The chat corner overlay spot (an add-on draws there). */
export const CHAT_CORNER_SIZE = 50;
/** Gap RuneLite keeps between a snapped overlay and the interface it sits against. */
const OVERLAY_BORDER = 5;

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** Interface 160 (orbs) from its root (ox, oy), rootW x rootH: orb children 7, 18, 26, 34 and the world map orb 49. */
function orbsFrom(ox: number, oy: number, rootW: number, rootH: number): { orbs: OrbRects; worldMap: Rect } {
  return {
    orbs: {
      hp: rect(ox, oy + 37, ORB_W, ORB_H),
      prayer: rect(ox, oy + 71, ORB_W, ORB_H),
      run: rect(ox + 10, oy + 103, ORB_W, ORB_H),
      spec: rect(ox + 32, oy + 128, ORB_W, ORB_H),
    },
    // Aligned to the root's bottom right: x 0, y 30.
    worldMap: rect(ox + rootW - 30, oy + rootH - 30 - 30, 30, 30),
  };
}

/** Default overlay spots (before Alt + drag offsets). */
function overlaysOf(infobox: Rect, viewport: Rect, fixed: boolean, xpCounter: Rect, chat: Rect): OverlayRects {
  return {
    tickCounter: rect(infobox.x + 2, infobox.y, 32, 32),
    infobox: rect(infobox.x + 2, infobox.y, 32, 32),
    bossBar: rect(Math.round(viewport.x + viewport.w / 2 - BOSS_BAR_W / 2), fixed ? viewport.y + 4 : 4, BOSS_BAR_W, BOSS_BAR_H),
    xpCounter,
    // RuneLite TOP_LEFT: the view's top left corner, under the mouse-over text.
    dpsCounter: rect(viewport.x + 5, fixed ? viewport.y + 48 : 56, DPS_W, DPS_H),
    // RuneLite ABOVE_CHATBOX_RIGHT: a 50x50 spot above the chatbox's right end, for an add-on's box.
    chatCorner: rect(chat.x + chat.w - CHAT_CORNER_SIZE - OVERLAY_BORDER, chat.y - CHAT_CORNER_SIZE - OVERLAY_BORDER, CHAT_CORNER_SIZE, CHAT_CORNER_SIZE),
  };
}

function tabRow(tabs: readonly SideTab[], x: number, y: number): { tab: SideTab; rect: Rect }[] {
  return tabs.map((tab, i) => ({ tab, rect: rect(x + i * TAB_W, y, TAB_W, TAB_H) }));
}

/** Layout with the player's moved parts applied (offsets ignored in fixed mode, clamped on screen). */
export function computeLayout(layout: Layout, cssWidth: number, cssHeight: number, uiScale: number, offsets: PartOffsets = {}): HudLayout {
  const base = baseLayout(layout, cssWidth, cssHeight, uiScale);
  if (layout === 'fixed') return moveOverlays(base, offsets);
  const L = moveOverlays(HUD_PARTS.reduce((acc, part) => movePart(acc, part, offsets[part]), base), offsets);
  // FPS right-aligned under the minimap group, so it follows a move; above or left of it when there is no room.
  const b = partBounds(L, 'minimap');
  const below = b.y + b.h + 13;
  const fps = below <= L.height - 2 ? { x: b.x + b.w - 2, y: below } : b.y >= 14 ? { x: b.x + b.w - 2, y: b.y - 4 } : { x: b.x - 4, y: b.y + 13 };
  return { ...L, fps };
}

/** Overlays shifted by their offsets, kept on screen at their nominal size. */
function moveOverlays(L: HudLayout, offsets: PartOffsets): HudLayout {
  const o: Record<OverlayPart, Rect> = { ...L.overlays };
  for (const part of OVERLAY_PARTS) {
    const off = offsets[part];
    if (!off || (!off.dx && !off.dy)) continue;
    const r = o[part];
    const d = clampRect(L, r, off.dx, off.dy);
    o[part] = rect(r.x + d.dx, r.y + d.dy, r.w, r.h);
  }
  return { ...L, overlays: o };
}

/** Offset clamped so the box r stays on screen. */
export function clampRect(L: Pick<HudLayout, 'width' | 'height'>, r: Rect, dx: number, dy: number): { dx: number; dy: number } {
  const clamp = (v: number, lo: number, hi: number): number => Math.round(Math.min(Math.max(v, lo), Math.max(lo, hi)));
  return { dx: clamp(dx, -r.x, L.width - r.x - r.w), dy: clamp(dy, -r.y, L.height - r.y - r.h) };
}

/** Box around a part's pieces (hit test for Alt + drag, and the clamp). */
export function partBounds(L: HudLayout, part: HudPart): Rect {
  switch (part) {
    case 'chat':
      return union([L.chat, L.chatButtons]);
    case 'side':
      return union([L.panel, ...L.tabs.map((t) => t.rect)]);
    case 'minimap': {
      const m = L.minimap;
      return union([L.compass, L.worldMap, ...Object.values(L.orbs), rect(m.cx - m.r - 5, m.cy - m.r - 5, 2 * m.r + 10, 2 * m.r + 10)]);
    }
  }
}

/** Where Alt + drag grabs a part: the side panel by its body only, so its tab stones stay plain clicks. */
export function partHandle(L: HudLayout, part: HudPart): Rect {
  return part === 'side' ? L.panel : partBounds(L, part);
}

/** Topmost movable part whose handle is under a point, or null. */
export function partAt(L: HudLayout, x: number, y: number): HudPart | null {
  if (L.layout === 'fixed') return null;
  return HUD_PARTS.find((p) => inside(partHandle(L, p), x, y)) ?? null;
}

/** Offset clamped so the whole part stays on screen. */
export function clampOffset(L: HudLayout, part: HudPart, dx: number, dy: number): { dx: number; dy: number } {
  return clampRect(L, partBounds(L, part), dx, dy);
}

function union(rs: readonly Rect[]): Rect {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return rect(x, y, Math.max(...rs.map((r) => r.x + r.w)) - x, Math.max(...rs.map((r) => r.y + r.h)) - y);
}

function movePart(L: HudLayout, part: HudPart, off: { dx: number; dy: number } | undefined): HudLayout {
  if (!off || (!off.dx && !off.dy)) return L;
  const { dx, dy } = clampOffset(L, part, off.dx, off.dy);
  const sh = (r: Rect): Rect => rect(r.x + dx, r.y + dy, r.w, r.h);
  switch (part) {
    case 'chat':
      // The chat corner spot is snapped above the chatbox and follows it.
      return { ...L, chat: sh(L.chat), chatButtons: sh(L.chatButtons), overlays: { ...L.overlays, chatCorner: sh(L.overlays.chatCorner) } };
    case 'side': {
      // The infoboxes sit on the side panel (infobox position "inventory") and follow it.
      const ov = L.overlays;
      return {
        ...L, panel: sh(L.panel), content: sh(L.content), infobox: sh(L.infobox), tabs: L.tabs.map((t) => ({ tab: t.tab, rect: sh(t.rect) })),
        overlays: { ...ov, tickCounter: sh(ov.tickCounter), infobox: sh(ov.infobox) },
      };
    }
    case 'minimap': {
      const o = L.orbs;
      return {
        ...L,
        minimap: { cx: L.minimap.cx + dx, cy: L.minimap.cy + dy, r: L.minimap.r },
        minimapFrame: { x: L.minimapFrame.x + dx, y: L.minimapFrame.y + dy },
        compass: sh(L.compass),
        worldMap: sh(L.worldMap),
        orbs: { hp: sh(o.hp), prayer: sh(o.prayer), run: sh(o.run), spec: sh(o.spec) },
      };
    }
  }
}

function baseLayout(layout: Layout, cssWidth: number, cssHeight: number, uiScale: number): HudLayout {
  const W = cssWidth / uiScale;
  const H = cssHeight / uiScale;
  // Mouse-over text: under the DOM top bar, which does not scale with the ui.
  const hoverY = Math.ceil((TOP_BAR_H + 2) / uiScale) + 13;
  if (layout === 'fixed') return fixedLayout(W, H, hoverY);

  // Interfaces 161 / 164: the minimap group (child 92, 211x207) is right-aligned at the top; in it the
  // 152x152 map mask (child 30) sits 6 px from the right edge at y 8, the compass (child 31, 36x36) at
  // 32,3, the frame (child 32, 182 wide) at the right edge and the orbs root (child 33, 207x197) at 0,10.
  const gx = W - 211;
  const cx = gx + 211 - 6 - 76;
  const cy = 8 + 76;
  const minimap = { cx, cy, r: 73 };
  const compass = rect(gx + 32, 3, 36, 36);
  const { orbs, worldMap } = orbsFrom(gx, 10, 207, 197);
  const minimapFrame = { x: W - 182, y: 0 };
  const chat = rect(0, H - BUTTONS_H - CHAT_H, CHAT_W, CHAT_H);
  const chatButtons = rect(0, H - BUTTONS_H, CHAT_W, BUTTONS_H);
  // Placed under the minimap by computeLayout.
  const fps = { x: W - 3, y: 13 };
  // XP counter left of the orbs at the top; drops rise to it.
  const xpCounter = rect(orbs.hp.x - 6 - XP_COUNTER_W, 4, XP_COUNTER_W, XP_COUNTER_H);
  const viewport = rect(0, 0, W, H);

  if (layout === 'resizable-modern') {
    const tabsX = W - SIDE_TABS.length * TAB_W;
    const panel = rect(W - 204, H - TAB_H - 275, 204, 275);
    const infobox = rect(panel.x, panel.y - 36, 204, 32);
    return {
      layout, width: W, height: H, frame: null, viewport,
      tabs: tabRow(SIDE_TABS, tabsX, H - TAB_H),
      panel, content: rect(panel.x + 7, panel.y + 7, CONTENT_W, CONTENT_H),
      infobox,
      minimap, minimapFrame, compass, orbs, worldMap, chat, chatButtons, fps, xpCounter, mouseover: { x: 6, y: hoverY },
      overlays: overlaysOf(infobox, viewport, false, xpCounter, chat),
    };
  }
  // Classic: tabs above and below the panel.
  const panelW = 7 * TAB_W;
  const x = W - panelW;
  const panel = rect(x, H - TAB_H - 298, panelW, 298);
  const top = SIDE_TABS.slice(0, 6);
  const bottom = SIDE_TABS.slice(6);
  const infobox = rect(x, panel.y - TAB_H - 36, panelW, 32);
  return {
    layout, width: W, height: H, frame: null, viewport,
    tabs: [...tabRow(top, x, panel.y - TAB_H), ...tabRow(bottom, x + 6 * TAB_W, H - TAB_H)],
    panel, content: rect(x + Math.round((panelW - CONTENT_W) / 2), panel.y + 18, CONTENT_W, CONTENT_H),
    infobox,
    minimap, minimapFrame, compass, orbs, worldMap, chat, chatButtons, fps, xpCounter, mouseover: { x: 6, y: hoverY },
    overlays: overlaysOf(infobox, viewport, false, xpCounter, chat),
  };
}

/** Fixed 765x503 client, centred in the window when there is room. */
function fixedLayout(W: number, H: number, hoverY: number): HudLayout {
  const ox = Math.max(0, Math.floor((W - FIXED_W) / 2));
  const oy = Math.max(0, Math.floor((H - FIXED_H) / 2));
  const r = (x: number, y: number, w: number, h: number): Rect => rect(ox + x, oy + y, w, h);
  // Interface 548: the minimap group (child 9) at 516,4; in it the map mask (child 22, 145x151) at 54,5,
  // the compass (child 21, 32x33) and frame (child 23) at 29,0 and the orbs root (child 25, 236x163) at 0,0.
  const cx = ox + 516 + 54 + 73;
  const cy = oy + 4 + 5 + 75;
  const { orbs, worldMap } = orbsFrom(ox + 516, oy + 4, 236, 163);
  const viewport = r(4, 4, 512, 334);
  const infobox = r(8, 300, 300, 32);
  const xpCounter = r(392, 24, XP_COUNTER_W, XP_COUNTER_H);
  return {
    layout: 'fixed', width: W, height: H,
    frame: r(0, 0, FIXED_W, FIXED_H),
    viewport,
    tabs: [...tabRow(SIDE_TABS.slice(0, 6), ox + 522, oy + 168), ...tabRow(SIDE_TABS.slice(6), ox + 522 + 6 * TAB_W, oy + 466)],
    panel: r(522, 204, 7 * TAB_W, 262),
    content: r(553, 205, CONTENT_W, CONTENT_H),
    infobox,
    minimap: { cx, cy, r: 73 },
    minimapFrame: { x: ox + 516 + 29, y: oy + 4 },
    compass: r(545, 4, 32, 33),
    orbs,
    worldMap,
    chat: r(0, 338, CHAT_W, CHAT_H),
    chatButtons: r(0, 480, CHAT_W, BUTTONS_H),
    fps: { x: ox + 512, y: oy + 18 },
    xpCounter,
    mouseover: { x: ox + 8, y: Math.max(oy + 19, hoverY) },
    overlays: overlaysOf(infobox, viewport, true, xpCounter, r(0, 338, CHAT_W, CHAT_H)),
  };
}

/** Interface 160 orb children: filler and icon 26x26 at 27,4; number 23x13 at 4,16 (centred); button 50x26 at 3,5. */
export const ORB_FILL = { x: 27, y: 4, size: 26 } as const;
export const ORB_TEXT = { x: 4, y: 16, w: 23, h: 13 } as const;

/** The orb's filled circle. */
export function orbCircle(r: Rect): { x: number; y: number; r: number } {
  return { x: r.x + ORB_FILL.x + ORB_FILL.size / 2, y: r.y + ORB_FILL.y + ORB_FILL.size / 2, r: ORB_FILL.size / 2 };
}

/** Orb rects overlap like the client's; a press hits the orb's 50x26 button box. */
export function inOrb(r: Rect, x: number, y: number): boolean {
  return inside({ x: r.x + 3, y: r.y + 5, w: 50, h: 26 }, x, y);
}

export function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

// Side panel content grids (offsets inside the 190x261 content box).

/** Inventory: 4x7 slots of 36x32 on a 42x36 pitch. */
export function inventorySlotRect(content: Rect, slot: number): Rect {
  const col = slot % 4;
  const row = Math.floor(slot / 4);
  return rect(content.x + 14 + col * 42, content.y + 6 + row * 36, 36, 32);
}

export function inventorySlotAt(content: Rect, x: number, y: number): number {
  for (let s = 0; s < 28; s++) if (inside(inventorySlotRect(content, s), x, y)) return s;
  return -1;
}

/** Prayer book: 5 columns of 37x37 buttons. */
export function prayerRect(content: Rect, index: number): Rect {
  const col = index % 5;
  const row = Math.floor(index / 5);
  return rect(content.x + 3 + col * 37, content.y + 4 + row * 37, 37, 37);
}

export function prayerAt(content: Rect, count: number, x: number, y: number): number {
  for (let i = 0; i < count; i++) if (inside(prayerRect(content, i), x, y)) return i;
  return -1;
}
