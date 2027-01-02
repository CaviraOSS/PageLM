const COMMANDS: &[&str] = &[
    "platform_describe",
    "platform_setup_status",
    "platform_setup_complete",
    "platform_memory_usage",
    "platform_grant_paths",
    "platform_file_action",
    "platform_credential_status",
    "platform_credential_set",
    "platform_credential_get",
    "platform_credential_delete",
    "platform_notify",
    "platform_notification_permission",
    "platform_share",
    "platform_open_external",
    "platform_window_control",
    "platform_tray_update",
    "platform_shortcut_register",
    "platform_shortcut_unregister",
    "platform_shortcut_list",
    "platform_deep_link_validate",
    "platform_pending_deep_link",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
