// Detekcia tvárí v editore označení (MediaPipe) potrebuje wasm runtime ako statické súbory.
// Kopíruje sa z node_modules do public/mediapipe pri dev aj build (v gite nie je, ~26 MB).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const source = path.dirname(require.resolve("@mediapipe/tasks-vision/vision_wasm_internal.wasm"));
const target = path.join(process.cwd(), "public", "mediapipe");
mkdirSync(target, { recursive: true });
for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm", "vision_wasm_nosimd_internal.js", "vision_wasm_nosimd_internal.wasm"]) {
  copyFileSync(path.join(source, name), path.join(target, name));
}
