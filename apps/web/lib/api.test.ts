import { describe, expect, it, vi } from "vitest";
import { ApiError, createApi } from "./api";
import { fakeFetch, jsonResponse } from "./test-files.test-helper";

const setup = (handler: Parameters<typeof fakeFetch>[0]) => {
  const fake = fakeFetch(handler);
  const onUnauthorized = vi.fn();
  const api = createApi({ fetch: fake.fetch, apiBase: "https://api.example.test", onUnauthorized });
  return { api, onUnauthorized, calls: fake.calls };
};

describe("createApi", () => {
  it("sends cookie requests to same-origin /api", async () => {
    const { api, calls } = setup(() => jsonResponse({ files: [], nextCursor: null }));
    await api.list("photos", "c u");
    await api.list("files");
    expect(calls.map((call) => call.url)).toEqual([
      "/api/files?category=photos&cursor=c+u",
      "/api/files?category=files",
    ]);
    expect(calls[0]!.init.credentials).toBe("same-origin");
  });

  it("sends signed uploads and downloads to the API origin without credentials", async () => {
    const { api, calls } = setup(() => jsonResponse({}));
    await api.putChunk("/files/1/chunks/0?sig=s", new Blob(["x"]));
    await api.fetchContent("/files/1/content?sig=s");
    await api.putThumbnail("https://r2.example.test/k", new Blob(["t"], { type: "image/webp" }));
    expect(calls.map((call) => [call.url, call.init.method, call.init.credentials])).toEqual([
      ["https://api.example.test/files/1/chunks/0?sig=s", "PUT", "omit"],
      ["https://api.example.test/files/1/content?sig=s", "GET", "omit"],
      ["https://r2.example.test/k", "PUT", "omit"],
    ]);
    expect(calls[2]!.init.headers).toEqual({ "content-type": "image/webp" });
  });

  it("reports a 401 anywhere except a wrong passcode", async () => {
    const { api, onUnauthorized } = setup(() => jsonResponse({ error: "sign in first" }, 401));
    await expect(api.login("test-passcode")).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
    for (const request of [() => api.list("files"), () => api.deleteFile("1"), () => api.session()]) {
      await expect(request()).rejects.toBeInstanceOf(ApiError);
    }
    expect(onUnauthorized).toHaveBeenCalledTimes(3);
  });

  it("carries the message and Retry-After of an error", async () => {
    const { api } = setup(() => jsonResponse({ error: "too many attempts" }, 429, { "retry-after": "90" }));
    await expect(api.login("test-passcode")).rejects.toMatchObject({
      status: 429,
      retryAfter: 90,
      message: "too many attempts",
    });
  });

  it("copes with an error that is not JSON", async () => {
    const { api } = setup(() => new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(api.list("files")).rejects.toMatchObject({ status: 502, message: "request failed (502)" });
  });

  it("accepts an empty 204 reply", async () => {
    const { api, calls } = setup(() => jsonResponse(null, 204));
    await api.login("test-passcode");
    await api.logout();
    await api.deleteFile("abc");
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([
      ["POST", "/api/auth/login"],
      ["POST", "/api/auth/logout"],
      ["DELETE", "/api/files/abc"],
    ]);
    expect(calls[0]!.init.body).toBe('{"passcode":"test-passcode"}');
  });
});

describe("people requests", () => {
  it("sends each to its route on /api", async () => {
    const { api, calls } = setup(() => jsonResponse({ people: [], files: [], nextCursor: null }));
    const face = { embedding: [0.5], box: { x: 1, y: 2, width: 3, height: 4 } };
    await api.saveFaces("f1", [face]);
    await api.people();
    await api.personFiles("p1");
    await api.personFiles("p1", "c u");
    await api.renamePerson("p1", null);
    await api.mergePeople("p1", "p2");
    expect(calls.map(({ url, init }) => [init.method, url, init.body])).toEqual([
      ["POST", "/api/files/f1/faces", JSON.stringify({ faces: [face] })],
      ["GET", "/api/people", undefined],
      ["GET", "/api/people/p1/files", undefined],
      ["GET", "/api/people/p1/files?cursor=c+u", undefined],
      ["PATCH", "/api/people/p1", JSON.stringify({ name: null })],
      ["POST", "/api/people/p1/merge", JSON.stringify({ sourceId: "p2" })],
    ]);
  });
});
