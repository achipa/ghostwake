#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;
use std::thread;
use std::time::Duration;

use steamworks::{AppId, Client};
use tauri::Manager;
use tauri_plugin_global_shortcut::{Builder as ShortcutBuilder, ShortcutState};

const STEAM_APP_ID: u32 = 480;

#[cfg(windows)]
fn silence_inherited_console() {
    use std::fs::OpenOptions;
    use std::os::windows::io::AsRawHandle;

    const STD_OUTPUT_HANDLE: i32 = -11;
    const STD_ERROR_HANDLE: i32 = -12;

    extern "system" {
        fn SetStdHandle(std_handle: i32, handle: *mut std::ffi::c_void) -> i32;
    }

    let Ok(nul) = OpenOptions::new().write(true).open("NUL") else {
        return;
    };
    let nul = Box::leak(Box::new(nul));
    let handle = nul.as_raw_handle();
    unsafe {
        SetStdHandle(STD_OUTPUT_HANDLE, handle.cast());
        SetStdHandle(STD_ERROR_HANDLE, handle.cast());
    }
}

struct SteamStatus {
    connected: bool,
    identity_returned: bool,
    logged_on: bool,
}

fn status_path() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(PathBuf::from))
        .map(|directory| directory.join("ghostwake-steam-status.txt"))
}

fn write_status(status: &SteamStatus) {
    let contents = format!(
        "app_id={STEAM_APP_ID}\nconnected={}\nidentity_returned={}\nlogged_on={}\n",
        status.connected, status.identity_returned, status.logged_on
    );

    if let Some(path) = status_path() {
        let _ = fs::write(path, contents);
    }
}

fn initialize_steam() -> SteamStatus {
    let client = match Client::init_app(AppId::from(STEAM_APP_ID)) {
        Ok(client) => client,
        Err(_) => {
            return SteamStatus {
                connected: false,
                identity_returned: false,
                logged_on: false,
            };
        }
    };

    let user = client.user();
    let identity_returned = {
        let _identity = user.steam_id();
        true
    };
    let logged_on = user.logged_on();
    let callbacks = client.clone();
    thread::spawn(move || loop {
        callbacks.run_callbacks();
        thread::sleep(Duration::from_millis(50));
    });

    SteamStatus {
        connected: true,
        identity_returned,
        logged_on,
    }
}

fn main() {
    #[cfg(windows)]
    silence_inherited_console();

    let steam = initialize_steam();
    write_status(&steam);

    tauri::Builder::default()
        .plugin(
            ShortcutBuilder::new()
                .with_shortcut("F11")
                .expect("failed to parse fullscreen shortcut")
                .with_handler(|app, _shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    let window = app
                        .get_webview_window("main")
                        .expect("main window not found");
                    let fullscreen = window
                        .is_fullscreen()
                        .expect("failed to query fullscreen state");
                    window
                        .set_fullscreen(!fullscreen)
                        .expect("failed to toggle fullscreen state");
                })
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("error while running the Ghostwake Tauri prototype");
}
