import { zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";

export async function toPdf(pages: Blob[]): Promise<File> {
  const pdf = await PDFDocument.create();
  for (const page of pages) {
    const image = await pdf.embedJpg(await page.arrayBuffer());
    const { width, height } = image.scale(72 / 200);
    pdf.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  }
  const bytes = await pdf.save();
  return new File([bytes as Uint8Array<ArrayBuffer>], `scan-${stamp()}.pdf`, { type: "application/pdf" });
}

export function toJpegs(pages: Blob[]): File[] {
  const name = stamp();
  return pages.map((p, i) => new File([p], `scan-${name}-${String(i + 1).padStart(2, "0")}.jpg`, { type: "image/jpeg" }));
}

/** 여러 장은 다운로드를 한 번만 하도록 묶는다. JPEG은 더 줄지 않으므로 압축하지 않는다. */
export async function toZip(files: File[]): Promise<File> {
  const entries = await Promise.all(files.map(async (f) => [f.name, new Uint8Array(await f.arrayBuffer())] as const));
  const bytes = zipSync(Object.fromEntries(entries), { level: 0 });
  return new File([bytes as Uint8Array<ArrayBuffer>], `scan-${stamp()}.zip`, { type: "application/zip" });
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
