import type { Job, Reply } from "./protocol";

/** Worker 하나에 한 장씩 맡긴다. 폰에서 메모리를 아끼기 위해 병렬로 돌리지 않는다. */
export function createQueue() {
  let worker: Worker | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  let nextId = 0;
  const forced = new URLSearchParams(location.search).get("accel");
  const accelerator: Job["accelerator"] = forced === "wasm" || !("gpu" in navigator) ? "wasm" : "webgpu";

  function send(job: Job) {
    worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const current = worker;
    return new Promise<Reply>((resolve) => {
      current.onmessage = (event: MessageEvent<Reply>) => resolve(event.data);
      current.onerror = (event) => {
        current.terminate();
        worker = null;
        resolve({ id: job.id, ok: false, error: event.message || "처리 중단", unreadable: false });
      };
      current.postMessage(job);
    });
  }

  return (request: Pick<Job, "file" | "quad" | "rotation" | "filter">, stillWanted: () => boolean) => {
    const result = tail.then(() =>
      stillWanted()
        ? send({ ...request, id: nextId++, accelerator, baseUrl: new URL("./", document.baseURI).href })
        : null,
    );
    tail = result.catch(() => {});
    return result;
  };
}
