use crate::storage::{
    get_data_dir, parse_hex_color, safe_read_json, safe_write_json, sanitize_presets,
    sanitize_queue_state, sanitize_theme, truncate_chars, FinishedStepPayload,
    NativeNotificationPayload, Preset, QueueState, Settings, PRESETS_FILENAME,
    QUEUE_STATE_FILENAME, SETTINGS_FILENAME,
};
use serde::Serialize;
use std::sync::Mutex;
use tauri::window::Color;
use tauri::{
    AppHandle, Emitter, LogicalPosition, Manager, State, Url, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

pub struct AppState {
    pub settings: Mutex<Settings>,
    pub pending_notification: Mutex<Option<FinishedStepPayload>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SettingUpdatedEvent {
    key: String,
    value: serde_json::Value,
}

pub fn is_safe_external_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 || trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    let parsed = Url::parse(trimmed).ok()?;
    let scheme = parsed.scheme();
    if (scheme == "https" || scheme == "http") && parsed.host().is_some() {
        Some(parsed.to_string())
    } else {
        None
    }
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Settings {
    state
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn update_setting(
    app: AppHandle,
    state: State<'_, AppState>,
    key: String,
    value: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let mut settings = state
        .settings
        .lock()
        .map_err(|_| "Failed to lock settings state".to_string())?;

    let updated_value: serde_json::Value = match key.as_str() {
        "autoStartTask" => {
            let v = value.as_bool().ok_or("autoStartTask must be a boolean")?;
            settings.auto_start_task = v;
            serde_json::Value::Bool(v)
        }
        "soundEnabled" => {
            let v = value.as_bool().ok_or("soundEnabled must be a boolean")?;
            settings.sound_enabled = v;
            serde_json::Value::Bool(v)
        }
        "nativeNotification" => {
            let v = value
                .as_bool()
                .ok_or("nativeNotification must be a boolean")?;
            settings.native_notification = v;
            serde_json::Value::Bool(v)
        }
        "volume" => {
            let raw = value.as_f64().ok_or("volume must be a number")?;
            if !raw.is_finite() || !(0.0..=100.0).contains(&raw) {
                return Err("volume must be between 0 and 100".to_string());
            }
            settings.volume = raw.round() as u8;
            serde_json::Value::from(settings.volume)
        }
        "theme" => {
            if !value.is_object() {
                return Err("theme must be an object".to_string());
            }
            let sanitized = sanitize_theme(&value, &settings.theme);
            if let Some((r, g, b, a)) = parse_hex_color(&sanitized.bg_main) {
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.set_background_color(Some(Color(r, g, b, a)));
                }
            }
            settings.theme = sanitized.clone();
            serde_json::to_value(sanitized).map_err(|e| e.to_string())?
        }
        _ => return Err(format!("Unsupported setting key: {key}")),
    };

    let path = get_data_dir(&app).join(SETTINGS_FILENAME);
    safe_write_json(&path, &*settings);
    drop(settings);

    let _ = app.emit(
        "setting-updated",
        SettingUpdatedEvent {
            key,
            value: updated_value.clone(),
        },
    );

    Ok(updated_value)
}

#[tauri::command]
pub fn get_queue_state(app: AppHandle) -> Option<QueueState> {
    let path = get_data_dir(&app).join(QUEUE_STATE_FILENAME);
    let raw = safe_read_json::<serde_json::Value>(&path)?;
    sanitize_queue_state(&raw)
}

#[tauri::command]
pub fn save_queue_state(app: AppHandle, queue_state: serde_json::Value) -> bool {
    let Some(sanitized) = sanitize_queue_state(&queue_state) else {
        return false;
    };
    let path = get_data_dir(&app).join(QUEUE_STATE_FILENAME);
    safe_write_json(&path, &sanitized)
}

#[tauri::command]
pub fn get_presets(app: AppHandle) -> Vec<Preset> {
    let path = get_data_dir(&app).join(PRESETS_FILENAME);
    match safe_read_json::<serde_json::Value>(&path) {
        Some(raw) => sanitize_presets(&raw).unwrap_or_default(),
        None => Vec::new(),
    }
}

#[tauri::command]
pub fn save_presets(app: AppHandle, presets: serde_json::Value) -> bool {
    let Some(sanitized) = sanitize_presets(&presets) else {
        return false;
    };
    let path = get_data_dir(&app).join(PRESETS_FILENAME);
    safe_write_json(&path, &sanitized)
}

#[tauri::command]
pub fn minimize_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        win.minimize().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn toggle_pin_window(app: AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("main") {
        let next = !win.is_always_on_top().unwrap_or(false);
        win.set_always_on_top(next).map_err(|e| e.to_string())?;
        return Ok(next);
    }
    Ok(false)
}

#[tauri::command]
pub fn get_pin_state(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|win| win.is_always_on_top().ok())
        .unwrap_or(false)
}

#[tauri::command]
pub fn close_window(window: tauri::WebviewWindow) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_external(app: AppHandle, url: String) -> Result<bool, String> {
    let Some(safe_url) = is_safe_external_url(&url) else {
        return Ok(false);
    };
    app.opener()
        .open_url(safe_url, None::<&str>)
        .map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub fn show_native_notification(
    app: AppHandle,
    payload: NativeNotificationPayload,
) -> Result<(), String> {
    let title = truncate_chars(payload.title.trim(), 100);
    let title = if title.is_empty() {
        "Pomomo".to_string()
    } else {
        title
    };
    let body = truncate_chars(&payload.body, 200);

    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

fn compute_toast_position(app: &AppHandle, width: f64) -> (f64, f64) {
    let monitor = app
        .get_webview_window("main")
        .and_then(|win| win.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());

    let margin = 20.0;
    if let Some(m) = monitor {
        let scale = m.scale_factor().max(0.5);
        let work = m.work_area();
        let area_x = work.position.x as f64 / scale;
        let area_y = work.position.y as f64 / scale;
        let area_w = work.size.width as f64 / scale;
        let x = (area_x + area_w - width - margin).max(area_x).round();
        let y = (area_y + margin).max(area_y).round();
        return (x, y);
    }

    (1920.0 - width - margin, margin)
}

#[tauri::command]
pub fn open_timer_notification(
    app: AppHandle,
    state: State<'_, AppState>,
    step: FinishedStepPayload,
) -> Result<(), String> {
    const TOAST_WIDTH: f64 = 350.0;
    const TOAST_HEIGHT: f64 = 135.0;

    let safe_step = FinishedStepPayload {
        step_type: if step.step_type == "break" {
            "break".to_string()
        } else {
            "task".to_string()
        },
        label: {
            let trimmed = truncate_chars(step.label.trim(), 80);
            if trimmed.is_empty() {
                "Step".to_string()
            } else {
                trimmed
            }
        },
    };

    let (x, y) = compute_toast_position(&app, TOAST_WIDTH);

    if let Some(existing) = app.get_webview_window("notification") {
        let _ = existing.set_position(LogicalPosition::new(x, y));
        let _ = existing.show();
        let _ = existing.emit("notification-data", safe_step);
        return Ok(());
    }

    if let Ok(mut pending) = state.pending_notification.lock() {
        *pending = Some(safe_step);
    }

    WebviewWindowBuilder::new(
        &app,
        "notification",
        WebviewUrl::App("finished-notification.html".into()),
    )
    .title("Block finished")
    .inner_size(TOAST_WIDTH, TOAST_HEIGHT)
    .position(x, y)
    .resizable(false)
    .maximizable(false)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .background_color(Color(0, 0, 0, 0))
    .on_navigation(|url| {
        matches!(url.scheme(), "tauri" | "http" | "https")
            && matches!(url.host_str(), Some("tauri.localhost" | "localhost" | "127.0.0.1"))
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn take_pending_notification(state: State<'_, AppState>) -> Option<FinishedStepPayload> {
    state
        .pending_notification
        .lock()
        .ok()
        .and_then(|mut pending| pending.take())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn external_url_validation_rejects_unsafe_schemes() {
        assert!(is_safe_external_url("https://ko-fi.com/pomomo").is_some());
        assert!(is_safe_external_url("http://example.com/path?a=1").is_some());
        assert!(is_safe_external_url("javascript:alert(1)").is_none());
        assert!(is_safe_external_url("file:///C:/Windows/System32/calc.exe").is_none());
        assert!(is_safe_external_url("ms-msdt:/id").is_none());
        assert!(is_safe_external_url("https://example.com/\nfoo").is_none());
        assert!(is_safe_external_url("").is_none());
    }
}
