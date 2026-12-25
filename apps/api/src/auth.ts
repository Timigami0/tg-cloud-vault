import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "./config.js";

export const SESSION_COOKIE = "tgcv_session";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();

/** Compares digests, so the time taken does not depend on the length or on where they differ. */
function sameText(a: string, b: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export const passcodeMatches = sameText;

function sessionMac(config: Config, expires: string): string {
  // Changing the passcode changes the fingerprint, which logs everyone out.
  const fingerprint = hmac(config.sessionSecret, `passcode\n${config.appPasscode}`).toString("hex");
  return hmac(config.sessionSecret, `session\n${expires}\n${fingerprint}`).toString("base64url");
}

/** `<expiry in unix seconds>.<mac>` */
export function createSession(config: Config, now: number): string {
  const expires = String(Math.floor(now / 1000) + SESSION_SECONDS);
  return `${expires}.${sessionMac(config, expires)}`;
}

function unexpired(expires: string, now: number): boolean {
  return /^\d{1,12}$/.test(expires) && Number(expires) * 1000 > now;
}

export function verifySession(value: string | undefined, config: Config, now: number): boolean {
  const [expires, mac, extra] = (value ?? "").split(".");
  if (!expires || !mac || extra !== undefined || !unexpired(expires, now)) return false;
  return sameText(mac, sessionMac(config, expires));
}

function pathMac(config: Config, method: string, path: string, expires: string): string {
  const key = hmac(config.sessionSecret, "signed-url");
  return hmac(key, `${method}\n${path}\n${expires}`).toString("base64url");
}

/** A path that allows one method on it for a while, without a cookie. */
export function signPath(
  config: Config,
  method: string,
  path: string,
  seconds: number,
  now: number,
): string {
  const expires = String(Math.floor(now / 1000) + seconds);
  return `${path}?exp=${expires}&sig=${pathMac(config, method, path, expires)}`;
}

export function verifySignature(
  config: Config,
  method: string,
  path: string,
  expires: string,
  signature: string,
  now: number,
): boolean {
  return unexpired(expires, now) && sameText(signature, pathMac(config, method, path, expires));
}

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

/** Process-wide, so it also holds against guesses from many addresses. */
export class LoginLimiter {
  private failures: number[] = [];

  /** Seconds to wait before the next attempt, or 0. */
  retryAfter(now: number): number {
    this.failures = this.failures.filter((at) => now - at < WINDOW_MS);
    if (this.failures.length < MAX_FAILURES) return 0;
    return Math.ceil((this.failures[0]! + WINDOW_MS - now) / 1000);
  }

  fail(now: number): void {
    this.failures.push(now);
  }
}
