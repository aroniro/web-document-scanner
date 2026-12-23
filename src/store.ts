import type { Quad } from "./geometry";
import type { Filter } from "./filters";

/** 페이지마다 저장하는 값. 원본 사진은 크므로 files에 한 번만 넣는다. */
export interface Saved {
  quad: Quad | null;
  rotation: number;
  filter: Filter;
  found: boolean;
  blob: Blob | null;
  thumb: Blob | null;
}

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let database: Promise<IDBDatabase> | null = null;

function open() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("scanner", 1);
    request.onupgradeneeded = () => {
      for (const name of ["files", "pages", "order"]) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

async function write(name: string, key: string, value: unknown) {
  const transaction = (await open()).transaction(name, "readwrite");
  transaction.objectStore(name).put(value, key);
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });
}

export const saveFile = (id: string, file: File) => write("files", id, file);
export const savePage = (id: string, page: Saved) => write("pages", id, page);
export const saveOrder = (ids: string[]) => write("order", "current", ids);

/** 저장된 페이지를 순서대로 읽고, 목록에서 빠진(삭제된) 것은 지운다. */
export async function load() {
  const transaction = (await open()).transaction(["files", "pages", "order"], "readwrite");
  const files = transaction.objectStore("files");
  const pages = transaction.objectStore("pages");
  const order = ((await done(transaction.objectStore("order").get("current"))) ?? []) as string[];
  const keys = (await done(files.getAllKeys())) as string[];
  for (const key of keys.filter((k) => !order.includes(k))) {
    files.delete(key);
    pages.delete(key);
  }
  const found: { id: string; file: File; saved: Saved | null }[] = [];
  for (const id of order) {
    const [file, saved] = await Promise.all([done(files.get(id)), done(pages.get(id))]);
    if (file) found.push({ id, file, saved: saved ?? null });
  }
  return found;
}
