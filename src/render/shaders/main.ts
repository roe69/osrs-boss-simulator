// Scene shader pair, after RuneLite gpu/vert.glsl + frag.glsl (BSD-2): packed abhsl per vertex, palette colour,
// banded (per-pixel palette lookup of the interpolated HSL) or smooth (interpolated RGB), depth bias, linear fog.
// GLSL ES 3.00 has no noperspective: the HSL varying is perspective-correct, unlike RuneLite's.
// `#ifdef GL1` blocks are the WebGL1 variant (toGlsl100, render.md 12.6): abhsl read as 4 unsigned bytes, the
// palette an RGBA8 texture, textures one 8x8 atlas of 128px layers, flat ints as rounded float varyings.

export const VERT = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
#ifdef GL1
in vec4 aAbhsl;
in vec4 aTex;
uniform sampler2D uPalette;
#define vSmooth vSmoothF
#define vTex vTexF
#else
layout(location = 1) in int aAbhsl;
layout(location = 2) in ivec4 aTex;
uniform highp usampler2D uPalette;
#endif

// A crowd instance (crowdDraw.ts): ground point x, y, z and facing (radians) per player; the model is drawn turned,
// scaled by uInstScale and moved there. uInstScale 0 = an ordinary draw (aInst unused).
layout(location = 3) in vec4 aInst;
uniform float uInstScale;
uniform mat4 uViewProj;
// Fog distance is measured on the ground from uEye (the eye; on the boss select stage the front boss's axis).
uniform vec3 uEye;
uniform float uFogStart;
uniform float uFogDepth;
// Boss select mirror pass: a > 0 draws the model mirrored about the ground (y = 0), rgb tint and a its brightness
// at the floor, falling to 1 / e over uReflectFalloff units below it; its depth bias pushes it away, not nearer.
uniform vec4 uReflect;
uniform float uReflectFalloff;
// Boss select stage: faces below the floor by more than this are not drawn, nor their mirror images (a boss rising
// out of the glass floor); off elsewhere (a huge value).
uniform float uClipY;
// Boss select spotlight (fx.ts SPOTLIGHT): a lit stand's axis x / z, radius and brightness gain (0 = off).
uniform vec4 uSpotA;
uniform vec4 uSpotB;
// Animated textures (render.md 6): per layer uv per client cycle in 1/128ths, and the cycle mod 128.
uniform vec2 uTexAnim[64];
uniform float uTexCycle;

out vec4 vColor;
out vec4 vReflect;
out float vBelow;
out float vClip;
out float vLit;
#ifdef GL1
out float vHsl;
out float vSmooth;
out float vTex;
#else
centroid out float vHsl;
flat out int vSmooth;
flat out int vTex;
#endif
out vec2 vUv;
out float vFog;

#ifdef GL1
vec3 palette(int hsl) {
  float h = float(hsl);
  return texture(uPalette, (vec2(mod(h, 256.0), floor(h / 256.0)) + 0.5) / 256.0).rgb;
}
#else
vec3 palette(int hsl) {
  uint c = texelFetch(uPalette, ivec2(hsl & 255, (hsl >> 8) & 255), 0).r;
  return vec3(float((c >> 16) & 255u), float((c >> 8) & 255u), float(c & 255u)) / 255.0;
}
#endif

// Full inside the stand's cylinder, gone a little past it.
float spotLift(vec4 s, vec2 p) {
  float r = max(s.z, 1.0);
  return s.w * (1.0 - smoothstep(r * 0.9, r * 1.35, length(p - s.xy)));
}

