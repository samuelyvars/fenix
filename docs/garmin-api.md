# Garmin Connect Personal API

[← Back to the README](../README.md)

What Fenix relies on in Garmin's Personal API (`https://personal.connectapi.garmin.com`), checked against the live API.
Garmin publishes the full specification (OpenAPI, 28 endpoints) on its Swagger page for the Personal API.

## Authentication

- `POST /personalapitoken-service/personal-api/personal-api-key/token` with the header `Authorization: ApiKey <key>`.
- **The response is a plain-text JWT**, not JSON.
- The token is valid for 24 h (`iat` and `exp` claims) and there is no refresh token: request a new one with the key.
- Data calls send `Authorization: Bearer <token>`.
- The key is read from `~/.config/garmin/connect-personal-api-key` (mode 600). The token is cached in `.cache/token.jwt`.
- **The token service is sometimes down** (HTTP 504 for several minutes) while the data API keeps working.
  Always reuse the cached token rather than forcing a new one.

## What each endpoint returns

| Endpoint | Status | Notes |
|---|---|---|
| profile, heart rate zones, activity types (155) | 200 | Zones: `HR_MAX` method, with the max HR, threshold HR and resting HR Garmin uses |
| `usersummary/daily`, `v2/dailysummaries` | 200 | **Very rich**: steps, floors, min / max / resting HR, stress, Body Battery (min, max, charged, drained), respiration, intensity minutes, calories |
| steps / stress / hydration stats | 200 | |
| `dailySleep`, `dailySleepSummariesByDate` | 200 | Duration and stages (deep, light, REM, awake), sleep window, `sleepNeed`, **sleep score** (`sleepScores.overall`, on every recorded night). No hypnogram: `dailySleep` returns the same fields as the range endpoint |
| HRV (day and range) | 200 / **204** | 204 (empty) on days without a reading. Fields: `lastNightAvg`, `lastNight5MinHigh`, `weeklyAvg`, `baseline`, `status` |
| Body Battery (range) | 200 | Levels through the day can be missing on older days (empty readings). Daily min / max / charged / drained are in the daily summaries |
| intraday heart rate, SpO2 | 200 | Intraday series |
| VO2 max, fitness age | 200 | |
| weight, weight goals, food log | 200 | |
| menstrual cycle | 204 | Not applicable |
| activity list | 200 | 96 fields per activity, including training effect, power, running dynamics, `vO2MaxValue` |
| activity detail | 200 | `summaryDTO` holds **`activityTrainingLoad`**, **`avgGradeAdjustedSpeed` (GAP)**, power, running dynamics, laps (`splitSummaries`) |
| workout linked to an activity | 200 | Array, with empty content when the activity was not started from a workout |
| activity download | 200 | **ZIP containing a `.fit`** (≈ 90 KB compressed, 190 KB uncompressed for a run) |

Garmin's per-activity load and GAP are used as they are. Fenix only computes what is missing:
- fitness / fatigue / form (CTL / ATL / TSB) from Garmin's per-activity load;
- cardiac drift, vertical speed, effort-km, time in zones.

## Maximum date ranges (verified)

| Data | Documented limit | Tested |
|---|---|---|
| Daily summaries v2 | 1 year | OK over 365 days |
| Steps, stress | 28 days | **29 days → 400** |
| Sleep (summaries) | 31 days | 32 days accepted. We stick to 31 |
| Body Battery | 31 days | **32 days → 400** |
| Hydration | 31 days | not tested |
| Weight (`all`) | 364 days | not tested |
| HRV (range), VO2 max | not stated | 60 days OK |
| Activity list | 99 by default | `limit=200` accepted |

## Rate limits

About 120 requests in total, at 1 per second: **no 429**, and **no header** related to a rate limit (`rate`, `limit`, `retry`, `quota`).
We still keep 1 request per second, with increasing waits between retries on 429, 502, 503 or 504.

## Missing data

Sleep and HRV only exist for nights the watch is worn, and Garmin's HRV baseline needs about 3 weeks of regular nights.
So every score works with whatever data exists that day and says what is missing, and averages ignore missing days:
a day without a reading never counts as zero. A full import is about 400 requests, a few minutes for two years.

## Decisions

- **Max HR and threshold HR:** taken from the heart rate zones endpoint, editable in Settings. No need to estimate them.
- **Load:** Garmin's `activityTrainingLoad` is the reference.
- **Sync:**
  - daily summaries in 1-year chunks;
  - sleep and Body Battery in 31-day chunks;
  - steps and stress in 28-day chunks;
  - HRV and VO2 max in 60-day chunks;
  - activities: the list, then detail + linked workout + FIT for each new activity.
- **Storage:** raw responses are kept (`raw_payload`), along with each activity's ZIP or FIT file.
