// Copies the face models the browser needs into public/models, so they are served by this app.
// Usage: copy-models.mjs [output dir]
import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const source = join(dirname(require.resolve("@vladmandic/face-api/package.json")), "model");
const target = process.argv[2] ?? fileURLToPath(new URL("../public/models", import.meta.url));

await mkdir(target, { recursive: true });
for (const name of ["ssd_mobilenetv1_model", "face_landmark_68_model", "face_recognition_model"]) {
  for (const file of [`${name}-weights_manifest.json`, `${name}.bin`]) {
    await copyFile(join(source, file), join(target, file));
  }
}
