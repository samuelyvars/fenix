// When to sync by itself. Decided from the clock at each heartbeat of the app, not with a long timer:
// timers stop while the Mac sleeps, so a late sync is caught up right after waking.

export const SYNC_EVERY_MS = 30 * 60_000;
/** Sooner after a failure: often no network yet just after waking. */
export const RETRY_AFTER_MS = 5 * 60_000;

/** `lastAttempt`: start of the last sync (epoch ms), null if none since launch. `ok`: whether it succeeded. */
export function syncDue(now: number, lastAttempt: number | null, ok: boolean): boolean {
  if (lastAttempt === null || lastAttempt > now) return true; // never, or the clock went back
  return now - lastAttempt >= (ok ? SYNC_EVERY_MS : RETRY_AFTER_MS);
}
