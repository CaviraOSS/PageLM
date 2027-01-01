pub mod commands;
pub mod credentials;
pub mod file_access;
pub mod state;
#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
pub mod shortcuts;
pub mod types;
#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
pub mod tray;
pub mod window;

use pagelm_core::url_policy::{resolve_start_url, validate_app_url};
use serde_json::json;
use state::PlatformState;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_deep_link::DeepLinkExt;
use window::{show_main_window, MAIN_WINDOW_LABEL};

pub fn dispatch_deep_link(app: &AppHandle, raw: &str) {
    match pagelm_core::parse_deep_link(raw) {
        Ok(target) => {
            if let Ok(mut pending) = app.state::<PlatformState>().pending_deep_link.lock() {
                *pending = Some(target.clone());
            }
            show_main_window(app);
            let _ = app.emit("platform://deep-link", target);
        }
        Err(err) => {
            let _ = app.emit(
                "platform://deep-link-rejected",
                json!({ "code": err.code, "message": err.message }),
            );
            eprintln!("rejected deep link: {} ({})", err.code, err.message);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let debug = cfg!(debug_assertions);
    let production_url =
        option_env!("PAGELM_PRODUCTION_URL").unwrap_or(pagelm_core::PRODUCTION_APP_URL);
    let dev_override = std::env::var("PAGELM_DEV_URL").ok();
    let start_url = resolve_start_url(debug, dev_override.as_deref(), production_url)
        .unwrap_or_else(|_| format!("{}/", pagelm_core::PRODUCTION_APP_URL));
    let app_origin = validate_app_url(&start_url, debug)
        .unwrap_or_else(|_| pagelm_core::PRODUCTION_APP_URL.to_string());
    let allow_dev_loopback = debug;
    let navigation_origin = app_origin.clone();
    let window_url = url::Url::parse(&start_url)
        .or_else(|_| url::Url::parse(&format!("{}/", pagelm_core::PRODUCTION_APP_URL)))
        .expect("PageLM application URL must be valid");

    let state = PlatformState::new(app_origin.clone(), allow_dev_loopback);
    let mut builder = tauri::Builder::default().manage(state);

    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sharekit::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(move |app| {
            let window = tauri::WebviewWindowBuilder::new(
                app,
                MAIN_WINDOW_LABEL,
                tauri::WebviewUrl::External(window_url.clone()),
            )
            .title("PageLM")
            .inner_size(1280.0, 820.0)
            .min_inner_size(960.0, 640.0)
            .resizable(true)
            .center()
            .on_navigation(move |url| {
                pagelm_core::is_allowed_navigation(
                    url.as_str(),
                    &navigation_origin,
                    allow_dev_loopback,
                )
            })
            .build()?;
            let _ = window;

            if let Ok(data_dir) = app.path().app_data_dir() {
                let files = data_dir.join("files");
                if std::fs::create_dir_all(&files).is_ok() {
                    if let Ok(mut root) = app.state::<PlatformState>().sandbox_root.lock() {
                        *root = Some(files);
                    }
                }
            }

            #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
            {
                let state = app.state::<PlatformState>();
                if let Err(err) = tray::setup_tray(app.handle()) {
                    eprintln!("system tray is unavailable: {err}");
                }
                shortcuts::register_at_startup(app.handle(), &state);
            }

            let deep_link = app.deep_link();
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            {
                if debug {
                    let _ = deep_link.register_all();
                }
            }
            let open_handle: AppHandle = app.handle().clone();
            deep_link.on_open_url(move |event| {
                for url in event.urls() {
                    dispatch_deep_link(&open_handle, url.as_str());
                }
            });
            if let Ok(Some(urls)) = deep_link.get_current() {
                for url in urls {
                    dispatch_deep_link(app.handle(), url.as_str());
                }
            }

            let _ = app.emit(
                "platform://ready",
                json!({
                    "origin": app_origin_for_emit(app),
                    "family": if cfg!(any(target_os = "android", target_os = "ios")) { "mobile" } else { "desktop" },
                }),
            );
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::platform_describe,
            commands::platform_memory_usage,
            commands::platform_deep_link_validate,
            commands::platform_pending_deep_link,
            file_access::platform_grant_paths,
            file_access::platform_file_action,
            commands::platform_credential_status,
            commands::platform_credential_set,
            commands::platform_credential_get,
            commands::platform_credential_delete,
            commands::platform_notification_permission,
            commands::platform_notify,
            commands::platform_share,
            commands::platform_open_external,
            commands::platform_window_control,
            commands::platform_tray_update,
            commands::platform_shortcut_register,
            commands::platform_shortcut_unregister,
            commands::platform_shortcut_list,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PageLM desktop shell");
}

fn app_origin_for_emit(app: &tauri::App) -> String {
    app.state::<PlatformState>().app_origin.clone()
}
