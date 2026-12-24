import { loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from "@litertjs/core";
import type { Quad } from "./geometry";
import { maskToQuad } from "./mask";

const SIZE = 256;
// 학습 코드의 albumentations A.Normalize() 기본값(ImageNet).
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

export interface Detector {
  accelerator: string;
  detect(image: ImageBitmap): Promise<Quad | null>;
}

// LiteRT.js는 Worker에서 importScripts를 쓰는데 모듈 Worker에는 없으므로 대신 읽어 실행한다.
function patchImportScripts() {
  (self as unknown as { importScripts: (...urls: (string | URL)[]) => void }).importScripts = (...urls) => {
    for (const url of urls) {
      const request = new XMLHttpRequest();
      request.open("GET", url, false);
      request.send();
      if (request.status !== 200) throw new Error(`스크립트를 읽지 못함: ${url}`);
      (0, eval)(request.responseText);
    }
  };
}

export async function createDetector(baseUrl: string, preferred: "webgpu" | "wasm"): Promise<Detector> {
  patchImportScripts();
  const wasmUrl = new URL("litert/", baseUrl).href;
  // 위처럼 읽어 실행한 스크립트는 자기 위치를 모르므로 .wasm 경로를 알려준다.
  Object.assign(self, { Module: { locateFile: (name: string) => new URL(name, wasmUrl).href } });
  // 일부 연산(GATHER_ND)이 CPU로 넘어가므로 GPU 처리에는 JSPI 빌드가 필요하다.
  const jspi = preferred === "webgpu" && "Suspending" in WebAssembly;
  await loadLiteRt(wasmUrl, { jspi });
  const modelUrl = new URL("models/fairscan-segmentation-model.tflite", baseUrl).href;
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;

  async function run(model: CompiledModel, input: Float32Array) {
    const tensor = new Tensor(input, [1, SIZE, SIZE, 3]);
    try {
      const outputs = await model.run(tensor);
      const values = (await outputs[0].data()) as Float32Array;
      const copy = Float32Array.from(values);
      outputs.forEach((o) => o.delete());
      return copy;
    } finally {
      tensor.delete();
    }
  }

  let accelerator: "webgpu" | "wasm" = jspi ? preferred : "wasm";
  let model: CompiledModel;
  try {
    model = await loadAndCompile(modelUrl, { accelerator });
    await run(model, new Float32Array(SIZE * SIZE * 3));
  } catch (error) {
    if (accelerator === "wasm") throw error;
    console.warn("WebGPU를 쓸 수 없어 CPU로 처리합니다.", error);
    accelerator = "wasm";
    model = await loadAndCompile(modelUrl, { accelerator });
  }

  return {
    get accelerator() {
      return accelerator;
    },
    async detect(image) {
      context.drawImage(image, 0, 0, SIZE, SIZE);
      const rgba = context.getImageData(0, 0, SIZE, SIZE).data;
      const input = new Float32Array(SIZE * SIZE * 3);
      for (let p = 0; p < SIZE * SIZE; p++)
        for (let k = 0; k < 3; k++) input[p * 3 + k] = (rgba[p * 4 + k] / 255 - MEAN[k]) / STD[k];
      let logits: Float32Array;
      try {
        logits = await run(model, input);
      } catch (error) {
        if (accelerator === "wasm") throw error;
        // 쓰는 도중 GPU가 끊기면 CPU로 바꿔 계속한다.
        console.warn("WebGPU 처리에 실패해 CPU로 바꿉니다.", error);
        model = await loadAndCompile(modelUrl, { accelerator: "wasm" });
        accelerator = "wasm";
        logits = await run(model, input);
      }
      // sigmoid(logit) > 0.5 는 logit > 0 과 같다.
      return maskToQuad(Uint8Array.from(logits, (v) => (v > 0 ? 1 : 0)), SIZE, SIZE);
    },
  };
}
