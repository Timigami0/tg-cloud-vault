"use client";

import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ApiError } from "../lib/api";
import { formatWait } from "../lib/format";
import { primary } from "./ui";

export function loginMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Could not reach the server. Try again.";
  if (error.status === 401) return "Wrong passcode.";
  if (error.status === 429) {
    const wait = error.retryAfter === undefined ? "later" : `in ${formatWait(error.retryAfter)}`;
    return `Too many attempts. Try again ${wait}.`;
  }
  return "Could not sign in. Try again.";
}

export function LoginScreen({ onLogin }: { onLogin: (passcode: string) => Promise<void> }) {
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onLogin(passcode);
    } catch (failure) {
      setError(loginMessage(failure));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <Lock aria-hidden className="mb-4 size-8 text-sky-400" />
      <h1 className="text-2xl font-semibold">Cloud Vault</h1>
      <p className="mt-1 text-sm text-zinc-400">Enter the family passcode.</p>
      {/* POST, so that a submit before the script loads cannot put the passcode in the address. */}
      <form method="post" onSubmit={submit} className="mt-6 flex flex-col gap-3">
        <label htmlFor="passcode" className="text-sm font-medium">
          Passcode
        </label>
        <input
          id="passcode"
          type="password"
          autoComplete="current-password"
          required
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
          className="min-h-11 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-base focus:border-sky-400 focus:outline-none"
        />
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
