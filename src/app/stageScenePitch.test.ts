import { describe, expect, it } from 'vitest';
import { PITCH_MAX_EXPANDED, PITCH_MIN_EXPANDED } from '../render/camera';
import { frontView, partsBox } from './ring';
import { PLAYER_TOP, parseScene, sceneProps, type StageScene } from './stageScene';

const error = (data: unknown): string => {
  const r = parseScene(data);
  return 'error' in r ? r.error : '';
};

describe('scene pitch', () => {
  it('takes a whole JAU14 pitch within the expanded limits', () => {
    expect(error({ loop: 4, pitch: 600 })).toBe('');
    expect(error({ loop: 4, pitch: PITCH_MIN_EXPANDED })).toBe('');
    expect(error({ loop: 4, pitch: PITCH_MAX_EXPANDED })).toBe('');
    for (const pitch of [0, PITCH_MAX_EXPANDED + 1, 600.5, '600'])
      expect(error({ loop: 4, pitch })).toBe(`pitch: ${PITCH_MIN_EXPANDED}..${PITCH_MAX_EXPANDED}`);
  });

  it('a low pitch leaves a player in front of the framed rows cut by the stage bottom', () => {
    // As main.ts fits an empty stage: the stand-in on row 0, then the frame's tiles (slot size 1, scale 1).
    const scene: StageScene = { loop: 4, frame: [[-4, -4], [4, -4], [-4, 0], [4, 0]] };
    const standIn = { x: 0, z: 128, radius: 64, top: 240 };
    const w = 1280, h = 620, stage = { x: 0, y: 0, w, h };
    const near = sceneProps({ loop: 4, actors: [{ id: 'p', player: [], at: [0, 3] }] }, 1, 1)[0]!;
    const bottom = (pitch: number): { top: number; bottom: number } => {
      const v = frontView([standIn, ...sceneProps(scene, 1, 1)], pitch, stage, w, h);
      expect(v.pitch).toBe(pitch);
      const b = partsBox([{ ...near, radius: 64, top: PLAYER_TOP }], v.pitch, v.distance, w, h);
      return { top: b.y + v.shiftY, bottom: b.y + b.h + v.shiftY };
    };
    const low = bottom(600);
    // Over the shoulder: his feet are under the stage's edge, his head still on it.
    expect(low.bottom).toBeGreaterThan(h);
    expect(low.top).toBeLessThan(h);
  });
});
