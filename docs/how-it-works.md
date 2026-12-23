# How Fenix works

[← Back to the README](../README.md)

What is synced, how each score is computed and what runs in the background.
The MCP server has its own page: [coach.md](coach.md).
Notes on the Garmin API are in [garmin-api.md](garmin-api.md).

## Health sync

`packages/core/src/sync/` imports daily summaries, sleep, HRV, Body Battery, VO2 max, heart rate through the day and the heart rate profile.

- **First run:** imports the whole history, about 80 requests in under 2 minutes.
  - Daily summaries go back year by year until two empty years; that sets where the history starts.
  - The other datasets go back to that date, in chunks that respect Garmin's range limits.
  - The import saves its position after each chunk, so it resumes where it stopped.
  - Heart rate through the day comes one day per request: only for days the daily summary shows a heart rate, 60 at most per sync,
    and back to the first 10 worn days in a row without data (Garmin keeps it for a few months).
- **Then:** on launch and every 30 minutes (window closed or not), only the last 3 days: about 10 requests, 10 seconds at one request per second.
  The result says how many new activities came in, or "Up to date".
  Sleep and HRV are finalised after waking up, and Garmin can correct a day afterwards.
- One row per day (or night) that has data; a missing day has no row, never zeros.
  Each raw response is kept in `raw_payload`, one per endpoint and day.

## Activities

`packages/core/src/activities/` imports activities after the health data.

- **List:** every activity from Garmin's activity list (distance, time, elevation, heart rate, load, training effect, time in zones).
- **FIT file:** downloaded once per activity, decoded with Garmin's official FIT SDK into a 1 Hz track (position, altitude, heart rate, speed, cadence, power) and laps.
  The raw file is kept, so a better decoder can run again later without new downloads.
  File and track are stored deflated (`activities/pack.ts`): about a third of their plain size. Rows from before
  are packed at the next sync, then the database file is compacted (`VACUUM`).
