"use client";

import type { Category, FileSummary } from "@tgcv/shared";
import { useCallback } from "react";
import type { Api } from "../lib/api";
import { BrowseStatus } from "./BrowseStatus";
import { FileList, type SelectionProps } from "./FileList";
import { MediaGrid } from "./MediaGrid";
import { useFileList } from "./useFileList";

export interface BrowserProps extends SelectionProps {
  api: Api;
  /** Changes when there is something new to list. */
  version: number;
  deleted: ReadonlySet<string>;
  onDownload: (file: FileSummary) => void;
  onDelete: (file: FileSummary) => void;
  busy?: boolean;
}

/** One category, newest first. Give it `key={category}`. */
export function FileBrowser({
  category, api, version, deleted, selected, onToggle, onDownload, onDelete, busy,
}: BrowserProps & { category: Category }) {
  const list = useCallback((from?: string) => api.list(category, from), [api, category]);
  const { files, hasMore, loading, error, retry, loadMore } = useFileList(list, version);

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
          busy={busy}
        />
      )}
      <BrowseStatus
        count={shown.length}
        loading={loading}
        error={error}
        hasMore={hasMore}
        onRetry={retry}
        onLoadMore={loadMore}
      />
    </>
  );
}
