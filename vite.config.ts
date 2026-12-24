import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// wasm과 모델은 파일 이름에 버전이 없어, 내용이 바뀌면 캐시 이름이 달라지게 한다.
const bigVersion = () => {
  const hash = createHash("sha256");
  for (const dir of ["dist/litert", "dist/models"])
    for (const name of readdirSync(dir).sort()) hash.update(name).update(readFileSync(`${dir}/${name}`));
  return hash.digest("hex").slice(0, 8);
};

// 서비스 워커가 미리 저장할 파일 목록. 크기가 큰 wasm과 모델은 처음 쓸 때 저장한다.
const precache = (): Plugin => ({
  name: "precache",
  apply: "build",
  closeBundle() {
    const assets = readdirSync("dist/assets").map((name) => `./assets/${name}`);
    const files = ["./", "./manifest.webmanifest", "./icon.svg", ...assets];
    const sw = readFileSync("dist/sw.js", "utf8");
    writeFileSync(
      "dist/sw.js",
      sw
        .replace("const FILES = [];", `const FILES = ${JSON.stringify(files)};`)
        .replace('const BIG = "scanner-big";', `const BIG = "scanner-big-${bigVersion()}";`),
    );
  },
});

// base './' 로 두면 GitHub Pages 같은 하위 경로에서도 열린다.
export default defineConfig({ base: "./", worker: { format: "es" }, plugins: [precache()] });
