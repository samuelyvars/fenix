# Contributing to Fenix

Thanks for your interest. Fenix is a small, personal-first project: issues and pull requests are welcome,
and a short issue before a large change saves everyone time.

## Set up

You need macOS, Node.js 24, Rust (stable) and the Xcode Command Line Tools: see [Install](README.md#install).
On Windows, see [On Windows](README.md#on-windows); the demo app only runs on macOS.

```bash
npm install
npm run demo      # a separate "Fenix Demo" app with a fictional runner: no Garmin account needed
npm run dev       # the real app with hot reload (needs a Garmin Personal API key)
```

The demo app has its own data folder (`.demo/`), never syncs with Garmin, and uses a stand-in for Claude Code.
Use it to check a change on screen and to take screenshots.

## Before you open a pull request

```bash
npm run check     # type checks (core, MCP server, app)
npm test          # core and MCP tests
cd apps/desktop/src-tauri && cargo fmt --check && cargo clippy -- -D warnings && cargo test
```

GitHub Actions runs the same on every pull request.

- **One change per pull request**, with a short description of what it does and why. A screenshot from the demo app helps for anything visible.
- **Database:** change `packages/core/src/db/schema.ts`, then run `npm run db:generate`. Migrations must keep existing data.
- **Logic goes in `packages/core`**, which knows nothing about the app: the app, the MCP server and the tests share it.
- **Style:** the code, the interface and the docs are in English, in plain words. Comments say why, not what.
  The look (colours, cards, motion) is described in [How Fenix works](docs/how-it-works.md#screens).

## Privacy

Fenix handles health data. In anything you commit (code, tests, fixtures, screenshots, issues):

- **No real data**: tests use synthetic fixtures, screenshots come from the demo app.
- **No keys or tokens**: the Garmin key lives in `~/.config/garmin/`, never in the repository.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
