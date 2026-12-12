// Boss select stage shader pair (own). uMode 1: the backdrop, aPos.xy taken as clip space and coloured per pixel -
// near black with a slow large-scale fog gradient and a broad soft wash of light from above the front boss (uBack:
// its axis x, ground y and top y in clip space, and width / height), in the group's tint; uVeil is its alpha (1 as
// the backdrop, less as the veil that fades the stage between bosses). uMode 2: the glass floor, dark, its gloss
// brighter at grazing angles and in the light behind the front boss, see-through so the mirror image drawn under
// it shows faintly, fading out far away. uMode 3: a ground fog sheet, value noise drifting along x (vertex colour:
// scale, seed, drift, peak alpha), thin round the front boss and thicker away from it (uFocus: its axis x / z and
// radius), faded near the eye and far off. uTime in seconds, uEyePos the eye (local units).
// Spotlight (fx.ts SPOTLIGHT): uSpotA / uSpotB = a lit stand's axis x / z, radius and weight; the floor gets a soft
// lit patch under each, its cover thinned there (uSpotLook: gain, cover taken off, patch radius, the shaft's top
// width share). uMode 4: the
// shaft, a quad through the axis (normal: across -1..1, up 0..1) shaped soft and narrowing upward, added on.
// uMode 5: a glint, a screen-facing quad (normal: corner, half size px; uPx = 2 / viewport) drawn as a soft round speck,
// added on. Both carry colour in rgb and brightness in alpha. uMode 6: a loot beam (fx.ts emitBeams), a quad facing the eye
// (normal: across -1..1, up 0..1, seed): thin bright core in a soft glow, fading upward and pulsing, premultiplied over the frame.

