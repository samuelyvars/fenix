// Manages the local Fenix entry in Codex and Claude Desktop MCP configurations.
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use tauri::Manager;

const SERVER: &str = "Fenix";
const LEGACY_SERVER: &str = "fenix";

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachStatus {
    available: bool,
    desktop_available: bool,
    signed_in: bool,
    bundled: bool,
    registered: bool,
    connected: bool,
    configuration_error: Option<String>,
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
        desktop_available: codex.is_some(),
        signed_in: false,
        bundled,
        registered: false,
        connected: false,
        configuration_error: None,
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
pub async fn coach_status(app: tauri::AppHandle, provider: String) -> Result<CoachStatus, String> {
    let (codex, sidecar, database) = paths(&app)?;
    if provider == "claude" {
        return claude_desktop(app, sidecar, database, None).await;
    }
    if provider != "openai" {
        return Err("Unknown AI provider".into());
    }
    tauri::async_runtime::spawn_blocking(move || status(codex.as_deref(), &sidecar, &database))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn connect_coach(app: tauri::AppHandle, provider: String) -> Result<CoachStatus, String> {
    let (codex, sidecar, database) = paths(&app)?;
    if provider == "claude" {
        return claude_desktop(app, sidecar, database, Some(true)).await;
    }
    if provider != "openai" {
        return Err("Unknown AI provider".into());
    }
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
pub async fn disconnect_coach(
    app: tauri::AppHandle,
    provider: String,
) -> Result<CoachStatus, String> {
    let (codex, sidecar, database) = paths(&app)?;
    if provider == "claude" {
        return claude_desktop(app, sidecar, database, Some(false)).await;
    }
    if provider != "openai" {
        return Err("Unknown AI provider".into());
    }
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

// Claude Desktop's local stdio configuration is independent of Claude Code's sign-in.
fn read_claude_config(path: &Path) -> Result<serde_json::Value, String> {
    match std::fs::read(path) {
        Ok(data) => serde_json::from_slice::<serde_json::Value>(&data)
            .ok()
            .filter(|v| v.is_object() && v.get("mcpServers").is_none_or(|s| s.is_object()))
            .ok_or(
                "Claude Desktop's configuration is invalid. Check it before reconnecting.".into(),
            ),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(serde_json::json!({})),
        Err(e) => Err(format!("Could not read Claude Desktop settings: {e}")),
    }
}

fn save_claude_config(path: &Path, config: &serde_json::Value) -> Result<(), String> {
    let folder = path.parent().ok_or("Claude settings folder missing")?;
    std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(folder).map_err(|e| e.to_string())?;
    serde_json::to_writer_pretty(&mut file, config).map_err(|e| e.to_string())?;
    file.write_all(b"\n").map_err(|e| e.to_string())?;
    file.persist(path)
        .map_err(|e| format!("Could not save Claude Desktop settings: {e}"))?;
    Ok(())
}

fn claude_entry_matches(entry: &serde_json::Value, sidecar: &Path, database: &Path) -> bool {
    entry["command"]
        .as_str()
        .is_some_and(|s| Path::new(s) == sidecar)
        && entry["env"]["FENIX_DB"]
            .as_str()
            .is_some_and(|s| Path::new(s) == database)
        && entry["args"].as_array().is_some_and(Vec::is_empty)
}

fn owns_claude_entry(entry: &serde_json::Value, sidecar: &Path) -> bool {
    entry["command"].as_str().is_some_and(|s| {
        Path::new(s) == sidecar || Path::new(s).ends_with("Fenix.app/Contents/MacOS/fenix-mcp")
    }) || (entry["command"]
        .as_str()
        .is_some_and(|s| Path::new(s).file_name().is_some_and(|f| f == "node"))
        && entry["args"].as_array().is_some_and(|args| {
            args.len() == 1
                && args[0]
                    .as_str()
                    .is_some_and(|s| Path::new(s).ends_with("packages/mcp/src/server.ts"))
        }))
}

fn update_claude_config(
    config: &mut serde_json::Value,
    sidecar: &Path,
    database: &Path,
    connect: bool,
) -> Result<(), String> {
    let servers = config
        .as_object_mut()
        .ok_or("Invalid Claude settings")?
        .entry("mcpServers")
        .or_insert_with(|| serde_json::json!({}))
        .as_object_mut()
        .ok_or("Invalid Claude MCP settings")?;
    if servers
        .get(SERVER)
        .is_some_and(|entry| !owns_claude_entry(entry, sidecar))
    {
        return Err("An unrelated Claude MCP server already uses the name Fenix. Rename it before connecting.".into());
    }
    if connect {
        servers.insert(
            SERVER.into(),
            serde_json::json!({"command": sidecar, "args": [], "env": {"FENIX_DB": database}}),
        );
        if servers
            .get(LEGACY_SERVER)
            .is_some_and(|entry| owns_claude_entry(entry, sidecar))
        {
            servers.remove(LEGACY_SERVER);
        }
    } else {
        servers.remove(SERVER);
    }
    Ok(())
}

async fn claude_desktop(
    app: tauri::AppHandle,
    sidecar: PathBuf,
    database: PathBuf,
    action: Option<bool>,
) -> Result<CoachStatus, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let cli = crate::claude::find(&home);
        let desktop_available = Path::new("/Applications/Claude.app").is_dir()
            || home.join("Applications/Claude.app").is_dir();
        let path = home.join("Library/Application Support/Claude/claude_desktop_config.json");
        let bundled = sidecar.is_file();
        let mut result = CoachStatus {
            available: cli.is_some(),
            desktop_available,
            signed_in: cli.as_deref().is_some_and(crate::claude::signed_in),
            bundled,
            registered: false,
            connected: false,
            configuration_error: None,
        };
        let mut config = match read_claude_config(&path) {
            Ok(config) => config,
            Err(e) if action.is_none() => {
                result.configuration_error = Some(e);
                return Ok(result);
            }
            Err(e) => return Err(e),
        };
        if let Some(connect) = action {
            if connect && !desktop_available {
                return Err("Install Claude Desktop to connect the coach.".into());
            }
            if connect && !bundled {
                return Err("The bundled MCP server is missing. Rebuild Fenix.".into());
            }
            update_claude_config(&mut config, &sidecar, &database, connect)?;
            save_claude_config(&path, &config)?;
        }
        let entry = &config["mcpServers"][SERVER];
        result.registered = !entry.is_null();
        result.connected =
            desktop_available && bundled && claude_entry_matches(entry, &sidecar, &database);
        Ok(result)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_registration_preserves_other_settings_and_migrates_the_old_name() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("claude_desktop_config.json");
        let sidecar = Path::new("/Applications/Fenix.app/Contents/MacOS/fenix-mcp");
        let database =
            Path::new("/Users/runner/Library/Application Support/fr.fenix.desktop/fenix.db");
        let mut config = serde_json::json!({"preferences": {"theme": "dark"}, "mcpServers": {"other": {"command": "example"}, "fenix": {"command": "node", "args": ["/checkout/packages/mcp/src/server.ts"]}}});
        update_claude_config(&mut config, sidecar, database, true).unwrap();
        save_claude_config(&path, &config).unwrap();
        let mut saved = read_claude_config(&path).unwrap();
        assert!(claude_entry_matches(
            &saved["mcpServers"][SERVER],
            sidecar,
            database
        ));
        assert!(saved["mcpServers"].get(LEGACY_SERVER).is_none());
        assert_eq!(saved["preferences"]["theme"], "dark");
        update_claude_config(&mut saved, sidecar, database, false).unwrap();
        assert!(saved["mcpServers"].get(SERVER).is_none());
        assert_eq!(saved["mcpServers"]["other"]["command"], "example");
    }

    #[test]
    fn claude_registration_refuses_invalid_or_unrelated_configuration() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("claude_desktop_config.json");
        std::fs::write(&path, "invalid JSON").unwrap();
        assert!(read_claude_config(&path).is_err());
        let mut config = serde_json::json!({"mcpServers": {"Fenix": {"command": "unrelated"}}});
        let original = config.clone();
        assert!(update_claude_config(
            &mut config,
            Path::new("/fenix-mcp"),
            Path::new("/fenix.db"),
            true
        )
        .is_err());
        assert_eq!(config, original);
    }
}
