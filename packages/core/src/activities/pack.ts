// How an activity's FIT file and track are kept: deflated, then base64 (the SQL plugin only carries text).
// About a third of the plain size; reading back takes a few milliseconds.
// Rows written before packing existed are packed at the next sync (packTracks), then the file is compacted.

import { eq, sql } from "drizzle-orm";
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import type { Db } from "../db/driver.ts";
import { activityTrack } from "../db/schema.ts";
import { fromBase64, toBase64, type Track } from "./fit.ts";

export const packBytes = (bytes: Uint8Array) => toBase64(deflateSync(bytes, { level: 9 }));
export const packTrack = (track: Track) => packBytes(strToU8(JSON.stringify(track)));

/** The FIT file of a row, plain. */
export const unpackFit = (fit: string, packed: boolean) => (packed ? inflateSync(fromBase64(fit)) : fromBase64(fit));

/** The track of a row, null if it has none. */
export function unpackTrack(row: { track: string | null; packed: boolean }): Track | null {
  if (!row.track) return null;
  return JSON.parse(row.packed ? strFromU8(inflateSync(fromBase64(row.track))) : row.track) as Track;
}

/** Packs the rows stored plain, one at a time (tracks are large). Returns how many. */
export async function packTracks(db: Db): Promise<number> {
  const todo = await db.select({ id: activityTrack.activityId }).from(activityTrack).where(eq(activityTrack.packed, false));
  for (const { id } of todo) {
    const row = (await db.select({ fit: activityTrack.fit, track: activityTrack.track }).from(activityTrack).where(eq(activityTrack.activityId, id)))[0];
    if (!row) continue;
    await db
      .update(activityTrack)
      .set({ fit: row.fit && packBytes(fromBase64(row.fit)), track: row.track && packBytes(strToU8(row.track)), packed: true })
      .where(eq(activityTrack.activityId, id));
  }
  // The space freed stays inside the file until it is rewritten. Busy (the MCP server reading): the space
  // is reused by later writes anyway, and backups are compact copies.
  if (todo.length) await db.run(sql`VACUUM`).catch(() => {});
  return todo.length;
}
