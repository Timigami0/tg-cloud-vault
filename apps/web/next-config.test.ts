import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const rewrites = async () => (await (await import("./next.config")).default.rewrites!()) as unknown;

describe("next.config rewrites", () => {
  it("proxies /api to the local API by default", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    expect(await rewrites()).toEqual([{ source: "/api/:path*", destination: "http://localhost:8080/:path*" }]);
  });
  it("proxies /api to NEXT_PUBLIC_API_BASE_URL, without a doubled slash", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.test/");
    expect(await rewrites()).toEqual([{ source: "/api/:path*", destination: "https://api.example.test/:path*" }]);
  });
});
