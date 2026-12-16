import { describe, expect, it } from 'vitest';
import type { ModelData } from '../shared';
import { applyBodyColors, BODY_COLOR_COUNTS } from './bodyColors';

const model = (colors: number[]): ModelData => ({ faceColors: Uint16Array.from(colors) }) as unknown as ModelData;

describe('body colours', () => {
  it('has the game palette sizes: hair, torso, legs, feet, skin', () => {
    expect(BODY_COLOR_COUNTS).toEqual([30, 29, 29, 6, 14]);
  });
  it('leaves a default player alone and repaints skin and hair', () => {
    const m = model([4550, 6798, 1234]);
    expect(applyBodyColors(m, [0, 0, 0, 0, 0])).toBe(m);
    const out = applyBodyColors(m, [1, 0, 0, 0, 5]);
    expect(Array.from(out.faceColors)).toEqual([6806, 107, 1234]);
  });
  it('paints the second hair shade at hair colour 0 too', () => {
    const out = applyBodyColors(model([-10304 & 0xffff, 6798]), [0, 0, 0, 0, 0]);
    expect(Array.from(out.faceColors)).toEqual([6554, 6798]);
  });
  it('wraps a negative palette value to 16 bits', () => {
    const out = applyBodyColors(model([4550]), [0, 0, 0, 0, 11]);
    expect(out.faceColors[0]).toBe(-31821 & 0xffff);
  });
});
