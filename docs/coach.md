# Coach (MCP server)

[← Back to the README](../README.md)

`packages/mcp` is a local MCP server for Claude (stdio). It reads the app's database and writes only the plan:
planned sessions and goal races. Health and activity data only come from Garmin, through the app's sync.

- **Connect:** open Settings in Fenix and click Connect under Fenix MCP. The first-launch setup offers the same action. Fenix registers the embedded stdio executable as `Fenix` in the Claude Desktop local configuration using the actual database path. No Node installation or source checkout is needed to run it. Fully quit and reopen Claude Desktop, then start a local chat.
- **Disconnect:** use the same Settings card to remove Fenix's registration. The app and its database remain available. Developers can still use `npm run mcp:install` or `npm run mcp` from the checkout.
- **Privacy:** it runs on your computer with no listening network port. Tool results used in a chat are sent to the model. Claude on the web does not read this local MCP configuration.
- **Schema:** only the app changes it (after a backup). If the server says the database is not up to date, open the app once.
- **Database:** the app's, or `FENIX_DB`. Both processes share it (WAL mode, 5 s busy timeout); the app reloads its screens when its window gets the focus back.

To use the same local coach in Claude Code, you can import the Claude Desktop registration with `claude mcp add-from-claude-desktop --scope user`, or register the installed server directly:

```bash
claude mcp add --transport stdio --scope user Fenix --env "FENIX_DB=$HOME/Library/Application Support/fr.fenix.desktop/fenix.db" -- /Applications/Fenix.app/Contents/MacOS/fenix-mcp
```

On Windows, in Command Prompt:

```bat
claude mcp add --transport stdio --scope user Fenix --env "FENIX_DB=%USERPROFILE%\.fenix\fenix.db" -- "%LOCALAPPDATA%\Fenix\fenix-mcp.exe"
```

Daily messages and the MCP coach are independent. For daily messages Claude Code must be installed and authenticated separately (using Anthropic's own sign-in or supported API key authentication). The `sonnet` model alias selects the current Sonnet for that account (Sonnet 5.6 on current Claude Code; keep the CLI up to date).

| Tool | Does |
|---|---|
| `get_today` | Readiness and its factors, advice, load, today's sessions (with an adaptation when readiness is not high), next race |
| `get_athlete_profile` | Heart rate zones, VO2 max, weekly averages (4 and 12 weeks), intensity split, road and trail records |
| `get_training_load` | Daily load, fitness, fatigue, form, load ratio; weekly totals |
| `get_health` | Day by day: readiness, sleep, HRV, resting HR, stress, Body Battery |
| `list_activities`, `get_activity` | Activities; one in detail (zones, laps, best efforts, drift, climbing) |
| `get_week` | Planned vs done for a week |
| `list_goal_races` | Goal races, days left and an estimated finish at today's form |
| `plan_sessions`, `update_session`, `delete_sessions` | Write planned sessions (shown on Home and Plan) |
| `save_goal_race`, `delete_goal_race` | Write goal races |

- **Planned vs done:** each activity is matched to at most one session of the same day (runs with runs, other sports with other).
  A session is done from 80 % of its planned distance (or time), partial below, missed when its day passed without a match.
  A session the watch did not record (gym…) is done once marked by hand, in the app or by the Coach (`update_session`, `done`); it adds no load.
- Sessions are not sent to the watch: Garmin's Personal API is read-only.
