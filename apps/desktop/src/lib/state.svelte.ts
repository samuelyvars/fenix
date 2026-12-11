// State shared across screens (refreshed by Settings).
export const appState = $state({
  /** Expiry date of the Personal API key (YYYY-MM-DD). */
  keyExpiresOn: null as string | null,
  /** Database opening error, if any. */
  dbError: null as string | null,
});
