"use client";

import { useState } from "react";
import { FileBrowser, type BrowserProps } from "./FileBrowser";
import { People } from "./People";
import { button } from "./ui";

const VIEWS = [
  { id: "all", label: "All photos" },
  { id: "people", label: "People" },
] as const;

/** Everything under the Photos tab. */
export function PhotosSection(props: BrowserProps) {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("all");
  return (
    <>
      <div role="group" aria-label="Photos view" className="flex gap-2 pb-2">
        {VIEWS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className={`${button} ${
              view === id ? "bg-sky-950 text-sky-300" : "text-zinc-400 hover:bg-zinc-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "all" ? <FileBrowser category="photos" {...props} /> : <People {...props} />}
    </>
  );
}
