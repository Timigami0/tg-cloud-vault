import type { Category } from "@tgcv/shared";
import { Archive, Files, Film, Image as ImageIcon } from "lucide-react";
import type { KeyboardEvent } from "react";

const TABS = [
  { id: "files", label: "Files", Icon: Files },
  { id: "photos", label: "Photos", Icon: ImageIcon },
  { id: "videos", label: "Videos", Icon: Film },
  { id: "zipped", label: "Zipped", Icon: Archive },
] as const satisfies { id: Category; label: string; Icon: unknown }[];

export function nextTab(active: Category, key: string): Category | null {
  const at = TABS.findIndex((tab) => tab.id === active);
  const to: Record<string, number> = {
    ArrowRight: at + 1,
    ArrowLeft: at - 1,
    Home: 0,
    End: TABS.length - 1,
  };
  const index = to[key];
  return index === undefined ? null : TABS[(index + TABS.length) % TABS.length]!.id;
}

export function Tabs({ active, onSelect }: { active: Category; onSelect: (tab: Category) => void }) {
  function onKeyDown(event: KeyboardEvent) {
    const next = nextTab(active, event.key);
    if (!next) return;
    event.preventDefault();
    onSelect(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  return (
    <div role="tablist" aria-label="Library" onKeyDown={onKeyDown} className="grid grid-cols-4">
      {TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          id={`tab-${id}`}
          type="button"
          role="tab"
          aria-selected={id === active}
          aria-controls="tabpanel"
          tabIndex={id === active ? 0 : -1}
          onClick={() => onSelect(id)}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 border-b-2 py-1 text-xs font-medium sm:flex-row sm:gap-2 sm:text-sm ${
            id === active
              ? "border-sky-400 text-sky-300"
              : "border-transparent text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <Icon aria-hidden className="size-4" />
          {label}
        </button>
      ))}
    </div>
  );
}
