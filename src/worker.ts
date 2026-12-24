import { createDetector, type Detector } from "./detector";
import { applyFilter } from "./filters";
import { FULL_QUAD, outputSize, rotateQuad, warp } from "./geometry";
import { refineQuad } from "./refine";
import type { DetectJob, DetectReply, Job, PrepareJob, PrepareReply, Reply } from "./protocol";

const MAX_SOURCE = 3200;
const MAX_OUTPUT = 2480;
const THUMB = 480;

let detector: Promise<Detector> | null = null;

function getDetector(job: Job | DetectJob | PrepareJob) {
  detector ??= createDetector(job.baseUrl, job.accelerator).catch((error) => {
    detector = null;
    throw error;
  });
  return detector;
}

async function prepare(job: PrepareJob): Promise<PrepareReply> {
  try {
    await getDetector(job);
    return { id: job.id, ok: true };
  } catch (error) {
    return { id: job.id, ok: false, error: String(error) };
  }
}

async function detectFrame(job: DetectJob): Promise<DetectReply> {
  try {
    const d = await getDetector(job);
    return { id: job.id, ok: true, quad: await d.detect(job.frame), accelerator: d.accelerator };
  } catch (error) {
    return { id: job.id, ok: false, error: String(error) };
  } finally {
    job.frame.close();
  }
}

async function process(job: Job): Promise<Reply> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(job.file, { imageOrientation: "from-image" });
  } catch {
    return { id: job.id, ok: false, error: "열 수 없는 이미지", unreadable: true };
  }
  let quad = job.quad;
  let found = true;
  let accelerator: string | null = null;
  const scale = Math.min(1, MAX_SOURCE / Math.max(bitmap.width, bitmap.height));
  const sw = Math.round(bitmap.width * scale);
  const sh = Math.round(bitmap.height * scale);
  const source = new OffscreenCanvas(sw, sh);
  const sourceContext = source.getContext("2d", { willReadFrequently: true })!;
  try {
    if (!quad) {
      const d = await getDetector(job);
      accelerator = d.accelerator;
      const detected = await d.detect(bitmap);
      found = detected !== null;
      quad = detected ?? FULL_QUAD;
    }
    sourceContext.drawImage(bitmap, 0, 0, sw, sh);
  } finally {
    bitmap.close();
  }
  const sourcePixels = sourceContext.getImageData(0, 0, sw, sh).data;
  // 새로 검출한 것만 원본에 맞춘다. 사용자가 고친 모서리는 그대로 둔다.
  if (!job.quad && found) quad = refineQuad(sourcePixels, sw, sh, quad);
  const rotated = rotateQuad(quad, job.rotation);
  const { width, height } = outputSize(rotated, sw, sh, MAX_OUTPUT);
  const pixels = warp(sourcePixels, sw, sh, rotated, width, height);
  source.width = source.height = 1;
  applyFilter(pixels, width, height, job.filter);

  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")!.putImageData(new ImageData(pixels, width, height), 0, 0);
  const page = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  const ratio = Math.min(1, THUMB / Math.max(width, height));
  const small = new OffscreenCanvas(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  const thumb = await small.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  canvas.width = canvas.height = 1;
  return { id: job.id, ok: true, page, thumb, quad, found, accelerator };
}

self.onmessage = async (event: MessageEvent<Job | DetectJob | PrepareJob>) => {
  if (event.data.kind === "prepare") return self.postMessage(await prepare(event.data));
  if (event.data.kind === "detect") return self.postMessage(await detectFrame(event.data));
  let reply: Reply;
  try {
    reply = await process(event.data);
  } catch (error) {
    reply = { id: event.data.id, ok: false, error: String(error), unreadable: false };
  }
  self.postMessage(reply);
};
