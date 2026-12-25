"use client";

import type { PersonSummary } from "@tgcv/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "../lib/api";

/** Everyone, fetched again when `version` changes or `reload` is called. */
export function usePeople(api: Api, version: string) {
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const reply = await api.people();
      if (request !== latest.current) return;
      setPeople(reply.people);
    } catch (failure) {
      if (request !== latest.current) return;
      setError(failure instanceof Error ? failure.message : "failed");
    }
    setLoading(false);
  }, [api]);

  useEffect(() => void reload(), [reload, version]);

  return { people, loading, error, reload };
}
