use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

pub const SETTINGS_FILENAME: &str = "settings.json";
pub const QUEUE_STATE_FILENAME: &str = "queue-state.json";
pub const PRESETS_FILENAME: &str = "presets.json";

static ID_COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Theme {
    pub name: String,
    pub bg_main: String,
    pub card_bg: String,
    pub accent_color: String,
    pub task_color: String,
    pub break_color: String,
    pub text_color: String,
}

impl Default for Theme {
    fn default() -> Self {
        Self {
            name: "Pastel Rose".to_string(),
            bg_main: "#FCF8F8".to_string(),
            card_bg: "#FFFFFF".to_string(),
            accent_color: "#E87A7A".to_string(),
            task_color: "#FFF5F5".to_string(),
            break_color: "#48A87C".to_string(),
            text_color: "#382A2A".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    #[serde(default)]
    pub auto_start_task: bool,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default = "default_volume")]
    pub volume: u8,
    #[serde(default = "default_true")]
    pub native_notification: bool,
    #[serde(default)]
    pub theme: Theme,
}

fn default_true() -> bool {
    true
}

fn default_volume() -> u8 {
    80
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            auto_start_task: false,
            sound_enabled: true,
            volume: 80,
            native_notification: true,
            theme: Theme::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    pub id: String,
    #[serde(rename = "type")]
    pub step_type: String,
    pub label: String,
    pub duration: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueState {
    pub steps: Vec<Step>,
    pub active_id: Option<String>,
    pub finished_ids: Vec<String>,
    pub remaining_seconds: u32,
    pub is_paused: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub id: String,
    pub name: String,
    pub steps: Vec<Step>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishedStepPayload {
    #[serde(rename = "type")]
    pub step_type: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeNotificationPayload {
    pub title: String,
    pub body: String,
}

pub fn is_valid_hex_color(color: &str) -> bool {
    let trimmed = color.trim();
    if !trimmed.starts_with('#') {
        return false;
    }
    let hex = &trimmed[1..];
    matches!(hex.len(), 3 | 4 | 6 | 8) && hex.chars().all(|c| c.is_ascii_hexdigit())
}

pub fn parse_hex_color(hex: &str) -> Option<(u8, u8, u8, u8)> {
    let trimmed = hex.trim().strip_prefix('#')?;
    match trimmed.len() {
        3 => {
            let r = u8::from_str_radix(&trimmed[0..1], 16).ok()? * 17;
            let g = u8::from_str_radix(&trimmed[1..2], 16).ok()? * 17;
            let b = u8::from_str_radix(&trimmed[2..3], 16).ok()? * 17;
            Some((r, g, b, 255))
        }
        4 => {
            let r = u8::from_str_radix(&trimmed[0..1], 16).ok()? * 17;
            let g = u8::from_str_radix(&trimmed[1..2], 16).ok()? * 17;
            let b = u8::from_str_radix(&trimmed[2..3], 16).ok()? * 17;
            let a = u8::from_str_radix(&trimmed[3..4], 16).ok()? * 17;
            Some((r, g, b, a))
        }
        6 => {
            let r = u8::from_str_radix(&trimmed[0..2], 16).ok()?;
            let g = u8::from_str_radix(&trimmed[2..4], 16).ok()?;
            let b = u8::from_str_radix(&trimmed[4..6], 16).ok()?;
            Some((r, g, b, 255))
        }
        8 => {
            let r = u8::from_str_radix(&trimmed[0..2], 16).ok()?;
            let g = u8::from_str_radix(&trimmed[2..4], 16).ok()?;
            let b = u8::from_str_radix(&trimmed[4..6], 16).ok()?;
            let a = u8::from_str_radix(&trimmed[6..8], 16).ok()?;
            Some((r, g, b, a))
        }
        _ => None,
    }
}

pub fn truncate_chars(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

fn generate_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let seq = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{nanos}-{pid}-{seq}")
}

pub fn sanitize_step(raw: &serde_json::Value) -> Option<Step> {
    let obj = raw.as_object()?;
    let id = obj
        .get("id")
        .and_then(|v| v.as_str())
        .map(|s| truncate_chars(s, 100))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(generate_id);

    let step_type = match obj.get("type").and_then(|v| v.as_str()) {
        Some("break") => "break".to_string(),
        _ => "task".to_string(),
    };

    let default_label = if step_type == "break" { "Break" } else { "Task" };
    let label = obj
        .get("label")
        .and_then(|v| v.as_str())
        .map(|s| truncate_chars(s, 80).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| default_label.to_string());

    let duration_num = obj
        .get("duration")
        .and_then(|v| v.as_f64())
        .filter(|n| n.is_finite())
        .map(|n| n.round() as i64)
        .unwrap_or(25);
    let duration = duration_num.clamp(1, 360) as u32;

    Some(Step {
        id,
        step_type,
        label,
        duration,
    })
}

pub fn sanitize_theme(raw: &serde_json::Value, fallback: &Theme) -> Theme {
    let Some(obj) = raw.as_object() else {
        return fallback.clone();
    };

    let pick_color = |key: &str, current: &str| -> String {
        obj.get(key)
            .and_then(|v| v.as_str())
            .filter(|c| is_valid_hex_color(c))
            .map(|c| c.trim().to_string())
            .unwrap_or_else(|| current.to_string())
    };

    let name = obj
        .get("name")
        .and_then(|v| v.as_str())
        .map(|s| truncate_chars(s, 50).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| fallback.name.clone());

    Theme {
        name,
        bg_main: pick_color("bgMain", &fallback.bg_main),
        card_bg: pick_color("cardBg", &fallback.card_bg),
        accent_color: pick_color("accentColor", &fallback.accent_color),
        task_color: pick_color("taskColor", &fallback.task_color),
        break_color: pick_color("breakColor", &fallback.break_color),
        text_color: pick_color("textColor", &fallback.text_color),
    }
}

pub fn sanitize_queue_state(raw: &serde_json::Value) -> Option<QueueState> {
    let obj = raw.as_object()?;

    let steps = obj
        .get("steps")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .take(500)
                .filter_map(sanitize_step)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let active_id = obj
        .get("activeId")
        .and_then(|v| v.as_str())
        .map(|s| truncate_chars(s, 100))
        .filter(|s| !s.is_empty());

    let finished_ids = obj
        .get("finishedIds")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .take(500)
                .filter_map(|v| v.as_str().map(|s| truncate_chars(s, 100)))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let remaining_seconds = obj
        .get("remainingSeconds")
        .and_then(|v| v.as_f64())
        .filter(|n| n.is_finite())
        .map(|n| n.round() as i64)
        .unwrap_or(0)
        .clamp(0, 86_400) as u32;

    let is_paused = obj
        .get("isPaused")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);

    Some(QueueState {
        steps,
        active_id,
        finished_ids,
        remaining_seconds,
        is_paused,
    })
}

pub fn sanitize_presets(raw: &serde_json::Value) -> Option<Vec<Preset>> {
    let arr = raw.as_array()?;
    let mut presets = Vec::new();

    for item in arr.iter().take(50) {
        let Some(obj) = item.as_object() else {
            continue;
        };
        let steps = obj
            .get("steps")
            .and_then(|v| v.as_array())
            .map(|s_arr| {
                s_arr
                    .iter()
                    .take(100)
                    .filter_map(sanitize_step)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();

        let id = obj
            .get("id")
            .and_then(|v| v.as_str())
            .map(|s| truncate_chars(s, 100))
            .filter(|s| !s.is_empty())
            .unwrap_or_else(generate_id);

        let name = obj
            .get("name")
            .and_then(|v| v.as_str())
            .map(|s| truncate_chars(s, 80).trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Preset".to_string());

        presets.push(Preset { id, name, steps });
    }

    Some(presets)
}

pub fn get_data_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
}

pub fn safe_read_json<T: serde::de::DeserializeOwned>(file_path: &Path) -> Option<T> {
    if !file_path.exists() {
        return None;
    }
    match fs::read_to_string(file_path) {
        Ok(raw) => match serde_json::from_str::<T>(&raw) {
            Ok(parsed) => Some(parsed),
            Err(err) => {
                eprintln!("[Storage] Failed parsing {}: {err}", file_path.display());
                None
            }
        },
        Err(err) => {
            eprintln!("[Storage] Failed reading {}: {err}", file_path.display());
            None
        }
    }
}

pub fn safe_write_json<T: Serialize>(file_path: &Path, data: &T) -> bool {
    if let Some(parent) = file_path.parent() {
        if let Err(err) = fs::create_dir_all(parent) {
            eprintln!("[Storage] Failed creating directory {}: {err}", parent.display());
            return false;
        }
    }

    let payload = match serde_json::to_string_pretty(data) {
        Ok(p) => p,
        Err(err) => {
            eprintln!("[Storage] Failed serializing {}: {err}", file_path.display());
            return false;
        }
    };

    let nonce = generate_id();
    let mut temp_os = OsString::from(file_path.as_os_str());
    temp_os.push(format!(".{nonce}.tmp"));
    let temp_path = PathBuf::from(temp_os);

    if let Err(err) = fs::write(&temp_path, payload) {
        eprintln!("[Storage] Failed writing temp file {}: {err}", temp_path.display());
        return false;
    }

    if fs::rename(&temp_path, file_path).is_err() {
        // Windows fallback when target file is temporarily locked
        if let Err(err) = fs::copy(&temp_path, file_path) {
            eprintln!("[Storage] Failed replacing {}: {err}", file_path.display());
            let _ = fs::remove_file(&temp_path);
            return false;
        }
        let _ = fs::remove_file(&temp_path);
    }

    true
}

pub fn load_settings(app: &AppHandle) -> Settings {
    let path = get_data_dir(app).join(SETTINGS_FILENAME);
    let file_existed = path.exists();

    let settings = match safe_read_json::<serde_json::Value>(&path) {
        Some(val) => {
            let defaults = Settings::default();
            let auto_start_task = val
                .get("autoStartTask")
                .and_then(|v| v.as_bool())
                .unwrap_or(defaults.auto_start_task);
            let sound_enabled = val
                .get("soundEnabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(defaults.sound_enabled);
            let volume = val
                .get("volume")
                .and_then(|v| v.as_u64())
                .map(|v| v.min(100) as u8)
                .unwrap_or(defaults.volume);
            let native_notification = val
                .get("nativeNotification")
                .and_then(|v| v.as_bool())
                .unwrap_or(defaults.native_notification);
            let theme = val
                .get("theme")
                .map(|t| sanitize_theme(t, &defaults.theme))
                .unwrap_or(defaults.theme);

            Settings {
                auto_start_task,
                sound_enabled,
                volume,
                native_notification,
                theme,
            }
        }
        None => Settings::default(),
    };

    if !file_existed {
        safe_write_json(&path, &settings);
    }

    settings
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hex_color_validation_and_parsing() {
        assert!(is_valid_hex_color("#FCF8F8"));
        assert!(is_valid_hex_color("#fff"));
        assert!(is_valid_hex_color("#ffff"));
        assert!(is_valid_hex_color("#1A1820FF"));
        assert!(!is_valid_hex_color("FCF8F8"));
        assert!(!is_valid_hex_color("#12"));
        assert!(!is_valid_hex_color("#12345"));
        assert!(!is_valid_hex_color("#1234567"));
        assert!(!is_valid_hex_color("#GGGGGG"));

        assert_eq!(parse_hex_color("#fff"), Some((255, 255, 255, 255)));
        assert_eq!(parse_hex_color("#0008"), Some((0, 0, 0, 136)));
        assert_eq!(parse_hex_color("#FCF8F8"), Some((252, 248, 248, 255)));
        assert_eq!(parse_hex_color("#00000000"), Some((0, 0, 0, 0)));
        assert_eq!(parse_hex_color("invalid"), None);
    }

    #[test]
    fn generated_ids_are_unique_in_tight_loop() {
        let a = generate_id();
        let b = generate_id();
        assert_ne!(a, b);
    }

    #[test]
    fn step_sanitization_clamps_and_defaults() {
        let step = sanitize_step(&json!({
            "id": "abc",
            "type": "break",
            "label": "  Coffee Break  ",
            "duration": 999
        }))
        .unwrap();
        assert_eq!(step.id, "abc");
        assert_eq!(step.step_type, "break");
        assert_eq!(step.label, "Coffee Break");
        assert_eq!(step.duration, 360);

        let fallback = sanitize_step(&json!({
            "type": "unknown",
            "label": "   ",
            "duration": 0
        }))
        .unwrap();
        assert_eq!(fallback.step_type, "task");
        assert_eq!(fallback.label, "Task");
        assert_eq!(fallback.duration, 1);
    }

    #[test]
    fn theme_sanitization_preserves_fallback_for_invalid_colors() {
        let base = Theme::default();
        let sanitized = sanitize_theme(
            &json!({
                "name": "Custom",
                "bgMain": "#1A1820",
                "cardBg": "not-a-color",
                "accentColor": "#B085F5"
            }),
            &base,
        );
        assert_eq!(sanitized.name, "Custom");
        assert_eq!(sanitized.bg_main, "#1A1820");
        assert_eq!(sanitized.card_bg, base.card_bg);
        assert_eq!(sanitized.accent_color, "#B085F5");
        assert_eq!(sanitized.break_color, base.break_color);
    }

    #[test]
    fn queue_and_presets_sanitization() {
        let q = sanitize_queue_state(&json!({
            "steps": [
                { "id": "1", "type": "task", "label": "Deep Work", "duration": 25 },
                { "id": "2", "type": "break", "label": "Stretch", "duration": 5 }
            ],
            "activeId": "1",
            "finishedIds": ["1", 123],
            "remainingSeconds": 100000,
            "isPaused": false
        }))
        .unwrap();
        assert_eq!(q.steps.len(), 2);
        assert_eq!(q.finished_ids, vec!["1".to_string()]);
        assert_eq!(q.remaining_seconds, 86_400);
        assert!(!q.is_paused);

        let presets = sanitize_presets(&json!([
            {
                "id": "p1",
                "name": "  Morning Sprint  ",
                "steps": [{ "type": "task", "label": "Focus", "duration": 45 }]
            }
        ]))
        .unwrap();
        assert_eq!(presets.len(), 1);
        assert_eq!(presets[0].name, "Morning Sprint");
        assert_eq!(presets[0].steps[0].duration, 45);
    }

    #[test]
    fn atomic_json_roundtrip() {
        let tmp_dir = std::env::temp_dir().join(format!("pomomo-test-{}", generate_id()));
        let file = tmp_dir.join("settings.json");
        let original = Settings::default();
        assert!(safe_write_json(&file, &original));
        let loaded: Settings = safe_read_json(&file).expect("should read written json");
        assert_eq!(loaded.volume, original.volume);
        assert_eq!(loaded.theme.name, original.theme.name);
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
