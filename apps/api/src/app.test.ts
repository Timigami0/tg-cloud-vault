import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, resolvePort } from "./app.js";

const server = createApp();
let base: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("api", () => {
  it("answers GET /health", async () => {
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("returns 404 for anything else", async () => {
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    expect((await fetch(`${base}/health`, { method: "POST" })).status).toBe(404);
  });
});

describe("resolvePort", () => {
  it("defaults to 8080", () => {
    expect(resolvePort(undefined)).toBe(8080);
    expect(resolvePort("")).toBe(8080);
  });

  it("uses PORT when set", () => {
    expect(resolvePort("3001")).toBe(3001);
  });

  it("rejects a value that is not a port", () => {
    expect(() => resolvePort("abc")).toThrow();
    expect(() => resolvePort("70000")).toThrow();
  });
});