void main() {
#ifdef GL1
  int hsl = int(aAbhsl.x + aAbhsl.y * 256.0);
  float a = aAbhsl.w / 255.0;
  int bias = int(aAbhsl.z);
#else
  int hsl = aAbhsl & 0xffff;
  float a = float((aAbhsl >> 24) & 0xff) / 255.0;
  int bias = (aAbhsl >> 16) & 0xff;
#endif
  vec3 pos = aPos;
  if (uInstScale > 0.0) {
    float sn = sin(aInst.w), cs = cos(aInst.w);
    pos = vec3(aPos.x * cs + aPos.z * sn, aPos.y, aPos.z * cs - aPos.x * sn) * uInstScale + aInst.xyz;
  }
  vec3 wp = pos;
  if (uReflect.a > 0.0) wp.y = -wp.y;
  vReflect = uReflect;
  vBelow = uReflect.a > 0.0 ? wp.y / uReflectFalloff : 0.0;
  vClip = pos.y - uClipY;
  vec4 p = uViewProj * vec4(wp, 1.0);
  // The bias pulls a face toward the eye (128 = about depth / 100 units). A mirror image lies under the floor, so
  // it is pushed away instead: pulled nearer, the reflected feet beat an opaque ground patch by tens of units at a
  // far camera and showed through it as legs sunk into the ground.
  p.z += (uReflect.a > 0.0 ? -1.0 : 1.0) * float(bias) / 128.0;
  gl_Position = p;
  vColor = vec4(palette(hsl), 1.0 - a);
  vHsl = float(hsl);
  // aTex.w = 1: corners carry different hues (terrain), so the packed value must not be interpolated; 2 = no stage fog.
  vSmooth = aTex.w;
  // aTex.x = texture array layer + 1 (0 = untextured); aTex.yz = uv * 256. Textured faces carry a light level.
  vTex = aTex.x;
  vUv = vec2(aTex.yz) / 256.0;
#ifdef GL1
  int layer = int(aTex.x + 0.5) - 1;
#else
  int layer = aTex.x - 1;
#endif
  if (layer >= 0) vUv += uTexCycle * uTexAnim[layer] / 128.0;
  vLit = 1.0 + spotLift(uSpotA, pos.xz) + spotLift(uSpotB, pos.xz);
  float d = length(pos.xz - uEye.xz);
  vFog = uFogDepth > 0.0 && float(aTex.w) < 1.5 ? clamp((d - uFogStart) / uFogDepth, 0.0, 1.0) : 0.0;
}
`;

export const FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform int uBanded;
uniform vec3 uFogColor;
uniform float uContrast;
uniform float uSaturation;
uniform float uBrightness;

in vec4 vColor;
// Mirror pass (from the vertex stage; uniforms there only, GL1 stages may differ in precision).
in vec4 vReflect;
in float vBelow;
in float vClip;
in float vLit;
#ifdef GL1
uniform sampler2D uPalette;
uniform sampler2D uTextures;
in float vHsl;
in float vSmoothF;
in float vTexF;
vec3 palette(int hsl) {
  float h = float(hsl);
  return texture(uPalette, (vec2(mod(h, 256.0), floor(h / 256.0)) + 0.5) / 256.0).rgb;
}
// Atlas cell of the layer, wrapped by hand (REPEAT works on the whole atlas only); no mips, so no bleed.
vec4 layerTexel(vec3 tc) {
  vec2 cell = vec2(mod(tc.z, 8.0), floor(tc.z / 8.0));
  return texture(uTextures, (fract(tc.xy) + cell) / 8.0);
}
vec4 layerTexel0(vec3 tc) { return layerTexel(tc); }
#else
uniform highp usampler2D uPalette;
uniform highp sampler2DArray uTextures;
centroid in float vHsl;
flat in int vSmooth;
flat in int vTex;
vec3 palette(int hsl) {
  uint c = texelFetch(uPalette, ivec2(hsl & 255, (hsl >> 8) & 255), 0).r;
  return vec3(float((c >> 16) & 255u), float((c >> 8) & 255u), float(c & 255u)) / 255.0;
}
vec4 layerTexel(vec3 tc) { return texture(uTextures, tc); }
vec4 layerTexel0(vec3 tc) { return textureLod(uTextures, tc, 0.0); }
#endif
in vec2 vUv;
in float vFog;
out vec4 outColor;

void main() {
#ifdef GL1
  int vSmooth = int(vSmoothF + 0.5);
  int vTex = int(vTexF + 0.5);
#endif
  if (vClip > 0.0) discard;
  vec3 rgb;
  if (vTex > 0) {
    // render.md 6: texel ^ brightness * light / 127; RGB 0 texels are transparent.
    // Transparency from mip 0 (as RuneLite): mips average alpha at texel edges.
    vec3 tc = vec3(vUv, float(vTex - 1));
    if (layerTexel0(tc).a < 0.5) discard;
    vec4 t = layerTexel(tc);
    rgb = pow(t.rgb, vec3(uBrightness)) * (vHsl / 127.0);
  } else {
    // A face's packed HSL comes back a hair under its integer after perspective interpolation, so a bare
    // truncation flips pixels a lum step down at random: a flat face read as z-fight stipple (render.md 3.4).
    rgb = uBanded == 1 && vSmooth != 1 ? palette(int(vHsl + 0.03125)) : vColor.rgb;
  }
  float grey = dot(rgb, vec3(0.299, 0.587, 0.114));
  rgb = mix(vec3(grey), rgb, uSaturation);
  rgb = (rgb - 0.5) * uContrast + 0.5;
  rgb *= vLit;
  if (vReflect.a > 0.0) rgb = mix(uFogColor, rgb * vReflect.rgb, vReflect.a * exp(-max(vBelow, 0.0)));
  rgb = mix(rgb, uFogColor, vFog);
  outColor = vec4(clamp(rgb, 0.0, 1.0), vColor.a);
}
`;
