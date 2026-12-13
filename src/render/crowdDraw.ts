// The instanced draw of a scene crowd (docs/embed.md "Crowd"): each distinct (body, animation, sampled frame, detail)
// is posed and turned into a vertex run once, in one big static buffer; a frame sorts the visible players into those
// runs and draws each run as one instanced call, the per-player position and facing coming from an instance
// buffer (the main shader's aInst / uInstScale). WebGL2 only (no instancing in the WebGL1 fallback: no crowd there).

import { carryTurn, type CrowdView, type PlayerAppearance, type StageCarry } from '../shared';
import { NEAR, type ViewState } from './camera';
import { CROWD, KEYS, KEY, cellCycle, cellsOf, crowdAnimAt, crowdMoves, crowdShown, emitCell, groupKey, lodOf, stillCell, type CrowdAnim } from './crowd';
import type { LitModel } from './lighting';
import type { Pose } from './pose';
import { cos14, sin14 } from './trig';
import { VERTEX_BYTES, VertexWriter } from './vertices';

/** What the crowd draw asks the renderer for. */
export interface CrowdSource {
  /** A body's lit model, null until its kits and items are loaded. */
  model(look: PlayerAppearance): LitModel | null;
  /** The pose at `cycle` into `action` (a seq played from 0), else into the movement seq `base`. Reused: read it before the next call. */
  pose(m: LitModel, action: number | null, base: number, cycle: number): Pose;
  /** A seq's length in client cycles, 0 until loaded. */
  seqCycles(seq: number): number;
  textureLayer(id: number): number;
  textureColor(id: number): number;
}

/** One frame's inputs. */
export interface CrowdFrame {
  readonly crowd: CrowdView;
  readonly carry?: StageCarry;
  readonly view: ViewState;
  readonly cycle: number;
  /** World tile of local (0, 0). */
  readonly bx: number;
  readonly by: number;
  readonly groundAt: (lx: number, lz: number, plane: number) => number;
}

/** What the last prepare did, for measuring. */
export interface CrowdStats {
  players: number;
  /** Players on screen by detail level. */
  lods: [number, number, number, number];
  calls: number;
  /** Vertices the GPU is asked to transform. */
  verts: number;
  /** Runs built this frame / held, and their bytes. */
  built: number;
  cells: number;
  bytes: number;
  /** Players with no run to draw yet this frame. */
  missing: number;
}

/** Bytes of the shared vertex buffer (64 MB), runs built per frame and the time they may take, ms. */
const CAPACITY = 64 * 1024 * 1024, MAX_BUILDS = 24, BUILD_MS = 6;

export interface CrowdDraw {
  readonly stats: CrowdStats;
  /** Sort the players of a frame into runs (and build the runs wanted); null = no crowd this frame. */
  prepare(f: CrowdFrame | null): void;
  /** Draw what prepare sorted: the scene program must be bound and set up; `scale` sets its uInstScale (0 = not instanced). */
  draw(scale: (s: number) => void): void;
  /** Forget the runs (the models behind them changed). */
  reset(): void;
}

