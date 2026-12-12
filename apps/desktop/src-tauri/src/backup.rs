// Backup files of the database: ~/Library/Application Support/fr.fenix.desktop/backups/.
// The copy itself is made by SQLite (VACUUM INTO, from src/lib/backup.svelte.ts): always consistent, even while
// another process writes. This side picks the paths, publishes the finished file and removes the old ones.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::Manager;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

const PREFIX: &str = "fenix-";
const BEFORE: &str = "fenix-before-";
const TEMP: &str = "in-progress.tmp";
/// Daily backups kept, and backups made before a schema change. Each one is a full copy of the database.
const KEEP_DAILY: usize = 3;
const KEEP_BEFORE: usize = 1;

#[derive(serde::Serialize)]
pub struct Backup {
    name: String,
    path: String,
    bytes: u64,
    /// Milliseconds since 1970.
    at: u64,
}

fn dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("backups"))
}

/// Finished backups, newest first.
fn list(dir: &Path) -> Vec<Backup> {
    let Ok(entries) = fs::read_dir(dir) else { return vec![] };
    let mut out: Vec<Backup> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            if !name.starts_with(PREFIX) || !name.ends_with(".db") {
                return None;
            }
            let meta = e.metadata().ok()?;
            let at = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
            Some(Backup { name, path: e.path().display().to_string(), bytes: meta.len(), at })
        })
        .collect();
    out.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| b.name.cmp(&a.name)));
    out
}

/// Moves the temporary file to its final name, then removes the oldest backups of each kind.
fn publish(dir: &Path, label: &str) -> Result<Vec<Backup>, String> {
    if label.is_empty() || !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(format!("Invalid backup name: {label}"));
    }
    let temp = dir.join(TEMP);
    // The copy holds the Garmin token and health data: readable by the user alone.
    #[cfg(unix)]
    fs::set_permissions(&temp, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
    fs::rename(&temp, dir.join(format!("{PREFIX}{label}.db"))).map_err(|e| format!("Could not save the backup: {e}"))?;
    let (before, daily): (Vec<Backup>, Vec<Backup>) = list(dir).into_iter().partition(|b| b.name.starts_with(BEFORE));
    for old in daily.iter().skip(KEEP_DAILY).chain(before.iter().skip(KEEP_BEFORE)) {
        let _ = fs::remove_file(&old.path);
    }
    Ok(list(dir))
}

/// Path SQLite must write the copy to (VACUUM INTO refuses an existing file).
#[tauri::command]
pub fn backup_begin(app: tauri::AppHandle) -> Result<String, String> {
    let dir = dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    #[cfg(unix)]
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
    let temp = dir.join(TEMP);
    if temp.exists() {
        fs::remove_file(&temp).map_err(|e| e.to_string())?;
    }
    Ok(temp.display().to_string())
}

/// `label`: a date ("2026-12-12") or "before-<migration>".
#[tauri::command]
pub fn backup_finish(app: tauri::AppHandle, label: String) -> Result<Vec<Backup>, String> {
    publish(&dir(&app)?, &label)
}

#[tauri::command]
pub fn backup_list(app: tauri::AppHandle) -> Result<Vec<Backup>, String> {
    Ok(list(&dir(&app)?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};

    #[test]
    fn publishes_and_keeps_the_latest() {
        let dir = std::env::temp_dir().join(format!("fenix-backup-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("unrelated.txt"), "keep me").unwrap();
        let start = SystemTime::now() - Duration::from_secs(1000);
        let labels: Vec<String> = (1..=10).map(|d| format!("2026-12-{d:02}")).chain((1..=5).map(|m| format!("before-000{m}_x"))).collect();
        for (i, label) in labels.iter().enumerate() {
            let f = fs::File::create(dir.join(TEMP)).unwrap();
            f.set_modified(start + Duration::from_secs(i as u64)).unwrap();
            publish(&dir, label).unwrap();
        }
        let names: Vec<String> = list(&dir).into_iter().map(|b| b.name).collect();
        assert_eq!(names.len(), KEEP_DAILY + KEEP_BEFORE);
        assert_eq!(names[0], "fenix-before-0005_x.db");
        assert!(names.contains(&"fenix-2026-12-10.db".to_string()));
        assert!(!names.contains(&"fenix-2026-12-07.db".to_string()));
        assert!(dir.join("unrelated.txt").exists());

        fs::write(dir.join(TEMP), "x").unwrap();
        assert!(publish(&dir, "../outside").is_err());
        fs::remove_dir_all(&dir).unwrap();
    }
}