export const FX_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aColor;
uniform mat4 uViewProj;
uniform int uMode;
uniform vec2 uPx;
out vec4 vColor;
out vec2 vClip;
out vec3 vWorld;
out float vSeed;
void main() {
  vColor = aColor;
  vSeed = aNormal.z;
  vClip = aPos.xy;
  vWorld = aPos;
  if (uMode == 1) {
    gl_Position = vec4(aPos.xy, 0.0, 1.0);
  } else if (uMode == 5) {
    vClip = aNormal.xy;
    vec4 p = uViewProj * vec4(aPos, 1.0);
    p.xy += aNormal.xy * aNormal.z * uPx * p.w;
    gl_Position = p;
  } else {
    if (uMode == 4 || uMode == 6) vClip = aNormal.xy;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }
}
`;

export const FX_FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform int uMode;
uniform vec4 uBack;
uniform vec3 uTint;
uniform float uVeil;
uniform float uTime;
uniform vec3 uFocus;
uniform vec3 uEyePos;
uniform vec4 uSpotA;
uniform vec4 uSpotB;
uniform vec4 uSpotLook;
in vec4 vColor;
in vec2 vClip;
in vec3 vWorld;
in float vSeed;
out vec4 outColor;

float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i), b = hash2(i + vec2(1.0, 0.0)), c = hash2(i + vec2(0.0, 1.0)), d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.7);
    a *= 0.5;
  }
  return s;
}

// 1 up to a little past the front boss as seen from the eye, falling to 0 farther out (never toward the eye).
float farFade(float r) {
  float focus = length(vec3(uFocus.x, 0.0, uFocus.y) - uEyePos);
  return 1.0 - smoothstep(focus + r + 2600.0, focus + r + 7500.0, length(vWorld - uEyePos));
}

// A spotlight's patch on the floor: weight at its axis, soft Gaussian fall-off, no edge.
float spotPatch(vec4 s) {
  vec2 d = (vWorld.xz - s.xy) / (max(s.z, 60.0) * uSpotLook.z);
  return s.w * exp(-dot(d, d));
}

void main() {
  vec3 base = uTint * 0.03 + vec3(0.01, 0.009, 0.012);
  vec3 fogTint = uTint * 0.3 + vec3(0.035, 0.035, 0.04);
  vec3 light = uTint * 0.25 + vec3(0.06, 0.06, 0.065);
  // The backdrop's mean: what the stage fog fades far models to (fx.ts stageFogColor).
  vec3 haze = base + fogTint * 0.035;
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  if (uMode == 1) {
    float h = max(uBack.z - uBack.y, 0.1);
    vec2 q = vec2((vClip.x - uBack.x) * uBack.w, vClip.y - uBack.y) / h;
    // Broad and soft, brightest a little over the boss, fading out above, no beam edges.
    float wash = exp(-q.x * q.x / 10.0) * exp(-(q.y - 1.3) * (q.y - 1.3) / 2.2);
    float cloud = fbm(vClip * vec2(0.8, 0.55) + vec2(uTime * 0.006, uTime * 0.002));
    vec3 c = haze + fogTint * 0.05 * (cloud - 0.5) + light * 0.06 * wash;
    outColor = vec4(c + dither, uVeil);
  } else if (uMode == 2) {
    vec3 v = normalize(vWorld - uEyePos);
    float graze = 1.0 - abs(v.y);
    float fres = pow(graze, 5.0);
    vec2 rel = vWorld.xz - uFocus.xy;
    vec2 fwd = normalize(uFocus.xy - uEyePos.xz + vec2(0.001, 0.0));
    float along = dot(rel, fwd);
    float side = dot(rel, vec2(-fwd.y, fwd.x));
    float r = max(uFocus.z, 120.0);
    // The overhead light seen in the gloss: a long soft band behind the boss, broken up by the glass.
    float sheen = exp(-side * side / (r * r * 30.0)) * smoothstep(-2.0 * r, 6.0 * r, along) * exp(-max(along, 0.0) / (r * 14.0));
    float grain = 0.7 + 0.6 * fbm(vWorld.xz / 1500.0);
    float spot = min(1.0, spotPatch(uSpotA) + spotPatch(uSpotB));
    vec3 c = base * 0.35 + light * (0.9 * fres + 0.18 * sheen) * grain + (light + vec3(0.25, 0.24, 0.22)) * uSpotLook.x * spot * grain;
    outColor = vec4(c + dither, 0.5 * farFade(r) * (1.0 - uSpotLook.y * spot));
  } else if (uMode == 4) {
    // Soft across (Gaussian on the width at this height, narrowing upward), faded in off the floor and out up top,
    // broken by slow drifting mist.
    float x = vClip.x / mix(1.0, uSpotLook.w, vClip.y);
    float a = exp(-x * x * 2.6) * smoothstep(0.0, 0.18, vClip.y) * (1.0 - smoothstep(0.35, 1.0, vClip.y));
    float mist = 0.55 + 0.9 * fbm(vec2(vWorld.x + vWorld.z, vWorld.y) / 520.0 + vec2(0.0, uTime * 0.04));
    outColor = vec4(vColor.rgb * (vColor.a * a * mist), 1.0);
  } else if (uMode == 6) {
    // A loot beam: a bright thin core in a soft glow across, fading up and in off the floor, gently pulsing. Drawn
    // premultiplied over the frame (blend ONE, 1 - a) so it adds light but keeps its colour on a pale floor, dimming what is behind it by at most 0.4 (it also covers the item inside it).
    float x2 = vClip.x * vClip.x;
    float core = exp(-x2 * 16.0);
    float glow = exp(-x2 * 2.6);
    float up = vClip.y;
    float fade = pow(1.0 - smoothstep(0.0, 1.0, up), 1.4) * smoothstep(0.0, 0.025, up);
    float pulse = 0.86 + 0.14 * sin(uTime * 2.3 + vSeed * 1.9) + 0.05 * sin(vWorld.y * 0.018 - uTime * 3.1 + vSeed);
    float cov = clamp((core * 0.9 + glow * 0.5) * vColor.a * fade * pulse, 0.0, 1.0);
    vec3 col = mix(vColor.rgb, vec3(1.0), core * 0.25);
    outColor = vec4(col * cov * 0.95, cov * 0.4);
  } else if (uMode == 5) {
    // A soft round speck of dust in the light, nothing past the quad's inscribed circle.
    float r2 = dot(vClip, vClip);
    float g = exp(-r2 * 5.0) * (1.0 - smoothstep(0.55, 1.0, sqrt(r2)));
    outColor = vec4(vColor.rgb * (vColor.a * g), 1.0);
  } else {
    float sc = vColor.r / 1000.0;
    vec2 drift = vec2(uTime * vColor.b, uTime * vColor.b * 0.23);
    vec2 p = vWorld.xz * sc + drift + vColor.g;
    float n = fbm(p) * 0.6 + fbm(p * 0.37 - drift * 0.6 + vColor.g * 1.7) * 0.55;
    float dens = smoothstep(0.42, 0.85, n);
    float d = length(vWorld.xz - uFocus.xy);
    float thick = mix(0.3, 1.4, smoothstep(uFocus.z, uFocus.z + 2600.0, d));
    float nearEye = smoothstep(300.0, 1600.0, length(vWorld - uEyePos));
    outColor = vec4(fogTint + dither, min(0.85, vColor.a * dens * thick) * nearEye * farFade(uFocus.z));
  }
}
`;
