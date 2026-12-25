"use client";

import { Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { isFinished, type UploadItem } from "../lib/queue";
import { secondary } from "./ui";

function describe({ stage, fraction, error }: UploadItem): string {
  const percent = `${Math.floor(fraction * 100)}%`;
  const text = {
    waiting: "Waiting",
    checking: `Checking ${percent}`,
    uploading: `Uploading ${percent}`,
    thumbnail: "Making thumbnail",
    faces: "Looking for faces",
    done: "Uploaded",
    duplicate: "Already in the library",
    error: error ?? "Failed",
  };
  return text[stage];
}

export function UploadItems({ items }: { items: UploadItem[] }) {
  return (
    <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto">
      {items.map((item) => (
        <li key={item.key} className="rounded-lg bg-zinc-900 px-3 py-2 text-sm">
          <p className="truncate">{item.name}</p>
          <p className={`text-xs break-words ${item.stage === "error" ? "text-red-400" : "text-zinc-500"}`}>
            {describe(item)}
          </p>
          {!isFinished(item) && (
            <progress
              max={1}
              value={item.fraction}
              aria-label={`Progress of ${item.name}`}
              className="h-1 w-full accent-sky-500"
            />
          )}
        </li>
      ))}
    </ul>
  );
}

const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** A file picker, and a drop target that covers the whole window. */
export function UploadPanel({
  items,
  onAdd,
  onClear,
}: {
  items: UploadItem[];
  onAdd: (files: File[]) => void;
  onClear: () => void;
}) {
  const [over, setOver] = useState(false);

  useEffect(() => {
    const dragOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const dragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false);
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setOver(false);
      onAdd(Array.from(event.dataTransfer!.files));
    };
    window.addEventListener("dragover", dragOver);
    window.addEventListener("dragleave", dragLeave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", dragOver);
      window.removeEventListener("dragleave", dragLeave);
      window.removeEventListener("drop", drop);
    };
  }, [onAdd]);

  return (
    <section aria-label="Upload" className="py-3">
      <label
        className={`flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-3 text-center text-sm focus-within:border-sky-400 ${
          over ? "border-sky-400 bg-sky-950" : "border-zinc-800 hover:border-zinc-600"
        }`}
      >
        <Upload aria-hidden className="size-5 text-sky-400" />
        <span>Drop files here or choose files</span>
        <input
          type="file"
          multiple
          aria-label="Choose files to upload"
          className="sr-only"
          onChange={(event) => {
            onAdd(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </label>
      <UploadItems items={items} />
      {items.some(isFinished) && (
        <button type="button" onClick={onClear} className={`${secondary} mt-2`}>
          Clear finished
        </button>
      )}
    </section>
  );
}
