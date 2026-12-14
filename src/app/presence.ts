// Stage embed spawn / despawn (docs/embed.md "Spawn and despawn"): a slot pops out of its spot on the floor and
// back into it. Spawn: it grows from nothing to full size about its feet, eased out, glowing white-hot at first
// and cooling softly to its own colours. Despawn: it heats up to that glow, then shrinks into its feet, eased at both
// ends so it never vanishes at speed. Pure: per-slot state on the engine's client cycles (20 ms); main.ts turns a
// slot's look into its model's scale and tint (the scene's actors use one more Presence of their own).

export const PRESENCE = {
  /** Spawn: cycles to grow from nothing to full size, and for the glow to fade from full to none. */
  grow: 30,
  cool: 35,
  /** Despawn: cycles to heat up to the full glow, then to shrink to nothing. */
  heat: 12,
  shrink: 20,
  /**
   * The glow: an HSL tint (render.md 3.5; saturation 0..7, lightness 0..127, -1 = kept) at most `amount` of 128
   * (past 128 the tint overshoots its target). Hue kept: a tint toward one hue sweeps a blue model through green.
   */
  glow: { h: -1, s: -1, l: 127, amount: 56 },
} as const;

/** What a slot does: hidden, waiting for its assets to load, spawning, shown or despawning. */
export type PresenceState = 'hidden' | 'waiting' | 'spawning' | 'shown' | 'despawning';

/** A slot's look at a cycle. */
export interface PresenceLook {
  readonly visible: boolean;
  /** Model size about its feet, 0..1 of its own. */
  readonly scale: number;
  /** Glow 0..1 (PRESENCE.glow at 1). */
  readonly glow: number;
}

/** The look of a slot at rest on the stage (the same object every time). */
export const PRESENCE_SHOWN: PresenceLook = { visible: true, scale: 1, glow: 0 };
const HIDDEN: PresenceLook = { visible: false, scale: 0, glow: 0 };

interface Slot {
  state: PresenceState;
  ready: boolean;
  start: number;
  /** Look it started from (a despawn from a half-done spawn starts where it was). */
  fromScale: number;
  fromGlow: number;
}

export interface Presence {
  state(i: number): PresenceState;
  /** The slot's assets are loaded: a waiting slot spawns on its next sync. */
  ready(i: number): void;
  isReady(i: number): boolean;
  /** Put the slot on the stage (shown, once ready) or off it at once: no spawn or despawn (a fade swap, under its copy). */
  snap(i: number, shown: boolean): void;
  /**
   * Want the slot on the stage or not at `cycle`. Out of view (`inView` false) it appears or leaves at once; in
   * view it spawns or despawns. Returns true when its state changed.
   */
  sync(i: number, wanted: boolean, inView: boolean, cycle: number): boolean;
  look(i: number, cycle: number): PresenceLook;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t: number): number => 1 - (1 - t) ** 2;
/** Eased at both ends (smoothstep): the glow holds, then fades; a shrink slows to nothing. */
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** A spawn's or despawn's length in cycles from where it starts. */
const spawnLen = (fromScale: number): number => Math.max(Math.round(PRESENCE.grow * (1 - fromScale)), PRESENCE.cool, 1);
// Rounded up: a glow just under full still eases up from where it was.
const heatLen = (fromGlow: number): number => Math.ceil(PRESENCE.heat * (1 - fromGlow) - 1e-9);
const despawnLen = (fromGlow: number, fromScale: number): number => heatLen(fromGlow) + Math.max(1, Math.round(PRESENCE.shrink * fromScale));

export function createPresence(n: number): Presence {
  const slots: Slot[] = Array.from({ length: n }, () => ({ state: 'hidden', ready: false, start: 0, fromScale: 0, fromGlow: 0 }));
  const look = (i: number, c: number): PresenceLook => {
    const s = slots[i]!;
    if (s.state === 'shown') return PRESENCE_SHOWN;
    if (s.state === 'hidden' || s.state === 'waiting') return HIDDEN;
    const t = Math.max(0, c - s.start);
    if (s.state === 'spawning') {
      const grow = Math.max(1, Math.round(PRESENCE.grow * (1 - s.fromScale)));
      return {
        visible: true,
        scale: s.fromScale + (1 - s.fromScale) * easeOut(clamp01(t / grow)),
        glow: 1 - smooth(clamp01(t / PRESENCE.cool)),
      };
    }
    const heat = heatLen(s.fromGlow);
    const shrink = Math.max(1, Math.round(PRESENCE.shrink * s.fromScale));
    return {
      visible: true,
      glow: heat > 0 ? s.fromGlow + (1 - s.fromGlow) * smooth(clamp01(t / heat)) : 1,
      scale: s.fromScale * (1 - smooth(clamp01((t - heat) / shrink))),
    };
  };
  const settle = (s: Slot, c: number): boolean => {
    if (s.state === 'spawning' && c >= s.start + spawnLen(s.fromScale)) return (s.state = 'shown'), true;
    if (s.state === 'despawning' && c >= s.start + despawnLen(s.fromGlow, s.fromScale)) return (s.state = 'hidden'), true;
    return false;
  };
  return {
    state: (i) => slots[i]!.state,
    ready(i) {
      slots[i]!.ready = true;
    },
    isReady: (i) => slots[i]!.ready,
    snap(i, shown) {
      const s = slots[i]!;
      s.state = !shown ? 'hidden' : s.ready ? 'shown' : 'waiting';
    },
    sync(i, wanted, inView, c) {
      const s = slots[i]!;
      const changed = settle(s, c);
      if (wanted) {
        if (s.state === 'shown' || s.state === 'spawning') return changed;
        if (!s.ready) return s.state === 'waiting' ? changed : ((s.state = 'waiting'), true);
        if (!inView) return (s.state = 'shown'), true;
        const now = s.state === 'despawning' ? look(i, c) : HIDDEN;
        Object.assign(s, { state: 'spawning', start: c, fromScale: now.scale, fromGlow: now.glow });
        return true;
      }
      if (s.state === 'hidden' || s.state === 'despawning') return changed;
      if (s.state === 'waiting' || !inView) return (s.state = 'hidden'), true;
      const now = look(i, c);
      Object.assign(s, { state: 'despawning', start: c, fromScale: now.scale, fromGlow: now.glow });
      return true;
    },
    look,
  };
}
