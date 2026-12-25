import { describe, expect, it } from "vitest";
import { formatBytes, formatDate, formatWait } from "./format";

describe("format", () => {
  it("shows sizes in decimal units", () => {
    expect([0, 999, 1000, 1_500_000, 20_000_000, 2_000_000_000].map(formatBytes)).toEqual([
      "0 B", "999 B", "1 kB", "1.5 MB", "20 MB", "2 GB",
    ]);
  });
  it("shows the wait in seconds or whole minutes, rounded up", () => {
    expect([1, 45, 90, 900].map(formatWait)).toEqual(["1 second", "45 seconds", "2 minutes", "15 minutes"]);
  });
  it("shows a date", () => {
    expect(formatDate("2026-01-02T12:00:00.000Z")).toBe("2 Jan 2026");
  });
});
