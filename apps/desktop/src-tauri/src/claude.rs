// Runs Claude Code (`claude -p`) to write the messages of the day (packages/core/src/insights).
// Only the facts and the prompt go in: no tools, no MCP servers, no settings or hooks, no session saved.
// The answer (Claude Code's JSON output) goes back to the web side as it is.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::Manager;

/// Where the installers put `claude`: an app started from Finder has no shell PATH to find it.
const PLACES: [&str; 4] = [".local/bin/claude", ".claude/local/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"];
const TIMEOUT: Duration = Duration::from_secs(180);

fn find(home: &Path) -> Option<PathBuf> {
    PLACES.iter().map(|p| home.join(p)).find(|p| p.is_file())
}

#[tauri::command]
pub async fn run_claude(app: tauri::AppHandle, system: String, prompt: String, schema: String, model: String) -> Result<String, String> {
    let home = app.path().home_dir().map_err(|e| format!("Home folder not found: {e}"))?;
    // A folder of its own, so that no project's CLAUDE.md is read.
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || run(&home, &dir, &system, &prompt, &schema, &model))
        .await
        .map_err(|e| e.to_string())?
}

fn run(home: &Path, dir: &Path, system: &str, prompt: &str, schema: &str, model: &str) -> Result<String, String> {
    let bin = find(home).ok_or("Claude Code not found: install it from claude.com/claude-code, then sign in once in Terminal.")?;
    let mut child = Command::new(bin)
        .args(["-p", "--output-format", "json", "--model", model, "--tools", "", "--strict-mcp-config"])
        .args(["--setting-sources", "", "--no-session-persistence", "--system-prompt", system, "--json-schema", schema])
        .current_dir(dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start Claude Code: {e}"))?;
    child.stdin.take().ok_or("No input to Claude Code")?.write_all(prompt.as_bytes()).map_err(|e| e.to_string())?;

    // Read both outputs while it runs, so that a full pipe never blocks it.
    let reader = |mut r: Box<dyn Read + Send>| {
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = r.read_to_string(&mut s);
            s
        })
    };
    let out = reader(Box::new(child.stdout.take().ok_or("No output from Claude Code")?));
    let err = reader(Box::new(child.stderr.take().ok_or("No output from Claude Code")?));

    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if started.elapsed() > TIMEOUT {
            let _ = child.kill();
            return Err("Claude Code took more than 3 minutes: stopped.".into());
        }
        std::thread::sleep(Duration::from_millis(200));
    };
    let (out, err) = (out.join().unwrap_or_default(), err.join().unwrap_or_default());
    // Errors such as "not signed in" come as JSON on stdout, with a failure status: the web side reads them.
    if out.trim().is_empty() {
        let said = err.trim();
        return Err(if said.is_empty() { format!("Claude Code stopped ({status}).") } else { format!("Claude Code: {said}") });
    }
    Ok(out)
}
