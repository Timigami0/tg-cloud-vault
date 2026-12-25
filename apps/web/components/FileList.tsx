import type { FileSummary } from "@tgcv/shared";
import { Download, Trash2 } from "lucide-react";
import { formatBytes, formatDate } from "../lib/format";
import { checkbox, iconButton } from "./ui";

export interface SelectionProps {
  selected: ReadonlySet<string>;
  onToggle: (file: FileSummary) => void;
}

interface Props extends SelectionProps {
  files: FileSummary[];
  onDownload: (file: FileSummary) => void;
  onDelete: (file: FileSummary) => void;
  /** True while a download or delete runs: only one at a time. */
  busy?: boolean;
}

export function FileList({ files, selected, onToggle, onDownload, onDelete, busy }: Props) {
  return (
    <ul className="divide-y divide-zinc-800">
      {files.map((file) => (
        <li key={file.id} className="flex items-center gap-1">
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3">
            <input
              type="checkbox"
              checked={selected.has(file.id)}
              onChange={() => onToggle(file)}
              aria-label={`Select ${file.fileName}`}
              className={checkbox}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{file.fileName}</span>
              <span className="block text-xs text-zinc-500">
                {formatBytes(file.size)} · {formatDate(file.createdAt)}
              </span>
            </span>
          </label>
          <button
            type="button"
            onClick={() => onDownload(file)}
            aria-label={`Download ${file.fileName}`}
            disabled={busy}
            className={iconButton}
          >
            <Download aria-hidden className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(file)}
            aria-label={`Delete ${file.fileName}`}
            disabled={busy}
            className={iconButton}
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
