import type { DetectJob, DetectReply, Job, Reply } from "./protocol";

type Failure = { id: number; ok: false; error: string; unreadable: false };

/**
 * Worker 하나에 한 건씩 맡긴다. 폰에서 메모리를 아끼기 위해 병렬로 돌리지 않는다.
 * 카메라 프레임 검출은 대기 중인 페이지 처리보다 먼저 보낸다.
 */
export function createQueue() {
  let worker: Worker | null = null;
  let busy = false;
  let nextId = 0;
  const waiting: (() => Promise<void>)[] = [];
  const forced = new URLSearchParams(location.search).get("accel");
  const accelerator: Job["accelerator"] = forced === "wasm" || !("gpu" in navigator) ? "wasm" : "webgpu";
  const common = () => ({ id: nextId++, accelerator, baseUrl: new URL("./", document.baseURI).href });

  function send<R>(job: Job | DetectJob): Promise<R | Failure> {
    worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const current = worker;
    return new Promise((resolve) => {
      current.onmessage = (event: MessageEvent<R>) => resolve(event.data);
      current.onerror = (event) => {
        current.terminate();
        worker = null;
        resolve({ id: job.id, ok: false, error: event.message || "처리 중단", unreadable: false });
      };
      current.postMessage(job, job.kind === "detect" ? [job.frame] : []);
    });
  }

  async function pump() {
    if (busy) return;
    busy = true;
    for (let task = waiting.shift(); task; task = waiting.shift()) await task();
    busy = false;
  }

  function enqueue<T>(run: () => Promise<T>, urgent: boolean): Promise<T> {
    return new Promise((resolve, reject) => {
      waiting[urgent ? "unshift" : "push"](() => run().then(resolve, reject));
      void pump();
    });
  }

  return {
    page: (request: Pick<Job, "file" | "quad" | "rotation" | "filter">, stillWanted: () => boolean) =>
      enqueue<Reply | null>(
        async () => (stillWanted() ? send<Reply>({ ...request, ...common(), kind: "page" }) : null),
        false,
      ),
    detect: (frame: ImageBitmap) =>
      enqueue<DetectReply>(() => send<DetectReply>({ ...common(), kind: "detect", frame }), true),
  };
}
