// Equal-power crossfade: the outgoing track follows cos, the incoming sin, so at equal levels the summed power
// (out^2 + in^2) stays constant through the fade.

/** Gains at fade progress t (0..1, clamped) for an outgoing track at level `from` and an incoming one at `to`. */
export function equalPower(t: number, from = 1, to = 1): { out: number; in: number } {
  const x = Math.min(1, Math.max(0, t)) * (Math.PI / 2);
  return { out: from * Math.cos(x), in: to * Math.sin(x) };
}

/** `n` points (n >= 2) of one side of the fade, for AudioParam.setValueCurveAtTime. */
export function equalPowerCurve(n: number, level: number, fadeIn: boolean): Float32Array {
  const c = new Float32Array(Math.max(2, n));
  for (let i = 0; i < c.length; i++) {
    const g = equalPower(i / (c.length - 1), level, level);
    c[i] = fadeIn ? g.in : g.out;
  }
  return c;
}

/** Default crossfade length (the host may send its own fadeMs). */
export const DEFAULT_FADE_MS = 3000;
