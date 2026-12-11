// Fenix: native side (Rust).
// Deliberately minimal: wire up the plugins (SQLite, HTTP) and manage the Personal API key file,
// shared with the scripts and the future MCP server:
//   ~/.config/garmin/connect-personal-api-key (mode 600)

use std::fs;
use std::path::PathBuf;
use tauri::Manager;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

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
    let key = fs::read_to_string(&path)
        .map_err(|_| format!("No key found in {}. Add it in Settings.", path.display()))?;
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![api_key_status, read_api_key, save_api_key])
        .run(tauri::generate_context!())
        .expect("error while starting Fenix");
}
