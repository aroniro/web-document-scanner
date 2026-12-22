import { openCamera } from "./camera";
import { canShare, download, toJpegs, toPdf } from "./export";
import type { Filter } from "./filters";
import type { Quad } from "./geometry";
import { icons } from "./icons";
import { editQuad } from "./quad-editor";
import { createQueue } from "./queue";
import "./style.css";

interface Page {
  file: File;
  quad: Quad | null;
  rotation: number;
  filter: Filter;
  version: number;
  state: "pending" | "done" | "failed";
  found: boolean;
  unreadable: boolean;
  error: string;
  blob: Blob | null;
  thumb: string;
  element: HTMLLIElement;
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const list = $<HTMLOListElement>("#pages");
const filterSelect = $<HTMLSelectElement>("#filter");
const queue = createQueue();
let pages: Page[] = [];
let accelerator = "";
let sharing: File[] | null = null;

function update(page: Page) {
  page.version++;
  page.state = "pending";
  render(page);
  summary();
  const version = page.version;
  const wanted = () => page.version === version && pages.includes(page);
  void queue.page({ file: page.file, quad: page.quad, rotation: page.rotation, filter: page.filter }, wanted).then((reply) => {
    if (!reply || !wanted()) return;
    if (reply.ok) {
      if (!page.quad) page.found = reply.found;
      page.quad = reply.quad;
      page.blob = reply.page;
      URL.revokeObjectURL(page.thumb);
      page.thumb = URL.createObjectURL(reply.thumb);
      page.state = "done";
      accelerator = reply.accelerator ?? accelerator;
    } else {
      page.state = "failed";
      page.error = reply.error;
      page.unreadable = reply.unreadable;
    }
    render(page);
    summary();
  });
}

function render(page: Page) {
  const index = pages.indexOf(page) + 1;
  const done = page.state === "done";
  page.element.className = page.state;
  page.element.innerHTML = `
    <div class="preview">${
      page.thumb ? `<img src="${page.thumb}" alt="${index}쪽" />` : page.state === "failed" ? "" : '<span class="spinner"></span>'
    }<b>${index}</b>
      <button class="chip remove" data-act="delete" title="삭제" aria-label="삭제">${icons.close}</button>
      <button class="chip prev" data-act="prev" title="앞으로" aria-label="앞으로" ${index === 1 ? "hidden" : ""}>${icons.prev}</button>
      <button class="chip next" data-act="next" title="뒤로" aria-label="뒤로" ${index === pages.length ? "hidden" : ""}>${icons.next}</button>
    </div>
    <p>${
      page.state === "failed" ? "⚠ 실패" : done && !page.found ? "⚠ 모서리 확인 필요" : done ? "완료" : "처리 중"
    }</p>
    <menu>
      <button data-act="edit" title="모서리 수정" ${done ? "" : "disabled"}>${icons.crop}모서리</button>
      <button data-act="rotate" title="회전" ${done ? "" : "disabled"}>${icons.rotate}회전</button>
    </menu>`;
  if (page.state === "failed") page.element.querySelector("p")!.title = page.error;
}

function layout() {
  pages.forEach((page) => {
    list.append(page.element);
    render(page);
  });
  summary();
}

function summary() {
  const pending = pages.filter((p) => p.state === "pending").length;
  const failed = pages.filter((p) => p.state === "failed").length;
  const ready = pages.length - failed;
  $("#bar").hidden = pages.length === 0;
  for (const id of ["#pdf", "#jpg", "#share", "#apply-all"])
    $<HTMLButtonElement>(id).disabled = pending > 0 || ready === 0;
  sharing = null;
  $("#share").textContent = "공유";
  $("#status").textContent = !pages.length
    ? "사진은 이 기기 안에서만 처리됩니다."
    : `${pending ? "스캔 중" : "스캔 완료"} ${pages.length - pending}/${pages.length}` +
      (failed ? ` · 실패 ${failed}` : "") +
      (accelerator ? ` · ${accelerator === "webgpu" ? "GPU" : "CPU"}` : "");
}

function addFiles(files: File[]) {
  const added = files.map<Page>((file) => ({
    file,
    quad: null,
    rotation: 0,
    filter: filterSelect.value as Filter,
    version: 0,
    state: "pending",
    found: true,
    unreadable: false,
    error: "",
    blob: null,
    thumb: "",
    element: document.createElement("li"),
  }));
  pages.push(...added);
  layout();
  added.forEach(update);
}

$<HTMLInputElement>("#files").addEventListener("change", (event) => {
  const input = event.target as HTMLInputElement;
  addFiles([...(input.files ?? [])]);
  input.value = "";
});

$("#camera").addEventListener("click", () => {
  openCamera(queue.detect).then(addFiles, (error: Error) => ($("#status").textContent = error.message));
});

list.addEventListener("click", async (event) => {
  const button = (event.target as HTMLElement).closest("button");
  const item = button?.closest("li");
  const index = pages.findIndex((p) => p.element === item);
  const page = pages[index];
  if (!button || !page) return;
  const act = button.dataset.act;
  if (act === "delete") {
    URL.revokeObjectURL(page.thumb);
    page.element.remove();
    pages.splice(index, 1);
    layout();
  } else if (act === "prev" || act === "next") {
    const to = index + (act === "prev" ? -1 : 1);
    [pages[index], pages[to]] = [pages[to], pages[index]];
    layout();
  } else if (act === "rotate") {
    page.rotation = (page.rotation + 1) % 4;
    update(page);
  } else if (act === "edit" && page.quad) {
    const quad = await editQuad(page.file, page.quad);
    if (!quad) return;
    page.quad = quad;
    page.found = true;
    update(page);
  }
});

$("#apply-all").addEventListener("click", () => {
  for (const page of pages) {
    if (page.unreadable) continue;
    page.filter = filterSelect.value as Filter;
    update(page);
  }
});

const blobs = () => pages.flatMap((p) => (p.state === "done" && p.blob ? [p.blob] : []));
const report = (error: unknown) => ($("#status").textContent = `내보내기 실패: ${error}`);

$("#pdf").addEventListener("click", () => void toPdf(blobs()).then(download, report));
$("#jpg").addEventListener("click", () => toJpegs(blobs()).forEach(download));
$("#share").addEventListener("click", async () => {
  try {
    const files = sharing ?? [await toPdf(blobs())];
    if (!canShare(files)) return download(files[0]);
    try {
      await navigator.share({ files });
    } catch (error) {
      // PDF를 만드는 동안 탭 권한이 만료되면 한 번 더 누르게 한다.
      if ((error as Error).name === "NotAllowedError") {
        sharing = files;
        $("#share").textContent = "한 번 더 눌러 공유";
      } else if ((error as Error).name !== "AbortError") throw error;
    }
  } catch (error) {
    report(error);
  }
});
