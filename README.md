<div align="center">

<img src="apps/desktop/src-tauri/icons/icon.png" alt="Fenix icon" width="180" />

# Fenix

**Sleep, recovery and strain from your Garmin watch, in one dark and simple Mac app.**

[![CI](https://github.com/samuelyvars/fenix/actions/workflows/ci.yml/badge.svg)](https://github.com/samuelyvars/fenix/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-17d39a)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.9.0-17d39a)](#)
[![macOS](https://img.shields.io/badge/macOS-app-000000?logo=apple&logoColor=white)](#requirements)
[![Tauri](https://img.shields.io/badge/Tauri-2.13-24c8db?logo=tauri&logoColor=white)](https://tauri.app)
[![Svelte](https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=white)](https://svelte.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![SQLite](https://img.shields.io/badge/SQLite-local-0f80cc?logo=sqlite&logoColor=white)](#your-data)

</div>

<p align="center">
  <img src="docs/screenshots/home.png" alt="Home: the Sleep, Recovery and Strain rings, AI-generated messages, the day on a timeline and the health markers against their usual range" width="100%" />
</p>
<p align="center">
  <img src="docs/screenshots/health.png" alt="Health: HRV, resting heart rate, breathing, sleep, stress and steps over the last 7 days against their normal range" width="49%" />
  <img src="docs/screenshots/sleep.png" alt="Sleep: hours slept out of the need, sleep debt, bedtime and stages" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/recovery.png" alt="Recovery: the score and what it is made of, each measure against its usual range" width="49%" />
  <img src="docs/screenshots/strain.png" alt="Strain: the day's effort from 0 to 21 and its trend" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/plan.png" alt="Plan: the week so far against a usual week, each session ticked by the watch or by hand, intensity" width="49%" />
  <img src="docs/screenshots/activity.png" alt="Activity: a trail run with its map, pace on flat ground and heart rate zones" width="49%" />
</p>
<p align="center"><sub>Screenshots use made-up data.</sub></p>

---

Fenix turns what your Garmin watch records into three daily scores, health markers read against your own normal,
and a training plan you can follow week by week. It is built for runners, road and trail, and runs on your Mac only:
no Fenix account or hosted server. Bring your own Garmin key and, optionally, a GPT or Claude account for written advice.

> [!IMPORTANT]
> Fenix is a personal project shared as is. It is not a medical device: its scores and messages are not medical advice.

## Features

- 🌙 **Sleep**: hours against your need, stages, regularity and when to go to bed tonight
- 🩺 **Health**: HRV, resting heart rate, breathing, sleep, stress and steps against your own normal range, sleep debt, and what moves your HRV
- 💚 **Recovery**: a score from 0 to 100, from HRV, sleep, training load, resting heart rate and stress, plus your heart rate through the day
- ⚡ **Strain**: the day's effort from 0 to 21, with a target that follows your recovery
- 🏃 **Activities**: search, map, satellite view, heart rate zones, charts, laps and best efforts
- ⛰️ **Trail ready**: grade-adjusted pace, climbing and descending speed, effort-km
- 📈 **Fitness**: fitness, fatigue, form and load ratio over your whole history
- 📅 **Plan**: sessions planned against done, the week so far against a usual week, a tick on every session (by the watch when it recorded the run, else by hand), and an estimated finish time for each goal race
- ✨ **AI messages**: advice on your day, your week and your sessions, and a debrief of each run, written from your own data
- 🤖 **AI coach**: an MCP server lets ChatGPT (Codex) or Claude Desktop read your data and write your plan
- 🔋 **Always up to date**: syncs every 30 minutes from the menu bar
- 🔒 **Local storage**: Garmin history and training plans are stored in a database on your Mac

## The three scores

| Score | Scale | Question it answers | Made from |
| ----- | ----- | ------------------- | --------- |
| 🟣 **Sleep** | 0 to 100 % | Did I sleep enough? | Time asleep against Garmin's estimated need |
| 🟢 **Recovery** | 0 to 100 % | Am I ready today? | HRV, sleep, training load, resting heart rate, stress |
| 🔵 **Strain** | 0 to 21 | How hard was my day? | Training load of the day's activities |

Every figure is compared with **your own normal range**, where 8 of your last readings out of 10 fall, not with an average person.

> [!NOTE]
> No night recorded? Recovery still works from your training load, and says it is partial.

The formulas are in [How Fenix works](docs/how-it-works.md).

## Build requirements

These are needed when compiling from source. The installed Mac app includes the MCP server and its Node runtime.

| Component | Minimum version | Notes |
| --------- | --------------- | ----- |
| Garmin Connect | | an account and a [Personal API key](https://connect.garmin.com/app/settings/personalApiToken) |
| Node.js   | **24**          | check with `node --version` |
| Rust      | stable          | install via [rustup](https://rustup.rs) |
| Xcode Command Line Tools | | `xcode-select --install` |
| ChatGPT / Codex CLI | recent version | optional, for GPT messages and the coach: [install](https://learn.chatgpt.com/docs/cli), then sign in with `codex login` |
| Claude Desktop / Claude Code | recent version | optional, [Claude Desktop](https://claude.com/download) for MCP and [Claude Code](https://code.claude.com/docs/en/setup) for daily messages (`claude auth login`) |

## Install

```bash
git clone https://github.com/samuelyvars/fenix.git
cd fenix
npm install
npm run app:install
```

The script builds the app (including the standalone MCP executable) and installs it in `/Applications/Fenix.app`.

### First launch

Fenix opens a setup assistant when you start it for the first time:

1. Create your [Garmin Personal API key](https://connect.garmin.com/app/settings/personalApiToken), paste it in Fenix, and test the connection. Add its expiry date if you want a renewal reminder.
2. Optionally connect ChatGPT or Claude Desktop to the built-in coach, choose your daily message provider (Auto, GPT or Claude), and enable AI messages.
3. Open the dashboard and let Fenix import your Garmin history.

You can revisit the assistant from **Settings → Setup assistant** at any time.

### Connect the coach (optional)

Open Fenix **Settings → AI & coach** and click **Connect** for ChatGPT / Codex or Claude Desktop. The app registers the server embedded in Fenix.app under the name `Fenix`. The Mac app ships with its own local MCP runtime, so the coach works without a Node installation or source checkout.

In the ChatGPT desktop app, open **Settings → MCP servers**, check that `Fenix` is enabled, and select **Restart** if needed. Start a local Codex chat and ask *"How am I doing today?"* or *"Plan my week"*. The same server is available in the Codex CLI.
For Claude Desktop, quit and reopen Claude after connecting, then start a local chat. For Claude Code, see [the coach's tools](docs/coach.md).

## Your data

Fenix stores Garmin data and plans on your Mac. When you use the coach, data requested in your chat is sent to its AI provider. Daily messages (enabled in Settings) use GPT-6.1 Terra through the signed-in Codex CLI or the latest Claude Sonnet through the local Claude Code CLI, both at high reasoning effort. Auto follows the connected coach, with GPT first when both are ready. Each generation sends the day’s facts to the selected provider. The local MCP server uses stdio and has no public endpoint. Maps are downloaded from OpenFreeMap and IGN.

| What | Where |
|---|---|
| Personal API key | `~/.config/garmin/connect-personal-api-key` (mode 600). Editable in Settings |
| SQLite database | `~/Library/Application Support/fr.fenix.desktop/fenix.db` (WAL mode) |
| Database backups | `~/Library/Application Support/fr.fenix.desktop/backups/` (mode 600) |
| Log file | `~/Library/Logs/fr.fenix.desktop/Fenix.log`: what happened and when, no health data |

The key expires after 30 days to 1 year. To restore a backup, see [Background work](docs/how-it-works.md#background-work).

## Development

```bash
npm run dev           # run the app with hot reload
npm run check         # type-check everything
npm test              # core and MCP tests
npm run db:generate   # after changing the database schema
npm run sync          # sync from the terminal
npm run demo          # a separate "Fenix Demo" app with a fictional runner (scripts/demo)
```

The demo app has its own data folder (`.demo/`), never syncs with Garmin, and uses a stand-in for the Codex CLI:
use it to check a change on screen or take screenshots. GitHub Actions runs the tests, the type checks and
`cargo clippy` on every push.

## Project structure

```
fenix/
├── apps/desktop/              # the Mac app
│   ├── src/routes/            # one folder per screen (SvelteKit)
│   ├── src/lib/               # components, charts, sync and background work
│   └── src-tauri/             # native side: menu bar, backups (Rust + Tauri)
├── packages/core/             # all the logic, independent of the app
│   └── src/
│       ├── garmin/            # Garmin Connect client
│       ├── sync/              # health import, history then recent days
│       ├── activities/        # activities and FIT files
│       ├── day/               # everything about one day, for the screens
│       ├── health/            # normal ranges, sleep habits, what moves the HRV
│       ├── readiness/         # recovery score and advice
│       ├── metrics/           # strain, fitness, trail, records
│       ├── plan/              # sessions, matched with activities
│       ├── insights/          # messages of the day, written by GPT
│       └── db/                # SQLite schema and migrations
├── packages/mcp/              # MCP server for ChatGPT, Codex and Claude
├── scripts/                   # app and MCP install, terminal sync
└── docs/                      # how it works, coach, Garmin API notes
```

`core` does not know where it runs: it is given a `fetch` and a SQLite driver. The app, the MCP server and
the tests share it, and an iPhone app could too.

## Contributing

Ideas, bug reports and pull requests are welcome: see [Contributing](CONTRIBUTING.md). The demo app lets you work on
Fenix without a Garmin account. To report a security issue, see [Security](SECURITY.md).

## License

[MIT](LICENSE). Fenix is not affiliated with Garmin, WHOOP, OpenAI or Anthropic.

## Credits

Maps by [OpenFreeMap](https://openfreemap.org) and [OpenStreetMap](https://www.openstreetmap.org/copyright),
aerial photos by [IGN](https://geoservices.ign.fr). Built with [Tauri](https://tauri.app),
[Svelte](https://svelte.dev), [MapLibre](https://maplibre.org) and [Drizzle](https://orm.drizzle.team).

