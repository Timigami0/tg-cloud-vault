"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, createApi } from "../lib/api";
import { apiBaseUrl } from "../lib/api-base";
import { Library } from "./Library";
import { LoginScreen } from "./LoginScreen";
import { secondary } from "./ui";

type Auth = "checking" | "signed-out" | "signed-in" | "unreachable";

export function App() {
  const [auth, setAuth] = useState<Auth>("checking");
  const [api] = useState(() =>
    createApi({
      fetch: (url, init) => fetch(url, init),
      // Written out in full so that Next.js can put the value into the browser bundle.
      apiBase: apiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL),
      onUnauthorized: () => setAuth("signed-out"),
    }),
  );

  const check = useCallback(() => {
    setAuth("checking");
    api.session().then(
      () => setAuth("signed-in"),
      (error) => {
        if (!(error instanceof ApiError && error.status === 401)) setAuth("unreachable");
      },
    );
  }, [api]);

  useEffect(check, [check]);

  if (auth === "signed-in") return <Library api={api} onSignedOut={() => setAuth("signed-out")} />;
  if (auth === "signed-out") {
    return <LoginScreen onLogin={(passcode) => api.login(passcode).then(() => setAuth("signed-in"))} />;
  }
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      {auth === "checking" ? (
        <p role="status" className="text-sm text-zinc-400">
          Loading…
        </p>
      ) : (
        <>
          <p role="alert" className="text-sm text-zinc-300">
            The server is not answering. It may be waking up.
          </p>
          <button type="button" onClick={check} className={secondary}>
            Try again
          </button>
        </>
      )}
    </main>
  );
}
