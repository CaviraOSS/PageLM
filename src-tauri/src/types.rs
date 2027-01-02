use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeCapabilities {
    pub file_picker: bool,
    pub file_access: bool,
    pub drag_drop: bool,
    pub secure_credentials: bool,
    pub notifications: bool,
    pub system_tray: bool,
    pub global_shortcuts: bool,
    pub deep_links: bool,
    pub mobile_share_sheet: bool,
    pub external_links: bool,
    pub window_controls: bool,
    pub memory_telemetry: bool,
    pub system_webview: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeDescription {
    pub app: String,
    pub version: String,
    pub os: String,
    pub arch: String,
    pub family: String,
    pub platform_kind: String,
    pub app_origin: String,
    pub is_debug: bool,
    pub origin_locked: bool,
    pub capabilities: RuntimeCapabilities,
    pub credential_backend: String,
    pub transport: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotifyRequest {
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareRequest {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareResult {
    pub shared: bool,
    pub method: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub maximized: bool,
    pub fullscreen: bool,
    pub focused: bool,
    pub minimized: bool,
    pub visible: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayUpdateRequest {
    #[serde(default)]
    pub low_resource: Option<bool>,
    #[serde(default)]
    pub focus_timer_active: Option<bool>,
    #[serde(default)]
    pub tooltip: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutRegistration {
    pub action: String,
    pub registered: bool,
    pub accelerator: Option<String>,
    pub fallback: bool,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutEntry {
    pub action: String,
    pub accelerator: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutList {
    pub platform: String,
    pub supported: bool,
    pub shortcuts: Vec<ShortcutEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepLinkValidation {
    pub valid: bool,
    pub target: Option<pagelm_core::DeepLinkTarget>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayActionPayload {
    pub action: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutPayload {
    pub action: String,
}
