import type { Point, Quad } from "./geometry";

const MIN_AREA = 0.1;

/** 확률 마스크에서 가장 큰 영역을 감싸는 사각형을 찾는다. 없으면 null. */
export function maskToQuad(mask: Uint8Array, w: number, h: number): Quad | null {
  const region = largestRegion(mask, w, h);
  if (region.length < w * h * MIN_AREA) return null;
  const inside = new Uint8Array(w * h);
  for (const i of region) inside[i] = 1;
  const points: Point[] = [];
  for (const i of region) {
    const x = i % w;
    const y = (i / w) | 0;
    const edge =
      x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
      !inside[i - 1] || !inside[i + 1] || !inside[i - w] || !inside[i + w];
    if (edge) points.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
  }
  const quad = largestQuad(convexHull(points));
  if (!quad) return null;
  return order(quad).map(([x, y]) => [x / w, y / h]) as Quad;
}

function largestRegion(mask: Uint8Array, w: number, h: number): number[] {
  const seen = new Uint8Array(w * h);
  let best: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || seen[start]) continue;
    seen[start] = 1;
    const region = [start];
    for (let n = 0; n < region.length; n++) {
      const i = region[n];
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < w * h && mask[j] && !seen[j]) {
          seen[j] = 1;
          region.push(j);
        }
      }
    }
    if (region.length > best.length) best = region;
  }
  return best;
}

const cross = (o: Point, a: Point, b: Point) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function convexHull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const pt of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], pt) <= 0) out.pop();
      out.push(pt);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** 볼록 껍질의 꼭짓점 중 넓이가 가장 큰 네 점: 대각선마다 양쪽의 가장 먼 점을 고른다. */
function largestQuad(hull: Point[]): Point[] | null {
  const n = hull.length;
  let best: Point[] | null = null;
  let bestArea = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      let left = -1;
      let right = -1;
      let leftArea = 0;
      let rightArea = 0;
      for (let k = 0; k < n; k++) {
        const area = cross(hull[i], hull[j], hull[k]);
        if (area > leftArea) [left, leftArea] = [k, area];
        if (-area > rightArea) [right, rightArea] = [k, -area];
      }
      if (left >= 0 && right >= 0 && leftArea + rightArea > bestArea) {
        bestArea = leftArea + rightArea;
        best = [hull[i], hull[left], hull[j], hull[right]];
      }
    }
  }
  return best;
}

/** 화면 좌표에서 시계 방향, 좌상단부터. */
function order(points: Point[]): Quad {
  const cx = points.reduce((s, p) => s + p[0], 0) / 4;
  const cy = points.reduce((s, p) => s + p[1], 0) / 4;
  const ring = [...points].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let first = 0;
  ring.forEach((p, i) => {
    if (p[0] + p[1] < ring[first][0] + ring[first][1]) first = i;
  });
  return [0, 1, 2, 3].map((i) => ring[(first + i) % 4]) as Quad;
}
