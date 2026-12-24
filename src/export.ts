import { zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";

const A4: [number, number] = [595.28, 841.89];

/** 메일·메신저로 보내기 좋게 긴 변을 줄이고 더 압축한다. 더 커지면 원래 것을 쓴다. */
export async function shrink(page: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(page);
  const scale = Math.min(1, 1654 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const small = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.65 });
  return small.size < page.size ? small : page;
}

/** 파일 이름으로 쓸 수 없는 글자를 바꾼다. 비어 있으면 날짜를 쓴다. */
export const baseName = (input: string) =>
  input.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^[.\s]+|[.\s]+$/g, "") || `scan-${stamp()}`;

export async function toPdf(pages: Blob[], name = baseName("")): Promise<File> {
  const pdf = await PDFDocument.create();
  for (const page of pages) {
    const image = await pdf.embedJpg(await page.arrayBuffer());
    // A4에 비율을 지켜 가운데 놓는다. 가로가 긴 사진은 가로 용지를 쓴다.
    const [w, h] = image.width > image.height ? [A4[1], A4[0]] : A4;
    const { width, height } = image.scaleToFit(w, h);
    pdf.addPage([w, h]).drawImage(image, { x: (w - width) / 2, y: (h - height) / 2, width, height });
  }
  const bytes = await pdf.save();
  return new File([bytes as Uint8Array<ArrayBuffer>], `${name}.pdf`, { type: "application/pdf" });
}

export function toJpegs(pages: Blob[], name = baseName("")): File[] {
  return pages.map((p, i) => new File([p], `${name}-${String(i + 1).padStart(2, "0")}.jpg`, { type: "image/jpeg" }));
}

/** 여러 장은 다운로드를 한 번만 하도록 묶는다. JPEG은 더 줄지 않으므로 압축하지 않는다. */
export async function toZip(files: File[], name = baseName("")): Promise<File> {
  const entries = await Promise.all(files.map(async (f) => [f.name, new Uint8Array(await f.arrayBuffer())] as const));
  const bytes = zipSync(Object.fromEntries(entries), { level: 0 });
  return new File([bytes as Uint8Array<ArrayBuffer>], `${name}.zip`, { type: "application/zip" });
}

export function download(file: File) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export const canShare = (files: File[]) => !!navigator.canShare?.({ files });

function stamp() {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
}
