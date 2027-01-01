use crate::{credentials, state::PlatformState};
use pagelm_core::setup::{SetupSettings, SetupStorage};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use url::{Host, Url};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupLocations {
    config: String,
    data: String,
    files: String,
    settings: String,
}

#[derive(Serialize)]
#[serde(
    tag = "state",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum SetupState {
    Required {
        setup_completed: bool,
    },
    Complete {
        setup_completed: bool,
        settings: SetupSettings,
    },
    StorageError {
        setup_completed: bool,
        message: &'static str,
    },
}

impl SetupState {
    fn storage_error() -> Self {
        Self::StorageError {
            setup_completed: false,
            message: "PageLM couldn't open its local settings. Check the app folder and its permissions, then try again.",
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SetupInput {
    provider: String,
    model: String,
    base_url: Option<String>,
    api_key: Option<String>,
}

impl SetupInput {
    fn validate(&self) -> Result<SetupSettings, String> {
        let provider = self.provider.trim();
        if provider.len() > 32
            || !provider
                .as_bytes()
                .first()
                .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
            || !provider
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, b'_' | b'-'))
        {
            return Err("Invalid provider selection.".into());
        }
        let model = self.model.trim();
        if model.is_empty() || model.len() > 200 || self.model.chars().any(char::is_control) {
            return Err("Invalid model selection.".into());
        }
        let base_url = self
            .base_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let base_url = base_url.map(validate_base_url).transpose()?;
        Ok(SetupSettings {
            provider: Some(provider.into()),
            model: Some(model.into()),
            base_url,
        })
    }
}

fn validate_base_url(raw: &str) -> Result<String, String> {
    let invalid = || {
        "Use an HTTPS or loopback HTTP base URL without credentials, query or fragment.".to_string()
    };
    if raw.len() > 2048 || raw.chars().any(char::is_control) {
        return Err(invalid());
    }
    let url = Url::parse(raw).map_err(|_| invalid())?;
    let loopback = match url.host() {
        Some(Host::Domain(host)) => host == "localhost",
        Some(Host::Ipv4(host)) => host.is_loopback(),
        Some(Host::Ipv6(host)) => host.is_loopback(),
        None => return Err(invalid()),
    };
    if (url.scheme() != "https" && !(url.scheme() == "http" && loopback))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(invalid());
    }
    Ok(url.into())
}

fn storage_dirs(app: &AppHandle) -> tauri::Result<(PathBuf, PathBuf)> {
    let path = app.path();
    #[cfg(desktop)]
    {
        let name = if cfg!(target_os = "linux") {
            "pagelm"
        } else {
            "PageLM"
        };
        Ok((
            path.config_dir()?.join(name),
            path.local_data_dir()?.join(name),
        ))
    }
    #[cfg(mobile)]
    {
        Ok((path.app_config_dir()?, path.app_data_dir()?))
    }
}

fn initialize(app: &AppHandle, state: &PlatformState) -> Option<SetupStorage> {
    let mut root = state.sandbox_root.lock().ok()?;
    let storage = (|| {
        let (config, data) = storage_dirs(app).ok()?;
        SetupStorage::initialize(&config, &data).ok()
    })();
    *root = storage.as_ref().map(|storage| {
        #[cfg(desktop)]
        if let Ok(old_data) = app.path().app_data_dir() {
            let old_files = old_data.join("files");
            let legacy_files = old_files
                .symlink_metadata()
                .is_ok_and(|metadata| metadata.is_dir())
                && old_files
                    .read_dir()
                    .is_ok_and(|mut entries| entries.next().is_some());
            if legacy_files {
                return old_files;
            }
        }
        storage.files_dir.clone()
    });
    storage
}

pub fn initialize_at_launch(app: &AppHandle) {
    let state = app.state::<PlatformState>();
    let _ = initialize(app, &state);
}

fn snapshot(storage: SetupStorage) -> SetupState {
    if storage.completed() {
        SetupState::Complete {
            setup_completed: true,
            settings: storage.selection(),
        }
    } else {
        SetupState::Required {
            setup_completed: false,
        }
    }
}

#[tauri::command]
pub fn platform_setup_locations(app: AppHandle) -> Result<SetupLocations, String> {
    let (config, data) =
        storage_dirs(&app).map_err(|_| "PageLM couldn't resolve its app folders.".to_string())?;
    Ok(SetupLocations {
        files: data.join("files").to_string_lossy().into_owned(),
        settings: config.join("settings.json").to_string_lossy().into_owned(),
        config: config.to_string_lossy().into_owned(),
        data: data.to_string_lossy().into_owned(),
    })
}

#[tauri::command]
pub fn platform_setup_reveal(app: AppHandle) -> Result<String, String> {
    let (config, data) =
        storage_dirs(&app).map_err(|_| "PageLM couldn't resolve its app folders.".to_string())?;
    let state = app.state::<PlatformState>();
    {
        let Ok(_lock) = state.setup_lock.lock() else {
            return Err("PageLM couldn't open its app folder right now.".to_string());
        };
        let _ = initialize(&app, &state);
    }
    let target = if config.is_dir() { config } else { data };
    app.opener()
        .reveal_item_in_dir(&target)
        .map_err(|_| "PageLM couldn't open its app folder.".to_string())?;
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn platform_setup_status(app: AppHandle) -> SetupState {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<PlatformState>();
        let Ok(_lock) = state.setup_lock.lock() else {
            return SetupState::storage_error();
        };
        initialize(&app, &state).map_or_else(SetupState::storage_error, snapshot)
    })
    .await
    .unwrap_or_else(|_| SetupState::storage_error())
}

#[tauri::command]
pub async fn platform_setup_complete(
    app: AppHandle,
    input: Option<SetupInput>,
) -> Result<SetupState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<PlatformState>();
        let Ok(_lock) = state.setup_lock.lock() else {
            return Ok(SetupState::storage_error());
        };
        let Some(mut storage) = initialize(&app, &state) else {
            return Ok(SetupState::storage_error());
        };
        if storage.completed() {
            return Ok(snapshot(storage));
        }
        let selection = input.as_ref().map(SetupInput::validate).transpose()?;
        if let (Some(input), Some(provider)) = (
            input.as_ref(),
            selection
                .as_ref()
                .and_then(|settings| settings.provider.as_ref()),
        ) {
            if let Some(key) = input
                .api_key
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                credentials::set(&format!("provider-{provider}-api-key"), key)?;
            }
        }
        if storage.complete(selection).is_err() {
            return Ok(SetupState::storage_error());
        }
        Ok(snapshot(storage))
    })
    .await
    .unwrap_or_else(|_| Ok(SetupState::storage_error()))
}
