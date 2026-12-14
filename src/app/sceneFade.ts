// Embed `sim:scene` / solo `sim:select` with `swap: 'fade'` (docs/embed.md "Spawn and despawn"): the stage as it last
// stood is copied onto a canvas over the frame, held while the new scene or slot draws its first frames, then faded out.

/** Frames the copy stays opaque (the new scene's first frame and its refit camera), then the fade's length. */
export const SCENE_FADE = { frames: 2, ms: 450 } as const;

/** Opacity of the copy `ms` after its fade began: 1 -> 0, eased at both ends (smoothstep). */
export function sceneFadeOpacity(ms: number): number {
  const t = Math.max(0, Math.min(1, ms / SCENE_FADE.ms));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Whether a fade swap goes now: once all it changes is loaded, so one copy covers both. `slot` = the new slot's
 * assets are in (null = no slot swap); `scene` = a fade scene loaded, one still loading, or none on its way.
 */
export function fadeSwapReady(slot: boolean | null, scene: 'none' | 'loading' | 'ready'): boolean {
  return slot === null ? scene === 'ready' : slot && scene !== 'loading';
}

export interface SceneFade {
  /** Copy the canvases as they stand now (call before the frame that draws the new scene). */
  capture(): void;
  /** Once per drawn frame, after the render. */
  step(now: number): void;
  /** The copy's opacity now (0 = none up). */
  readonly opacity: number;
}

/** `sources` are drawn in order onto the copy (the WebGL canvas keeps its drawing buffer); it sits after `after`. */
export function createSceneFade(sources: readonly HTMLCanvasElement[], after: Element): SceneFade {
  let layer: HTMLCanvasElement | null = null;
  let frames = -1, start = 0, opacity = 0;
  return {
    get opacity() { return opacity; },
    capture() {
      const base = sources[0];
      if (!base?.width || !base.height) return;
      if (!layer) {
        layer = document.createElement('canvas');
        layer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none;pointer-events:none';
        after.after(layer);
      }
      layer.width = base.width;
      layer.height = base.height;
      const g = layer.getContext('2d');
      if (!g) return;
      for (const s of sources) if (s.width && s.height) g.drawImage(s, 0, 0, layer.width, layer.height);
      layer.style.opacity = '1';
      layer.style.display = 'block';
      frames = 0;
      opacity = 1;
    },
    step(now) {
      if (!layer || frames < 0) return;
      if (frames < SCENE_FADE.frames) {
        if (++frames === SCENE_FADE.frames) start = now;
        return;
      }
      opacity = sceneFadeOpacity(now - start);
      layer.style.opacity = String(opacity);
      if (opacity <= 0) {
        frames = -1;
        layer.style.display = 'none';
      }
    },
  };
}
