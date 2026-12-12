// Painter's order of one dynamic model's faces (docs/render.md 5.1), ported from RuneLite
// client/plugins/gpu/ModelUploader.uploadSortedModel (BSD-2): depth buckets far to near, then the priority walk
// that slots priority 10/11 faces in before priorities 0, 3 and 5.

/** Mean bucket of two priorities' faces, 0 when both are empty. */
function avgOf(cnt: Int32Array, sum: Int32Array, a: number, b: number): number {
  return cnt[a]! + cnt[b]! > 0 ? Math.trunc((sum[a]! + sum[b]!) / (cnt[a]! + cnt[b]!)) : 0;
}

/** One draw of the opaque stream: `painted` runs overpaint in face order, the rest depth-test as usual. */
export interface PaintRun {
  readonly start: number;
  readonly count: number;
  readonly painted: boolean;
}

/** Split `total` vertices into the plain stretches between the painted ranges (ascending, non-overlapping) and those ranges. */
export function paintRuns(painted: readonly (readonly [number, number])[], total: number): PaintRun[] {
  const runs: PaintRun[] = [];
  let at = 0;
  for (const [start, count] of painted) {
    if (start > at) runs.push({ start: at, count: start - at, painted: false });
    runs.push({ start, count, painted: true });
    at = start + count;
  }
  if (total > at) runs.push({ start: at, count: total - at, painted: false });
  return runs;
}

/** Reusable buffers so per-frame sorting allocates nothing. */
export class FaceSorter {
  private head = new Int32Array(0);
  private tail = new Int32Array(0);
  private next = new Int32Array(0);
  private readonly byPri: Int32Array[] = [];
  private readonly priDist: Int32Array[] = [];
  private readonly priCount = new Int32Array(12);
  private readonly sum = new Int32Array(12);

  private ensure(diameter: number, faces: number): void {
    if (this.head.length < diameter) {
      this.head = new Int32Array(diameter);
      this.tail = new Int32Array(diameter);
    }
    if (this.next.length < faces) {
      this.next = new Int32Array(faces);
      for (let p = 0; p < 12; p++) {
        this.byPri[p] = new Int32Array(faces);
        this.priDist[p] = new Int32Array(faces);
      }
    }
  }

  /**
   * Order faces with a depth bucket in 0..diameter-1 (-1 = culled) into `out`; returns the count.
   * Larger bucket = farther; equal buckets keep face index order.
   */
  sort(depth: Int32Array, faceCount: number, diameter: number, priorities: Int8Array | null, out: Int32Array): number {
    this.ensure(diameter, faceCount);
    const { head, tail, next } = this;
    head.fill(-1, 0, diameter);
    let minFz = diameter;
    let maxFz = 0;
    for (let f = 0; f < faceCount; f++) {
      const d = depth[f]!;
      if (d < 0) continue;
      next[f] = -1;
      if (head[d] === -1) head[d] = f;
      else next[tail[d]!] = f;
      tail[d] = f;
      if (d < minFz) minFz = d;
      if (d > maxFz) maxFz = d;
    }
    let n = 0;
    if (!priorities) {
      for (let i = maxFz; i >= minFz; i--) for (let f = head[i]!; f !== -1; f = next[f]!) out[n++] = f;
      return n;
    }
    const cnt = this.priCount;
    const sum = this.sum;
    cnt.fill(0);
    sum.fill(0);
    for (let i = maxFz; i >= minFz; i--) {
      for (let f = head[i]!; f !== -1; f = next[f]!) {
        const p = priorities[f]!;
        const k = cnt[p]!++;
        this.byPri[p]![k] = f;
        if (p < 10) sum[p] = sum[p]! + i;
        else this.priDist[p]![k] = i;
      }
    }
    const avg12 = avgOf(cnt, sum, 1, 2);
    const avg34 = avgOf(cnt, sum, 3, 4);
    const avg68 = avgOf(cnt, sum, 6, 8);

    // Priority 10 then 11 faces form one stream, drawn early while they are farther than the running average:
    // before priorities 0, 3 and 5, and the rest after priority 9 (bucket distances are >= 0, so > -1000 is
    // "not exhausted"). No closures: one per call deoptimised this hot path again and again.
    let dyn = 10;
    let drawn = 0;
    if (cnt[10] === 0) dyn = 11;
    let cur = drawn < cnt[dyn]! ? this.priDist[dyn]![drawn]! : -1000;
    for (let p = 0; p <= 10; p++) {
      const limit = p === 0 ? avg12 : p === 3 ? avg34 : p === 5 ? avg68 : p === 10 ? -1000 : Infinity;
      while (cur > limit) {
        out[n++] = this.byPri[dyn]![drawn++]!;
        if (drawn === cnt[dyn] && dyn === 10) {
          dyn = 11;
          drawn = 0;
        }
        cur = drawn < cnt[dyn]! ? this.priDist[dyn]![drawn]! : -1000;
      }
      if (p === 10) break;
      const faces = this.byPri[p]!;
      for (let k = 0; k < cnt[p]!; k++) out[n++] = faces[k]!;
    }
    return n;
  }
}
