import type { Quad } from "./geometry";

const STABLE_MS = 1000;
const STILL = 0.02;
const MOVED = 0.1;
const LOST_MS = 500;
const CHANGED = 18;

const movement = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
const difference = (a: Uint8Array, b: Uint8Array) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

/**
 * 언제 자동으로 찍을지 판정한다. look은 화면을 작게 줄인 회색조 값이다.
 * 한 번 찍으면 문서가 사라지거나 크게 움직이거나 화면이 달라질 때까지 다시 찍지 않는다.
 */
export function createAutoCapture() {
  let anchor: { quad: Quad; since: number } | null = null;
  let shot: { quad: Quad | null; look: Uint8Array } | null = null;
  let lostSince: number | null = null;

  return {
    /** 지금 찍어야 하면 true. */
    update(quad: Quad | null, look: Uint8Array, now: number): boolean {
      lostSince = quad ? null : (lostSince ?? now);
      if (shot) {
        const lost = lostSince !== null && now - lostSince >= LOST_MS;
        const moved = quad && shot.quad && movement(quad, shot.quad) > MOVED;
        if (!lost && !moved && difference(look, shot.look) <= CHANGED) return false;
        shot = null;
        anchor = null;
      }
      if (!quad) {
        anchor = null;
        return false;
      }
      if (!anchor || movement(quad, anchor.quad) > STILL) anchor = { quad, since: now };
      return now - anchor.since >= STABLE_MS;
    },
    captured(quad: Quad | null, look: Uint8Array) {
      shot = { quad, look };
      anchor = null;
    },
  };
}
