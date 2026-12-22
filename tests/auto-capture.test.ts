import { describe, expect, it } from "vitest";
import { createAutoCapture } from "../src/auto-capture";
import type { Quad } from "../src/geometry";

const quad = (dx = 0): Quad => [[0.2 + dx, 0.2], [0.8 + dx, 0.2], [0.8 + dx, 0.8], [0.2 + dx, 0.8]];
const look = (value: number) => new Uint8Array(16).fill(value);

describe("createAutoCapture", () => {
  it("0.7초 동안 안정되면 찍는다", () => {
    const auto = createAutoCapture();
    expect(auto.update(quad(), look(100), 0)).toBe(false);
    expect(auto.update(quad(0.005), look(100), 600)).toBe(false);
    expect(auto.update(quad(), look(100), 700)).toBe(true);
  });

  it("흔들리면 시간을 다시 잰다", () => {
    const auto = createAutoCapture();
    auto.update(quad(), look(100), 0);
    expect(auto.update(quad(0.05), look(100), 1000)).toBe(false);
    expect(auto.update(quad(0.05), look(100), 2000)).toBe(true);
  });

  it("같은 장면은 다시 찍지 않고, 잠깐 놓쳐도 마찬가지다", () => {
    const auto = createAutoCapture();
    auto.captured(quad(), look(100));
    for (const t of [0, 1000, 3000]) expect(auto.update(quad(), look(105), t)).toBe(false);
    expect(auto.update(null, look(105), 3100)).toBe(false);
    expect(auto.update(quad(), look(105), 3200)).toBe(false);
    expect(auto.update(quad(), look(105), 5000)).toBe(false);
  });

  it.each([
    ["화면이 달라짐", quad(), look(160)],
    ["크게 움직임", quad(0.15), look(100)],
  ])("%s: 안정된 뒤 다음 장을 찍는다", (_, next, image) => {
    const auto = createAutoCapture();
    auto.captured(quad(), look(100));
    expect(auto.update(next, image, 0)).toBe(false);
    expect(auto.update(next, image, 1000)).toBe(true);
  });

  it("문서를 치웠다가 다시 놓으면 찍는다", () => {
    const auto = createAutoCapture();
    auto.captured(quad(), look(100));
    auto.update(null, look(100), 0);
    auto.update(null, look(100), 600);
    auto.update(quad(), look(100), 700);
    expect(auto.update(quad(), look(100), 1700)).toBe(true);
  });
});
