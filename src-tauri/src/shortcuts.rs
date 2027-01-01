use crate::state::PlatformState;
use crate::types::{ShortcutEntry, ShortcutList, ShortcutPayload, ShortcutRegistration};
use crate::window::show_main_window;
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub const SHORTCUT_ACTIONS: &[&str] = &[
    "quick-summon",
    "new-chat",
    "quick-focus-timer",
    "toggle-low-resource",
];

fn default_candidates(action: &str) -> Option<&'static [&'static str]> {
    match action {
        "quick-summon" => Some(&[
            "CommandOrControl+Shift+Space",
            "CommandOrControl+Alt+Space",
            "CommandOrControl+Shift+K",
        ]),
        "new-chat" => Some(&["CommandOrControl+Shift+N", "CommandOrControl+Alt+N"]),
        "quick-focus-timer" => Some(&["CommandOrControl+Shift+F", "CommandOrControl+Alt+F"]),
        "toggle-low-resource" => Some(&["CommandOrControl+Shift+L", "CommandOrControl+Alt+L"]),
        _ => None,
    }
}

pub fn validate_action(action: &str) -> Result<(), String> {
    if SHORTCUT_ACTIONS.contains(&action) {
        Ok(())
    } else {
        Err("shortcut action is not allowlisted".to_string())
    }
}

pub fn validate_accelerator(accelerator: &str) -> Result<(), String> {
    if accelerator.is_empty() || accelerator.len() > 64 {
        return Err("accelerator must be 1-64 characters".to_string());
    }
    let parts: Vec<&str> = accelerator.split('+').collect();
    if parts.len() < 2 {
        return Err("accelerator requires at least one modifier and a key".to_string());
    }
    let (key, modifiers) = parts.split_last().unwrap();
    let valid_modifier = |part: &str| {
        matches!(
            part.to_ascii_lowercase().as_str(),
            "commandorcontrol"
                | "cmdorcontrol"
                | "command"
                | "cmd"
                | "control"
                | "ctrl"
                | "alt"
                | "option"
                | "shift"
                | "super"
                | "meta"
        )
    };
    if !modifiers.iter().all(|part| valid_modifier(part)) {
        return Err("accelerator contains an unsupported modifier".to_string());
    }
    let key_ok = if key.len() == 1 {
        key.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
    } else {
        let upper = key.to_ascii_uppercase();
        matches!(
            upper.as_str(),
            "SPACE"
                | "ENTER"
                | "RETURN"
                | "TAB"
                | "ESCAPE"
                | "ESC"
                | "BACKSPACE"
                | "DELETE"
                | "INSERT"
                | "HOME"
                | "END"
                | "PAGEUP"
                | "PAGEDOWN"
                | "UP"
                | "DOWN"
                | "LEFT"
                | "RIGHT"
                | "PERIOD"
                | "COMMA"
                | "SLASH"
                | "BACKSLASH"
                | "MINUS"
                | "EQUAL"
                | "BRACKETLEFT"
                | "BRACKETRIGHT"
                | "BACKQUOTE"
                | "SEMICOLON"
                | "QUOTE"
        ) || is_function_key(&upper)
    };
    if !key_ok {
        return Err("accelerator has an unsupported key".to_string());
    }
    Ok(())
}

fn is_function_key(upper: &str) -> bool {
    let Some(rest) = upper.strip_prefix('F') else {
        return false;
    };
    matches!(rest.parse::<u8>(), Ok(number) if (1..=24).contains(&number))
}

pub fn register(
    app: &AppHandle,
    state: &PlatformState,
    action: &str,
    requested: Option<&str>,
) -> Result<ShortcutRegistration, String> {
    validate_action(action)?;
    if let Some(value) = requested {
        validate_accelerator(value)?;
    }
    let defaults = default_candidates(action).unwrap_or(&[]);
    let mut candidates: Vec<&str> = Vec::new();
    if let Some(value) = requested {
        candidates.push(value);
    }
    for candidate in defaults {
        if !candidates.contains(candidate) {
            candidates.push(candidate);
        }
    }
    if candidates.is_empty() {
        return Err("no accelerator candidates are available".to_string());
    }
    let preferred = candidates[0];

    // Conflict-safe re-registration: release our previous binding for this action first.
    let previous = state
        .shortcuts
        .lock()
        .ok()
        .and_then(|mut map| map.remove(action));
    if let Some(previous) = previous {
        let _ = app.global_shortcut().unregister(previous.as_str());
    }

    let mut last_reason: Option<String> = None;
    for candidate in &candidates {
        if app.global_shortcut().is_registered(*candidate) {
            last_reason = Some(format!("{candidate} is already registered"));
            continue;
        }
        let action_owned = action.to_string();
        let result = app.global_shortcut().on_shortcut(
            *candidate,
            move |handle, _shortcut, event| {
                if event.state() == ShortcutState::Pressed {
                    if action_owned == "quick-summon" || action_owned == "new-chat" {
                        show_main_window(handle);
                    }
                    let _ = handle.emit(
                        "platform://shortcut",
                        ShortcutPayload {
                            action: action_owned.clone(),
                        },
                    );
                }
            },
        );
        match result {
            Ok(()) => {
                if let Ok(mut map) = state.shortcuts.lock() {
                    map.insert(action.to_string(), (*candidate).to_string());
                }
                return Ok(ShortcutRegistration {
                    action: action.to_string(),
                    registered: true,
                    accelerator: Some((*candidate).to_string()),
                    fallback: *candidate != preferred,
                    reason: None,
                });
            }
            Err(err) => {
                last_reason = Some(err.to_string());
            }
        }
    }
    Ok(ShortcutRegistration {
        action: action.to_string(),
        registered: false,
        accelerator: None,
        fallback: false,
        reason: Some(last_reason.unwrap_or_else(|| "no accelerator could be registered".to_string())),
    })
}

pub fn unregister(
    app: &AppHandle,
    state: &PlatformState,
    action: &str,
) -> Result<ShortcutRegistration, String> {
    validate_action(action)?;
    let previous = state
        .shortcuts
        .lock()
        .ok()
        .and_then(|mut map| map.remove(action));
    if let Some(accelerator) = previous {
        let _ = app.global_shortcut().unregister(accelerator.as_str());
        return Ok(ShortcutRegistration {
            action: action.to_string(),
            registered: false,
            accelerator: Some(accelerator),
            fallback: false,
            reason: None,
        });
    }
    Ok(ShortcutRegistration {
        action: action.to_string(),
        registered: false,
        accelerator: None,
        fallback: false,
        reason: Some("shortcut was not registered".to_string()),
    })
}

pub fn list(state: &PlatformState) -> ShortcutList {
    let shortcuts = state
        .shortcuts
        .lock()
        .map(|map| {
            let mut entries: Vec<ShortcutEntry> = map
                .iter()
                .map(|(action, accelerator)| ShortcutEntry {
                    action: action.clone(),
                    accelerator: accelerator.clone(),
                })
                .collect();
            entries.sort_by(|left, right| left.action.cmp(&right.action));
            entries
        })
        .unwrap_or_default();
    ShortcutList {
        platform: std::env::consts::OS.to_string(),
        supported: true,
        shortcuts,
    }
}

pub fn register_at_startup(app: &AppHandle, state: &PlatformState) {
    let _ = register(app, state, "quick-summon", None);
}