- **First run:** one request per activity (about 1 to 2 minutes for 75 activities). Then about one request per sync, plus one per new activity.
- The perceived effort entered on the watch is not imported: it was not filled in reliably.
- Maps use [OpenFreeMap](https://openfreemap.org) tiles and, for the satellite view (France only), [IGN](https://geoservices.ign.fr) aerial photos: both free, no key. Everything else works offline.

## Screens

Three scores, each on a ring with its own colour: **Sleep** (violet), **Recovery** (green, yellow or red) and **Strain** (blue).

| Screen | Shows |
|---|---|
| Home | The three rings, advice, the day on a timeline (night, Body Battery, activities), the day's sessions, health markers, last 7 days, next race |
| Health | Each marker's last 7 days against its normal range, with its course over 30 days to a year; sleep debt and regularity, stress, VO2 max, what moves the HRV |
| Sleep, Recovery, Strain | One day in detail, then trends over 30 days to the whole history |
| Activities, Plan | Activities one by one; planned vs done for a week |

- **Any day:** the arrows at the top of the first four screens move through the days. `loadDay` (`packages/core/src/day`) gathers everything about one.
- **Normal range** (`packages/core/src/health/range.ts`): next to a figure, a bar shows where it sits in the runner's own
  usual range, where 8 readings out of 10 fall (10th to 90th percentile, at least ±a few % of the median). It is taken from
  the last 60 readings within a year, from 5: nights are not always recorded, so a fixed number of days could say too little.
  Green or orange outside the range, for better or worse; breathing up at night counts as worse (an early sign of illness).
  Training volume is compared with the training days of the last 30 days instead.
- **Health screen** (`health/overview.ts`): the markers average the last 7 days, against the range of the readings before.
  "What moves your HRV" compares the next-morning HRV after a condition (early to bed, a hard day, more stress than usual…)
  with the other nights of the year, from 5 nights on each side. It shows what goes together, not a cause.
- **Charts** draw daily readings as dots under their 7-day average, over the normal range where there is one.
- **Look:** near black, white and gray, on cards of dark glass. Soft colours, only for data: a screen wears the colour of its score. Tokens are in `apps/desktop/src/app.css`, chart colours in `src/lib/charts/palette.ts`.
  Fonts (Avenir Next, DIN Alternate) come with macOS and iOS; Windows uses its own (Segoe UI, Bahnschrift).
- **Motion:** under a second, and only to show what changed: cards rise in, rings and bars fill, charts draw a new period, the selected tab glides. The Claude icon next to its messages folds and opens now and then, and without a pause while Claude writes. Plain CSS, tokens in `app.css`; the macOS setting "Reduce motion" turns it off.

## Strain

From 0 to 21: `21 × (1 − e^(−load / 180))`, with the day's Garmin training load. Each point is harder to earn than the last; a load of 170 gives about 13.
Only recorded activities count. The lighter arc on the ring is the range that suits the day's recovery: 14 to 18 when high, 8 to 14 when medium, 0 to 8 when low.

## Recovery

A daily score from 0 to 100, computed in `packages/core/src/readiness` (called readiness in the code and the MCP server).
Each factor is compared with your own normal of the last 90 days; a missing factor is left out and the others are scaled up.

| Factor | Weight | Measured as |
|---|---|---|
| HRV | 30 | Last night's ln(rMSSD) vs the usual, as a z-score (needs 7 nights in 90 days) |
| Sleep | 25 | Duration vs Garmin's estimated need, averaged with Garmin's sleep score |
| Training load | 20 | Form this morning; lowered when the load ratio is above 1.3; never below 10 |
| Resting HR | 15 | Last night's value vs the usual, in bpm (needs 5 nights) |
| Stress | 10 | Yesterday's average vs the usual, only when the watch was worn 12 h or more |

- **Bands:** ready from 67, moderate from 34, low below.
- **Without a recorded night** the score rests on training load (and stress): it is marked partial.
- **Heart rate through the day:** every 2 minutes while the watch was worn, activities shaded behind, below the score. Shown only on days with readings.
- **Rules** (not shown in the app: a baseline for Claude, and the advice the MCP server gives): the type of session for the day, a bedtime from the usual wake-up time (median of the last 30 recorded nights) and Garmin's sleep need (+30 min after a low score or heavy load), stress, and a reminder to wear the watch at night.
- **Claude's messages** (`packages/core/src/insights`): the only advice in the app, written from the facts and marked with the Claude icon. When a current message should appear but is unavailable, the app explains its status and links to Settings.

  | Where | Message |
  |---|---|
  | Home | Today's training, tonight's bedtime, the training load card, the day's sessions to adapt, and an alert when something needs attention (rare) |
  | Health | The markers against their usual range, sleep habits, what moves the HRV |
  | Sleep | The last nights against the week, tonight's bedtime |
  | Recovery, Strain | What drives the score; the day's effort against its target |
  | Plan | The week against its plan (a review from Saturday), the sessions of the next days to adapt |
  | Activity | A debrief: against the session planned and the runner's similar runs, laps included |

  - **When:** after a sync, only if the facts changed: a new night or score, an activity, the plan of the next days, what the runner wrote in Settings. A failure waits an hour before the same facts are tried again.
  - **How:** one call for all of them. The app runs Claude Code (`claude -p`) with the `sonnet` alias at high effort, in a private temporary directory, with no saved session and no tools or MCP servers. It sends the facts as JSON (`dayFacts`: today against the runner's usual values, the nights of the last week, strain and load, the plan and the week so far, the activities of today and yesterday in detail with their similar runs, the next race, the rules' advice and the messages of the last 3 days) with instructions and a JSON schema for the final answer.
  - **Needs:** a recent Claude Code, signed in (`claude auth login` in Terminal). Each update counts in your Claude usage. The app shows a warning when Claude Code is missing or writing fails.
  - **Storage:** messages are kept in the table `insight` by date and place: the day's on the day, the week's on its Monday, a session's or an activity's on its date. Session advice and alerts are written again each time, so what Claude no longer says goes. Messages an earlier version had written by another model stay in the table but are not shown.

## Metrics

`packages/core/src/metrics/` computes everything from the stored data, with no request to Garmin.

| Metric | How |
|---|---|
| Fitness, fatigue, form | 42-day and 7-day exponentially weighted averages of Garmin's training load (CTL, ATL); form = fitness − fatigue the morning before (TSB) |
| Load ratio | Last 7 days ÷ weekly average of the last 28 days; steady between 0.8 and 1.3. Shown from 4 training days in those 28 |
| Grade-adjusted pace | Per second, from the slope over ±25 m of altitude and a polynomial fit of Strava's grade-adjusted pace curve. Screens show Garmin's own value for whole activities |
| Best efforts | Fastest stretch of 1 km, 5 km, 10 km, half and full marathon inside each road run |
| Cardiac drift | Runs ≥ 60 min, after a 10-minute warm-up: grade-adjusted speed per heartbeat, 2nd half vs 1st. Read on steady road runs |
| Climbing, descending | Vertical speed (m/h) on slopes ≥ 8 %, pace on slopes ≤ −8 %, from 5 minutes on such slopes |
| Speed per heartbeat | Grade-adjusted speed ÷ average heart rate on steady road runs: rises as aerobic fitness improves |
| Pace in zone 2 | Grade-adjusted pace while heart rate is in Garmin's zone 2, from 10 minutes there |

Track metrics are stored in `activity_metrics` and computed again when `METRICS_VERSION` or the heart rate zones change.

### Race estimates

A finish time for each goal race at today's form, on Plan, Home and in the MCP server (`packages/core/src/plan/estimate.ts`).

1. **Effort-km:** the race's km + climbing / 100 (ITRA's rule: 100 m up costs about 1 km).
2. **Road form:** the fastest road best effort of 5 km or more in the last 6 months, carried to those effort-km with Riegel's formula (time ∝ distance^1.06), then adjusted by how VO2 max moved since that effort.
3. **Trail:** road form × the runner's trail factor: how much slower their trail runs of 2 h or more were than their road form at the time, median of the last year (1.15 without such a run).

