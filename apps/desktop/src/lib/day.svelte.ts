// The day shown on Home, Sleep, Recovery and Strain: shared, so moving between them keeps it.

import { addDays, loadDay, type DayView, type Readiness } from "@fenix/core";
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

/** Why a recovery score is partial, in a few words ("" when it is not). */
export function partialNote(r: Readiness): string {
  if (r.score == null || r.coverage >= 1) return "";
  if (!r.night) return "no night recorded";
  const word = (l: string) => (l === l.toUpperCase() ? l : l[0]!.toLowerCase() + l.slice(1));
  const missing = r.factors.filter((f) => f.score == null).map((f) => word(f.label));
  return missing.length ? `without ${missing.join(", ")}` : "partial";
}

const TONES = { good: "var(--color-good)", warn: "var(--color-warn)", bad: "var(--color-bad)" } as const;
/** Colour of a recovery band, grey without a score. */
export const bandColor = (tone: keyof typeof TONES | undefined) => (tone ? TONES[tone] : "var(--color-faint)");
