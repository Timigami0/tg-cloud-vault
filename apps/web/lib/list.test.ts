import { describe, expect, it } from "vitest";
import { mergePage } from "./list";
import { summary } from "./test-files.test-helper";

describe("mergePage", () => {
  it("appends a page and drops repeats", () => {
    const a = summary({ id: "a" });
    const b = summary({ id: "b" });
    expect(mergePage([a], [a, b])).toEqual([a, b]);
  });
});
