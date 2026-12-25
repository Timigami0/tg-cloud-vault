import { describe, expect, it } from "vitest";
import {
  createSession, LoginLimiter, passcodeMatches, SESSION_SECONDS, signPath, verifySession,
  verifySignature,
} from "./auth.js";
import { testConfig } from "./test-config.test-helper.js";

const now = 1_800_000_000_000;
const flip = (text: string) => text.slice(0, -1) + (text.endsWith("A") ? "B" : "A");

describe("passcodeMatches", () => {
  it("accepts only the exact passcode, whatever the length", () => {
    expect(passcodeMatches("test-passcode", "test-passcode")).toBe(true);
    for (const wrong of ["", "test-passcod", "test-passcode ", "x".repeat(1000)]) {
      expect(passcodeMatches(wrong, "test-passcode")).toBe(false);
    }
  });
});

describe("session", () => {
  const value = createSession(testConfig, now);

  it("is valid for 30 days", () => {
    expect(SESSION_SECONDS).toBe(30 * 24 * 60 * 60);
    expect(verifySession(value, testConfig, now)).toBe(true);
    expect(verifySession(value, testConfig, now + (SESSION_SECONDS - 1) * 1000)).toBe(true);
    expect(verifySession(value, testConfig, now + (SESSION_SECONDS + 1) * 1000)).toBe(false);
  });

  it("rejects tampering and malformed values", () => {
    const [expires, mac] = value.split(".");
    for (const bad of [
      undefined, "", "x", "a.b", flip(value), `${Number(expires) + 100}.${mac}`,
      `${value}.extra`, expires!,
    ]) {
      expect(verifySession(bad, testConfig, now), String(bad)).toBe(false);
    }
  });

  it("is void after the passcode or the secret changes", () => {
    expect(verifySession(value, { ...testConfig, appPasscode: "another-passcode" }, now)).toBe(false);
    expect(verifySession(value, { ...testConfig, sessionSecret: "z".repeat(32) }, now)).toBe(false);
  });

  it("does not contain the passcode or the secret", () => {
    expect(value).not.toContain(testConfig.appPasscode);
    expect(value).not.toContain(testConfig.sessionSecret);
  });
});

describe("signed paths", () => {
  const signed = signPath(testConfig, "PUT", "/files/a/chunks/0", 60, now);
  const url = new URL(signed, "http://api.test");
  const exp = url.searchParams.get("exp")!;
  const sig = url.searchParams.get("sig")!;
  const check = (method: string, path: string, e = exp, s = sig, at = now) =>
    verifySignature(testConfig, method, path, e, s, at);

  it("accepts the signed method and path until it expires", () => {
    expect(url.pathname).toBe("/files/a/chunks/0");
    expect(check("PUT", "/files/a/chunks/0")).toBe(true);
    expect(check("PUT", "/files/a/chunks/0", exp, sig, now + 59_000)).toBe(true);
    expect(check("PUT", "/files/a/chunks/0", exp, sig, now + 61_000)).toBe(false);
  });

  it("rejects another method, path, expiry or signature", () => {
    expect(check("GET", "/files/a/chunks/0")).toBe(false);
    expect(check("PUT", "/files/a/chunks/1")).toBe(false);
    expect(check("PUT", "/files/a/chunks/0", String(Number(exp) + 1))).toBe(false);
    expect(check("PUT", "/files/a/chunks/0", exp, flip(sig))).toBe(false);
    expect(check("PUT", "/files/a/chunks/0", exp, "")).toBe(false);
    expect(check("PUT", "/files/a/chunks/0", "abc")).toBe(false);
  });

  it("cannot be used as a session cookie", () => {
    expect(verifySession(`${exp}.${sig}`, testConfig, now)).toBe(false);
  });
});

describe("LoginLimiter", () => {
  it("blocks after 10 failures until the oldest is 15 minutes old", () => {
    const limiter = new LoginLimiter();
    for (let i = 0; i < 10; i++) {
      expect(limiter.retryAfter(now + i * 1000)).toBe(0);
      limiter.fail(now + i * 1000);
    }
    expect(limiter.retryAfter(now + 10_000)).toBe(15 * 60 - 10);
    expect(limiter.retryAfter(now + 15 * 60_000 - 1)).toBe(1);
    expect(limiter.retryAfter(now + 15 * 60_000)).toBe(0);
  });
});
