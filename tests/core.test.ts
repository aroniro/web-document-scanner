import { PDFDocument } from "pdf-lib";
import { toPdf } from "../src/export";
import { describe, expect, it } from "vitest";
import { applyFilter } from "../src/filters";
import { outputSize, rotateQuad, warp, type Point, type Quad } from "../src/geometry";
import { maskToQuad } from "../src/mask";

function polygonMask(size: number, poly: Point[]) {
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > y + 0.5 !== yj > y + 0.5 && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) inside = !inside;
      }
      mask[y * size + x] = inside ? 1 : 0;
    }
  return mask;
}

describe("maskToQuad", () => {
  const tilted: Point[] = [[60, 30], [220, 60], [200, 230], [30, 200]];

  it("기울어진 사각형의 모서리를 좌상단부터 찾는다", () => {
    const quad = maskToQuad(polygonMask(256, tilted), 256, 256)!;
    quad.forEach(([x, y], i) => {
      expect(Math.abs(x * 256 - tilted[i][0])).toBeLessThan(4);
      expect(Math.abs(y * 256 - tilted[i][1])).toBeLessThan(4);
    });
  });

  it("떨어진 잡음을 무시한다", () => {
    const mask = polygonMask(256, tilted);
    for (let i = 0; i < 5; i++) mask[250 * 256 + 245 + i] = 1;
    const quad = maskToQuad(mask, 256, 256)!;
    expect(quad[2][0] * 256).toBeLessThan(210);
  });

  it("빈 마스크와 너무 작은 영역은 null", () => {
    expect(maskToQuad(new Uint8Array(256 * 256), 256, 256)).toBeNull();
    expect(maskToQuad(polygonMask(256, [[10, 10], [40, 10], [40, 40], [10, 40]]), 256, 256)).toBeNull();
  });
});

describe("warp", () => {
  // 100x100 원본의 (20,10)-(60,90) 영역만 빨강
  const src = new Uint8ClampedArray(100 * 100 * 4);
  for (let y = 10; y < 90; y++) for (let x = 20; x < 60; x++) src.set([255, 0, 0, 255], (y * 100 + x) * 4);
  const quad: Quad = [[0.2, 0.1], [0.6, 0.1], [0.6, 0.9], [0.2, 0.9]];

  it("지정한 영역만 펴낸다", () => {
    const { width, height } = outputSize(quad, 100, 100, 2480);
    expect([width, height]).toEqual([40, 80]);
    const out = warp(src, 100, 100, quad, width, height);
    for (const i of [0, width - 1, width * height - 1]) expect(out[i * 4]).toBe(255);
  });

  it("회전하면 가로세로가 바뀐다", () => {
    expect(outputSize(rotateQuad(quad, 1), 100, 100, 2480)).toEqual({ width: 80, height: 40 });
    expect(rotateQuad(quad, 1)[0]).toEqual(quad[3]);
    expect(rotateQuad(quad, 4)).toEqual(quad);
  });
});

describe("applyFilter", () => {
  // 왼쪽이 그늘진 종이에 가운데 검은 획
  const make = () => {
    const d = new Uint8ClampedArray(200 * 100 * 4);
    for (let y = 0; y < 100; y++)
      for (let x = 0; x < 200; x++) {
        const light = 110 + (x / 199) * 130;
        const ink = y >= 48 && y < 52 ? 0.2 : 1;
        d.set([light * ink, light * ink, light * ink, 255], (y * 200 + x) * 4);
      }
    return d;
  };
  const at = (d: Uint8ClampedArray, x: number, y: number) => d[(y * 200 + x) * 4];

  it.each(["auto", "bw"] as const)("%s: 그늘을 없애고 글자는 남긴다", (filter) => {
    const d = make();
    applyFilter(d, 200, 100, filter);
    expect(at(d, 5, 10)).toBeGreaterThan(225);
    expect(at(d, 195, 10)).toBeGreaterThan(225);
    expect(at(d, 5, 50)).toBeLessThan(80);
  });

  it("gray는 채널을 같게, original은 그대로", () => {
    const d = new Uint8ClampedArray([200, 100, 50, 255]);
    applyFilter(d, 1, 1, "original");
    expect([...d]).toEqual([200, 100, 50, 255]);
    applyFilter(d, 1, 1, "gray");
    expect(d[0]).toBe(d[1]);
    expect(d[1]).toBe(d[2]);
  });
});

describe("pdf", () => {
  it("모든 쪽을 A4로 만들고 가로 사진은 가로 용지에 놓는다", async () => {
    // 1x1 JPEG을 만들 수 없으므로 크기만 담은 최소 JPEG 머리를 쓴다.
    const jpeg = (w: number, h: number) =>
      new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 17, 0, 0xff, 0xd9])]);
    const pdf = await PDFDocument.load(await (await toPdf([jpeg(100, 300), jpeg(300, 100)])).arrayBuffer());
    expect(pdf.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([
      [595, 842],
      [842, 595],
    ]);
  });
});
