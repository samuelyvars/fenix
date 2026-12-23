<div align="center">

<img src="apps/desktop/src-tauri/icons/icon.png" alt="Fenix icon" width="180" />

# Fenix

**Sleep, recovery and strain from your Garmin watch, in one dark and simple app for Mac and Windows.**

[![License: MIT](https://img.shields.io/badge/license-MIT-17d39a)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.9.0-17d39a)](apps/desktop/package.json)
[![macOS](https://img.shields.io/badge/macOS-app-000000?logo=apple&logoColor=white)](#install)
[![Windows](https://img.shields.io/badge/Windows-app-0078d4)](#on-windows)
[![Tauri](https://img.shields.io/badge/Tauri-2.13-24c8db?logo=tauri&logoColor=white)](https://tauri.app)
[![Svelte](https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=white)](https://svelte.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![SQLite](https://img.shields.io/badge/SQLite-local-0f80cc?logo=sqlite&logoColor=white)](#your-data)

</div>

<p align="center">
  <img src="docs/screenshots/home.png" alt="Home: the Sleep, Recovery and Strain rings, messages written by Claude, the day on a timeline and the health markers against their usual range" width="100%" />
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
<p align="center"><sub>The runner in these screenshots is fictional: they come from the demo app.</sub></p>

---

Fenix turns what your Garmin watch records into three daily scores, health markers read against your own normal,
and a training plan you can follow week by week. It is built for runners, road and trail.

It runs on your computer only, with no Fenix account and no server. You bring your own Garmin key and, if you want written
advice and a coach that plans your weeks, your own Claude account.

**Contents:** [Features](#features) · [The three scores](#the-three-scores) · [Try the demo](#try-the-demo) · [Install](#install) ·
[Connect Claude](#connect-claude-optional) · [Your data](#your-data) · [Development](#development)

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
- ✨ **Messages from Claude** (optional): advice on your day, your week and your sessions, and a debrief of each run, written from your own data
- 🤖 **Claude as a coach** (optional): an MCP server lets Claude Desktop read your data and write your plan
- 🔋 **Always up to date**: syncs every 30 minutes, even with the window closed
- 🔒 **Local storage**: Garmin history and training plans are stored in a database on your computer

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

## Try the demo

No Garmin watch? The demo is a separate app, "Fenix Demo", with a fictional runner. It only runs on a Mac for now. Do steps 1 and 2 of the
[install](#install), then:

```bash
npm run demo
```

The messages are pre-written: open **Settings** and click **Write now** to fill them in.

## Install

There is no ready-made download yet: you build the app on your computer with a few commands, once.

**You need** a Mac with a recent macOS (or a [Windows PC](#on-windows)) and, for your own data, a Garmin watch synced with Garmin Connect.

### 1. Install the tools

Open **Terminal** and install what is missing:

| Tool | How to get it | Check |
| ---- | ------------- | ----- |
| Xcode Command Line Tools | `xcode-select --install` | `xcode-select -p` prints a path |
| Node.js **24** or later | [nodejs.org](https://nodejs.org/en/download) | `node --version` |
| Rust (stable) | [rustup.rs](https://rustup.rs), then open a new Terminal window | `cargo --version` |

### 2. Download Fenix

```bash
git clone https://github.com/samuelyvars/fenix.git
cd fenix
npm install
```

### 3. Build and install the app

```bash
npm run app:install
```

The first build takes several minutes. It puts Fenix in your Applications folder and opens it.
Once installed, the app no longer needs Node.js, Rust or this folder.

### 4. Connect Garmin

A setup assistant opens on the first launch:

1. Create a [Personal API key](https://connect.garmin.com/app/settings/personalApiToken) on Garmin Connect.
2. Paste it in Fenix and click **Save**: Fenix checks the connection.
3. Choose whether to connect Claude now, later or never, then open the dashboard.

Your history is imported in the background, in a few minutes. After that, Fenix syncs every 30 minutes, even with its window
closed: it stays in the menu bar. The key expires after 30 days to 1 year, depending on what you chose on Garmin's side. Enter its
expiry date in **Settings** to get a reminder.

### Update or remove Fenix

To update, run this in the `fenix` folder. Your data stays in place, and is backed up before any change to the database.

```bash
git pull && npm install && npm run app:install
```

To remove it, click **Disconnect** under Fenix MCP in Settings if you connected Claude, quit Fenix from the menu bar, and move it
from Applications to the Trash. Your data stays in the folders listed under [Your data](#your-data) until you delete them.

### On Windows

Windows support is new and has had little testing: please [report](https://github.com/samuelyvars/fenix/issues) what does not work.
You need Windows 10 or 11. Follow the steps above in **Command Prompt** instead of Terminal, with these differences:

- **Tools:** instead of the Xcode Command Line Tools, install [Git](https://git-scm.com/download/win) and the
  [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with "Desktop development with C++".
- **Install or update:** use `app:install:windows` instead of `app:install`. If Claude Desktop is open, quit and reopen it afterwards.
- **Window closed:** Fenix stays in the system tray, next to the clock. Point at its icon to see the day's recovery.
- **Remove:** uninstall Fenix from the Windows settings.

### If something goes wrong

| Problem | Fix |
| ------- | --- |
| `cargo` or `node`: command not found | Open a new Terminal window after installing Rust or Node.js |
| The build stops on a linker or `xcrun` error | Run `xcode-select --install`, then build again |
| Garmin does not answer (error 502, 503 or 504) | Its key service is down at times: try again a few minutes later |
| No sleep or HRV | They only exist for nights when you wear the watch. Recovery then rests on your training load |
| Anything else | Look at the [log file](#your-data), or [open an issue](https://github.com/samuelyvars/fenix/issues) |

## Connect Claude (optional)

Everything except the written advice works without Claude. There are two independent parts, both with your own Claude account:

| | What it does | What it needs |
|---|---|---|
| **Coach** | You chat with Claude, which reads your data and writes your plan | [Claude Desktop](https://claude.com/download) |
| **Daily messages** | Advice shown in Fenix, updated after a sync | [Claude Code](https://code.claude.com/docs/en/setup), signed in |

**Coach.** In Fenix, open **Settings**, click **Connect** under Fenix MCP, then quit and reopen Claude Desktop. Ask
*"How am I doing today?"* or *"Plan my week"*. The tools Claude gets, and how to use them from Claude Code, are in
[Coach](docs/coach.md).

**Daily messages.** Install Claude Code, sign in with the command below, then turn on **Automatic generation** in
**Settings**. Each update counts in your Claude usage.

```bash
claude auth login
```

## Your data

Your Garmin history and your plan are stored in a database on your computer. What leaves it:

- **Garmin**: Fenix signs in with your key and downloads your data. It never writes anything there.
- **Claude**, only if you connect it: the daily messages send the facts of the day to Anthropic, and the coach sends the data Claude looks up during your chat.
- **Maps**: the area of an activity you open is downloaded from OpenFreeMap, or IGN for the satellite view.

| What | Where |
|---|---|
| Personal API key | `~/.config/garmin/connect-personal-api-key` (mode 600). Editable in Settings |
| SQLite database | `~/Library/Application Support/fr.fenix.desktop/fenix.db` (WAL mode) |
| Database backups | `~/Library/Application Support/fr.fenix.desktop/backups/` (mode 600) |
| Log file | `~/Library/Logs/fr.fenix.desktop/Fenix.log`: what happened and when, no health data |

On Windows, the key is in the same place under `%USERPROFILE%`, the database and its backups are in `%USERPROFILE%\.fenix`,
and the log file is `%LOCALAPPDATA%\fr.fenix.desktop\logs\Fenix.log`. Your Windows account protects them.

To restore a backup, see [Background work](docs/how-it-works.md#background-work).

## Development

```bash
npm run dev           # run the app with hot reload
npm run check         # type-check everything
npm test              # core and MCP tests
npm run db:generate   # after changing the database schema
npm run sync          # sync from the terminal
npm run demo          # a separate "Fenix Demo" app with a fictional runner (scripts/demo), on a Mac
```

The demo app has its own data folder (`.demo/`), never syncs with Garmin, and uses a stand-in for Claude Code:
use it to check a change on screen or take screenshots. GitHub Actions runs the tests, the type checks and the
Rust checks on every push.

## Project structure

```
fenix/
├── apps/desktop/              # the Mac and Windows app
│   ├── src/routes/            # one folder per screen (SvelteKit)
│   ├── src/lib/               # components, charts, sync and background work
│   └── src-tauri/             # native side: menu bar, backups, Claude (Rust + Tauri)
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
│       ├── insights/          # messages of the day, written by Claude
│       └── db/                # SQLite schema and migrations
├── packages/mcp/              # MCP server for Claude
├── scripts/                   # app install, demo app, MCP build, terminal sync
└── docs/                      # how it works, coach, Garmin API notes
```

`core` does not know where it runs: it is given a `fetch` and a SQLite driver. The app, the MCP server and the tests share it.

## Contributing

Ideas, bug reports and pull requests are welcome: see [Contributing](CONTRIBUTING.md). The demo app lets you work on
Fenix without a Garmin account. To report a security issue, see [Security](SECURITY.md).

## License

[MIT](LICENSE). Fenix is not affiliated with Garmin, WHOOP or Anthropic.

## Credits

Maps by [OpenFreeMap](https://openfreemap.org) and [OpenStreetMap](https://www.openstreetmap.org/copyright),
aerial photos by [IGN](https://geoservices.ign.fr). Built with [Tauri](https://tauri.app),
[Svelte](https://svelte.dev), [MapLibre](https://maplibre.org) and [Drizzle](https://orm.drizzle.team).

