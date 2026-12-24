import type { Point, Quad } from "./geometry";

export interface Line {
  p: Point;
  /** 길이 1인 방향. */
  d: Point;
}

export const distance = ({ p, d }: Line, [x, y]: Point) => Math.abs((x - p[0]) * d[1] - (y - p[1]) * d[0]);

/**
 * 튀는 점(손가락, 글자 줄)을 무시하고 가장 많은 점이 지나는 직선을 찾는다.
 * 허용 거리 안의 점이 minShare보다 적으면 null.
 */
export function fitLine(points: Point[], tolerance: number, minShare: number): Line | null {
  if (points.length < 6) return null;
  const sample = points.length > 60 ? points.filter((_, i) => i % Math.ceil(points.length / 60) === 0) : points;
  let best: Point[] = [];
  for (let i = 0; i < sample.length; i++) {
    for (let j = i + 3; j < sample.length; j += 2) {
      const dx = sample[j][0] - sample[i][0];
      const dy = sample[j][1] - sample[i][1];
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const line: Line = { p: sample[i], d: [dx / length, dy / length] };
      const inliers = sample.filter((q) => distance(line, q) <= tolerance);
      if (inliers.length > best.length) best = inliers;
    }
  }
  if (best.length < sample.length * minShare) return null;
  // 뽑힌 점들에 최소제곱으로 다시 맞춘다.
  const mean: Point = [0, 1].map((k) => best.reduce((s, q) => s + q[k], 0) / best.length) as Point;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const [x, y] of best) {
    xx += (x - mean[0]) ** 2;
    xy += (x - mean[0]) * (y - mean[1]);
    yy += (y - mean[1]) ** 2;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  return { p: mean, d: [Math.cos(angle), Math.sin(angle)] };
}

export const through = (a: Point, b: Point): Line => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { p: a, d: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] };
};

/** 이웃한 변의 직선이 만나는 점을 모서리로 삼는다. 원래보다 limit 넘게 벗어나면 원래 점을 쓴다. */
export function cornersFrom(sides: Line[], fallback: Quad, limit: number): Quad {
  return fallback.map((corner, i) => {
    const a = sides[(i + 3) % 4];
    const b = sides[i];
    const det = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(det) < 0.2) return corner;
    const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / det;
    const x: Point = [a.p[0] + t * a.d[0], a.p[1] + t * a.d[1]];
    return Math.hypot(x[0] - corner[0], x[1] - corner[1]) <= limit ? x : corner;
  }) as Quad;
}
