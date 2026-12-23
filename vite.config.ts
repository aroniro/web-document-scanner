import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// 서비스 워커가 미리 저장할 파일 목록. 크기가 큰 wasm과 모델은 처음 쓸 때 저장한다.
const precache = (): Plugin => ({
  name: "precache",
  apply: "build",
  closeBundle() {
    const assets = readdirSync("dist/assets").map((name) => `./assets/${name}`);
    const files = ["./", "./manifest.webmanifest", "./icon.svg", ...assets];
    const sw = readFileSync("dist/sw.js", "utf8");
    writeFileSync("dist/sw.js", sw.replace("const FILES = [];", `const FILES = ${JSON.stringify(files)};`));
  },
});

// base './' 로 두면 GitHub Pages 같은 하위 경로에서도 열린다.
export default defineConfig({ base: "./", worker: { format: "es" }, plugins: [precache()] });
