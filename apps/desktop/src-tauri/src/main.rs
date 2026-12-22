// No console window next to the app on Windows, in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    fenix_lib::run()
}
