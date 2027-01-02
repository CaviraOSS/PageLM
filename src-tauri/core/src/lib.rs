//! Pure-Rust core for the PageLM native shell.
//!
//! This crate deliberately has no Tauri or WebKit dependency so the validation,
//! path policy, deep-link parsing and memory telemetry logic can be built and
//! tested on any machine, including CI images without GTK/WebKitGTK headers.

pub mod deep_link;
pub mod memory;
pub mod path_policy;
pub mod setup;
pub mod url_policy;

pub use deep_link::{parse_deep_link, DeepLinkTarget};
pub use memory::{measure_process_tree, MemorySnapshot, ProcessMemory};
pub use path_policy::{
    validate_absolute_path, validate_relative_path, validate_scoped_path, PathGrant, PathPolicyError,
};
pub use url_policy::{
    is_allowed_navigation, validate_app_url, validate_external_url, PolicyError, ValidatedExternalUrl,
};

pub const DEEP_LINK_SCHEME: &str = "pagelm";
pub const PRODUCTION_APP_URL: &str = "https://pagelm.app";
pub const DEVELOPMENT_APP_URL: &str = "http://localhost:2001";
