// Writes the messages of the day with the locally installed Claude Code CLI, with no tools or saved conversation.
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::Manager;

const TIMEOUT: Duration = Duration::from_secs(300);

pub(crate) fn find(home: &Path) -> Option<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let name = format!("claude{}", std::env::consts::EXE_SUFFIX);
    [".local/bin", ".claude/local", "/opt/homebrew/bin", "/usr/local/bin"]
        .iter()
        .map(|p| home.join(p).join(&name))
        .chain(std::env::split_paths(&path).map(|p| p.join(&name)))
        // npm on Windows only puts a .cmd script on the PATH, which cannot take our arguments: the program behind it.
        .chain(
            std::env::split_paths(&path).filter(|_| cfg!(windows)).map(|p| p.join("node_modules/@anthropic-ai/claude-code/bin/claude.exe")),
        )
        .find(|p| p.is_file())
}

fn command(bin: &Path) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(bin);
    // CREATE_NO_WINDOW: without it, Windows opens a console next to the app.
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    command
}

pub(crate) fn signed_in(bin: &Path) -> bool {
    command(bin).args(["auth", "status"]).output().is_ok_and(|r| r.status.success())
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
        let child = command(&bin)
            .args(["-p", "--output-format", "json", "--model", &model, "--effort", &effort])
            .args(["--tools", "", "--strict-mcp-config", "--mcp-config", "{\"mcpServers\":{}}"])
            .args(["--setting-sources", "", "--no-session-persistence", "--system-prompt", &system, "--json-schema", &schema])
            .current_dir(dir.path())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Could not start Claude Code: {e}"))?;
        let (status, out, err) = run_process(child, prompt)?;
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
        value
            .get("structured_output")
            .filter(|v| v.is_object())
            .map(|v| v.to_string())
            .ok_or("Claude Code did not return a structured answer. Update Claude Code and try again.".into())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn run_process(mut child: std::process::Child, request: String) -> Result<(std::process::ExitStatus, String, String), String> {
    // Drain both streams while Claude Code runs. They may contain personal data, so never log them.
    let reader = |mut r: Box<dyn Read + Send>| {
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = r.read_to_string(&mut s);
            s
        })
    };
    let out = reader(Box::new(child.stdout.take().ok_or("No output from Claude Code")?));
    let err = reader(Box::new(child.stderr.take().ok_or("No error stream from Claude Code")?));
    let mut input = child.stdin.take().ok_or("No input to Claude Code")?;
    let writer = std::thread::spawn(move || input.write_all(request.as_bytes()));

    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if started.elapsed() > TIMEOUT {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Claude Code took more than 5 minutes. Try writing the messages again later.".into());
        }
        std::thread::sleep(Duration::from_millis(200));
    };
    let input_result = writer.join().map_err(|_| "Could not write the request to Claude Code")?;
    let (out, err) = (out.join().unwrap_or_default(), err.join().unwrap_or_default());
    // The CLI can exit before consuming stdin (for example if its login expired).
    if status.success() {
        input_result.map_err(|e| format!("Could not send the request to Claude Code: {e}"))?;
    }
    Ok((status, out, err))
}
