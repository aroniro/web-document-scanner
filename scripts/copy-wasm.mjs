import { cpSync } from "node:fs";

cpSync("node_modules/@litertjs/core/wasm", "public/litert", { recursive: true });
