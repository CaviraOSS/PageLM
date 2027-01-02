use pagelm_core::{DeepLinkTarget, PathGrant};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayUiState {
    pub low_resource: bool,
    pub focus_timer_active: bool,
}

pub struct PlatformState {
    pub grants: Mutex<Vec<PathGrant>>,
    pub sandbox_root: Mutex<Option<PathBuf>>,
    pub setup_lock: Mutex<()>,
    pub app_origin: String,
    pub allow_dev_loopback: bool,
    pub shortcuts: Mutex<HashMap<String, String>>,
    pub tray_ui: Mutex<TrayUiState>,
    pub pending_deep_link: Mutex<Option<DeepLinkTarget>>,
}

impl PlatformState {
    pub fn new(app_origin: String, allow_dev_loopback: bool) -> Self {
        Self {
            grants: Mutex::new(Vec::new()),
            sandbox_root: Mutex::new(None),
            setup_lock: Mutex::new(()),
            app_origin,
            allow_dev_loopback,
            shortcuts: Mutex::new(HashMap::new()),
            tray_ui: Mutex::new(TrayUiState::default()),
            pending_deep_link: Mutex::new(None),
        }
    }
}
