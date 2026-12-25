"use client";

import type { PersonSummary } from "@tgcv/shared";
import { ArrowLeft, User } from "lucide-react";
import { useCallback, useState } from "react";
import { BrowseStatus } from "./BrowseStatus";
import type { BrowserProps } from "./FileBrowser";
import { MediaGrid } from "./MediaGrid";
import { iconButton, primary, secondary } from "./ui";
import { useFileList } from "./useFileList";
import { usePeople } from "./usePeople";

const label = ({ name }: PersonSummary) => name ?? "Unnamed";
const photos = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;
/** Unnamed people are told apart by their photo counts. */
const described = (person: PersonSummary) =>
  person.name ?? `Unnamed (${photos(person.photoCount)})`;

function Cover({ person }: { person: PersonSummary }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!person.thumbnailUrl || failed === person.thumbnailUrl) {
    return (
      <span className="flex size-full items-center justify-center">
        <User aria-hidden className="size-8 text-zinc-600" />
      </span>
    );
  }
  return (
    // A presigned R2 address that changes on each listing, so next/image could not cache it.
    <img
      src={person.thumbnailUrl}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(person.thumbnailUrl)}
      className="size-full object-cover"
    />
  );
}

export function PeopleGrid({
  people,
  onPick,
}: {
  people: PersonSummary[];
  onPick: (person: PersonSummary) => void;
}) {
  return (
    <ul className="grid grid-cols-3 gap-3 py-2 sm:grid-cols-4 lg:grid-cols-6">
      {people.map((person) => (
        <li key={person.id} className="min-w-0">
          <button
            type="button"
            onClick={() => onPick(person)}
            className="block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <span className="block aspect-square overflow-hidden rounded-lg bg-zinc-900">
              <Cover person={person} />
            </span>
            <span className="mt-1 block truncate text-sm font-medium">{label(person)}</span>
            <span className="block text-xs text-zinc-500">{photos(person.photoCount)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function PersonHeader({
  person,
  canMerge,
  merging,
  onBack,
  onRename,
  onToggleMerge,
}: {
  person: PersonSummary;
  canMerge: boolean;
  merging: boolean;
  onBack: () => void;
  onRename: (name: string | null) => void;
  onToggleMerge: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2 py-2">
      <button type="button" onClick={onBack} aria-label="Back to people" className={iconButton}>
        <ArrowLeft aria-hidden className="size-4" />
      </button>
      <form
        className="flex min-w-0 flex-1 items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
          onRename(name || null);
        }}
      >
        <span className="min-w-0 flex-1">
          <label htmlFor="person-name" className="block text-xs text-zinc-500">
            Name
          </label>
          <input
            // A new default shows once the saved name comes back.
            key={person.name ?? ""}
            id="person-name"
            name="name"
            defaultValue={person.name ?? ""}
            maxLength={100}
            placeholder="Unnamed"
            autoComplete="off"
            className="min-h-11 w-full rounded-lg bg-zinc-900 px-3 text-base focus-visible:outline-2 focus-visible:outline-sky-400"
          />
        </span>
        <button type="submit" className={primary}>
          Save
        </button>
      </form>
      {canMerge && (
        <button type="button" onClick={onToggleMerge} aria-expanded={merging} className={secondary}>
          {merging ? "Cancel merge" : "Merge…"}
        </button>
      )}
    </div>
  );
}

export function ConfirmMerge({
  target,
  source,
  onConfirm,
  onCancel,
}: {
  target: PersonSummary;
  source: PersonSummary;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="merge-title"
        className="w-full max-w-sm rounded-xl bg-zinc-900 p-5"
      >
        <h2 id="merge-title" className="font-semibold break-words">
          Merge {described(source)} into {described(target)}?
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Their photos are shown together from then on. This cannot be undone.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" autoFocus onClick={onCancel} className={secondary}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={primary}>
            Merge
          </button>
        </div>
      </div>
    </div>
  );
}

function PersonPhotos({
  personId, api, version, deleted, selected, onToggle,
}: BrowserProps & { personId: string }) {
  const list = useCallback(
    (cursor?: string) => api.personFiles(personId, cursor),
    [api, personId],
  );
  const { files, hasMore, loading, error, retry, loadMore } = useFileList(list, version);
  const shown = files.filter((file) => !deleted.has(file.id));
  return (
    <>
      <MediaGrid files={shown} selected={selected} onToggle={onToggle} />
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

/** The grid of people, or one person's photos. */
export function People(props: BrowserProps) {
  const { api, version, deleted } = props;
  // Counts change with uploads and deletes alike.
  const { people, loading, error, reload } = usePeople(api, `${version}:${deleted.size}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [source, setSource] = useState<PersonSummary | null>(null);
  const [merges, setMerges] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);

  const open = (id: string | null) => {
    setOpenId(id);
    setMerging(false);
    setSource(null);
    setFailure(null);
  };

  async function change(action: () => Promise<void>) {
    setFailure(null);
    try {
      await action();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Something failed.");
    }
    await reload();
  }

  const status = (
    <BrowseStatus
      count={people.length}
      loading={loading && people.length === 0}
      error={error}
      hasMore={false}
      onRetry={() => void reload()}
      onLoadMore={() => {}}
    />
  );
  if (openId === null) {
    return (
      <>
        <PeopleGrid people={people} onPick={(person) => open(person.id)} />
        {status}
      </>
    );
  }

  const person = people.find(({ id }) => id === openId);
  if (!person) {
    return (
      <div className="py-6 text-center">
        {status}
        <button type="button" onClick={() => open(null)} className={secondary}>
          Back to people
        </button>
      </div>
    );
  }
  const others = people.filter(({ id }) => id !== openId);
  return (
    <>
      <PersonHeader
        key={person.id}
        person={person}
        canMerge={others.length > 0}
        merging={merging}
        onBack={() => open(null)}
        onRename={(name) => void change(() => api.renamePerson(person.id, name))}
        onToggleMerge={() => setMerging(!merging)}
      />
      {failure && (
        <p role="alert" className="py-1 text-sm text-red-400">
          {failure}
        </p>
      )}
      {merging ? (
        <>
          <h2 className="pt-2 text-sm text-zinc-400">Who is the same person as this one?</h2>
          <PeopleGrid people={others} onPick={setSource} />
        </>
      ) : (
        // Remounted after a merge: the new photos belong all through the list.
        <PersonPhotos key={`${person.id}:${merges}`} personId={person.id} {...props} />
      )}
      {source && (
        <ConfirmMerge
          target={person}
          source={source}
          onCancel={() => setSource(null)}
          onConfirm={() => {
            setSource(null);
            setMerging(false);
            void change(async () => {
              await api.mergePeople(person.id, source.id);
              setMerges((count) => count + 1);
            });
          }}
        />
      )}
    </>
  );
}
