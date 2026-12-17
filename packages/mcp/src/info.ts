export const SERVER_NAME = "fenix";
/** Display name. */
export const SERVER_TITLE = "Fenix";
export const SERVER_VERSION = "0.9.0";

/** Sent to Claude when it connects: what this server is and how to use it. */
export const INSTRUCTIONS = `Fenix holds one runner's Garmin data (road and trail running), synced by the Fenix app on their Mac.
- Start with get_today (readiness, advice, load, today's sessions, next race), then get_athlete_profile for context.
- Readiness is 0-100 (ready from 67, moderate from 34). It is partial when the watch was not worn at night (no sleep or HRV), and may then rest on training load alone. Say so when it matters.
- Dates are local, YYYY-MM-DD. Distances in km, paces in min/km.
- You can write the plan: planned sessions (plan_sessions, update_session, delete_sessions) and goal races (save_goal_race, delete_goal_race). They show in the app; nothing is sent to the watch.
- Sessions the watch did not record (gym…) are marked done in the app, or the runner tells you (update_session, done). They carry no load, so fitness, fatigue and Strain ignore them.
- Before rewriting existing planned sessions or deleting anything, show the runner what will change and get their OK.`;
