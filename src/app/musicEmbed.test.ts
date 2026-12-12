import { describe, expect, it } from 'vitest';
import { musicCommand, parseMusicEmbed } from './musicEmbed';

describe('music embed', () => {
  it('turns on only with embed=music and reads tracks= lowercased, deduplicated', () => {
    expect(parseMusicEmbed('?embed=stage')).toBeNull();
    expect(parseMusicEmbed('')).toBeNull();
    expect(parseMusicEmbed('?embed=music')).toEqual({ tracks: [], volume: null });
    expect(parseMusicEmbed('?embed=music&tracks=Scape%20Main,sea%20shanty%202,,scape%20main')).toEqual({ tracks: ['scape main', 'sea shanty 2'], volume: null });
  });

  it('reads volume= as the boot master volume, clamped', () => {
    expect(parseMusicEmbed('?embed=music&volume=0')?.volume).toBe(0);
    expect(parseMusicEmbed('?embed=music&volume=0.35')?.volume).toBe(0.35);
    expect(parseMusicEmbed('?embed=music&volume=7')?.volume).toBe(1);
    expect(parseMusicEmbed('?embed=music&volume=')?.volume).toBeNull();
    expect(parseMusicEmbed('?embed=music&volume=x')?.volume).toBeNull();
  });

  it('reads sim:music with defaults and clamps', () => {
    expect(musicCommand({ type: 'sim:music', track: 'Scape Main' })).toEqual({ type: 'sim:music', track: 'scape main', fadeMs: 3000, volume: null });
    expect(musicCommand({ type: 'sim:music', track: null, fadeMs: 500 })).toEqual({ type: 'sim:music', track: null, fadeMs: 500, volume: null });
    expect(musicCommand({ type: 'sim:music', track: 'sea shanty 2', fadeMs: -5, volume: 3 })).toEqual({ type: 'sim:music', track: 'sea shanty 2', fadeMs: 0, volume: 1 });
    expect(musicCommand({ type: 'sim:music', track: '' })).toBeNull();
    expect(musicCommand({ type: 'sim:music', track: 7 })).toBeNull();
  });

  it('reads sim:volume and sim:resume and ignores anything else', () => {
    expect(musicCommand({ type: 'sim:volume', volume: 0.25 })).toEqual({ type: 'sim:volume', volume: 0.25 });
    expect(musicCommand({ type: 'sim:volume', volume: -1 })).toEqual({ type: 'sim:volume', volume: 0 });
    expect(musicCommand({ type: 'sim:volume' })).toBeNull();
    expect(musicCommand({ type: 'sim:resume' })).toEqual({ type: 'sim:resume' });
    expect(musicCommand({ type: 'sim:select', id: 'jad' })).toBeNull();
    expect(musicCommand('sim:resume')).toBeNull();
    expect(musicCommand(null)).toBeNull();
  });
});
