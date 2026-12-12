// Planned vs done: each activity is matched to at most one session of the same day.
// A session marked done by hand is done, with or without an activity.

import type { Activity } from "../activities/queries.ts";
import { KIND_INFO } from "./kinds.ts";
import type { PlannedSession } from "./queries.ts";

/** Share of the planned distance (or time) needed to count a session as done. */
export const DONE_RATIO = 0.8;

export type SessionStatus = "rest" | "done" | "partial" | "missed" | "today" | "upcoming";

export type SessionResult = {
  session: PlannedSession;
  activity: Activity | null;
  /** Done ÷ planned, on distance when planned, else on time. Null without a target or a match. */
  completion: number | null;
  status: SessionStatus;
};

const isRun = (sport: string) => sport === "road" || sport === "trail";
/** A run matches a run (road or trail, same sport preferred); other sessions match other activities. */
const compatible = (s: PlannedSession, a: Activity) => (isRun(s.sport) ? isRun(a.sport) : a.sport === "other");

function completionOf(s: PlannedSession, a: Activity): number | null {
  if (s.distanceM) return (a.distanceM ?? 0) / s.distanceM;
  if (s.durationS) return (a.movingS ?? a.durationS ?? 0) / s.durationS;
  return null;
}

/** Results of the sessions, and the activities that matched no session. */
export function matchPlan(sessions: PlannedSession[], activities: Activity[], today: string): { results: SessionResult[]; unplanned: Activity[] } {
  const free = new Set(activities);
  // Longest sessions pick first, so a long run is not matched to the short shake-out of the same day.
  const order = [...sessions].sort((a, b) => (b.distanceM ?? b.durationS ?? 0) - (a.distanceM ?? a.durationS ?? 0));
  const matched = new Map<PlannedSession, Activity>();
  for (const s of order) {
    if (KIND_INFO[s.kind].demand === "rest") continue;
    const candidates = [...free].filter((a) => a.date === s.date && compatible(s, a));
    const score = (a: Activity) => (a.sport === s.sport ? 0 : 1) * 1e9 + Math.abs((completionOf(s, a) ?? 1) - 1);
    const best = candidates.sort((x, y) => score(x) - score(y))[0];
    if (best) {
      matched.set(s, best);
      free.delete(best);
    }
  }
  const results = sessions.map((s): SessionResult => {
    const a = matched.get(s) ?? null;
    const completion = a ? completionOf(s, a) : null;
    let status: SessionStatus;
    if (KIND_INFO[s.kind].demand === "rest") status = "rest";
    else if (s.doneAt) status = "done";
    else if (a) status = completion == null || completion >= DONE_RATIO ? "done" : "partial";
    else status = s.date < today ? "missed" : s.date === today ? "today" : "upcoming";
    return { session: s, activity: a, completion, status };
  });
  return { results, unplanned: activities.filter((a) => free.has(a)) };
}
