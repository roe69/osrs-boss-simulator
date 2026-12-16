// Stage scene screens (docs/embed.md "Screens"): a flat picture per ScreenView, a quad standing on the ground turned
// to face the camera, drawn depth tested and written after the opaque models, so actors nearer the eye cover it.
// Images load once per URL; a screen draws nothing until its image is in (and never if it fails).

import type { ScreenView } from '../shared';

export const SCREEN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aUv;
uniform mat4 uViewProj;
out vec4 vUv;
void main() {
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

// aUv.xy: 0..1 over the quad; aUv.zw: the border's share of the width / height. The band is near black.
export const SCREEN_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uImage;
in vec4 vUv;
out vec4 outColor;
void main() {
  vec2 q = (vUv.xy - vUv.zw) / max(vec2(1.0) - 2.0 * vUv.zw, vec2(0.0001));
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) outColor = vec4(0.035, 0.035, 0.04, 1.0);
  else outColor = vec4(texture(uImage, q).rgb, 1.0);
}
`;

/** Floats per vertex: position xyz, uv, border share. */
export const SCREEN_FLOATS = 7;

/**
 * One screen's six vertices (two triangles) into `out` at `at`: bottom middle (x, ground y, z) in local units, the
 * camera's right on the ground (rx, rz), y down. Returns the next free float index.
 */
export function screenQuad(out: Float32Array, at: number, s: ScreenView, x: number, gy: number, z: number, rx: number, rz: number): number {
  const k = s.scale / 128, w = s.width * k, h = s.height * k;
  const y0 = gy - s.lift * k, y1 = y0 - h;
  const hx = (rx * w) / 2, hz = (rz * w) / 2;
  const bu = w > 0 ? (s.border * k) / w : 0, bv = h > 0 ? (s.border * k) / h : 0;
  // Image top-left = uv (0, 0): left / right along the camera's right, top = y1.
  const corners = [
    [x - hx, y0, z - hz, 0, 1], [x + hx, y0, z + hz, 1, 1], [x + hx, y1, z + hz, 1, 0],
    [x - hx, y0, z - hz, 0, 1], [x + hx, y1, z + hz, 1, 0], [x - hx, y1, z - hz, 0, 0],
  ] as const;
  let i = at;
  for (const c of corners) {
    out[i++] = c[0];
    out[i++] = c[1];
    out[i++] = c[2];
    out[i++] = c[3];
    out[i++] = c[4];
    out[i++] = bu;
    out[i++] = bv;
  }
  return i;
}

export interface ScreenDraw {
  /** Queue this frame's screen at its local bottom middle. */
  add(s: ScreenView, x: number, gy: number, z: number, rx: number, rz: number): void;
  /** Draw the queued screens (depth tested and written, both sides) and clear the queue. Leaves its program bound. */
  draw(vp: Float32Array): void;
  dispose(): void;
}

export function createScreenDraw(
  gl: WebGLRenderingContext, gl2: WebGL2RenderingContext | null,
  program: (vert: string, frag: string, attribs: readonly string[]) => WebGLProgram,
  vao: (setup: () => void) => { bind(): void; dispose(): void },
): ScreenDraw {
  const prog = program(SCREEN_VERT, SCREEN_FRAG, ['aPos', 'aUv']);
  const uViewProj = gl.getUniformLocation(prog, 'uViewProj'), uImage = gl.getUniformLocation(prog, 'uImage');
  const buf = gl.createBuffer()!;
  const layout = vao(() => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, SCREEN_FLOATS * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, SCREEN_FLOATS * 4, 12);
  });
  const images = new Map<string, { tex: WebGLTexture | null }>();
  const queued: { image: string; at: number }[] = [];
  let floats = new Float32Array(6 * SCREEN_FLOATS * 4);
  let used = 0;

  const textureOf = (url: string): WebGLTexture | null => {
    const have = images.get(url);
    if (have) return have.tex;
    const entry: { tex: WebGLTexture | null } = { tex: null };
    images.set(url, entry);
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const t = gl.createTexture();
      if (!t) return;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // WebGL1 has no mipmaps for a size that is not a power of two.
      if (gl2) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, null);
      entry.tex = t;
    };
    img.onerror = () => console.warn(`[sim] screen image did not load: ${url}`);
    img.src = url;
    return null;
  };

  return {
    add(s, x, gy, z, rx, rz) {
      if (s.scale < 1 || !textureOf(s.image)) return;
      if (used + 6 * SCREEN_FLOATS > floats.length) {
        const more = new Float32Array(floats.length * 2);
        more.set(floats.subarray(0, used));
        floats = more;
      }
      queued.push({ image: s.image, at: used / SCREEN_FLOATS });
      used = screenQuad(floats, used, s, x, gy, z, rx, rz);
    },
    draw(vp) {
      if (queued.length === 0) return;
      gl.useProgram(prog);
      gl.uniformMatrix4fv(uViewProj, false, vp);
      gl.uniform1i(uImage, 2);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, floats.subarray(0, used), gl.STREAM_DRAW);
      layout.bind();
      gl.disable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.activeTexture(gl.TEXTURE2);
      for (const q of queued) {
        gl.bindTexture(gl.TEXTURE_2D, images.get(q.image)!.tex);
        gl.drawArrays(gl.TRIANGLES, q.at, 6);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.CULL_FACE);
      queued.length = 0;
      used = 0;
    },
    dispose() {
      for (const e of images.values()) if (e.tex) gl.deleteTexture(e.tex);
      gl.deleteBuffer(buf);
      layout.dispose();
      gl.deleteProgram(prog);
    },
  };
}
