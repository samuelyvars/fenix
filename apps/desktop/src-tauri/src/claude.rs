// Uses the locally installed Claude Code CLI, with no tools or saved conversation.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri::Manager;

pub(crate) fn find(home: &Path) -> Option<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    [
        ".local/bin/claude",
        ".claude/local/claude",
        "/opt/homebrew/bin/claude",
        "/usr/local/bin/claude",
    ]
    .iter()
    .map(|p| home.join(p))
    .chain(std::env::split_paths(&path).map(|p| p.join("claude")))
    .find(|p| p.is_file())
}

pub(crate) fn signed_in(bin: &Path) -> bool {
    Command::new(bin)
        .args(["auth", "status"])
        .output()
        .is_ok_and(|r| r.status.success())
}

#[tauri::command]
pub async fn run_claude(
    app: tauri::AppHandle,
    system: String,
    prompt: String,
    schema: String,
    model: String,
    effort: String,
) -> Result<String, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let bin = find(&home).ok_or("Install Claude Code and sign in to generate messages.")?;
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let child = Command::new(bin)
            .args(["-p", "--output-format", "json", "--model", &model, "--effort", &effort])
            .args(["--tools", "", "--strict-mcp-config", "--mcp-config", "{\"mcpServers\":{}}"])
            .args(["--setting-sources", "", "--no-session-persistence", "--system-prompt", &system, "--json-schema", &schema])
            .current_dir(dir.path())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Could not start Claude Code: {e}"))?;
        let (status, out, err) = crate::openai::run_process(child, prompt, "Claude Code")?;
        let value: serde_json::Value = serde_json::from_str(&out).unwrap_or_default();
        if !status.success() || value["is_error"].as_bool() == Some(true) {
            let details = format!("{out}\n{err}").to_lowercase();
            if ["not logged in", "not signed in", "authentication", "unauthorized", "invalid api key"].iter().any(|s| details.contains(s)) {
                return Err("Claude Code is not signed in or its session expired. Run claude auth login in Terminal.".into());
            }
            if ["rate limit", "usage limit", "quota exceeded", "credit balance"].iter().any(|s| details.contains(s)) {
                return Err("Your Claude account reached its usage limit. Try again later.".into());
            }
            return Err("Claude Code could not write messages. Check your connection, account and CLI version, then try again.".into());
        }
        value.get("structured_output").filter(|v| v.is_object()).map(|v| v.to_string())
            .ok_or("Claude Code did not return a structured answer. Update Claude Code and try again.".into())
    }).await.map_err(|e| e.to_string())?
}
