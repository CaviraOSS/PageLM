use crate::credentials;
use crate::state::PlatformState;
use crate::types::*;
use crate::window::MAIN_WINDOW_LABEL;
use pagelm_core::memory::{measure_process_tree, MemorySnapshot};
use pagelm_core::url_policy::validate_external_url;
use tauri::plugin::PermissionState;
use tauri::{AppHandle, Manager, Runtime, State};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_sharekit::{ShareExt, ShareTextOptions};

const MAX_TITLE_LEN: usize = 128;
const MAX_BODY_LEN: usize = 512;
const MAX_SHARE_TEXT_LEN: usize = 4000;

fn has_control(value: &str, allow_newlines: bool) -> bool {
    value.chars().any(|c| {
        if allow_newlines && matches!(c, '\n' | '\t') {
            false
        } else {
            c.is_control()
        }
    })
}

fn window_state<R: Runtime>(window: &tauri::WebviewWindow<R>) -> WindowState {
    WindowState {
        maximized: window.is_maximized().unwrap_or(false),
        fullscreen: window.is_fullscreen().unwrap_or(false),
        focused: window.is_focused().unwrap_or(false),
        minimized: window.is_minimized().unwrap_or(false),
        visible: window.is_visible().unwrap_or(false),
    }
}

#[tauri::command]
pub fn platform_describe(state: State<'_, PlatformState>) -> RuntimeDescription {
    let credential_status = credentials::status();
    let desktop = cfg!(any(
        target_os = "linux",
        target_os = "macos",
        target_os = "windows"
    ));
    let mobile = cfg!(any(target_os = "android", target_os = "ios"));
    let system_webview = if cfg!(target_os = "linux") {
        "webkitgtk"
    } else if cfg!(target_os = "macos") {
        "wkwebview"
    } else if cfg!(target_os = "windows") {
        "webview2"
    } else if cfg!(target_os = "android") {
        "android-webview"
    } else if cfg!(target_os = "ios") {
        "ios-wkwebview"
    } else {
        "system-webview"
    };
    RuntimeDescription {
        app: "pagelm-desktop".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        family: if mobile { "mobile" } else { "desktop" }.to_string(),
        platform_kind: "tauri".to_string(),
        app_origin: state.app_origin.clone(),
        is_debug: cfg!(debug_assertions),
        origin_locked: true,
        capabilities: RuntimeCapabilities {
            file_picker: true,
            file_access: true,
            drag_drop: true,
            secure_credentials: credential_status.available,
            notifications: true,
            system_tray: desktop,
            global_shortcuts: desktop,
            deep_links: true,
            mobile_share_sheet: mobile
                || cfg!(any(target_os = "macos", target_os = "windows")),
            external_links: true,
            window_controls: desktop,
            memory_telemetry: true,
            system_webview: system_webview.to_string(),
        },
        credential_backend: credential_status.backend,
        transport: if state.allow_dev_loopback {
            "http-dev".to_string()
        } else {
            "https".to_string()
        },
    }
}

#[tauri::command]
pub fn platform_memory_usage() -> MemorySnapshot {
    measure_process_tree(std::process::id())
}

#[tauri::command]
pub fn platform_deep_link_validate(raw: String) -> DeepLinkValidation {
    if raw.len() > pagelm_core::deep_link::MAX_DEEP_LINK_LEN {
        return DeepLinkValidation {
            valid: false,
            target: None,
            error: Some("deep link is too long".to_string()),
        };
    }
    match pagelm_core::parse_deep_link(&raw) {
        Ok(target) => DeepLinkValidation {
            valid: true,
            target: Some(target),
            error: None,
        },
        Err(err) => DeepLinkValidation {
            valid: false,
            target: None,
            error: Some(err.to_string()),
        },
    }
}

#[tauri::command]
pub fn platform_pending_deep_link(
    state: State<'_, PlatformState>,
    consume: Option<bool>,
) -> Option<pagelm_core::DeepLinkTarget> {
    let mut pending = state.pending_deep_link.lock().ok()?;
    if consume.unwrap_or(true) {
        pending.take()
    } else {
        pending.clone()
    }
}

#[tauri::command]
pub fn platform_credential_status() -> credentials::CredentialStatus {
    credentials::status()
}

#[tauri::command]
pub fn platform_credential_set(name: String, secret: String) -> Result<(), String> {
    credentials::set(&name, &secret)
}

#[tauri::command]
pub fn platform_credential_get(name: String) -> Result<Option<String>, String> {
    credentials::get(&name)
}

#[tauri::command]
pub fn platform_credential_delete(name: String) -> Result<bool, String> {
    credentials::delete(&name)
}

#[tauri::command]
pub fn platform_notification_permission(
    app: AppHandle,
    request: Option<bool>,
) -> Result<String, String> {
    let permission = if request.unwrap_or(false) {
        app.notification().request_permission()
    } else {
        app.notification().permission_state()
    }
    .map_err(|_| "notification permission could not be checked".to_string())?;
    let label = match permission {
        PermissionState::Granted => "granted",
        PermissionState::Denied => "denied",
        PermissionState::Prompt => "prompt",
        PermissionState::PromptWithRationale => "prompt-with-rationale",
    };
    Ok(label.to_string())
}

