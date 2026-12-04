mod commands;
mod storage;

use commands::AppState;
use std::sync::Mutex;
use storage::{load_settings, parse_hex_color};
use tauri::window::Color;
use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }));

    builder
        .setup(|app| {
            let handle = app.handle();
            let initial_settings = load_settings(handle);

            if let Some((r, g, b, a)) = parse_hex_color(&initial_settings.theme.bg_main) {
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.set_background_color(Some(Color(r, g, b, a)));
                }
            }

            app.manage(AppState {
                settings: Mutex::new(initial_settings),
                pending_notification: Mutex::new(None),
            });

            if let Some(main_win) = app.get_webview_window("main") {
                let app_handle = handle.clone();
                main_win.on_window_event(move |event| {
                    if matches!(
                        event,
                        WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
                    ) {
                        if let Some(toast) = app_handle.get_webview_window("notification") {
                            let _ = toast.close();
                        }
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::update_setting,
            commands::get_queue_state,
            commands::save_queue_state,
            commands::get_presets,
            commands::save_presets,
            commands::minimize_window,
            commands::toggle_pin_window,
            commands::get_pin_state,
            commands::close_window,
            commands::open_external,
            commands::show_native_notification,
            commands::open_timer_notification,
            commands::take_pending_notification,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pomomo");
}
