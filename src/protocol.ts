import type { Filter } from "./filters";
import type { Quad } from "./geometry";

export interface Job {
  kind: "page";
  id: number;
  file: Blob;
  /** null이면 문서 영역을 새로 찾는다. */
  quad: Quad | null;
  rotation: number;
  filter: Filter;
  baseUrl: string;
  accelerator: "webgpu" | "wasm";
}

export type Reply =
  | { id: number; ok: true; page: Blob; thumb: Blob; quad: Quad; found: boolean; accelerator: string | null }
  | { id: number; ok: false; error: string; unreadable: boolean };

/** 첫 스캔 전에 wasm과 모델을 미리 받아 둔다. */
export interface PrepareJob {
  kind: "prepare";
  id: number;
  baseUrl: string;
  accelerator: "webgpu" | "wasm";
}

export type PrepareReply = { id: number; ok: true } | { id: number; ok: false; error: string };

export interface DetectJob {
  kind: "detect";
  id: number;
  frame: ImageBitmap;
  baseUrl: string;
  accelerator: "webgpu" | "wasm";
}

export type DetectReply =
  | { id: number; ok: true; quad: Quad | null; accelerator: string }
  | { id: number; ok: false; error: string };
