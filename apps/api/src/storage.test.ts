import { describe, expect, it } from "vitest";
import { createStorage } from "./storage.js";
import { testConfig } from "./test-config.test-helper.js";

const storage = createStorage(testConfig.r2);
const signedHeaders = (url: URL) => url.searchParams.get("X-Amz-SignedHeaders")!.split(";");

describe("R2 presigned URLs", () => {
  it("signs a 5 minute PUT that fixes the type and size and asks for no checksum", async () => {
    const url = new URL(await storage.presignPut("thumbnails/a.webp", "image/webp", 1234));
    expect(url.origin).toBe("https://testaccount.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/test-bucket/thumbnails/a.webp");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Credential")).toContain("/auto/s3/");
    expect(signedHeaders(url)).toEqual(expect.arrayContaining(["content-length", "content-type"]));
    expect(url.href.toLowerCase()).not.toContain("x-amz-checksum");
    expect(url.href.toLowerCase()).not.toContain("x-amz-sdk-checksum");
    expect(url.href).not.toContain(testConfig.r2.secretAccessKey);
  });

  it("signs a 1 hour GET", async () => {
    const url = new URL(await storage.presignGet("thumbnails/a.webp"));
    expect(url.pathname).toBe("/test-bucket/thumbnails/a.webp");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });
});
