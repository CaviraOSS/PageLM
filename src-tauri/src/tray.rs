use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};
use crate::types::{TrayActionPayload, TrayUpdateRequest};
use crate::window::show_main_window;

pub const TRAY_ID: &str = "pagelm-tray";

pub struct TrayHandles {
    pub low_resource: CheckMenuItem<tauri::Wry>,
}

fn emit_tray_action(app: &AppHandle, action: &str) {
    let _ = app.emit(
        "platform://tray-action",
        TrayActionPayload {
            action: action.to_string(),
        },
    );
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open PageLM", true, None::<&str>)?;
    let new_chat = MenuItem::with_id(app, "new-chat", "New Chat", true, None::<&str>)?;
    let focus = MenuItem::with_id(app, "quick-focus-timer", "Quick Focus Timer", true, None::<&str>)?;
    let low = CheckMenuItem::with_id(
        app,
        "toggle-low-resource",
        "Low-Resource Mode",
        true,
        false,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit PageLM", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &new_chat, &focus, &low, &separator, &quit])?;
    app.manage(TrayHandles { low_resource: low });

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("PageLM")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "open" => {
                    show_main_window(app);
                    emit_tray_action(app, "open");
                }
                "new-chat" => {
                    show_main_window(app);
                    emit_tray_action(app, "new-chat");
                }
                "quick-focus-timer" => {
                    show_main_window(app);
                    emit_tray_action(app, "quick-focus-timer");
                }
                "toggle-low-resource" => {
                    let low_resource = app
                        .try_state::<crate::state::PlatformState>()
                        .and_then(|state| state.tray_ui.lock().ok().map(|ui| ui.low_resource))
                        .unwrap_or(false);
                    let next_value = !low_resource;
                    if let Ok(mut ui) = app
                        .state::<crate::state::PlatformState>()
                        .tray_ui
                        .lock()
                    {
                        ui.low_resource = next_value;
                    }
                    if let Some(handles) = app.try_state::<TrayHandles>() {
                        let _ = handles.low_resource.set_checked(next_value);
                    }
                    emit_tray_action(app, "toggle-low-resource");
                }
                "quit" => {
                    emit_tray_action(app, "quit");
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                show_main_window(app);
                emit_tray_action(app, "open");
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    Ok(())
}

pub fn update_tray(app: &AppHandle, request: &TrayUpdateRequest) -> Result<(), String> {
    if let Some(tooltip) = request.tooltip.as_ref() {
        if tooltip.is_empty()
            || tooltip.len() > 64
            || tooltip.chars().any(|c| c.is_control())
        {
            return Err("invalid tray tooltip".to_string());
        }
    }
    let state = app.state::<crate::state::PlatformState>();
    if let Ok(mut ui) = state.tray_ui.lock() {
        if let Some(flag) = request.low_resource {
            ui.low_resource = flag;
        }
        if let Some(flag) = request.focus_timer_active {
            ui.focus_timer_active = flag;
        }
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Some(tooltip) = request.tooltip.as_ref() {
            let _ = tray.set_tooltip(Some(tooltip.as_str()));
        }
        if let Some(flag) = request.low_resource {
            if let Some(handles) = app.try_state::<TrayHandles>() {
                let _ = handles.low_resource.set_checked(flag);
            }
        }
    }
    Ok(())
}
