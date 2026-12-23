// Menu bar icon: the day's readiness next to it, a few lines of information and the main actions.
// The texts come from the web side (src/lib/background.svelte.ts). Closing the window only hides it, so the
// app keeps syncing; it leaves the Dock meanwhile.

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, Wry};

pub struct TrayLines {
    readiness: MenuItem<Wry>,
    session: MenuItem<Wry>,
    sync: MenuItem<Wry>,
}

pub fn show_window(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn hide_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        // Hiding a full-screen window leaves an empty space behind: leave full screen first.
        if w.is_fullscreen().unwrap_or(false) {
            let _ = w.set_fullscreen(false);
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(900));
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || hide_window(&handle));
            });
            return;
        }
        let _ = w.hide();
    }
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let info = |id: &str, text: &str| MenuItem::with_id(app, id, text, false, None::<&str>);
    let lines =
        TrayLines {
            readiness: info("readiness", "Recovery: …")?, session: info("session", "…")?, sync: info("synced", "Not synced yet")?
        };
    let menu = Menu::with_items(
        app,
        &[
            &lines.readiness,
            &lines.session,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "open", "Open Fenix", true, None::<&str>)?,
            &MenuItem::with_id(app, "sync", "Sync now", true, None::<&str>)?,
            &lines.sync,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "quit", "Quit Fenix", true, None::<&str>)?,
        ],
    )?;
    let tray = TrayIconBuilder::with_id("main");
    // macOS recolours the black shape to suit the menu bar. Windows does not: the app's icon there.
    #[cfg(windows)]
    let tray = tray.icon(Image::from_bytes(include_bytes!("../icons/32x32.png"))?);
    #[cfg(not(windows))]
    let tray = tray.icon_templated(Image::from_bytes(include_bytes!("../icons/tray.png"))?);
    tray.tooltip("Fenix")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_window(app),
            "sync" => {
                let _ = app.emit("sync-now", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    app.manage(lines);
    Ok(())
}

/// `title`: text next to the icon (the score), empty for none.
#[tauri::command]
pub fn update_tray(app: AppHandle, title: String, readiness: String, session: String, sync: String) -> Result<(), String> {
    let lines = app.state::<TrayLines>();
    lines.readiness.set_text(readiness).map_err(|e| e.to_string())?;
    lines.session.set_text(session).map_err(|e| e.to_string())?;
    lines.sync.set_text(sync).map_err(|e| e.to_string())?;
    if let Some(tray) = app.tray_by_id("main") {
        // Windows has no text next to the icon: it shows under the pointer.
        #[cfg(windows)]
        tray.set_tooltip(Some(format!("Fenix {title}").trim())).map_err(|e| e.to_string())?;
        tray.set_title(Some(title)).map_err(|e| e.to_string())?;
    }
    Ok(())
}
