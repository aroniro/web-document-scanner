import { openCamera } from "./camera";
import { canShare, download, toJpegs, toPdf, toZip } from "./export";
import type { Filter } from "./filters";
import type { Quad } from "./geometry";
import { icons } from "./icons";
import { editQuad } from "./quad-editor";
import { createQueue } from "./queue";
import { load, saveFile, saveOrder, savePage } from "./store";
import "./style.css";
import { view } from "./viewer";

interface Page {
  id: string;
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
  thumbBlob: Blob | null;
  element: HTMLLIElement;
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const list = $<HTMLOListElement>("#pages");
const filterSelect = $<HTMLSelectElement>("#filter");
const queue = createQueue();
let pages: Page[] = [];
let accelerator = "";
let sharing: File[] | null = null;
let undo: { pages: Page[]; timer: number } | null = null;

// 저장된 페이지를 다 읽기 전에 순서를 덮어쓰지 않도록 뒤에 줄 세운다.
let restored: Promise<unknown> = Promise.resolve();
const saveFailed = (error: unknown) => {
  console.warn(error);
  $("#status").textContent = "임시 저장에 실패했습니다. 새로고침하기 전에 내보내세요.";
};
const persist = (save: () => Promise<void>) => void restored.then(save).catch(saveFailed);
const persistOrder = () => persist(() => saveOrder(pages.map((p) => p.id)));
const persistPage = ({ id, quad, rotation, filter, found, state, blob, thumbBlob }: Page) => {
  const ready = state === "done";
  persist(() => savePage(id, { quad, rotation, filter, found, blob: ready ? blob : null, thumb: ready ? thumbBlob : null }));
};

function update(page: Page) {
  page.version++;
  page.state = "pending";
  render(page);
  summary();
  persistPage(page);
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
      page.thumbBlob = reply.thumb;
      page.state = "done";
      persistPage(page);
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
    <menu>${
      page.state === "failed" && !page.unreadable
        ? `<button class="retry" data-act="retry">${icons.rotate}다시 시도</button>`
        : `<button data-act="edit" title="모서리 수정" ${done ? "" : "disabled"}>${icons.crop}모서리</button>
      <button data-act="rotate" title="회전" ${done ? "" : "disabled"}>${icons.rotate}회전</button>`
    }</menu>`;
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

const createPage = (id: string, file: File): Page => ({
  id,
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
  thumbBlob: null,
  element: document.createElement("li"),
});

function addFiles(files: File[]) {
  const added = files.map((file) => createPage(`${Date.now()}-${Math.random().toString(36).slice(2)}`, file));
  pages.push(...added);
  layout();
  for (const page of added) persist(() => saveFile(page.id, page.file));
  persistOrder();
  added.forEach(update);
}

async function restore() {
  const found = await load();
  const added = found.map(({ id, file, saved }) => {
    const page = createPage(id, file);
    if (!saved) return page;
    const { thumb, ...values } = saved;
    Object.assign(page, values);
    if (saved.blob && thumb) {
      page.state = "done";
      page.thumbBlob = thumb;
      page.thumb = URL.createObjectURL(thumb);
    }
    return page;
  });
  pages = [...added, ...pages];
  layout();
  return added.filter((p) => p.state !== "done");
}

const loading = restore();
restored = loading.catch(saveFailed);
void loading.then((unfinished) => unfinished.forEach(update), () => {});

/** 지운 페이지는 잠깐 동안 되살릴 수 있다. */
function remove(removed: Page[]) {
  const before = [...pages];
  forget();
  pages = pages.filter((p) => !removed.includes(p));
  removed.forEach((p) => p.element.remove());
  undo = { pages: before, timer: window.setTimeout(forget, 6000) };
  $("#undo").hidden = false;
  $("#undo span").textContent = `${removed.length}쪽을 삭제했습니다`;
  layout();
  persistOrder();
}

function forget() {
  if (!undo) return;
  clearTimeout(undo.timer);
  for (const page of undo.pages) if (!pages.includes(page)) URL.revokeObjectURL(page.thumb);
  undo = null;
  $("#undo").hidden = true;
}

$("#undo button").addEventListener("click", () => {
  if (!undo) return;
  // 그사이 추가한 페이지는 뒤에 남긴다.
  const before = undo.pages;
  pages = [...before, ...pages.filter((p) => !before.includes(p))];
  clearTimeout(undo.timer);
  undo = null;
  $("#undo").hidden = true;
  layout();
  persistOrder();
  // 지워진 동안 끝나지 않은 처리는 버려졌으므로 다시 돌린다.
  pages.filter((p) => p.state === "pending").forEach(update);
});

$("#clear").addEventListener("click", () => remove(pages));

$<HTMLInputElement>("#files").addEventListener("change", (event) => {
  const input = event.target as HTMLInputElement;
  addFiles([...(input.files ?? [])]);
  input.value = "";
});

$("#camera").addEventListener("click", () => {
  openCamera(queue.detect).then(addFiles, (error: Error) => ($("#status").textContent = error.message));
});

async function fixCorners(page: Page) {
  if (!page.quad) return;
  const quad = await editQuad(page.file, page.quad);
  if (!quad) return;
  page.quad = quad;
  page.found = true;
  update(page);
}

list.addEventListener("click", async (event) => {
  // 사진을 누르면 크게 본다.
  const picture = (event.target as HTMLElement).closest(".preview img");
  if (picture) {
    const ready = pages.filter((p) => p.state === "done" && p.blob);
    const at = ready.findIndex((p) => p.element.contains(picture));
    if (at >= 0)
      view(
        ready.map((p) => p.blob!),
        at,
        [
          { label: "모서리 수정", run: (i) => void fixCorners(ready[i]) },
          { label: "삭제", run: (i) => remove([ready[i]]) },
        ],
      );
    return;
  }
  const button = (event.target as HTMLElement).closest("button");
  const item = button?.closest("li");
  const index = pages.findIndex((p) => p.element === item);
  const page = pages[index];
  if (!button || !page) return;
  const act = button.dataset.act;
  if (act === "delete") {
    remove([page]);
  } else if (act === "prev" || act === "next") {
    const to = index + (act === "prev" ? -1 : 1);
    [pages[index], pages[to]] = [pages[to], pages[index]];
    layout();
    persistOrder();
  } else if (act === "retry") {
    update(page);
  } else if (act === "rotate") {
    page.rotation = (page.rotation + 1) % 4;
    update(page);
  } else if (act === "edit") {
    await fixCorners(page);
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
$("#jpg").addEventListener("click", async () => {
  try {
    const files = toJpegs(blobs());
    // 폰에서는 공유 창으로 한 번에 사진첩에 저장할 수 있다.
    if (matchMedia("(pointer: coarse)").matches && canShare(files)) {
      try {
        return await navigator.share({ files });
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    download(files.length === 1 ? files[0] : await toZip(files));
  } catch (error) {
    report(error);
  }
});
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

// 한 번 연 뒤에는 인터넷 없이도 열리게 한다.
if (import.meta.env.PROD) void navigator.serviceWorker?.register("./sw.js").catch(console.warn);
