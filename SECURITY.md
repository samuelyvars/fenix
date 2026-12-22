# Security

Fenix stores data in a local database on your Mac. When GPT messages or the MCP coach are used, the relevant data is sent to OpenAI through your account.
The parts worth a careful look are the Garmin key (`~/.config/garmin/`), the local database and its backups,
the MCP server that ChatGPT desktop or Codex starts, and the call to Codex CLI for the messages.

## Reporting a vulnerability

Please do not open a public issue. Use [GitHub's private vulnerability reporting](https://github.com/samuelyvars/fenix/security/advisories/new)
with the steps to reproduce and what an attacker could do. You will get an answer within a week.
