// Manages only the local Fenix entry in Codex's shared MCP configuration.
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use tauri::Manager;

const SERVER: &str = "Fenix";
const LEGACY_SERVER: &str = "fenix";

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachStatus {
    available: bool,
    signed_in: bool,
    bundled: bool,
    registered: bool,
    connected: bool,
}

fn paths(app: &tauri::AppHandle) -> Result<(Option<PathBuf>, PathBuf, PathBuf), String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let codex = crate::openai::find(&home);
    let executable = std::env::current_exe().map_err(|e| e.to_string())?;
    let sidecar = executable
        .parent()
        .ok_or("App executable directory missing")?
        .join("fenix-mcp");
    let database = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("fenix.db");
    Ok((codex, sidecar, database))
}

fn command(codex: &Path, args: &[&str]) -> Result<Output, String> {
    Command::new(codex)
        .args(args)
        .output()
        .map_err(|e| format!("Could not start Codex: {e}"))
}

fn configuration(codex: &Path, name: &str) -> Result<Option<serde_json::Value>, String> {
    let result = command(codex, &["mcp", "get", name, "--json"])?;
    if !result.status.success() {
        return Ok(None);
    }
    serde_json::from_slice(&result.stdout)
        .map(Some)
        .map_err(|_| "Could not read the Fenix MCP registration".into())
}

// Older Fenix installations registered either the bundled executable or the Node source entry point.
fn owns_legacy(entry: &serde_json::Value, sidecar: &Path) -> bool {
    let transport = &entry["transport"];
    if transport["type"].as_str() != Some("stdio") {
        return false;
    }
    let Some(command) = transport["command"].as_str().map(Path::new) else {
        return false;
    };
    if command == sidecar || command.ends_with("Fenix.app/Contents/MacOS/fenix-mcp") {
        return true;
    }
    command.file_name().is_some_and(|name| name == "node")
        && transport["args"].as_array().is_some_and(|args| {
            args.len() == 1
                && args[0]
                    .as_str()
                    .is_some_and(|arg| Path::new(arg).ends_with("packages/mcp/src/server.ts"))
        })
}

fn status(codex: Option<&Path>, sidecar: &Path, database: &Path) -> Result<CoachStatus, String> {
    let bundled = sidecar.is_file();
    let mut result = CoachStatus {
        available: codex.is_some(),
        signed_in: false,
        bundled,
        registered: false,
        connected: false,
    };
    let Some(codex) = codex else {
        return Ok(result);
    };
    result.signed_in = command(codex, &["login", "status"])?.status.success();
    if let Some(entry) = configuration(codex, SERVER)? {
        result.registered = true;
        let transport = &entry["transport"];
        let same_command = transport["command"]
            .as_str()
            .is_some_and(|s| Path::new(s) == sidecar);
        let same_db = transport["env"]["FENIX_DB"]
            .as_str()
            .is_some_and(|s| Path::new(s) == database);
        let no_args = transport["args"].as_array().is_some_and(Vec::is_empty);
        result.connected = bundled
            && entry["enabled"].as_bool() == Some(true)
            && same_command
            && same_db
            && no_args;
    } else {
        result.registered =
            configuration(codex, LEGACY_SERVER)?.is_some_and(|entry| owns_legacy(&entry, sidecar));
    }
    Ok(result)
}

#[tauri::command]
pub async fn coach_status(app: tauri::AppHandle) -> Result<CoachStatus, String> {
    let (codex, sidecar, database) = paths(&app)?;
    tauri::async_runtime::spawn_blocking(move || status(codex.as_deref(), &sidecar, &database))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn connect_coach(app: tauri::AppHandle) -> Result<CoachStatus, String> {
    let (codex, sidecar, database) = paths(&app)?;
    let codex = codex.ok_or("Install ChatGPT for Mac to connect the coach.")?;
    if !sidecar.is_file() {
        return Err("The bundled MCP server is missing. Rebuild Fenix.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let env = format!("FENIX_DB={}", database.display());
        let sidecar_arg = sidecar.to_str().ok_or("Invalid MCP executable path")?;
        let result = command(
            &codex,
            &["mcp", "add", SERVER, "--env", &env, "--", sidecar_arg],
        )?;
        if !result.status.success() {
            return Err(
                "Codex could not register Fenix. Check its MCP settings and try again.".into(),
            );
        }
        let current = status(Some(&codex), &sidecar, &database)?;
        if !current.connected {
            return Err("The Fenix MCP registration could not be verified.".into());
        }
        // Only remove the old name after its replacement is available.
        if configuration(&codex, LEGACY_SERVER)?.is_some_and(|entry| owns_legacy(&entry, &sidecar))
            && !command(&codex, &["mcp", "remove", LEGACY_SERVER])?
                .status
                .success()
        {
            return Err("Fenix was connected, but the old MCP name could not be removed.".into());
        }
        Ok(current)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn disconnect_coach(app: tauri::AppHandle) -> Result<CoachStatus, String> {
    let (codex, sidecar, database) = paths(&app)?;
    let codex = codex.ok_or("Codex CLI not found.")?;
    tauri::async_runtime::spawn_blocking(move || {
        let current = status(Some(&codex), &sidecar, &database)?;
        if current.connected {
            let result = command(&codex, &["mcp", "remove", SERVER])?;
            if !result.status.success() {
                return Err("Could not disconnect Fenix from Codex.".into());
            }
        }
        status(Some(&codex), &sidecar, &database)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn open_chatgpt() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-a", "ChatGPT"])
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    Err("Open your ChatGPT desktop app to sign in.".into())
}
