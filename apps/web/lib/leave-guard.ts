/**
 * The "leave this page?" warning while uploads run. A download is a navigation that stays on the
 * page, but the browser cannot know that beforehand, so it has to be let through.
 */
export function createLeaveGuard() {
  let allowed = 0;
  return {
    warn(event: Pick<Event, "preventDefault">) {
      if (allowed === 0) event.preventDefault();
    },
    allow(navigate: () => void) {
      allowed++;
      setTimeout(() => allowed--, 1000);
      navigate();
    },
  };
}
