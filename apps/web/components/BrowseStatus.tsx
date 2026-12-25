import { secondary } from "./ui";

interface Props {
  count: number;
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
}

/** What goes under a listing: loading, empty, failed, or more to load. */
export function BrowseStatus({ count, loading, error, hasMore, onRetry, onLoadMore }: Props) {
  if (error) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
        <p className="text-sm text-red-400">Could not load: {error}</p>
        <button type="button" onClick={onRetry} className={secondary}>
          Try again
        </button>
      </div>
    );
  }
  if (loading) {
    return (
      <p role="status" className="py-8 text-center text-sm text-zinc-400">
        Loading…
      </p>
    );
  }
  if (hasMore) {
    return (
      <div className="flex justify-center py-6">
        <button type="button" onClick={onLoadMore} className={secondary}>
          Load more
        </button>
      </div>
    );
  }
  if (count > 0) return null;
  return <p className="py-12 text-center text-sm text-zinc-500">Nothing here yet.</p>;
}
