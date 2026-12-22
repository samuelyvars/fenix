// Read / write settings (settings table, JSON-encoded values).

import { eq } from "drizzle-orm";
import type { Db } from "./driver.ts";
import type { HeartRateProfile } from "../sync/parse.ts";
import type { AiPreference } from "../insights/providers.ts";
import { settings } from "./schema.ts";

/** Known settings and their types. */
export type Settings = {
  /** Whether the first-launch setup has been completed or skipped. */
  onboardingComplete: boolean;
  /** Expiry date of the Personal API key (YYYY-MM-DD), entered by the user. */
  apiKeyExpiresOn: string;
  /** Last Garmin token obtained (JWT, valid 24 h). */
  garminToken: string;
  /** Result of the last connection check. */
  lastConnectionCheck: { at: string; ok: boolean; message: string };
  /** First day with Garmin data (YYYY-MM-DD), found by the history backfill. */
  historyStart: string;
  /** Heart rate profile used by Garmin (max, threshold, resting HR, zones), refreshed weekly. */
  heartRateProfile: HeartRateProfile;
  /** Result of the last sync. */
  lastSync: { at: string; ok: boolean; message: string; requests: number };
  /** AI messages: on unless turned off, and what the runner wants it to know about them. */
  insights: { enabled: boolean; about: string; provider?: AiPreference };
  /** Result of the last attempt to write them, with the facts it was for. */
  lastInsights: { at: string; ok: boolean; message: string; basis: string };
};

export async function getSetting<K extends keyof Settings>(db: Db, key: K): Promise<Settings[K] | null> {
  const rows = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key));
  return rows[0] ? (JSON.parse(rows[0].value) as Settings[K]) : null;
}

export async function setSetting<K extends keyof Settings>(db: Db, key: K, value: Settings[K]): Promise<void> {
  const json = JSON.stringify(value);
  const updatedAt = new Date().toISOString();
  await db
    .insert(settings)
    .values({ key, value: json, updatedAt })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt } });
}

export async function deleteSetting(db: Db, key: keyof Settings): Promise<void> {
  await db.delete(settings).where(eq(settings.key, key));
}
