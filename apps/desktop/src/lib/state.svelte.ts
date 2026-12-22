// State shared across screens.

import { localToday } from "@fenix/core";

/** Demo build (scripts/demo): fictional data, never synced with Garmin. */
export const DEMO = import.meta.env.VITE_DEMO === "1";

export const appState = $state({
  showOnboarding: false,
  /** Current local date: changes at midnight while the app stays open. */
  today: localToday(),
  /** Background of the activity maps, kept from one activity to the next. */
  mapBase: "map" as "map" | "satellite",
  /** Expiry date of the Personal API key (YYYY-MM-DD). */
  keyExpiresOn: null as string | null,
  /** Database opening error, if any. */
  dbError: null as string | null,
});
