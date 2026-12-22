// Health datasets synced from the Personal API: endpoint, maximum date range per call
// (checked against the live API) and how a response maps to table rows.

import { isNotNull } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { Db } from "../db/driver.ts";
import { bodyBattery, dailySummary, heartRateDay, hrv, sleep, vo2max } from "../db/schema.ts";
import type { GarminClient } from "../garmin/client.ts";
import { parseBodyBattery, parseDailySummary, parseHeartRateDay, parseHrv, parseSleep, parseVo2max } from "./parse.ts";

export type DatasetId = "daily_summary" | "sleep" | "hrv" | "body_battery" | "vo2max" | "heart_rate";

type Item = { date: string; raw: unknown };
type Row = { date: string } & Record<string, unknown>;

export type Dataset = {
  id: DatasetId;
  label: string;
  endpoint: string;
  /** Maximum number of days per call. */
  maxDays: number;
  /** Day-by-day datasets (maxDays 1) only. */
  dayByDay?: {
    /** Days worth a request: the others are skipped without one. */
    wanted(db: Db): Promise<Set<string>>;
    /** History requests per sync at most: a long history comes over several syncs. */
    historyPerSync: number;
    /** The history stops after this many requests in a row came back empty: Garmin only keeps the data for a while. */
    stopAfterEmpty: number;
  };
  table: SQLiteTable & { date: any };
  /** Calls Garmin for [start, end] and splits the response into one item per day. */
  fetch(client: Pick<GarminClient, "get">, start: string, end: string): Promise<Item[]>;
  /** Rows of one item (none if the day has no data). */
  parse(raw: unknown): Row[];
};

const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const byDate = (items: any[], dateOf: (x: any) => unknown): Item[] =>
  items.flatMap((raw) => {
    const date = dateOf(raw);
    return typeof date === "string" && date ? [{ date, raw }] : [];
  });
const one = <T extends Row>(r: T | null): Row[] => (r ? [r] : []);

export const DATASETS: Dataset[] = [
  {
    id: "daily_summary",
    label: "Daily summaries",
    endpoint: "/usersummary-service/v2/dailysummaries",
    maxDays: 365,
    table: dailySummary,
    async fetch(client, startDate, endDate) {
      const r = await client.get<{ data?: unknown[] }>(this.endpoint, { startDate, endDate });
      return byDate(list(r.data?.data), (x) => x?.calendarDate);
    },
    parse: (raw) => one(parseDailySummary(raw as any)),
  },
  {
    id: "sleep",
    label: "Sleep",
    endpoint: "/sleep-service/sleep/dailySleepSummariesByDate",
    maxDays: 31,
    table: sleep,
    async fetch(client, startDate, endDate) {
      const r = await client.get(this.endpoint, { startDate, endDate });
      return byDate(list(r.data), (x) => x?.calendarDate);
    },
    parse: (raw) => one(parseSleep(raw as any)),
  },
  {
    id: "hrv",
    label: "HRV",
    endpoint: "/hrv-service/hrv/daily",
    maxDays: 60,
    table: hrv,
    async fetch(client, start, end) {
      // 204 (no content) when the range has no reading.
      const r = await client.get<{ hrvSummaries?: unknown[] }>(`${this.endpoint}/${start}/${end}`);
      return byDate(list(r.data?.hrvSummaries), (x) => x?.calendarDate);
    },
    parse: (raw) => one(parseHrv(raw as any)),
  },
  {
    id: "body_battery",
    label: "Body Battery",
    endpoint: "/wellness-service/wellness/bodyBattery/reports/daily",
    maxDays: 31,
    table: bodyBattery,
    async fetch(client, startDate, endDate) {
      const r = await client.get(this.endpoint, { startDate, endDate });
      return byDate(list(r.data), (x) => x?.date);
    },
    parse: (raw) => one(parseBodyBattery(raw as any)),
  },
  {
    id: "vo2max",
    label: "VO2 max",
    endpoint: "/metrics-service/metrics/maxmet/daily",
    maxDays: 60,
    table: vo2max,
    async fetch(client, start, end) {
      const r = await client.get(`${this.endpoint}/${start}/${end}`);
      return byDate(list(r.data), (x) => x?.generic?.calendarDate ?? x?.cycling?.calendarDate);
    },
    parse: (raw) => parseVo2max(raw as any),
  },
  {
    id: "heart_rate",
    label: "Heart rate",
    endpoint: "/wellness-service/wellness/dailyHeartRate",
    maxDays: 1,
    dayByDay: {
      // Days the watch measured a heart rate, from the daily summaries (synced first).
      async wanted(db) {
        const rows = await db.select({ date: dailySummary.date }).from(dailySummary).where(isNotNull(dailySummary.hrMax));
        return new Set(rows.map((r) => r.date));
      },
      historyPerSync: 60,
      stopAfterEmpty: 10,
    },
    table: heartRateDay,
    async fetch(client, date) {
      const r = await client.get(this.endpoint, { date });
      // A day without readings counts as empty, so the history knows when Garmin has none left.
      return byDate([r.data], (x) => x?.calendarDate).filter((i) => parseHeartRateDay(i.raw as any));
    },
    parse: (raw) => one(parseHeartRateDay(raw as any)),
  },
];
