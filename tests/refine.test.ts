import { describe, expect, it } from "vitest";
import type { Point, Quad } from "../src/geometry";
import { maskToQuad } from "../src/mask";
import { refineQuad } from "../src/refine";

function inPolygon(x: number, y: number, q: Point[]) {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0])
      inside = !inside;
  return inside;
}
const worst = (got: Quad, want: Point[], w: number, h: number) =>
  Math.max(...got.map((p, i) => Math.hypot(p[0] * w - want[i][0], p[1] * h - want[i][1])));

describe("원본에 맞추기", () => {
  const w = 800;
  const h = 1000;
  const truth: Point[] = [[120, 130], [690, 165], [660, 880], [90, 840]];
  const image = (paper: number, desk: number) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const noise = ((x * 31 + y * 17) % 13) - 6;
        // 종이 안의 글자 줄은 무시해야 한다.
        const text = x > 160 && x < 620 && y > 200 && y < 800 && y % 40 < 8;
        data.fill((inPolygon(x + 0.5, y + 0.5, truth) ? (text ? 40 : paper) : desk) + noise, (y * w + x) * 4, (y * w + x) * 4 + 3);
      }
    return data;
  };
  const rough: Quad = [[127 / w, 124 / h], [683 / w, 172 / h], [667 / w, 874 / h], [97 / w, 846 / h]];

  it("어긋난 모서리를 2px 안으로 당긴다", () => {
    const before = worst(rough, truth, w, h);
    const after = worst(refineQuad(image(220, 80), w, h, rough), truth, w, h);
    console.log(`refine: ${before.toFixed(1)}px -> ${after.toFixed(1)}px`);
    expect(after).toBeLessThan(2);
  });

  it("경계가 없으면 그대로 둔다", () => {
    const flat = new Uint8ClampedArray(w * h * 4).fill(128);
    expect(worst(refineQuad(flat, w, h, rough), truth, w, h)).toBeCloseTo(worst(rough, truth, w, h), 5);
  });
});

it("변에 붙은 손가락에 모서리가 끌려가지 않는다", () => {
  const size = 256;
  const truth: Point[] = [[50, 40], [200, 40], [200, 220], [50, 220]];
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (inPolygon(x + 0.5, y + 0.5, truth) || (x >= 200 && x < 225 && y >= 180 && y < 212)) mask[y * size + x] = 1;
  const error = worst(maskToQuad(mask, size, size)!, truth, size, size);
  console.log(`finger: ${error.toFixed(1)}px`);
  expect(error).toBeLessThan(2);
});
