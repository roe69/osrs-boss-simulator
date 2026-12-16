import { describe, expect, it } from 'vitest';
import { toGlsl100 } from './glsl100';
import { FRAG, VERT } from './main';
import { FX_FRAG, FX_VERT } from './fx';
import { SCREEN_FRAG, SCREEN_VERT } from '../screenDraw';

/** Lines the GLSL preprocessor keeps with GL1 (un)defined: only #ifdef / #ifndef / #else / #endif, no nesting. */
function active(src: string, gl1: boolean): string {
  const out: string[] = [];
  let keep = true;
  for (const l of src.split('\n')) {
    const t = l.trim();
    if (t === '#ifdef GL1') keep = gl1;
    else if (t === '#ifndef GL1') keep = !gl1;
    else if (t === '#else') keep = !keep;
    else if (t === '#endif') keep = true;
    else if (keep) out.push(l);
  }
  return out.join('\n');
}

describe('toGlsl100', () => {
  it('rewrites the 3.00 syntax: version, layout, in/out, flat/centroid, texture, fragment output', () => {
    const v = toGlsl100('#version 300 es\nprecision highp float;\nlayout(location = 0) in vec3 aPos;\nflat out int vA;\ncentroid out float vB;\nvoid main() { gl_Position = vec4(aPos, 1.0); }', 'vertex');
    expect(v.split('\n')[0]).toBe('#define GL1');
    expect(v).not.toContain('#version');
    expect(v).toContain('attribute vec3 aPos;');
    expect(v).toContain('varying int vA;');
    expect(v).toContain('varying float vB;');
    expect(v.match(/precision highp float;/g)).toHaveLength(1);

    const f = toGlsl100('#version 300 es\nprecision highp float;\nuniform sampler2D s;\nin vec2 vUv;\nout vec4 outColor;\nvoid main() { outColor = texture(s, vUv); }', 'fragment');
    expect(f).toContain('varying vec2 vUv;');
    expect(f).not.toContain('outColor');
    expect(f).toContain('gl_FragColor = texture2D(s, vUv);');
    expect(f).toContain('#ifdef GL_FRAGMENT_PRECISION_HIGH');
  });

  it('enables the lod extension only when textureLod is used', () => {
    expect(toGlsl100('#version 300 es\nvoid main() {}', 'fragment')).not.toContain('#extension');
    const f = toGlsl100('#version 300 es\nuniform sampler2D s;\nvoid main() { gl_FragColor = textureLod(s, vec2(0.0), 0.0); }', 'fragment');
    expect(f).toContain('#extension GL_EXT_shader_texture_lod : enable');
    expect(f).toContain('texture2DLodEXT(s,');
  });

  it('refuses a source that is not GLSL ES 3.00', () => {
    expect(() => toGlsl100('void main() {}', 'vertex')).toThrow();
  });

  it('the scene, fx and screen shaders keep no 3.00-only construct on the GL1 path', () => {
    for (const [src, stage] of [
      [VERT, 'vertex'], [FRAG, 'fragment'], [FX_VERT, 'vertex'], [FX_FRAG, 'fragment'], [SCREEN_VERT, 'vertex'], [SCREEN_FRAG, 'fragment'],
    ] as const) {
      const gl1 = active(toGlsl100(src, stage), true);
      for (const bad of ['#version', 'layout(', 'flat ', 'centroid ', 'usampler', 'sampler2DArray', 'texelFetch', '>>', '<<', '0x', 'ivec', ' uint ', 'textureLod', 'outColor']) {
        expect(gl1, `${stage}: ${bad}`).not.toContain(bad);
      }
      expect(gl1).not.toMatch(/^\s*(in|out)\s/m);
      expect(gl1, `${stage}: bitwise and`).not.toMatch(/[^&]&[^&]/);
    }
  });

  it('the 3.00 path still reads abhsl as an int attribute and the palette as an unsigned texture', () => {
    const v = active(VERT, false), f = active(FRAG, false);
    expect(v.split('\n')[0]).toBe('#version 300 es');
    expect(v).toContain('layout(location = 1) in int aAbhsl;');
    expect(v).toContain('centroid out float vHsl;');
    expect(f).toContain('uniform highp sampler2DArray uTextures;');
    expect(f).toContain('textureLod(uTextures, tc, 0.0)');
    expect(v).not.toContain('vSmoothF');
  });

  it('GL1 varyings match between the stages', () => {
    const varyings = (s: string): string[] => [...s.matchAll(/^varying\s+\w+\s+(\w+);/gm)].map((m) => m[1]!).sort();
    // The vertex stage renames vSmooth / vTex by #define; resolve that here.
    const v = active(toGlsl100(VERT, 'vertex'), true).replace(/\bvSmooth\b/g, 'vSmoothF').replace(/\bvTex\b/g, 'vTexF');
    expect(varyings(v)).toEqual(varyings(active(toGlsl100(FRAG, 'fragment'), true)));
    expect(varyings(active(toGlsl100(FX_VERT, 'vertex'), true))).toEqual(varyings(active(toGlsl100(FX_FRAG, 'fragment'), true)));
  });
});
