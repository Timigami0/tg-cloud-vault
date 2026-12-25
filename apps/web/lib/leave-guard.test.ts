import { afterEach, describe, expect, it, vi } from "vitest";
import { createLeaveGuard } from "./leave-guard";

afterEach(() => vi.useRealTimers());

describe("createLeaveGuard", () => {
  it("warns on leaving, except just after a download navigation", () => {
    vi.useFakeTimers();
    const guard = createLeaveGuard();
    const warned = () => {
      const event = { preventDefault: vi.fn() };
      guard.warn(event);
      return event.preventDefault.mock.calls.length === 1;
    };
    expect(warned()).toBe(true);
    const navigate = vi.fn(() => expect(warned()).toBe(false));
    guard.allow(navigate);
    expect(navigate).toHaveBeenCalled();
    // Some browsers fire the event after the navigation call has returned.
    expect(warned()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(warned()).toBe(true);
  });
});
