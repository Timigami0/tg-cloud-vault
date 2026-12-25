"use client";

import type { FileSummary } from "@tgcv/shared";
import { Download, Trash2, X } from "lucide-react";
import { formatBytes } from "../lib/format";
import { zipLimitError } from "../lib/zip";
import { danger, iconButton, primary, secondary } from "./ui";

interface Props {
  files: FileSummary[];
  /** What is being done, while it is being done. */
  busy: string | null;
  error: string | null;
  onDownload: () => void;
  onDelete: () => void;
  onClear: () => void;
}

export function SelectionBar({ files, busy, error, onDownload, onDelete, onClear }: Props) {
  if (files.length === 0 && !busy && !error) return null;
  const limit = files.length > 1 ? zipLimitError(files) : null;
  const total = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div
      role="region"
      aria-label="Selection"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-800 bg-zinc-900 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto max-w-5xl px-4 py-3">
        {(error || limit) && (
          <p role="alert" className="mb-2 text-sm text-red-400">
            {error || limit}
          </p>
        )}
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClear} aria-label="Clear selection" className={iconButton}>
            <X aria-hidden className="size-4" />
          </button>
          <p role="status" className="min-w-0 flex-1 text-sm">
            {busy ?? `${files.length} selected`}
            {!busy && <span className="block text-xs text-zinc-500">{formatBytes(total)}</span>}
          </p>
          <button
            type="button"
            onClick={onDelete}
            disabled={!!busy || files.length === 0}
            aria-label="Delete selected"
            className={secondary}
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={!!busy || !!limit || files.length === 0}
            className={primary}
          >
            <Download aria-hidden className="size-4" />
            {files.length > 1 ? "Download ZIP" : "Download"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDelete({
  files,
  onConfirm,
  onCancel,
}: {
  files: FileSummary[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const what = files.length === 1 ? files[0]!.fileName : `${files.length} files`;
  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        className="w-full max-w-sm rounded-xl bg-zinc-900 p-5"
      >
        <h2 id="delete-title" className="font-semibold break-words">
          Delete {what}?
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          This removes {files.length === 1 ? "it" : "them"} from the library for everyone.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" autoFocus onClick={onCancel} className={secondary}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={danger}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
