export type Point = [number, number];
/** 좌상, 우상, 우하, 좌하 순서. 좌표는 이미지 크기에 대한 0~1 비율. */
export type Quad = [Point, Point, Point, Point];

export const FULL_QUAD: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** 시계 방향으로 90도씩 돌린 결과가 되도록 모서리 시작점을 옮긴다. */
export function rotateQuad(q: Quad, turns: number): Quad {
  const k = ((turns % 4) + 4) % 4;
  return q.map((_, i) => q[(i - k + 4) % 4]) as Quad;
}

export function outputSize(q: Quad, width: number, height: number, maxSide: number) {
  const len = (a: Point, b: Point) => Math.hypot((a[0] - b[0]) * width, (a[1] - b[1]) * height);
  const w = Math.max(len(q[0], q[1]), len(q[3], q[2]));
  const h = Math.max(len(q[0], q[3]), len(q[1], q[2]));
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** (0,0),(w,0),(w,h),(0,h) 를 네 점으로 보내는 호모그래피 계수 8개. */
export function homography(w: number, h: number, to: Quad): number[] {
  const from: Quad = [[0, 0], [w, 0], [w, h], [0, h]];
  const m: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i];
    const [u, v] = to[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    m.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let row = col + 1; row < 8; row++) if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let row = 0; row < 8; row++) {
      if (row === col) continue;
      const f = m[row][col] / m[col][col];
      for (let k = col; k < 9; k++) m[row][k] -= f * m[col][k];
    }
  }
  return m.map((row, i) => row[8] / row[i]);
}

/** 원본 RGBA에서 사각형 영역을 width x height 직사각형으로 편다. */
export function warp(src: Uint8ClampedArray, sw: number, sh: number, q: Quad, width: number, height: number) {
  const px = q.map(([x, y]) => [x * sw, y * sh]) as Quad;
  const [a, b, c, d, e, f, g, h] = homography(width, height, px);
  const out = new Uint8ClampedArray(width * height * 4);
  let o = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++, o += 4) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const z = g * cx + h * cy + 1;
      const u = Math.min(sw - 1, Math.max(0, (a * cx + b * cy + c) / z - 0.5));
      const v = Math.min(sh - 1, Math.max(0, (d * cx + e * cy + f) / z - 0.5));
      const x0 = u | 0;
      const y0 = v | 0;
      const fx = u - x0;
      const fy = v - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = x0 < sw - 1 ? i00 + 4 : i00;
      const i01 = y0 < sh - 1 ? i00 + sw * 4 : i00;
      const i11 = i01 + (i10 - i00);
      for (let k = 0; k < 3; k++) {
        const top = src[i00 + k] + (src[i10 + k] - src[i00 + k]) * fx;
        const bottom = src[i01 + k] + (src[i11 + k] - src[i01 + k]) * fx;
        out[o + k] = top + (bottom - top) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}
