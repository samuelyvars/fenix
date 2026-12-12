// The day shown on Home, Sleep, Recovery and Strain: shared, so moving between them keeps it.

import { addDays, loadDay, type DayView } from "@fenix/core";
import { isTauri } from "@tauri-apps/api/core";
import { getDb } from "./db";
import { errorMessage } from "./format";
import { appState } from "./state.svelte";
import { syncStatus } from "./sync.svelte";

/** null follows today, across midnight too. */
const viewed = $state({ date: null as string | null });

export const viewedDate = () => viewed.date ?? appState.today;

export function showDay(date: string) {
  viewed.date = date >= appState.today ? null : date;
}
export const moveDay = (n: number) => showDay(addDays(viewedDate(), n));

/** Loads the viewed day, again after each sync. Call while a component starts. */
export function watchDay(): { readonly view: DayView | null } {
  let view = $state.raw<DayView | null>(null);
  $effect(() => {
    const [date, today] = [viewedDate(), appState.today];
    void syncStatus.version;
    if (!isTauri()) return;
    let stale = false;
    getDb()
      .then(({ db }) => loadDay(db, date, today))
      .then((v) => { if (!stale) view = v; })
      .catch((e) => (appState.dbError = errorMessage(e)));
    return () => (stale = true);
  });
  return { get view() { return view; } };
}

const TONES = { good: "var(--color-good)", warn: "var(--color-warn)", bad: "var(--color-bad)" } as const;
/** Colour of a recovery band, grey without a score. */
export const bandColor = (tone: keyof typeof TONES | undefined) => (tone ? TONES[tone] : "var(--color-faint)");
