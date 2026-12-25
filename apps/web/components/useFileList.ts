"use client";

import type { FileListResponse } from "@tgcv/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { mergePage, refreshList, type FileListState } from "../lib/list";

/** A paginated listing. `list` must keep its identity; a new `version` fetches the news. */
export function useFileList(list: (cursor?: string) => Promise<FileListResponse>, version: number) {
  const [{ files, cursor }, setState] = useState<FileListState>({ files: [], cursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Only the newest request may change the list.
  const latest = useRef(0);
  const failedFrom = useRef<string | undefined>(undefined);

  const load = useCallback(
    async (from?: string) => {
      const request = ++latest.current;
      setLoading(true);
      setError(null);
      try {
        const page = await list(from);
        if (request !== latest.current) return;
        setState((known) =>
          from
            ? { files: mergePage(known.files, page.files), cursor: page.nextCursor }
            : refreshList(known, page),
        );
      } catch (failure) {
        if (request !== latest.current) return;
        failedFrom.current = from;
        setError(failure instanceof Error ? failure.message : "failed");
      }
      setLoading(false);
    },
    [list],
  );

  useEffect(() => void load(), [load, version]);

  return {
    files,
    hasMore: cursor !== null,
    loading,
    error,
    retry: () => void load(failedFrom.current),
    loadMore: () => void load(cursor!),
  };
}
