/** Prepare local MediaPipe assets. The app never downloads them while a camera is active. */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const publicDir = resolve(root, "desktop/public");
const wasmSource = resolve(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmTarget = resolve(publicDir, "mediapipe/wasm");
const modelTarget = resolve(publicDir, "models/pose_landmarker_lite.task");
const modelUrl = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";
const modelSha256 = "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a";
const wasmFiles = [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_module_internal.js",
  "vision_wasm_module_internal.wasm",
  "vision_wasm_nosimd_internal.js",
  "vision_wasm_nosimd_internal.wasm",
];

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function verifiedExisting() {
  try {
    return sha256(await readFile(modelTarget)) === modelSha256;
  } catch {
    return false;
  }
}

async function downloadModel() {
  const response = await fetch(modelUrl, { signal: AbortSignal.timeout(120000) });
  if (!response.ok || !response.body) throw new Error("Could not download the Pose Landmarker asset");
  const length = Number(response.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1_000_000 || length > 8_000_000) {
    throw new Error("Unexpected Pose Landmarker asset size");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length !== length || sha256(bytes) !== modelSha256) {
    throw new Error("Pose Landmarker integrity check failed");
  }
  await mkdir(dirname(modelTarget), { recursive: true });
  const temporary = `${modelTarget}.part`;
  await writeFile(temporary, bytes, { mode: 0o644 });
  await rename(temporary, modelTarget);
}

await mkdir(wasmTarget, { recursive: true });
for (const name of wasmFiles) await copyFile(resolve(wasmSource, name), resolve(wasmTarget, name));
if (!(await verifiedExisting())) await downloadModel();
console.log("Prepared local MediaPipe pose assets (Apache-2.0 package; model checksum verified).");
