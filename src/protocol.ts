import type { Filter } from "./filters";
import type { Quad } from "./geometry";

export interface Job {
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