Checked against real races: within about 5 %. No estimate without a road best effort in the last 6 months.

### Activity page

Two tabs: **Overview** (main figures, map, heart rate zones, charts) and **Stats** (every figure by theme: speed, time, heart rate, elevation, training effect, running form, power, energy, then best efforts and laps). Stats read Garmin's stored answer (`raw_payload`) for the figures that have no column; what was not measured is left out.

### Other sports

Runs and hikes are read in pace, everything else in km/h. Computed from the track when the activity is opened; nothing is stored.

| Sport | Shown |
|---|---|
| Team sports (football, rugby…) | Heatmap of the time spent on the pitch, top speed, sprints (above 20 km/h), distance above 15 km/h, time in each speed band, distance per minute |
| Skiing, snowboarding | Top speed, vertical drop, distance and time without the lifts, one line per run (a descent of at least 40 m) |

Skiing has only been tested on simulated tracks so far.

## Background work

Closing the window keeps Fenix in the menu bar, out of the Dock, with the day's recovery next to its icon.
On Windows, that is the system tray, with the recovery in the icon's tooltip.
Its menu shows the score, today's sessions and the last sync. "Quit Fenix" (or ⌘Q) really stops it.

- **Heartbeat:** the native side sends a `tick` every minute (macOS slows the timers of a hidden web view down), and
  `apps/desktop/src/lib/background.svelte.ts` does what is due: sync, backup, menu bar texts, new day.
- **Sync:** every 30 minutes, 5 after a failure. Decided from the clock, so it catches up after the Mac slept.
- **Open at login:** off by default, in Settings. The app then starts in the menu bar.
- **Writes that go together** (a chunk of days, a page of activities, Claude's answer, a plan replaced from the
  MCP server) run in one transaction (`writeAll`; in the app, `src-tauri/src/db.rs`): never half written, and the
  MCP server never reads a range in the middle of being replaced. Migrations do not: drizzle rebuilds tables with
  foreign keys off, which a transaction would ignore.
- **Log file:** `~/Library/Logs/fr.fenix.desktop/Fenix.log` (1 MB, 3 kept): syncs, Claude's messages, backups,
  errors. No health data.
- **Backups:** one a day (the last 3 are kept) and one before each schema change (only the last), written by SQLite
  (`VACUUM INTO`). They are on the same disk: they cover a bad migration or a deleted plan, not a lost Mac.

To restore a backup, quit Fenix (from the menu bar) and Claude Desktop, then in
`~/Library/Application Support/fr.fenix.desktop/`: move `fenix.db`, `fenix.db-wal` and `fenix.db-shm`
elsewhere, and copy the backup as `fenix.db`.

On Windows the database is in `%USERPROFILE%\.fenix\`, not in `AppData`: Windows gives Claude Desktop (a packaged app) a private
copy of the files it creates there, so the MCP server would not share SQLite's WAL file with Fenix.
