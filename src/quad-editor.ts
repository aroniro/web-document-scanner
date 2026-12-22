import type { Quad } from "./geometry";

const MAX = 1400;
const ZOOM = 3;

/** 원본 위에서 네 모서리를 끌어 고친다. 취소하면 null. */
export async function editQuad(file: Blob, initial: Quad): Promise<Quad | null> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const dialog = document.createElement("dialog");
  dialog.className = "editor";
  dialog.innerHTML = `
    <div class="stage"><canvas class="photo"></canvas>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none"><polygon></polygon></svg>
      <canvas class="loupe" width="140" height="140" hidden></canvas></div>
    <menu><button data-act="cancel">취소</button><button data-act="full">전체 선택</button><button data-act="ok" class="primary">적용</button></menu>`;
  document.body.append(dialog);
  const stage = dialog.querySelector<HTMLElement>(".stage")!;
  const photo = dialog.querySelector<HTMLCanvasElement>(".photo")!;
  const loupe = dialog.querySelector<HTMLCanvasElement>(".loupe")!;
  const polygon = dialog.querySelector("polygon")!;
  photo.width = Math.round(bitmap.width * scale);
  photo.height = Math.round(bitmap.height * scale);
  photo.getContext("2d")!.drawImage(bitmap, 0, 0, photo.width, photo.height);
  bitmap.close();

  const quad = initial.map((p) => [...p]) as Quad;
  const handles = quad.map((_, i) => {
    const handle = document.createElement("div");
    handle.className = "handle";
    handle.dataset.corner = String(i);
    stage.append(handle);
    return handle;
  });
  const draw = () => {
    polygon.setAttribute("points", quad.map((p) => p.join(",")).join(" "));
    handles.forEach((h, i) => {
      h.style.left = `${quad[i][0] * 100}%`;
      h.style.top = `${quad[i][1] * 100}%`;
    });
  };
  const magnify = ([x, y]: [number, number]) => {
    const context = loupe.getContext("2d")!;
    const rect = photo.getBoundingClientRect();
    const size = (loupe.width / ZOOM) * (photo.width / rect.width);
    context.fillStyle = "#000";
    context.fillRect(0, 0, 140, 140);
    context.drawImage(photo, x * photo.width - size / 2, y * photo.height - size / 2, size, size, 0, 0, 140, 140);
    context.strokeStyle = "#2dd4bf";
    context.strokeRect(69.5, 55, 1, 30);
    context.strokeRect(55, 69.5, 30, 1);
    // 손가락이 가리지 않는 반대쪽에 띄운다.
    loupe.style.left = x < 0.5 ? "auto" : "8px";
    loupe.style.right = x < 0.5 ? "8px" : "auto";
  };
  handles.forEach((handle, i) => {
    handle.addEventListener("pointerdown", (e) => {
      handle.setPointerCapture(e.pointerId);
      loupe.hidden = false;
      magnify(quad[i]);
    });
    handle.addEventListener("pointermove", (e) => {
      if (!handle.hasPointerCapture(e.pointerId)) return;
      const rect = photo.getBoundingClientRect();
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      quad[i] = [clamp((e.clientX - rect.left) / rect.width), clamp((e.clientY - rect.top) / rect.height)];
      draw();
      magnify(quad[i]);
    });
    handle.addEventListener("lostpointercapture", () => (loupe.hidden = true));
  });
  draw();
  dialog.showModal();

  return new Promise((resolve) => {
    let result: Quad | null = null;
    dialog.addEventListener("click", (e) => {
      const act = (e.target as HTMLElement).dataset.act;
      if (act === "full") {
        [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((p, i) => (quad[i] = p as [number, number]));
        draw();
      } else if (act) {
        result = act === "ok" ? quad : null;
        dialog.close();
      }
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });
  });
}
