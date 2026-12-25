/** One download or delete at a time, so one finishing cannot clear another's progress. */
export function createBusy(onChange: (label: string | null) => void) {
  let running = false;
  return {
    /** Resolves false, without running the action, if another one is still running. */
    async run(label: string, action: (progress: (label: string) => void) => Promise<void>) {
      if (running) return false;
      running = true;
      onChange(label);
      try {
        await action(onChange);
      } finally {
        running = false;
        onChange(null);
      }
      return true;
    },
  };
}
