// Planned sessions and goal races: reads for the screens, writes for the MCP server.

import { and, asc, eq, gte, inArray, isNotNull, lte, max, sql } from "drizzle-orm";
import { writeAll, type Db, type Write } from "../db/driver.ts";
import { goalRace, plannedSession } from "../db/schema.ts";
import { daysBetween } from "../sync/dates.ts";

export type PlannedSession = typeof plannedSession.$inferSelect;
export type NewSession = Omit<typeof plannedSession.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type GoalRace = typeof goalRace.$inferSelect;
export type NewGoalRace = Omit<typeof goalRace.$inferInsert, "id" | "createdAt" | "updatedAt">;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const stamp = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

function checkDate(d: string | undefined) {
  if (d !== undefined && (!DATE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`)))) throw new Error(`Invalid date "${d}": expected YYYY-MM-DD`);
}
function checkPositive(fields: Record<string, number | null | undefined>) {
  for (const [k, v] of Object.entries(fields)) if (v != null && !(v >= 0)) throw new Error(`${k} must be a positive number`);
}

/** Planned sessions between two dates (inclusive), by date then id. */
export async function listPlanned(db: Db, start: string, end: string): Promise<PlannedSession[]> {
  return db.select().from(plannedSession).where(and(gte(plannedSession.date, start), lte(plannedSession.date, end))).orderBy(asc(plannedSession.date), asc(plannedSession.id));
}

/**
 * Creates sessions; with `replace`, first deletes the sessions already planned on their dates. Returns the new ids.
 * A session marked done by hand stays done when the same kind is planned again that day.
 * All in one transaction: the old sessions are never gone without the new ones.
 */
export async function createSessions(db: Db, sessions: NewSession[], replace = false): Promise<number[]> {
  for (const s of sessions) {
    checkDate(s.date);
    checkPositive({ distanceM: s.distanceM, durationS: s.durationS, elevationGainM: s.elevationGainM });
  }
  if (!sessions.length) return [];
  const writes: Write[] = [];
  let marked: PlannedSession[] = [];
  if (replace) {
    const sameDays = inArray(plannedSession.date, [...new Set(sessions.map((s) => s.date))]);
    marked = await db.select().from(plannedSession).where(and(sameDays, isNotNull(plannedSession.doneAt)));
    writes.push(db.delete(plannedSession).where(sameDays));
  }
  // Ids given here (a batch returns no rows), after any ever used: advice is kept by session id.
  const [[used = 0] = []] = await db.all<[number]>(sql`SELECT seq FROM sqlite_sequence WHERE name = 'planned_session'`);
  const top = Math.max(used, (await db.select({ id: max(plannedSession.id) }).from(plannedSession))[0]?.id ?? 0);
  const ids = sessions.map((_, i) => top + 1 + i);
  sessions.forEach((s, i) => {
    const doneAt = marked.find((m) => m.date === s.date && m.kind === s.kind)?.doneAt;
    writes.push(db.insert(plannedSession).values({ id: ids[i], doneAt, ...s }));
  });
  await writeAll(db, writes);
  return ids;
}

/** Changes some fields of a session. Returns the updated session, or null if it does not exist. */
export async function updateSession(db: Db, id: number, patch: Partial<NewSession>): Promise<PlannedSession | null> {
  checkDate(patch.date);
  checkPositive({ distanceM: patch.distanceM, durationS: patch.durationS, elevationGainM: patch.elevationGainM });
  const fields = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  if (Object.keys(fields).length) await db.update(plannedSession).set({ ...fields, updatedAt: stamp }).where(eq(plannedSession.id, id));
  return (await db.select().from(plannedSession).where(eq(plannedSession.id, id)))[0] ?? null;
}

/** Marks a session done by hand, or takes the mark back. */
export const markSession = (db: Db, id: number, done: boolean) => updateSession(db, id, { doneAt: done ? new Date().toISOString() : null });

/** Deletes sessions by id, or all sessions between two dates. Returns how many were deleted. */
export async function deleteSessions(db: Db, by: { ids?: number[]; start?: string; end?: string }): Promise<number> {
  const where = by.ids?.length
    ? inArray(plannedSession.id, by.ids)
    : by.start && by.end
      ? (checkDate(by.start), checkDate(by.end), and(gte(plannedSession.date, by.start), lte(plannedSession.date, by.end)))
      : null;
  if (!where) throw new Error("Give ids, or a start and end date");
  const gone = await db.select({ id: plannedSession.id }).from(plannedSession).where(where);
  if (gone.length) await db.delete(plannedSession).where(where);
  return gone.length;
}

/** Goal races by date; from `from` on when given. */
export async function listGoalRaces(db: Db, from?: string): Promise<GoalRace[]> {
  return db.select().from(goalRace).where(from ? gte(goalRace.date, from) : undefined).orderBy(asc(goalRace.date));
}

/** Creates a race (without id) or updates one (with id). Returns the race, or null if the id does not exist. */
export async function saveGoalRace(db: Db, race: Partial<NewGoalRace> & { id?: number }): Promise<GoalRace | null> {
  checkDate(race.date);
  checkPositive({ distanceM: race.distanceM, elevationGainM: race.elevationGainM, targetTimeS: race.targetTimeS });
  const { id, ...fields } = race;
  if (id == null) {
    if (!fields.name || !fields.date || !fields.sport) throw new Error("A new race needs a name, a date and a sport");
    const created = await db.insert(goalRace).values(fields as NewGoalRace).returning({ id: goalRace.id });
    return (await db.select().from(goalRace).where(eq(goalRace.id, created[0]!.id)))[0]!;
  }
  const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  if (Object.keys(set).length) await db.update(goalRace).set({ ...set, updatedAt: stamp }).where(eq(goalRace.id, id));
  return (await db.select().from(goalRace).where(eq(goalRace.id, id)))[0] ?? null;
}

export async function deleteGoalRace(db: Db, id: number): Promise<boolean> {
  const found = await db.select({ id: goalRace.id }).from(goalRace).where(eq(goalRace.id, id));
  if (found.length) await db.delete(goalRace).where(eq(goalRace.id, id));
  return found.length > 0;
}

/** Next race on or after `today` (A races first when on the same day), with the days left. */
export async function nextGoalRace(db: Db, today: string): Promise<(GoalRace & { daysLeft: number }) | null> {
  const races = await listGoalRaces(db, today);
  const r = races.sort((a, b) => a.date.localeCompare(b.date) || a.priority.localeCompare(b.priority))[0];
  return r ? { ...r, daysLeft: daysBetween(today, r.date) } : null;
}
