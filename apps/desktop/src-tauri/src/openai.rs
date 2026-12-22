// Generates the day's messages with GPT through the local, signed-in Codex CLI.
// Each call uses a private temporary directory and an ephemeral session without data-access tools.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::Manager;

// Applications started from Finder have a minimal PATH. Look in the common installation locations.
const PLACES: [&str; 7] = [
    ".local/bin/codex",
    ".npm-global/bin/codex",
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
    "/Applications/Codex.app/Contents/Resources/codex",
    "Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
];
const TIMEOUT: Duration = Duration::from_secs(300);

pub(crate) fn find(home: &Path) -> Option<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    PLACES
        .iter()
        .map(|p| home.join(p))
        .chain(std::env::split_paths(&path).map(|p| p.join("codex")))
        .find(|p| p.is_file())
}

#[tauri::command]
pub async fn run_openai(
    app: tauri::AppHandle,
    system: String,
    prompt: String,
    schema: String,
    model: String,
    effort: String,
) -> Result<String, String> {
    let home = app
        .path()
        .home_dir()
        .map_err(|e| format!("Home folder not found: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || {
        run(&home, &system, &prompt, &schema, &model, &effort)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn run(
    home: &Path,
    system: &str,
    prompt: &str,
    schema: &str,
    model: &str,
    effort: &str,
) -> Result<String, String> {
    let bin = find(home).ok_or(
        "Codex CLI not found: install or update ChatGPT for Mac or the Codex CLI, then sign in.",
    )?;
    let dir = tempfile::tempdir()
        .map_err(|e| format!("Could not create the temporary message directory: {e}"))?;
    let schema_path = dir.path().join("schema.json");
    let answer_path = dir.path().join("answer.json");
    std::fs::write(&schema_path, schema)
        .map_err(|e| format!("Could not write the output schema: {e}"))?;

    let child = Command::new(bin)
        .args([
            "--ask-for-approval",
            "never",
            "exec",
            "--ignore-user-config",
            "--ephemeral",
            "--skip-git-repo-check",
        ])
        .args([
            "--sandbox",
            "read-only",
            "--no-subagents",
            "--disable",
            "multi_agent",
            "--disable",
            "multi_agent_v2",
        ])
        .args([
            "--disable",
            "shell_tool",
            "--disable",
            "unified_exec",
            "--disable",
            "apps",
            "--disable",
            "remote_plugin",
        ])
        .args([
            "--disable",
            "hooks",
            "--disable",
            "goals",
            "--disable",
            "memories",
            "-c",
            "web_search=\"disabled\"",
        ])
        .args([
            "-c",
            &format!("model_reasoning_effort={effort}"),
            "--model",
            model,
        ])
        .arg("--output-schema")
        .arg(&schema_path)
        .arg("--output-last-message")
        .arg(&answer_path)
        .args(["--json", "-"])
        .current_dir(dir.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start Codex: {e}"))?;

    let request = format!(
        "{system}\n\nUse only the supplied facts. Return the requested JSON answer without calling tools.\n\n{prompt}"
    );
    let (status, out, err) = run_process(child, request, "Codex")?;
    if !status.success() {
        return Err(failure_message(&out, &err, &status.to_string()));
    }
    std::fs::read_to_string(&answer_path).map_err(|_| {
        "Codex did not return a structured answer. Try writing the messages again.".into()
    })
}

pub(crate) fn run_process(
    mut child: std::process::Child,
    request: String,
    client: &str,
) -> Result<(std::process::ExitStatus, String, String), String> {
    // Drain both streams while Codex runs. They may contain personal data, so never log them.
    let reader = |mut r: Box<dyn Read + Send>| {
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = r.read_to_string(&mut s);
            s
        })
    };
    let out = reader(Box::new(
        child
            .stdout
            .take()
            .ok_or(format!("No output from {client}"))?,
    ));
    let err = reader(Box::new(
        child
            .stderr
            .take()
            .ok_or(format!("No error stream from {client}"))?,
    ));
    let mut input = child.stdin.take().ok_or(format!("No input to {client}"))?;
    let writer = std::thread::spawn(move || input.write_all(request.as_bytes()));

    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if started.elapsed() > TIMEOUT {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!(
                "{client} took more than 5 minutes. Try writing the messages again later."
            ));
        }
        std::thread::sleep(Duration::from_millis(200));
    };
    let input_result = writer
        .join()
        .map_err(|_| format!("Could not write the request to {client}"))?;
    let (out, err) = (
        out.join().unwrap_or_default(),
        err.join().unwrap_or_default(),
    );
    // A CLI can exit before consuming stdin (for example if its login expired).
    if status.success() {
        input_result.map_err(|e| format!("Could not send the request to {client}: {e}"))?;
    }
    Ok((status, out, err))
}

fn failure_message(out: &str, err: &str, status: &str) -> String {
    let details = format!("{out}\n{err}").to_lowercase();
    if [
        "not logged in",
        "not signed in",
        "authentication",
        "unauthorized",
        "401 unauthorized",
    ]
    .iter()
    .any(|s| details.contains(s))
    {
        "Codex is not signed in or its session expired: run codex login in Terminal and try again."
            .into()
    } else if [
        "rate limit",
        "usage limit",
        "quota exceeded",
        "429 too many requests",
    ]
    .iter()
    .any(|s| details.contains(s))
    {
        "Your OpenAI account reached its usage limit. Try writing the messages again later.".into()
    } else if [
        "model is not supported",
        "model not found",
        "model_not_found",
        "does not have access to model",
    ]
    .iter()
    .any(|s| details.contains(s))
    {
        "The requested GPT model is unavailable for this Codex account. Check your model access."
            .into()
    } else {
        format!(
            "Codex could not write the messages ({status}). Check your connection, sign-in and CLI version, then try again."
        )
    }
}
