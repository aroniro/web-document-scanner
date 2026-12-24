import { afterEach, expect, it, vi } from "vitest";
import { createQueue } from "../src/queue";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("응답이 없으면 Worker를 버리고 CPU로 새로 시작한다", async () => {
  vi.useFakeTimers();
  const sent: string[] = [];
  let terminated = 0;
  let answer = false;
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("navigator", { gpu: {} });
  vi.stubGlobal("document", { baseURI: "http://localhost/" });
  vi.stubGlobal(
    "Worker",
    class {
      onmessage: ((e: unknown) => void) | null = null;
      postMessage(job: { accelerator: string }) {
        sent.push(job.accelerator);
        if (answer) queueMicrotask(() => this.onmessage!({ data: { ok: true } }));
      }
      terminate() {
        terminated++;
      }
    },
  );
  const queue = createQueue();
  const first = queue.detect({} as ImageBitmap);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(await first).toMatchObject({ ok: false, error: "처리 시간 초과" });
  answer = true;
  expect(await queue.detect({} as ImageBitmap)).toMatchObject({ ok: true });
  expect([terminated, sent]).toEqual([1, ["webgpu", "wasm"]]);
});
