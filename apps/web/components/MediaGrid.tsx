"use client";

import type { FileSummary } from "@tgcv/shared";
import { Film, Image as ImageIcon } from "lucide-react";
import { useState } from "react";
import type { SelectionProps } from "./FileList";
import { checkbox } from "./ui";

function Thumbnail({ file }: { file: FileSummary }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!file.thumbnailUrl || failed === file.thumbnailUrl) {
    const Icon = file.category === "videos" ? Film : ImageIcon;
    return (
      <span data-placeholder="true" className="flex size-full flex-col items-center justify-center gap-2 p-2">
        <Icon aria-hidden className="size-6 text-zinc-600" />
        <span className="max-w-full truncate text-xs text-zinc-500">{file.fileName}</span>
      </span>
    );
  }
  return (
    // A presigned R2 address that changes on each listing, so next/image could not cache it.
    <img
      src={file.thumbnailUrl}
      alt={file.fileName}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(file.thumbnailUrl)}
      className="size-full object-cover"
    />
  );
}

/** Tapping a tile selects it; the selection bar then downloads or deletes. */
export function MediaGrid({ files, selected, onToggle }: SelectionProps & { files: FileSummary[] }) {
  return (
    <ul className="grid grid-cols-3 gap-1 py-2 sm:grid-cols-4 lg:grid-cols-6">
      {files.map((file) => (
        <li key={file.id} className="min-w-0">
          <label
            className={`relative block aspect-square cursor-pointer overflow-hidden rounded-md bg-zinc-900 ${
              selected.has(file.id) ? "ring-2 ring-sky-400 ring-inset" : ""
            }`}
          >
            <Thumbnail file={file} />
            <input
              type="checkbox"
              checked={selected.has(file.id)}
              onChange={() => onToggle(file)}
              aria-label={`Select ${file.fileName}`}
              className={`${checkbox} absolute top-2 left-2`}
            />
          </label>
        </li>
      ))}
    </ul>
  );
}
