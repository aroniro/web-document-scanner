import { createAutoCapture } from "./auto-capture";
import type { Quad } from "./geometry";
import type { DetectReply } from "./protocol";
import { view } from "./viewer";

const LOOK = 32;

function explain(error: unknown): Error {
  const name = (error as Error).name;
  if (name === "NotAllowedError")
    return new Error("카메라 권한이 필요합니다. 브라우저 설정에서 허용하거나 사진 선택을 쓰세요.");
  if (name === "NotFoundError") return new Error("카메라를 찾지 못했습니다. 사진 선택을 쓰세요.");
  return new Error("카메라를 열 수 없습니다. 사진 선택을 쓰세요.");
}

export interface Shot {
  id: string;
  file: File;
}

/** 찍는 즉시 저장해 두는 곳. 탭이 종료돼도 사진이 남는다. */
export interface Keeper {
  add(file: File): string;
  remove(id: string): void;
}

/** 카메라 화면을 열고, 닫으면 찍은 순서대로 사진을 돌려준다. */
export async function openCamera(detect: (frame: ImageBitmap) => Promise<DetectReply>, keeper: Keeper): Promise<Shot[]> {
  const dialog = document.createElement("dialog");
  dialog.className = "editor camera";
  dialog.innerHTML = `
    <p class="hint">카메라 여는 중</p>
    <div class="stage"><video playsinline muted></video>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none"><polygon></polygon></svg>
      <button class="last" aria-label="찍은 사진 보기" hidden><img alt="" /></button></div>
    <menu><div class="modes"><label class="toggle"><input type="checkbox" class="auto" checked /><span>자동</span></label>
      <label class="toggle torch" hidden><input type="checkbox" /><span>손전등</span></label></div>
      <button class="shutter" aria-label="촬영" disabled></button><button class="done">닫기</button></menu>`;
  document.body.append(dialog);
  const find = <T extends Element>(selector: string) => dialog.querySelector<T>(selector)!;
  const video = find<HTMLVideoElement>("video");
  const polygon = find<SVGPolygonElement>("polygon");
  const hint = find<HTMLElement>(".hint");
  const shutter = find<HTMLButtonElement>(".shutter");
  const done = find<HTMLButtonElement>(".done");
  const auto = find<HTMLInputElement>(".auto");
  const debug = new URLSearchParams(location.search).has("debug");

  let open = true;
  const closed = new Promise<void>((resolve) => dialog.addEventListener("close", () => resolve()));
  const close = () => dialog.open && dialog.close();
  dialog.addEventListener("close", () => {
    open = false;
    document.querySelector<HTMLDialogElement>(".viewer")?.close();
  });
  done.addEventListener("click", close);
  const onHidden = () => document.hidden && close();
  document.addEventListener("visibilitychange", onHidden);
  dialog.showModal();

  let stream: MediaStream | null = null;
  // 촬영하는 동안 화면이 꺼지지 않게 한다. 지원하지 않거나 거절되면 그냥 둔다.
  const awake = navigator.wakeLock?.request("screen").catch(() => null);
  const release = () => {
    stream?.getTracks().forEach((track) => track.stop());
    void awake?.then((lock) => lock?.release());
    document.removeEventListener("visibilitychange", onHidden);
    dialog.remove();
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
    });
    if (!open) {
      release();
      return [];
    }
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    close();
    release();
    throw explain(error);
  }

  // 손전등은 지원하는 기기(주로 안드로이드)에서만 보인다. 카메라를 끄면 함께 꺼진다.
  const track = stream.getVideoTracks()[0];
  if ((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) {
    const torch = find<HTMLLabelElement>(".torch");
    const input = find<HTMLInputElement>(".torch input");
    torch.hidden = false;
    input.addEventListener("change", () => {
      track
        .applyConstraints({ advanced: [{ torch: input.checked } as MediaTrackConstraintSet] })
        .catch((error) => {
          console.warn(error);
          torch.hidden = true;
        });
    });
  }

  const shots: Promise<Shot | null>[] = [];
  const machine = createAutoCapture();
  const small = document.createElement("canvas");
  small.width = small.height = LOOK;
  const smallContext = small.getContext("2d", { willReadFrequently: true })!;
  let latest: Quad | null = null;

  const look = () => {
    smallContext.drawImage(video, 0, 0, LOOK, LOOK);
    const rgba = smallContext.getImageData(0, 0, LOOK, LOOK).data;
    return Uint8Array.from({ length: LOOK * LOOK }, (_, i) => (rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 3);
  };

  const last = find<HTMLButtonElement>(".last");
  const thumbnail = find<HTMLImageElement>(".last img");
  let viewing = false;

  /** 셔터 옆 개수와 마지막 사진을 지금 목록에 맞춘다. */
  function refresh() {
    done.textContent = shots.length ? `완료 (${shots.length})` : "닫기";
    last.hidden = !shots.length;
    void shots.at(-1)?.then((shot) => {
      if (!shot) return;
      URL.revokeObjectURL(thumbnail.src);
      thumbnail.src = URL.createObjectURL(shot.file);
    });
  }

  const taken = async () => (await Promise.all(shots)).filter((s) => s !== null);

  last.addEventListener("click", async () => {
    viewing = true;
    const kept = await taken();
    view(kept.map((s) => s.file), kept.length - 1, [
      {
        label: "이 사진 삭제",
        run: (i) => {
          keeper.remove(kept[i].id);
          shots.splice(i, 1);
          refresh();
        },
      },
    ]);
    document.querySelector(".viewer")!.addEventListener("close", () => (viewing = false));
  });

  function capture() {
    machine.captured(latest, look());
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    const name = `camera-${shots.length + 1}.jpg`;
    shots.push(
      new Promise((resolve) =>
        canvas.toBlob(
          (blob) => {
            canvas.width = canvas.height = 1;
            if (!blob) return resolve(null);
            const file = new File([blob], name, { type: "image/jpeg" });
            resolve({ id: keeper.add(file), file });
          },
          "image/jpeg",
          0.95,
        ),
      ),
    );
    refresh();
    navigator.vibrate?.(30);
    find(".stage").animate([{ opacity: 0.2 }, { opacity: 1 }], 250);
  }

  let ended = false;
  let failures = 0;
  // 전화나 다른 앱이 카메라를 가져가면 알린다. 찍은 사진은 "완료"로 가져갈 수 있다.
  stream.getVideoTracks()[0]?.addEventListener("ended", () => {
    ended = true;
    shutter.disabled = true;
    polygon.setAttribute("points", "");
    hint.textContent = "카메라가 끊겼습니다. 닫고 다시 열어 주세요.";
  });

  shutter.addEventListener("click", capture);
  shutter.disabled = false;
  hint.textContent = "검출 준비 중";

  void (async () => {
    while (open && !ended) {
      // 앞 응답이 온 뒤에만 다음 프레임을 보내므로 느린 기기에서도 밀리지 않는다.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      // 찍은 사진을 보는 동안에는 자동으로 찍지 않는다.
      if (!open || viewing || !video.videoWidth) continue;
      const started = performance.now();
      // 모델 입력 크기로 줄여 넘겨 4K 프레임을 옮기는 비용을 줄인다.
      const reply = await detect(await createImageBitmap(video, { resizeWidth: 256, resizeHeight: 256 }));
      if (!open || ended) break;
      if (viewing) continue;
      if (!reply.ok) {
        console.warn(reply.error);
        // 한두 번의 실패는 다시 해 본다. 세 번 이어지면 그만둔다.
        if (++failures < 3) continue;
        hint.textContent = "테두리를 찾을 수 없습니다. 셔터 버튼은 쓸 수 있습니다.";
        break;
      }
      failures = 0;
      latest = reply.quad;
      polygon.setAttribute("points", latest ? latest.map((p) => p.join(",")).join(" ") : "");
      hint.textContent =
        (latest ? (auto.checked ? "그대로 유지하세요" : "문서를 찾았습니다") : "문서를 비춰 주세요") +
        (debug
          ? ` · ${Math.round(performance.now() - started)}ms · ${video.videoWidth}x${video.videoHeight} · ${reply.accelerator}`
          : "");
      if (machine.update(latest, look(), performance.now()) && auto.checked) capture();
    }
  })().catch((error) => {
    console.warn(error);
    hint.textContent = "테두리 검출이 멈췄습니다. 셔터 버튼은 쓸 수 있습니다.";
  });

  await closed;
  const kept = await taken();
  URL.revokeObjectURL(thumbnail.src);
  release();
  return kept;
}
