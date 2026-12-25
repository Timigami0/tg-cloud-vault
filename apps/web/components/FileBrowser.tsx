"use client";

import type { Category, FileSummary } from "@tgcv/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "../lib/api";
import { mergePage } from "../lib/list";
import { BrowseStatus } from "./BrowseStatus";
import { FileList, type SelectionProps } from "./FileList";
import { MediaGrid } from "./MediaGrid";

export interface BrowserProps extends SelectionProps {
  api: Api;
  /** Changes when there is something new to list. */
  version: number;
  deleted: ReadonlySet<string>;
  onDownload: (file: FileSummary) => void;
  onDelete: (file: FileSummary) => void;
}

/** One category, newest first. Give it `key={category}`. */
export function FileBrowser({
  category, api, version, deleted, selected, onToggle, onDownload, onDelete,
}: BrowserProps & { category: Category }) {
  const [files, setFiles] = useState<FileSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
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
        const page = await api.list(category, from);
        if (request !== latest.current) return;
        setFiles((known) => (from ? mergePage(known, page.files) : page.files));
        setCursor(page.nextCursor);
      } catch (failure) {
        if (request !== latest.current) return;
        failedFrom.current = from;
        setError(failure instanceof Error ? failure.message : "failed");
      }
      setLoading(false);
    },
    [api, category],
  );

  useEffect(() => void load(), [load, version]);

  const shown = files.filter((file) => !deleted.has(file.id));
  const grid = category === "photos" || category === "videos";
  return (
    <>
      {grid ? (
        <MediaGrid files={shown} selected={selected} onToggle={onToggle} />
      ) : (
        <FileList
          files={shown}
          selected={selected}
          onToggle={onToggle}
          onDownload={onDownload}
          onDelete={onDelete}
        />
      )}
      <BrowseStatus
        count={shown.length}
        loading={loading}
        error={error}
        hasMore={cursor !== null}
        onRetry={() => void load(failedFrom.current)}
        onLoadMore={() => void load(cursor!)}
      />
    </>
  );
}
