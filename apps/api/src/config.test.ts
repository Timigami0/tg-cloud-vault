import { describe, expect, it } from "vitest";
import { loadConfig, resolvePort } from "./config.js";
import { testConfig, testEnv } from "./test-config.test-helper.js";

function messageFor(env: Record<string, string | undefined>): string {
  try {
    loadConfig(env);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected loadConfig to throw");
}

describe("loadConfig", () => {
  it("reads every variable", () => {
    expect(loadConfig(testEnv)).toEqual(testConfig);
  });

  it("names every missing variable", () => {
    const message = messageFor({});
    for (const name of Object.keys(testEnv)) expect(message).toContain(name);
  });

  it("names invalid variables without printing their values", () => {
    const bad = {
      ...testEnv,
      APP_PASSCODE: "short77",
      SESSION_SECRET: "too-short-secret-value",
      WEB_ORIGIN: "https://web.example.test/path-value",
      TELEGRAM_BOT_TOKEN: "bad token/value",
      R2_ACCOUNT_ID: "evil.example/value",
    };
    const message = messageFor(bad);
    for (const name of [
      "APP_PASSCODE", "SESSION_SECRET", "WEB_ORIGIN", "TELEGRAM_BOT_TOKEN", "R2_ACCOUNT_ID",
    ] as const) {
      expect(message).toContain(name);
      expect(message).not.toContain(bad[name]);
    }
    expect(message).not.toContain("DATABASE_URL");
  });

  it("accepts the shortest allowed passcode and secret, and a trailing slash on the origin", () => {
    const config = loadConfig({
      ...testEnv,
      APP_PASSCODE: "12345678",
      SESSION_SECRET: "s".repeat(32),
      WEB_ORIGIN: "http://localhost:3000/",
    });
    expect(config.webOrigin).toBe("http://localhost:3000");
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
