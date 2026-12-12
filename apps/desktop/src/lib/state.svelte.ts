// State shared across screens.

import { localToday } from "@fenix/core";

export const appState = $state({
  /** Current local date: changes at midnight while the app stays open. */
  today: localToday(),
  /** Expiry date of the Personal API key (YYYY-MM-DD). */
  keyExpiresOn: null as string | null,
  /** Database opening error, if any. */
  dbError: null as string | null,
});