export function createCrowdDraw(
  gl: WebGLRenderingContext, gl2: WebGL2RenderingContext | null, layout: (buf: WebGLBuffer) => () => void,
  makeVao: (setup: () => void) => { bind(): void }, src: CrowdSource,
): CrowdDraw {
  const stats: CrowdStats = { players: 0, lods: [0, 0, 0, 0], calls: 0, verts: 0, built: 0, cells: 0, bytes: 0, missing: 0 };
  if (!gl2) return { stats, prepare() {}, draw() {}, reset() {} };
  const g2 = gl2;
  let vertBuf: WebGLBuffer | null = null, instBuf: WebGLBuffer | null = null, vao: { bind(): void } | null = null;
  let usedVerts = 0;
  const init = (): void => {
    vertBuf = g2.createBuffer()!;
    instBuf = g2.createBuffer()!;
    g2.bindBuffer(g2.ARRAY_BUFFER, vertBuf);
    g2.bufferData(g2.ARRAY_BUFFER, CAPACITY, g2.STATIC_DRAW);
    const setup = layout(vertBuf);
    vao = makeVao(() => {
      setup();
      g2.bindBuffer(g2.ARRAY_BUFFER, instBuf);
      g2.enableVertexAttribArray(3);
      g2.vertexAttribPointer(3, 4, g2.FLOAT, false, 16, 0);
      g2.vertexAttribDivisor(3, 1);
    });
  };
  const first = new Int32Array(KEYS).fill(-1), count = new Int32Array(KEYS);
  const stage = new VertexWriter(1 << 13);
  const lastBuilt = new Int32Array(KEY.looks * KEY.anims).fill(-1);
  const wanted = new Uint8Array(KEYS);
  const want: number[] = [];
  let lit: (LitModel | null)[] = [];
  let looksFor: CrowdView | null = null;
  const lens: number[] = [];
  const standLens: number[] = [];
  // Per player this frame, then per run.
  let cap = 0;
  let ix = new Float32Array(0), iy = new Float32Array(0), iz = new Float32Array(0), iw = new Float32Array(0), ik = new Int32Array(0);
  let inst = new Float32Array(0);
  const runKey = new Int32Array(KEYS), runStart = new Int32Array(KEYS), runCount = new Int32Array(KEYS), fill = new Int32Array(KEYS);
  let runs = 0, instScale = 0;
  const anim: CrowdAnim = { anim: 0, cell: 0 };
  const TILE = 128;
  let full = false;

  const build = (key: number): boolean => {
    const lod = key % KEY.lods;
    const rest = (key - lod) / KEY.lods, cell = rest % KEY.cells, ka = (rest - cell) / KEY.cells, an = ka % KEY.anims, look = (ka - an) / KEY.anims;
    const m = lit[look];
    const app = looksFor!.looks[look];
    if (!m || !app) return false;
    let pose: Pose;
    if (an === 0) {
      const len = standLens[look] ?? 0;
      pose = src.pose(m, null, app.standSeq, cellCycle(cell, CROWD.standCells, len));
    } else {
      const len = lens[an - 1] ?? 0;
      pose = src.pose(m, looksFor!.emotes[an - 1]!, app.standSeq, cellCycle(cell, cellsOf(len), len));
    }
    stage.reset();
    const n = emitCell(m, pose, lod, stage, src.textureLayer, src.textureColor);
    if (usedVerts + n > CAPACITY / VERTEX_BYTES) {
      full = true;
      return false;
    }
    if (n > 0) {
      g2.bindBuffer(g2.ARRAY_BUFFER, vertBuf);
      g2.bufferSubData(g2.ARRAY_BUFFER, usedVerts * VERTEX_BYTES, stage.bytes());
    }
    first[key] = usedVerts;
    count[key] = n;
    usedVerts += n;
    lastBuilt[look * KEY.anims + an] = key;
    stats.cells++;
    return true;
  };

  /** The run to draw for a wanted key: itself, else the same frame at a coarser level, else any frame of that animation built. */
  const resolve = (look: number, an: number, cell: number, lod: number, key: number): number => {
    if (first[key]! >= 0) return key;
    if (!wanted[key]) {
      wanted[key] = 1;
      want.push(key);
    }
    for (let l = lod + 1; l < KEY.lods; l++) {
      const step = CROWD.lodStep[l]!;
      const k = groupKey(look, an, an === 0 ? cell : Math.floor(cell / step) * step, l);
      if (first[k]! >= 0) return k;
    }
    const any = lastBuilt[look * KEY.anims + an]!;
    if (any >= 0) return any;
    return lastBuilt[look * KEY.anims]!;
  };

  return {
    stats,
    reset() {
      first.fill(-1);
      count.fill(0);
      lastBuilt.fill(-1);
      usedVerts = 0;
      full = false;
      looksFor = null;
    },
    prepare(f) {
      for (let r = 0; r < runs; r++) runCount[runKey[r]!] = 0;
      runs = 0;
      if (!f) {
        stats.players = 0;
        return;
      }
      const c = f.crowd, n = crowdShown(c, f.cycle), v = f.view;
      stats.players = n;
      stats.lods[0] = stats.lods[1] = stats.lods[2] = stats.lods[3] = 0;
      stats.calls = stats.verts = stats.built = stats.missing = 0;
      instScale = c.scale / 128;
      if (n === 0) return;
      if (!vertBuf) init();
      if (cap < c.count) {
        cap = c.count;
        ix = new Float32Array(cap); iy = new Float32Array(cap); iz = new Float32Array(cap); iw = new Float32Array(cap); ik = new Int32Array(cap);
        inst = new Float32Array(cap * 4);
      }
      if (looksFor !== c) {
        looksFor = c;
        lit = c.looks.map(() => null);
        lens.length = 0;
        standLens.length = 0;
        first.fill(-1);
        lastBuilt.fill(-1);
        usedVerts = 0;
        full = false;
        stats.cells = 0;
      }
      c.looks.forEach((a, i) => {
        if (!lit[i]) lit[i] = src.model(a);
        if (!(standLens[i]! > 0)) standLens[i] = src.seqCycles(a.standSeq);
      });
      c.emotes.forEach((e, i) => {
        if (!(lens[i]! > 0)) lens[i] = src.seqCycles(e);
      });
      const carry = f.carry && f.carry.views.has(c) ? f.carry : null;
      const cs = carry ? Math.cos(carry.turn) : 1, sn = carry ? Math.sin(carry.turn) : 0, turn = carry ? carryTurn(carry) : 0;
      const ys = sin14(v.yaw), yc = cos14(v.yaw), vs = sin14(v.pitch), vc = cos14(v.pitch);
      const tall = CROWD.height * instScale;
      let vis = 0;
      for (let i = 0; i < n; i++) {
        let x = c.x[i]!, y = c.y[i]!;
        if (carry) {
          const dx = x - carry.from.x, dy = y - carry.from.y;
          x = carry.to.x + dx * cs + dy * sn;
          y = carry.to.y - dx * sn + dy * cs;
        }
        const lx = (x - f.bx) * TILE, lz = (y - f.by) * TILE;
        const ly = f.groundAt(lx, lz, c.plane);
        const dx = lx - v.eyeX, dy = ly - v.eyeY, dz = lz - v.eyeZ;
        const y1 = dz * yc - dx * ys, d = y1 * vc + dy * vs;
        if (d < NEAR * 4) continue;
        const sx = v.cx + ((dx * yc + dz * ys) * v.scale) / d, sy = v.cy + ((dy * vc - y1 * vs) * v.scale) / d;
        const px = (tall * v.scale) / d;
        if (sx < -px || sx > v.width + px || sy < -px * 0.3 || sy - px > v.height) continue;
        const look = c.look[i]!;
        if (!lit[look]) continue;
        const lod = lodOf(px);
        if (crowdMoves(c, look, px)) crowdAnimAt(c, i, f.cycle, lens, standLens[look]!, anim);
        else {
          anim.anim = 0;
          anim.cell = stillCell(i);
        }
        const step = CROWD.lodStep[lod]!;
        const cell = anim.anim === 0 ? anim.cell : Math.floor(anim.cell / step) * step;
        const key = resolve(look, anim.anim, cell, lod, groupKey(look, anim.anim, cell, lod));
        if (key < 0) {
          stats.missing++;
          continue;
        }
        stats.lods[lod]!++;
        ix[vis] = lx;
        iy[vis] = ly;
        iz[vis] = lz;
        iw[vis] = (((c.orientation[i]! + turn) & 2047) * Math.PI) / 1024;
        ik[vis] = key;
        vis++;
      }
      // Runs built now are drawn from the next frame; the budget keeps a frame cheap while a new crowd comes into view.
      const t0 = performance.now();
      for (let w = 0; w < want.length; w++) {
        const key = want[w]!;
        wanted[key] = 0;
        if (!full && stats.built < MAX_BUILDS && performance.now() - t0 < BUILD_MS && first[key]! < 0 && build(key)) stats.built++;
      }
      want.length = 0;
      // Counting sort of the players into their runs.
      for (let i = 0; i < vis; i++) {
        const k = ik[i]!;
        if (runCount[k]! === 0) runKey[runs++] = k;
        runCount[k] = runCount[k]! + 1;
      }
      let at = 0;
      for (let r = 0; r < runs; r++) {
        const k = runKey[r]!;
        runStart[k] = at;
        fill[k] = at;
        at += runCount[k]!;
      }
      for (let i = 0; i < vis; i++) {
        const slot = ik[i]!, o = fill[slot]! * 4;
        fill[slot] = fill[slot]! + 1;
        inst[o] = ix[i]!;
        inst[o + 1] = iy[i]!;
        inst[o + 2] = iz[i]!;
        inst[o + 3] = iw[i]!;
      }
      for (let r = 0; r < runs; r++) {
        const k = runKey[r]!;
        if (count[k]! > 0) {
          stats.calls++;
          stats.verts += count[k]! * runCount[k]!;
        }
      }
      stats.bytes = usedVerts * VERTEX_BYTES;
      if (vis > 0) {
        g2.bindBuffer(g2.ARRAY_BUFFER, instBuf);
        g2.bufferData(g2.ARRAY_BUFFER, inst, g2.DYNAMIC_DRAW, 0, vis * 4);
      }
    },
    draw(scale) {
      if (runs === 0 || !vao) return;
      scale(instScale);
      vao.bind();
      g2.bindBuffer(g2.ARRAY_BUFFER, instBuf);
      for (let r = 0; r < runs; r++) {
        const k = runKey[r]!, cnt = runCount[k]!;
        runCount[k] = 0;
        if (count[k]! <= 0) continue;
        g2.vertexAttribPointer(3, 4, g2.FLOAT, false, 16, runStart[k]! * 16);
        g2.drawArraysInstanced(g2.TRIANGLES, first[k]!, count[k]!, cnt);
      }
      runs = 0;
      scale(0);
    },
  };
}