#[tauri::command]
pub fn platform_notify(app: AppHandle, request: NotifyRequest) -> Result<(), String> {
    let title = request.title.trim();
    let body = request.body.trim();
    if title.is_empty() || title.len() > MAX_TITLE_LEN || has_control(title, false) {
        return Err("notification title is invalid".to_string());
    }
    if body.is_empty() || body.len() > MAX_BODY_LEN || has_control(body, true) {
        return Err("notification body is invalid".to_string());
    }
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|_| "notification could not be delivered".to_string())
}

#[tauri::command]
pub fn platform_share(app: AppHandle, request: ShareRequest) -> Result<ShareResult, String> {
    let title = request.title.unwrap_or_default();
    let text = request.text.unwrap_or_default();
    let url = request.url.unwrap_or_default();
    if title.len() > MAX_TITLE_LEN || has_control(&title, false) {
        return Err("share title is invalid".to_string());
    }
    if text.len() > MAX_SHARE_TEXT_LEN || has_control(&text, true) {
        return Err("share text is invalid".to_string());
    }
    if !url.is_empty() {
        if url.len() > 2048 || has_control(&url, false) {
            return Err("share URL is invalid".to_string());
        }
        let validated =
            validate_external_url(&url).map_err(|err| format!("share URL rejected: {err}"))?;
        if validated.scheme != "https" {
            return Err("share URL must use https://".to_string());
        }
    }
    let mut parts: Vec<&str> = Vec::new();
    if !title.trim().is_empty() {
        parts.push(title.trim());
    }
    if !text.trim().is_empty() {
        parts.push(text.trim());
    }
    if !url.trim().is_empty() {
        parts.push(url.trim());
    }
    if parts.is_empty() {
        return Err("share content is empty".to_string());
    }
    let combined = parts.join("\n");
    if combined.chars().count() > MAX_SHARE_TEXT_LEN {
        return Err("share content is too long".to_string());
    }
    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return Ok(ShareResult {
            shared: false,
            method: "unavailable".to_string(),
            reason: Some("main window is not available".to_string()),
        });
    };
    match app
        .share()
        .share_text(window, combined, ShareTextOptions::default())
    {
        Ok(()) => Ok(ShareResult {
            shared: true,
            method: "native".to_string(),
            reason: None,
        }),
        Err(err) => Ok(ShareResult {
            shared: false,
            method: "unavailable".to_string(),
            reason: Some(err.to_string()),
        }),
    }
}

#[tauri::command]
pub fn platform_open_external(app: AppHandle, url: String) -> Result<String, String> {
    let validated = validate_external_url(&url).map_err(|err| err.to_string())?;
    app.opener()
        .open_url(validated.url.clone(), None::<&str>)
        .map_err(|_| "external URL could not be opened".to_string())?;
    Ok(validated.url)
}

#[tauri::command]
pub fn platform_window_control(
    app: AppHandle,
    action: String,
    value: Option<bool>,
) -> Result<WindowState, String> {
    let window = app
        .get_webview_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| "main window is not available".to_string())?;
    match action.as_str() {
        "minimize" => window.minimize(),
        "toggle-maximize" => {
            if window.is_maximized().unwrap_or(false) {
                window.unmaximize()
            } else {
                window.maximize()
            }
        }
        "maximize" => window.maximize(),
        "unmaximize" => window.unmaximize(),
        "close" => window.close(),
        "fullscreen" => window.set_fullscreen(value.unwrap_or(true)),
        "focus" => window.set_focus(),
        "show" => window.show(),
        "hide" => window.hide(),
        "start-dragging" => window.start_dragging(),
        "state" => Ok(()),
        _ => return Err("window action is not allowlisted".to_string()),
    }
    .map_err(|_| format!("window action failed: {action}"))?;
    Ok(window_state(&window))
}

#[tauri::command]
pub fn platform_tray_update(
    app: AppHandle,
    request: TrayUpdateRequest,
) -> Result<(), String> {
    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    {
        crate::tray::update_tray(&app, &request)
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = (app, request);
        Err("system tray is only available on desktop".to_string())
    }
}

#[tauri::command]
pub fn platform_shortcut_register(
    app: AppHandle,
    state: State<'_, PlatformState>,
    action: String,
    accelerator: Option<String>,
) -> Result<ShortcutRegistration, String> {
    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    {
        crate::shortcuts::register(&app, &state, &action, accelerator.as_deref())
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = (app, state, action, accelerator);
        Err("global shortcuts are only available on desktop".to_string())
    }
}

#[tauri::command]
pub fn platform_shortcut_unregister(
    app: AppHandle,
    state: State<'_, PlatformState>,
    action: String,
) -> Result<ShortcutRegistration, String> {
    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    {
        crate::shortcuts::unregister(&app, &state, &action)
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = (app, state, action);
        Err("global shortcuts are only available on desktop".to_string())
    }
}

#[tauri::command]
pub fn platform_shortcut_list(state: State<'_, PlatformState>) -> ShortcutList {
    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    {
        crate::shortcuts::list(&state)
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = state;
        ShortcutList {
            platform: std::env::consts::OS.to_string(),
            supported: false,
            shortcuts: Vec::new(),
        }
    }
}

