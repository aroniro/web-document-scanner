import { openCamera, type Shot } from "./camera";
import { baseName, canShare, download, shrink, toJpegs, toPdf, toZip } from "./export";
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
const FILTERS: Record<Filter, string> = { original: "원본", auto: "자동", gray: "회색조", bw: "흑백" };
const selectedFilter = () => $<HTMLInputElement>("#filter input:checked").value as Filter;
const queue = createQueue();
let pages: Page[] = [];
/** 선택 모드가 아니면 null. */
let selected: Set<Page> | null = null;
/** 내보내기와 일괄 작업의 대상. 선택 모드에서는 고른 것만. */
const chosen = () => (selected ? pages.filter((p) => selected!.has(p)) : pages);
let accelerator = "";
let preparing = false;
let sharing: File[] | null = null;
let undo: { pages: Page[]; timer: number } | null = null;

// 저장된 페이지를 다 읽기 전에 순서를 덮어쓰지 않도록 뒤에 줄 세운다.
let restored: Promise<unknown> = Promise.resolve();
const saveFailed = (error: unknown) => {
  console.warn(error);
  $("#status").textContent = "임시 저장에 실패했습니다. 새로고침하기 전에 내보내세요.";
};
const persist = (save: () => Promise<void>) => void restored.then(save).catch(saveFailed);
/** 카메라에서 찍어 저장했지만 아직 목록에 넣지 않은 사진. */
let shooting: string[] = [];
const persistOrder = () => persist(() => saveOrder([...pages.map((p) => p.id), ...shooting]));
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
  return queue.page({ file: page.file, quad: page.quad, rotation: page.rotation, filter: page.filter }, wanted).then((reply) => {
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
  const failed = page.state === "failed";
  const warning = failed ? "실패" : page.state === "done" && !page.found ? "모서리 확인" : "";
  page.element.className = selected?.has(page) ? `${page.state} selected` : page.state;
  // 내용이 같으면 다시 만들지 않는다. 길게 누르는 중에 누른 요소가 바뀌면 끌기가 끊긴다.
  const html = `
    <div class="preview">${
      page.thumb ? `<img src="${page.thumb}" alt="${index}쪽" />` : failed ? "" : '<span class="spinner"></span>'
    }<b>${index}</b>${warning ? `<em>${warning}</em>` : ""}</div>
    ${
      failed
        ? `<menu>${page.unreadable ? "" : '<button data-act="retry">다시 시도</button>'}<button data-act="delete">삭제</button></menu>`
        : ""
    }`;
  if (page.element.dataset.html !== html) page.element.innerHTML = page.element.dataset.html = html;
  if (failed) page.element.title = page.error;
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
  const picked = chosen();
  const ready = picked.filter((p) => p.state !== "failed").length;
  $("#bar").hidden = $("#select").hidden = pages.length === 0;
  for (const id of ["#pdf", "#jpg", "#share"])
    $<HTMLButtonElement>(id).disabled = pending > 0 || ready === 0;
  for (const id of ["#rotate-selected", "#delete-selected"]) $<HTMLButtonElement>(id).disabled = !picked.length;
  $("#select").textContent = selected ? "취소" : "선택";
  $("#all").hidden = !selected;
  $("#all").textContent = selected && picked.length === pages.length ? "선택 해제" : "전체 선택";
  $("#selection").hidden = !selected;
  $("#filter").hidden = !!selected;
  sharing = null;
  $("#share").textContent = "공유";
  $("#status").textContent = selected
    ? `${picked.length}쪽 선택 · 저장과 공유는 고른 쪽만`
    : !pages.length
    ? preparing
      ? "스캔 준비 중… 처음 한 번은 조금 걸립니다."
      : "사진은 이 기기 안에서만 처리됩니다."
    : `${pending ? (preparing ? "스캔 준비 중…" : "스캔 중") : "스캔 완료"} ${pages.length - pending}/${pages.length}` +
      (failed ? ` · 실패 ${failed}` : "") +
      (accelerator ? ` · ${accelerator === "webgpu" ? "GPU" : "CPU"}` : "");
}

const createPage = (id: string, file: File): Page => ({
  id,
  file,
  quad: null,
  rotation: 0,
  filter: selectedFilter(),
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

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** 원본과 순서가 이미 저장된 사진을 목록에 넣고 처리한다. */
function addPages(entries: Shot[]) {
  const added = entries.map(({ id, file }) => createPage(id, file));
  pages.push(...added);
  layout();
  persistOrder();
  added.forEach(update);
  // 새로 넣은 첫 페이지가 보이게 한다.
  added[0]?.element.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function addFiles(files: File[]) {
  const entries = files.map((file) => ({ id: newId(), file }));
  for (const { id, file } of entries) persist(() => saveFile(id, file));
  addPages(entries);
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
  const filter = added.at(-1)?.filter;
  if (filter) $<HTMLInputElement>(`#filter input[value="${filter}"]`).checked = true;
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
  selected = null;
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

/** 선택 모드를 켜거나 끄고 화면을 맞춘다. */
function setSelection(next: Set<Page> | null) {
  selected = next;
  layout();
}
$("#select").addEventListener("click", () => setSelection(selected ? null : new Set()));
$("#all").addEventListener("click", () => setSelection(new Set(selected!.size === pages.length ? [] : pages)));
$("#delete-selected").addEventListener("click", () => remove(chosen()));
$("#rotate-selected").addEventListener("click", () => {
  for (const page of chosen()) {
    if (page.state === "failed") continue;
    page.rotation = (page.rotation + 1) % 4;
    void update(page);
  }
});

// 사진을 길게 누르면 그 쪽을 고른 채 선택 모드가 된다.
let press = { timer: 0, x: 0, y: 0, fired: false };
const release = () => clearTimeout(press.timer);
/** 길게 누른 채 움직이면 순서를 바꾼다. */
let drag: { page: Page; moved: boolean } | null = null;

function dragTo(event: PointerEvent) {
  if (!drag) return;
  if (!drag.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 10) return;
  drag.moved = true;
  // 화면 위아래 끝에 가면 따라 내려간다.
  if (event.clientY < 80) scrollBy(0, -12);
  else if (event.clientY > innerHeight - 200) scrollBy(0, 12);
  const item = document.elementFromPoint(event.clientX, event.clientY)?.closest("li");
  const other = pages.find((p) => p.element === item);
  if (!other || other === drag.page) return;
  const from = pages.indexOf(drag.page);
  const to = pages.indexOf(other);
  pages.splice(from, 1);
  pages.splice(to, 0, drag.page);
  list.insertBefore(drag.page.element, to > from ? other.element.nextSibling : other.element);
}

function drop() {
  if (!drag) return;
  const { page, moved } = drag;
  drag = null;
  page.element.classList.remove("dragging");
  if (!moved) return;
  setSelection(null);
  persistOrder();
}

addEventListener("pointermove", dragTo);
addEventListener("pointerup", drop);
addEventListener("pointercancel", drop);
list.addEventListener("touchmove", (e) => drag && e.preventDefault(), { passive: false });
$<HTMLInputElement>("#files").addEventListener("change", (event) => {
  const input = event.target as HTMLInputElement;
  addFiles([...(input.files ?? [])]);
  input.value = "";
});

$("#camera").addEventListener("click", () => {
  openCamera(queue.detect, {
    add(file) {
      const id = newId();
      shooting.push(id);
      persist(() => saveFile(id, file));
      persistOrder();
      return id;
    },
    remove(id) {
      shooting = shooting.filter((s) => s !== id);
      persistOrder();
    },
  }).then(
    (shots) => {
      shooting = [];
      addPages(shots);
    },
    (error: Error) => ($("#status").textContent = error.message),
  );
});

async function fixCorners(page: Page) {
  if (!page.quad) return;
  const quad = await editQuad(page.file, page.quad);
  if (quad) {
    page.quad = quad;
    page.found = true;
    await update(page);
  }
  openViewer(page);
}

function move(page: Page, step: number) {
  const index = pages.indexOf(page);
  [pages[index], pages[index + step]] = [pages[index + step], pages[index]];
  layout();
  persistOrder();
  openViewer(page);
}

/** 페이지를 크게 보며 고친다. 고친 뒤에는 같은 페이지로 돌아온다. */
function openViewer(page: Page) {
  const ready = pages.filter((p) => p.state === "done" && p.blob);
  const at = ready.indexOf(page);
  if (at < 0 || document.querySelector("dialog")) return;
  const first = (i: number) => pages.indexOf(ready[i]) === 0;
  const last = (i: number) => pages.indexOf(ready[i]) === pages.length - 1;
  view(
    ready.map((p) => p.blob!),
    at,
    [
      {
        label: `${icons.rotate}회전`,
        run: (i) => {
          ready[i].rotation = (ready[i].rotation + 1) % 4;
          void update(ready[i]).then(() => openViewer(ready[i]));
        },
      },
      {
        // 이 쪽의 필터만 바꾼다. 아래 필터 막대를 누르면 다시 전체에 적용된다.
        label: (i) => `${icons.filter}${FILTERS[ready[i].filter]}`,
        run: (i) => {
          const order = Object.keys(FILTERS) as Filter[];
          ready[i].filter = order[(order.indexOf(ready[i].filter) + 1) % order.length];
          void update(ready[i]).then(() => openViewer(ready[i]));
        },
      },
      { label: `${icons.crop}모서리`, run: (i) => void fixCorners(ready[i]) },
      { label: `${icons.prev}앞 순서`, run: (i) => move(ready[i], -1), disabled: first },
      { label: `${icons.next}뒤 순서`, run: (i) => move(ready[i], 1), disabled: last },
      { label: `${icons.close}삭제`, run: (i) => remove([ready[i]]) },
    ],
  );
}

list.addEventListener("pointerdown", (event) => {
  release();
  press = { timer: 0, x: event.clientX, y: event.clientY, fired: false };
  const item = (event.target as HTMLElement).closest("li");
  const page = pages.find((p) => p.element === item);
  if (!page || selected) return;
  press.timer = window.setTimeout(() => {
    press.fired = true;
    navigator.vibrate?.(30);
    setSelection(new Set([page]));
    drag = { page, moved: false };
    page.element.classList.add("dragging");
  }, 500);
});
list.addEventListener("pointermove", (e) => Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10 && release());
for (const type of ["pointerup", "pointercancel"]) list.addEventListener(type, release);
list.addEventListener("contextmenu", (e) => e.preventDefault());

list.addEventListener("click", (event) => {
  if (press.fired) return void (press.fired = false);
  const target = event.target as HTMLElement;
  const item = target.closest("li");
  const page = pages.find((p) => p.element === item);
  if (!page) return;
  if (selected) {
    if (!selected.delete(page)) selected.add(page);
    render(page);
    return summary();
  }
  const act = target.closest("button")?.dataset.act;
  if (act === "delete") remove([page]);
  else if (act === "retry") void update(page);
  else openViewer(page);
});

$("#filter").addEventListener("change", () => {
  for (const page of pages) {
    if (page.unreadable) continue;
    page.filter = selectedFilter();
    void update(page);
  }
});

const small = $<HTMLInputElement>("#small");
const fileName = $<HTMLInputElement>("#name");
small.checked = localStorage.getItem("small") === "1";
small.addEventListener("change", () => {
  localStorage.setItem("small", small.checked ? "1" : "0");
  summary();
});
fileName.addEventListener("input", () => summary());

/** 내보낼 이미지. 작은 용량이면 한 장씩 줄인다. */
async function blobs() {
  const ready = chosen().flatMap((p) => (p.state === "done" && p.blob ? [p.blob] : []));
  if (!small.checked) return ready;
  const reduced: Blob[] = [];
  for (const blob of ready) reduced.push(await shrink(blob));
  return reduced;
}
const report = (error: unknown) => ($("#status").textContent = `내보내기 실패: ${error}`);

/** 파일을 만드는 동안 누른 버튼에 표시하고 다시 눌리지 않게 한다. */
async function busy(button: HTMLButtonElement, work: () => Promise<void>) {
  const label = button.textContent;
  button.textContent = "만드는 중…";
  button.disabled = true;
  try {
    await work();
  } catch (error) {
    report(error);
  }
  // 그사이 "한 번 더 눌러 공유"처럼 바뀐 글자는 그대로 둔다.
  if (button.textContent === "만드는 중…") button.textContent = label;
  button.disabled = false;
}

$("#pdf").addEventListener("click", (e) =>
  busy(e.currentTarget as HTMLButtonElement, async () => download(await toPdf(await blobs(), baseName(fileName.value)))),
);
$("#jpg").addEventListener("click", async () => {
  try {
    const name = baseName(fileName.value);
    const files = toJpegs(await blobs(), name);
    // 폰에서는 공유 창으로 한 번에 사진첩에 저장할 수 있다.
    if (matchMedia("(pointer: coarse)").matches && canShare(files)) {
      try {
        return await navigator.share({ files });
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    download(files.length === 1 ? files[0] : await toZip(files, name));
  } catch (error) {
    report(error);
  }
});
$("#share").addEventListener("click", async () => {
  try {
    const files = sharing ?? [await toPdf(await blobs(), baseName(fileName.value))];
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
// 처음 방문에서는 서비스 워커가 붙은 뒤에 받아야 wasm과 모델이 저장된다.
async function controlled() {
  const sw = navigator.serviceWorker;
  if (!import.meta.env.PROD || !sw) return;
  const attached = new Promise((resolve) => {
    sw.addEventListener("controllerchange", resolve, { once: true });
    setTimeout(resolve, 5000);
  });
  try {
    await sw.register("./sw.js");
    if (!sw.controller) await attached;
  } catch (error) {
    console.warn(error);
  }
}

// 첫 사진을 넣기 전에 wasm과 모델을 받아 둔다. 실패하면 스캔할 때 다시 시도한다.
// 데이터 절약 모드에서는 쓸 때 받는다.
const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
preparing = !saveData;
summary();
void controlled()
  .then(() => (saveData ? null : queue.prepare()))
  .then(() => {
    preparing = false;
    summary();
  });
