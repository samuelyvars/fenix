// Fenix: native side (Rust).
// Deliberately small: wires up the plugins (SQLite, HTTP, launch at login), the menu bar icon (tray.rs), the
// backup files (backup.rs), Claude Code for the messages of the day (claude.rs) and the MCP server in Claude
// Desktop (coach.rs), and manages the Personal API key file, shared with the scripts:
//   ~/.config/garmin/connect-personal-api-key (mode 600)

mod backup;
mod claude;
mod coach;
mod db;
mod tray;

use std::fs;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

/// Folder of the database and its backups: the app's own, except on Windows. Claude Desktop is a packaged app
/// there, and Windows redirects the files such apps create in AppData to a private copy: the MCP server it
/// starts would not share SQLite's WAL file with Fenix, which can corrupt the database. ~/.fenix is not redirected.
pub(crate) fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if cfg!(windows) { app.path().home_dir().map(|home| home.join(".fenix")) } else { app.path().app_config_dir() }
        .map_err(|e| e.to_string())
}

/// Where the web side opens the database (src/lib/db.ts).
#[tauri::command]
fn database_path(app: tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = data_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    Ok(dir.join("fenix.db"))
}

fn key_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let home = app.path().home_dir().map_err(|e| format!("Home folder not found: {e}"))?;
    Ok(home.join(".config").join("garmin").join("connect-personal-api-key"))
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ApiKeyStatus {
    exists: bool,
    path: String,
}

#[tauri::command]
fn api_key_status(app: tauri::AppHandle) -> Result<ApiKeyStatus, String> {
    let path = key_path(&app)?;
    let exists = fs::read_to_string(&path).map(|k| !k.trim().is_empty()).unwrap_or(false);
    Ok(ApiKeyStatus { exists, path: path.display().to_string() })
}

#[tauri::command]
fn read_api_key(app: tauri::AppHandle) -> Result<String, String> {
    let path = key_path(&app)?;
    let key = fs::read_to_string(&path).map_err(|_| format!("No key found in {}. Add it in Settings.", path.display()))?;
    let key = key.trim().to_string();
    if key.is_empty() {
        return Err(format!("The file {} is empty.", path.display()));
    }
    Ok(key)
}

#[tauri::command]
fn save_api_key(app: tauri::AppHandle, key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() || key.chars().any(char::is_whitespace) {
        return Err("Invalid key: it must not be empty or contain spaces.".into());
    }
    let path = key_path(&app)?;
    let dir = path.parent().ok_or("Invalid key path")?;
    fs::create_dir_all(dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    fs::write(&path, key).map_err(|e| format!("Could not write {}: {e}", path.display()))?;
    #[cfg(unix)]
    {
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o700));
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn launch_at_login(app: tauri::AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_launch_at_login(app: tauri::AppHandle, enabled: bool) -> Result<bool, String> {
    let auto = app.autolaunch();
    if enabled { auto.enable() } else { auto.disable() }.map_err(|e| e.to_string())?;
    auto.is_enabled().map_err(|e| e.to_string())
}

/// Passed when the system starts the app at login: stays in the menu bar.
const HIDDEN: &str = "--hidden";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // macOS brings the running app back by itself (Reopen, below). Windows would start a second one.
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| tray::show_window(app)));
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        // ~/Library/Logs/fr.fenix.desktop/Fenix.log (src/lib/log.ts), and the terminal in development.
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(tauri_plugin_log::log::LevelFilter::Info)
                .max_file_size(1_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN])))
        .invoke_handler(tauri::generate_handler![
            database_path,
            api_key_status,
            read_api_key,
            save_api_key,
            launch_at_login,
            set_launch_at_login,
            tray::update_tray,
            backup::backup_begin,
            backup::backup_finish,
            backup::backup_list,
            claude::run_claude,
            coach::coach_status,
            coach::connect_coach,
            coach::disconnect_coach,
            db::db_batch,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            tray::create(&handle)?;
            // The title bar is part of the page on macOS. Windows draws its own: dark, like the app.
            #[cfg(windows)]
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_theme(Some(tauri::Theme::Dark));
            }
            if std::env::args().any(|a| a == HIDDEN) {
                tray::hide_window(&handle);
            } else {
                tray::show_window(&handle);
            }
            // Heartbeat of the background work (src/lib/background.svelte.ts). It comes from here because
            // macOS slows down the timers of a hidden web view. The web side decides what is due from the
            // clock, so waking up from sleep catches up within a minute.
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(Duration::from_secs(60));
                    let _ = handle.emit("tick", ());
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                tray::hide_window(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while starting Fenix")
        .run(|_app, _event| {
            // Click on the Dock icon, or the app opened again while its window is hidden (macOS only).
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                tray::show_window(_app);
            }
        });
}
