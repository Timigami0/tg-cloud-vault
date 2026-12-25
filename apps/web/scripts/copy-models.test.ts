import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const script = fileURLToPath(new URL("./copy-models.mjs", import.meta.url));

it("copies the detector, landmark and recognition models, and no others", () => {
  const out = mkdtempSync(join(tmpdir(), "tgcv-models-"));
  try {
    execFileSync(process.execPath, [script, out]);
    const names = ["face_landmark_68_model", "face_recognition_model", "ssd_mobilenetv1_model"];
    expect(readdirSync(out).sort()).toEqual(
      names.flatMap((name) => [`${name}-weights_manifest.json`, `${name}.bin`]).sort(),
    );
    for (const name of names) {
      const manifest = readFileSync(join(out, `${name}-weights_manifest.json`), "utf8");
      expect(manifest).toContain(`"${name}.bin"`);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
