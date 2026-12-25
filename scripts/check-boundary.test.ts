import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = join(dirname(fileURLToPath(import.meta.url)), "check-boundary.sh");
const names = [
  "TELEGRAM_BOT_TOKEN",
  "R2_SECRET_ACCESS_KEY",
  "DATABASE_URL",
  "APP_PASSCODE",
  "SESSION_SECRET",
];

let dir: string;

function write(path: string, content: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
}

function run(target = dir) {
  const result = spawnSync("bash", [script, target], { encoding: "utf8" });
  return { status: result.status, output: result.stdout + result.stderr };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "boundary-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("check-boundary.sh", () => {
  it.each(names)("fails on %s and never prints the line's value", (name) => {
    write("app/page.tsx", `// ok\nconst x = "${name}=test-fake-value";\n`);
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).toContain(`${join(dir, "app/page.tsx")}:2`);
    expect(output).not.toContain("test-fake-value");
  });

  it("finds a hit in a dotfile", () => {
    write(".env.local", "DATABASE_URL=test-fake-value\n");
    expect(run().status).toBe(1);
  });

  it("finds a hit in a file containing a NUL byte", () => {
    write("app/blob.ts", "\0\nDATABASE_URL=test-fake-value\n");
    const { status, output } = run();
    expect(status).toBe(1);
    expect(output).not.toContain("test-fake-value");
  });

  it("follows symlinks out of the directory", () => {
    write("outside/secret.ts", "TELEGRAM_BOT_TOKEN\n");
    mkdirSync(join(dir, "web"), { recursive: true });
    symlinkSync(join(dir, "outside/secret.ts"), join(dir, "web/link.ts"));
    expect(run(join(dir, "web")).status).toBe(1);
  });

  it("passes on a clean directory", () => {
    write("app/page.tsx", "export default function Page() { return null; }\n");
    expect(run().status).toBe(0);
  });

  it("ignores node_modules and .next", () => {
    write("node_modules/pkg/index.js", "process.env.DATABASE_URL;\n");
    write(".next/server.js", "process.env.TELEGRAM_BOT_TOKEN;\n");
    expect(run().status).toBe(0);
  });

  it("fails closed when the directory is missing", () => {
    expect(run(join(dir, "nope")).status).toBe(2);
  });
});
