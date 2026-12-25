"use client";

import type { Category, FileSummary } from "@tgcv/shared";
import { LogOut } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, type Api } from "../lib/api";
import { createBusy } from "../lib/busy";
import { detectFaces } from "../lib/faces";
import { createLeaveGuard } from "../lib/leave-guard";
import { createUploadQueue, isFinished } from "../lib/queue";
import { makeThumbnail } from "../lib/thumbnail";
import { uploadFile } from "../lib/upload";
import { buildZip } from "../lib/zip";
import { FileBrowser } from "./FileBrowser";
import { PhotosSection } from "./PhotosSection";
import { ConfirmDelete, SelectionBar } from "./SelectionBar";
import { Tabs } from "./Tabs";
import { iconButton } from "./ui";
import { UploadPanel } from "./UploadPanel";

const message = (error: unknown) => (error instanceof Error ? error.message : "Something failed.");

function save(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // Some browsers read the blob only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export function Library({ api, onSignedOut }: { api: Api; onSignedOut: () => void }) {
  const [tab, setTab] = useState<Category>("files");
  const [queue] = useState(() =>
    createUploadQueue((file, onProgress, signal) =>
      uploadFile(file, { api, makeThumbnail, detectFaces, onProgress, signal }),
    ),
  );
  const items = useSyncExternalStore(queue.subscribe, queue.items, queue.items);
  const [selection, setSelection] = useState<ReadonlyMap<string, FileSummary>>(new Map());
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState<FileSummary[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tasks] = useState(() => createBusy(setBusy));
  const [error, setError] = useState<string | null>(null);
  const downloads = useRef(new AbortController());
  const [leaveGuard] = useState(createLeaveGuard);

  // Each new file in the library reloads the listing.
  const version = items.filter((item) => item.stage === "done").length;
  const uploading = items.some((item) => !isFinished(item));

  useEffect(() => {
    const abort = new AbortController();
    downloads.current = abort;
    return () => {
      abort.abort();
      queue.stop();
    };
  }, [queue]);

  useEffect(() => {
    if (!uploading) return;
    window.addEventListener("beforeunload", leaveGuard.warn);
    return () => window.removeEventListener("beforeunload", leaveGuard.warn);
  }, [uploading, leaveGuard]);

  const toggle = (file: FileSummary) => {
    setError(null);
    setSelection((current) => {
      const next = new Map(current);
      if (!next.delete(file.id)) next.set(file.id, file);
      return next;
    });
  };

  async function run(label: string, action: (progress: (label: string) => void) => Promise<void>) {
    try {
      await tasks.run(label, (progress) => {
        setError(null);
        return action(progress);
      });
    } catch (failure) {
      setError(message(failure));
    }
  }

  const download = (files: FileSummary[]) =>
    run("Preparing download…", async (progress) => {
      if (files.length === 1) {
        const link = await api.downloadLink(files[0]!.id);
        leaveGuard.allow(() => window.location.assign(api.signedUrl(link.path)));
        return;
      }
      const zip = await buildZip(files, api, {
        signal: downloads.current.signal,
        onProgress: (done) => progress(`Zipping ${done} of ${files.length}…`),
      });
      save(zip, "cloud-vault.zip");
    });

  const remove = (files: FileSummary[]) =>
    run("Deleting…", async () => {
      setConfirming(null);
      for (const { id } of files) {
        await api.deleteFile(id).catch((failure: unknown) => {
          // Already gone, perhaps deleted by someone else.
          if (!(failure instanceof ApiError && failure.status === 404)) throw failure;
        });
        setDeleted((current) => new Set(current).add(id));
        setSelection((current) => {
          const next = new Map(current);
          next.delete(id);
          return next;
        });
      }
    });

  const add = useCallback((files: File[]) => queue.add(files), [queue]);
  const selected = [...selection.values()];
  const browser = {
    api,
    version,
    deleted,
    busy: busy !== null,
    selected: new Set(selection.keys()),
    onToggle: toggle,
    onDownload: (file: FileSummary) => void download([file]),
    onDelete: (file: FileSummary) => setConfirming([file]),
  };

  return (
    <div className={selected.length || busy || error ? "pb-40" : "pb-8"}>
      <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950">
        <div className="mx-auto max-w-5xl px-4">
          <div className="flex items-center justify-between py-1">
            <h1 className="text-lg font-semibold">Cloud Vault</h1>
            <button
              type="button"
              aria-label="Sign out"
              className={iconButton}
              onClick={() => api.logout().then(onSignedOut, (failure) => setError(message(failure)))}
            >
              <LogOut aria-hidden className="size-4" />
            </button>
          </div>
          <Tabs active={tab} onSelect={setTab} />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4">
        <UploadPanel items={items} onAdd={add} onClear={queue.clearFinished} />
        <div id="tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === "photos" ? (
            <PhotosSection key={tab} {...browser} />
          ) : (
            <FileBrowser key={tab} category={tab} {...browser} />
          )}
        </div>
      </main>
      <SelectionBar
        files={selected}
        busy={busy}
        error={error}
        onDownload={() => void download(selected)}
        onDelete={() => setConfirming(selected)}
        onClear={() => {
          setSelection(new Map());
          setError(null);
        }}
      />
      {confirming && (
        <ConfirmDelete
          files={confirming}
          onConfirm={() => void remove(confirming)}
          onCancel={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
