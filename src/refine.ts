import type { Point, Quad } from "./geometry";
import { cornersFrom, fitLine, through } from "./lines";

const SAMPLES = 48;
const MIN_STEP = 8;

/**
 * 모델이 256x256에서 찾은 사각형을 원본 픽셀의 경계선에 맞춘다.
 * 변을 따라 여러 곳에서 수직 방향으로 밝기가 가장 크게 바뀌는 곳을 찾아 직선을 맞춘다.
 * 경계가 뚜렷하지 않은 변은 그대로 둔다.
 */
export function refineQuad(rgba: Uint8ClampedArray, width: number, height: number, quad: Quad): Quad {
  const px = quad.map(([x, y]) => [x * width, y * height]) as Quad;
  const reach = Math.max(4, Math.round(Math.max(width, height) / 100));
  const luma = (x: number, y: number) => {
    const i = (Math.round(y) * width + Math.round(x)) * 4;
    return 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  };
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= width - 1 && y <= height - 1;

  const sides = px.map((a, side) => {
    const b = px[(side + 1) % 4];
    const line = through(a, b);
    const [nx, ny] = [-line.d[1], line.d[0]];
    const found: Point[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      // 모서리 근처는 둥글거나 접혀 있으므로 뺀다.
      const t = 0.08 + (0.84 * s) / (SAMPLES - 1);
      const cx = a[0] + (b[0] - a[0]) * t;
      const cy = a[1] + (b[1] - a[1]) * t;
      let best = MIN_STEP;
      let at: Point | null = null;
      for (let o = -reach; o <= reach; o++) {
        const x = cx + nx * o;
        const y = cy + ny * o;
        if (!inside(x - nx * 3, y - ny * 3) || !inside(x + nx * 3, y + ny * 3)) continue;
        let step = 0;
        for (let k = 1; k <= 3; k++) step += luma(x + nx * k, y + ny * k) - luma(x - nx * k, y - ny * k);
        // 원래 위치에서 멀수록 덜 믿는다.
        const score = (Math.abs(step) / 3) * (1 - (0.4 * Math.abs(o)) / reach);
        if (score > best) [best, at] = [score, [x, y]];
      }
      if (at) found.push(at);
    }
    if (found.length < SAMPLES / 2) return line;
    return fitLine(found, Math.max(1.5, reach / 8), 0.6) ?? line;
  });

  return cornersFrom(sides, px, reach * 2).map(([x, y]) => [
    Math.min(1, Math.max(0, x / width)),
    Math.min(1, Math.max(0, y / height)),
  ]) as Quad;
}
