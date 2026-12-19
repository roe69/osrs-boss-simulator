// The overlay layer: a 2D canvas between the 3D view and the ui overlay that draws the Ground Markers plugin's tiles, the add-on's overlay items (through its drawOverlay hook,
// docs/addons.md) and npc overhead text (say), in the style of RuneLite overlays. Read-only: it never changes state.

import { trackDevicePixels, type ActorAnchor, type OverlayProjection, type SimAddon, type Tile, type WorldSnapshot } from '../shared';

/** What the layer needs from the renderer. */
export type OverlayRenderer = OverlayProjection;

/** Text segments of a client string with <col=rrggbb> tags; text before the first tag takes `base`. */
export function colourSegments(text: string, base: string): { text: string; color: string }[] {
  const out: { text: string; color: string }[] = [];
  let color = base;
  const re = /<col=([0-9a-fA-F]{6})>|<\/col>|<[^>]*>/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), color });
    if (m[1]) color = `#${m[1].toLowerCase()}`;
    else if (m[0] === '</col>') color = base;
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ text: text.slice(last), color });
  return out;
}

/** Text centred on x with its baseline at y, a 1 px black shadow, <col> tags honoured, in the context's font. */
export function drawOverlayText(g: CanvasRenderingContext2D, s: string, x: number, y: number, base: string): void {
  const segs = colourSegments(s, base);
  const width = segs.reduce((w, p) => w + g.measureText(p.text).width, 0);
  let cx = x - width / 2;
  for (const p of segs) {
    g.fillStyle = '#000';
    g.fillText(p.text, cx + 1, y + 1);
    g.fillStyle = p.color;
    g.fillText(p.text, cx, y);
    cx += g.measureText(p.text).width;
  }
}

/** Path of a size x size footprint's outer corners (SW tile's SW corner to NE tile's NE corner); false = off screen. */
export function footprintPath(g: CanvasRenderingContext2D, p: OverlayProjection, t: Tile, size: number): boolean {
  const sw = p.projectTile(t);
  const ne = p.projectTile({ x: t.x + size - 1, y: t.y + size - 1, plane: t.plane });
  const se = p.projectTile({ x: t.x + size - 1, y: t.y, plane: t.plane });
  const nw = p.projectTile({ x: t.x, y: t.y + size - 1, plane: t.plane });
  if (!sw || !ne || !se || !nw) return false;
  g.beginPath();
  g.moveTo(sw[0].x, sw[0].y);
  g.lineTo(se[1].x, se[1].y);
  g.lineTo(ne[2].x, ne[2].y);
  g.lineTo(nw[3].x, nw[3].y);
  g.closePath();
  return true;
}

/** Overhead text is the client's yellow (0xffff00). */
const OVERHEAD_YELLOW = '#ffff00';
const FONT = 'bold 12px sans-serif';

/** A player's ground marker, styled (GroundMarkerOverlay.drawTile): outline, fill, label in the outline colour. */
export interface GroundMark {
  readonly tile: Tile;
  readonly stroke: string;
  readonly fill: string;
  readonly width: number;
  readonly label?: string;
}

export interface OverlayLayer {
  /** Ground markers draw first, under the overlay items; `items` false draws only those. */
  /** `extra` draws last (stage embed scene sprites); null = nothing. */
  draw(
    snapshot: WorldSnapshot, anchors: ReadonlyMap<string, ActorAnchor>, marks?: readonly GroundMark[], items?: boolean,
    extra?: ((g: CanvasRenderingContext2D) => void) | null,
  ): void;
  clear(): void;
  /** The layer's own canvas (over the game canvas). */
  readonly canvas: HTMLCanvasElement;
}

/** Game sprite frames for the add-on's items; null until loaded. */
export type OverlaySprites = (id: number, frame?: number) => HTMLCanvasElement | null;

export function createOverlayLayer(
  gameCanvas: HTMLCanvasElement, renderer: OverlayRenderer, sprites: OverlaySprites = () => null, addon: SimAddon | null = null,
): OverlayLayer {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
  gameCanvas.after(canvas);
  const g = canvas.getContext('2d')!;
  let drawn = false;
  const pixels = trackDevicePixels(gameCanvas);

  const fit = (): number => {
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = pixels();
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return dpr;
  };

  const centreOf = (pts: readonly { x: number; y: number }[]): { x: number; y: number } => ({
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  });

  return {
    canvas,
    draw(snap, anchors, marks = [], withItems = true, extra = null) {
      const items = withItems && addon?.drawOverlay ? snap.overlay ?? [] : [];
      const said = withItems ? snap.actors.filter((a) => a.overheadText) : [];
      const cue = withItems ? snap.practiceCue : undefined;
      if (cue) marks = [...marks, {
        tile: cue.tile, stroke: cue.ready ? '#a8ff7d' : '#ffe39f',
        fill: cue.ready ? '#38891b65' : '#a7823155', width: 2, label: cue.text,
      }];
      if (!drawn && items.length === 0 && said.length === 0 && marks.length === 0 && !extra) return;
      const dpr = fit();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawn = items.length > 0 || said.length > 0 || marks.length > 0 || !!extra;
      if (!drawn) return;
      g.font = FONT;
      for (const m of marks) {
        // OverlayUtil.renderPolygon: the border, then the fill.
        if (!footprintPath(g, renderer, m.tile, 1)) continue;
        g.lineWidth = m.width;
        g.strokeStyle = m.stroke;
        g.stroke();
        g.fillStyle = m.fill;
        g.fill();
        if (m.label) {
          const q = renderer.projectTile(m.tile);
          if (q) {
            const c = centreOf(q);
            drawOverlayText(g, m.label, c.x, c.y + 4, m.stroke);
          }
        }
      }
      if (cue?.clock) {
        const { actor, action, ticks, special } = cue.clock;
        const anchor = anchors.get(actor);
        if (anchor?.visible) drawOverlayText(g, `${action} in ${ticks}`, anchor.head.x, anchor.head.y - 16, special ? '#ffe39f' : '#fff');
      }
      if (items.length > 0) {
        g.save();
        addon!.drawOverlay!(g, items, { snapshot: snap, anchors, projection: renderer, sprite: sprites });
        g.restore();
      }
      for (const a of said) {
        const an = anchors.get(a.key);
        if (an?.visible) drawOverlayText(g, a.overheadText!, an.head.x, an.head.y - 6, OVERHEAD_YELLOW);
      }
      extra?.(g);
    },
    clear() {
      if (!drawn) return;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      drawn = false;
    },
  };
}
