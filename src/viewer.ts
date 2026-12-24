import { icons } from "./icons";

const MAX = 6;
const TAP = 3;

/** 스캔 결과를 크게 본다. 두 손가락이나 휠로 확대하고, 끌어서 옮기고, 두 번 눌러 확대를 오간다. */
export function view(pages: Blob[], start: number, actions: { label: string | ((index: number) => string); run: (index: number) => void; disabled?: (index: number) => boolean }[] = []) {
  const dialog = document.createElement("dialog");
  dialog.className = "editor viewer";
  dialog.innerHTML = `
    <p class="hint"></p>
    <div class="frame"><img alt="" draggable="false" /></div>
    <menu class="actions-row">${actions.map((a, i) => `<button data-action="${i}"></button>`).join("")}</menu>
    <menu><button data-act="prev" aria-label="이전 쪽">${icons.prev}</button><button data-act="close">닫기</button>
      <button data-act="next" aria-label="다음 쪽">${icons.next}</button></menu>`;
  document.body.append(dialog);
  const frame = dialog.querySelector<HTMLElement>(".frame")!;
  const image = dialog.querySelector("img")!;
  let index = start;
  let scale = 1;
  let x = 0;
  let y = 0;

  // 화면 가운데를 기준으로 확대하며, 그림이 화면 밖으로 사라지지 않게 잡는다.
  const apply = () => {
    scale = Math.min(MAX, Math.max(1, scale));
    const fit = Math.min(frame.clientWidth / image.naturalWidth, frame.clientHeight / image.naturalHeight) || 0;
    const limit = (size: number, room: number) => Math.max(0, (size * fit * scale - room) / 2);
    const lx = limit(image.naturalWidth, frame.clientWidth);
    const ly = limit(image.naturalHeight, frame.clientHeight);
    x = Math.min(lx, Math.max(-lx, x));
    y = Math.min(ly, Math.max(-ly, y));
    image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  };
  /** (cx, cy) 아래의 점을 그대로 두고 배율을 바꾼다. */
  const zoom = (next: number, cx: number, cy: number) => {
    const rect = frame.getBoundingClientRect();
    const px = cx - rect.left - rect.width / 2;
    const py = cy - rect.top - rect.height / 2;
    const ratio = Math.min(MAX, Math.max(1, next)) / scale;
    x = px - (px - x) * ratio;
    y = py - (py - y) * ratio;
    scale *= ratio;
    apply();
  };
  const show = (to: number) => {
    index = to;
    scale = 1;
    x = y = 0;
    URL.revokeObjectURL(image.src);
    image.src = URL.createObjectURL(pages[index]);
    dialog.querySelector(".hint")!.textContent = `${index + 1} / ${pages.length}`;
    dialog.querySelector<HTMLButtonElement>('[data-act="prev"]')!.disabled = index === 0;
    dialog.querySelector<HTMLButtonElement>('[data-act="next"]')!.disabled = index === pages.length - 1;
    dialog
      .querySelectorAll<HTMLButtonElement>("[data-action]")
      .forEach((b, i) => {
        const { label, disabled } = actions[i];
        b.innerHTML = typeof label === "function" ? label(index) : label;
        b.disabled = disabled?.(index) ?? false;
      });
  };
  image.addEventListener("load", apply);

  const fingers = new Map<number, PointerEvent>();
  let travelled = 0;
  let lastTap = 0;
  let start1 = { x: 0, y: 0 };
  let pinched = false;
  const step = (by: number) => {
    if (pages[index + by]) show(index + by);
  };
  const gesture = () => {
    const [a, b = a] = [...fingers.values()];
    return {
      cx: (a.clientX + b.clientX) / 2,
      cy: (a.clientY + b.clientY) / 2,
      span: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  };
  frame.addEventListener("pointerdown", (e) => {
    if (!fingers.size) {
      travelled = 0;
      pinched = false;
      start1 = { x: e.clientX, y: e.clientY };
    } else pinched = true;
    fingers.set(e.pointerId, e);
  });
  frame.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    const before = gesture();
    fingers.set(e.pointerId, e);
    const after = gesture();
    travelled += Math.hypot(after.cx - before.cx, after.cy - before.cy) + Math.abs(after.span - before.span);
    x += after.cx - before.cx;
    y += after.cy - before.cy;
    if (before.span && after.span) zoom((scale * after.span) / before.span, after.cx, after.cy);
    else apply();
  });
  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId) || fingers.size || e.type === "pointercancel") return;
    // 확대하지 않은 상태에서 옆으로 밀면 쪽을 넘긴다.
    const dx = e.clientX - start1.x;
    if (scale === 1 && !pinched && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - start1.y) * 1.5)
      return step(dx < 0 ? 1 : -1);
    if (travelled > TAP * 3 || e.type !== "pointerup") return;
    if (e.timeStamp - lastTap < 300) {
      zoom(scale > 1 ? 1 : 3, e.clientX, e.clientY);
      lastTap = 0;
    } else lastTap = e.timeStamp;
  };
  for (const type of ["pointerup", "pointercancel", "pointerleave"] as const) frame.addEventListener(type, lift);
  frame.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom(scale * Math.exp(-e.deltaY / 300), e.clientX, e.clientY);
  });

  dialog.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest("button");
    const act = button?.dataset.act;
    if (button?.dataset.action) {
      dialog.close();
      dialog.remove();
      actions[Number(button.dataset.action)].run(index);
    } else if (act === "close") dialog.close();
    else if (act) show(index + (act === "prev" ? -1 : 1));
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });
  addEventListener("resize", apply);
  dialog.addEventListener("close", () => {
    removeEventListener("resize", apply);
    URL.revokeObjectURL(image.src);
    dialog.remove();
  });
  dialog.showModal();
  show(start);
}
