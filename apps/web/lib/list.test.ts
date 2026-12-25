import { describe, expect, it } from "vitest";
import { mergePage, refreshList } from "./list";
import { summary } from "./test-files.test-helper";

describe("mergePage", () => {
  it("appends a page and drops repeats", () => {
    const a = summary({ id: "a" });
    const b = summary({ id: "b" });
    expect(mergePage([a], [a, b])).toEqual([a, b]);
  });
});

describe("refreshList", () => {
  const list = (...ids: string[]) => ids.map((id) => summary({ id }));
  const ids = (state: { files: { id: string }[] }) => state.files.map((file) => file.id);

  it("adds new files in front and keeps what 'load more' brought, with its cursor", () => {
    const loaded = { files: list("c", "b", "a", "z"), cursor: "after-z" };
    const next = refreshList(loaded, { files: list("d", "c", "b"), nextCursor: "after-b" });
    expect(ids(next)).toEqual(["d", "c", "b", "a", "z"]);
    expect(next.cursor).toBe("after-z");
  });

  it("stays fully loaded when everything had been loaded", () => {
    const loaded = { files: list("b", "a"), cursor: null };
    const next = refreshList(loaded, { files: list("c", "b"), nextCursor: "after-b" });
    expect(ids(next)).toEqual(["c", "b", "a"]);
    expect(next.cursor).toBeNull();
  });

  it("drops a file that the fresh page no longer has", () => {
    const loaded = { files: list("c", "b", "a"), cursor: "after-a" };
    expect(ids(refreshList(loaded, { files: list("c", "a"), nextCursor: "x" }))).toEqual(["c", "a"]);
  });

  it("starts over when the page is the whole list, or does not meet what was loaded", () => {
    const loaded = { files: list("b", "a"), cursor: "after-a" };
    expect(refreshList(loaded, { files: list("c"), nextCursor: null })).toEqual({
      files: list("c"), cursor: null,
    });
    expect(refreshList(loaded, { files: list("e", "d"), nextCursor: "after-d" })).toEqual({
      files: list("e", "d"), cursor: "after-d",
    });
  });
});
