use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use pagelm_core::path_policy::{
    grant_covers, validate_absolute_path, MAX_FILE_BYTES,
};
use pagelm_core::PathGrant;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

use crate::state::PlatformState;

const MAX_GRANTS: usize = 256;
const MAX_GRANT_PATHS: usize = 64;
const MAX_LIST_ENTRIES: usize = 1000;
const MAX_WRITE_BYTES: usize = 48 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GrantedPath {
    pub path: String,
    pub directory: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileActionRequest {
    pub action: String,
    pub path: String,
    #[serde(default)]
    pub encoding: Option<String>,
    #[serde(default)]
    pub data: Option<String>,
    #[serde(default)]
    pub max_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub kind: String,
    pub size: u64,
    pub modified_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileActionResult {
    pub action: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub encoding: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub modified_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub entries: Option<Vec<FileEntry>>,
}

fn modified_ms(metadata: &std::fs::Metadata) -> Option<u64> {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
}

fn canonical_string(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

fn sandbox_covers(state: &PlatformState, canonical_target: &Path) -> bool {
    let guard = state.sandbox_root.lock().ok();
    let Some(guard) = guard else {
        return false;
    };
    let Some(root) = guard.as_ref() else {
        return false;
    };
    let Ok(canonical_root) = std::fs::canonicalize(root) else {
        return false;
    };
    canonical_target.starts_with(&canonical_root)
}

fn resolve_target(
    state: &PlatformState,
    raw: &str,
    allow_missing_leaf: bool,
) -> Result<PathBuf, String> {
    let canonical = validate_absolute_path(raw, allow_missing_leaf).map_err(|err| err.to_string())?;
    let grants = state.grants.lock().map_err(|_| "path grant state is unavailable")?;
    if grants.iter().any(|grant| grant_covers(grant, &canonical)) || sandbox_covers(state, &canonical)
    {
        return Ok(canonical);
    }
    Err("path is outside the granted file scope".to_string())
}

#[tauri::command]
pub fn platform_grant_paths(
    state: State<'_, PlatformState>,
    paths: Vec<String>,
) -> Result<Vec<GrantedPath>, String> {
    if paths.is_empty() {
        return Err("no paths provided".to_string());
    }
    if paths.len() > MAX_GRANT_PATHS {
        return Err("too many paths provided".to_string());
    }
    let mut granted = Vec::with_capacity(paths.len());
    let mut resolved = Vec::with_capacity(paths.len());
    for raw in &paths {
        let canonical = validate_absolute_path(raw, true).map_err(|err| err.to_string())?;
        let directory = if canonical.exists() {
            let metadata = std::fs::symlink_metadata(&canonical)
                .map_err(|_| "path could not be inspected".to_string())?;
            if metadata.file_type().is_symlink() {
                return Err("symbolic links are not accessible".to_string());
            }
            metadata.is_dir()
        } else {
            false
        };
        resolved.push(PathGrant {
            path: canonical.clone(),
            directory,
        });
        granted.push(GrantedPath {
            path: canonical_string(&canonical),
            directory,
        });
    }
    let mut grants = state.grants.lock().map_err(|_| "path grant state is unavailable")?;
    for grant in resolved {
        if let Some(existing) = grants.iter_mut().find(|item| item.path == grant.path) {
            existing.directory = grant.directory;
        } else {
            if grants.len() >= MAX_GRANTS {
                return Err("path grant limit reached".to_string());
            }
            grants.push(grant);
        }
    }
    Ok(granted)
}

fn encode_content(bytes: &[u8], encoding: Option<&str>) -> Result<(String, String), String> {
    match encoding.unwrap_or("utf8") {
        "utf8" => String::from_utf8(bytes.to_vec())
            .map(|text| (text, "utf8".to_string()))
            .map_err(|_| "file is not valid UTF-8; request base64 encoding".to_string()),
        "base64" => Ok((BASE64.encode(bytes), "base64".to_string())),
        _ => Err("unsupported encoding".to_string()),
    }
}

fn decode_content(data: Option<&str>, encoding: Option<&str>) -> Result<Vec<u8>, String> {
    let data = data.ok_or_else(|| "write data is required".to_string())?;
    if data.len() > MAX_WRITE_BYTES {
        return Err("write payload is too large".to_string());
    }
    match encoding.unwrap_or("utf8") {
        "utf8" => Ok(data.as_bytes().to_vec()),
        "base64" => BASE64
            .decode(data)
            .map_err(|_| "write data is not valid base64".to_string()),
        _ => Err("unsupported encoding".to_string()),
    }
}

fn write_atomic(target: &Path, bytes: &[u8], overwrite: bool) -> Result<(), String> {
    if target.exists() {
        let metadata =
            std::fs::symlink_metadata(target).map_err(|_| "target could not be inspected".to_string())?;
        if metadata.file_type().is_symlink() {
            return Err("symbolic links are not accessible".to_string());
        }
        if metadata.is_dir() {
            return Err("target path is a directory".to_string());
        }
        if !overwrite {
            return Err("target file already exists".to_string());
        }
    }
    let parent = target
        .parent()
        .ok_or_else(|| "target parent directory is missing".to_string())?;
    if target.file_name().and_then(|name| name.to_str()).is_none() {
        return Err("target file name is invalid".to_string());
    }
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let temp = parent.join(format!(
        "pagelm-tmp-{}-{nonce}.tmp",
        std::process::id()
    ));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(&temp)
        .map_err(|_| "could not create a temporary file in the destination directory".to_string())?;
    let write_result = file
        .write_all(bytes)
        .and_then(|_| file.sync_all())
        .map_err(|_| "failed to write file".to_string());
    drop(file);
    if write_result.is_err() {
        let _ = std::fs::remove_file(&temp);
        return write_result;
    }
    std::fs::rename(&temp, target).map_err(|_| {
        let _ = std::fs::remove_file(&temp);
        "failed to finalize file write".to_string()
    })
}

#[tauri::command]
pub fn platform_file_action(
    state: State<'_, PlatformState>,
    request: FileActionRequest,
) -> Result<FileActionResult, String> {
    match request.action.as_str() {
        "read" => {
            let target = resolve_target(&state, &request.path, false)?;
            let metadata =
                std::fs::symlink_metadata(&target).map_err(|_| "file could not be inspected".to_string())?;
            if metadata.file_type().is_symlink() {
                return Err("symbolic links are not accessible".to_string());
            }
            if !metadata.is_file() {
                return Err("target path is not a regular file".to_string());
            }
            let limit = request
                .max_bytes
                .unwrap_or(MAX_FILE_BYTES)
                .min(MAX_FILE_BYTES);
            if metadata.len() > limit {
                return Err("file exceeds the allowed read size".to_string());
            }
            let bytes = std::fs::read(&target).map_err(|_| "file could not be read".to_string())?;
            if bytes.len() as u64 > MAX_FILE_BYTES {
                return Err("file exceeds the allowed read size".to_string());
            }
            let (content, encoding) = encode_content(&bytes, request.encoding.as_deref())?;
            Ok(FileActionResult {
                action: "read".to_string(),
                path: canonical_string(&target),
                content: Some(content),
                encoding: Some(encoding),
                bytes: Some(bytes.len() as u64),
                kind: Some("file".to_string()),
                modified_ms: modified_ms(&metadata),
                entries: None,
            })
        }
        "write" => {
            if request.encoding.as_deref().is_some_and(|value| !matches!(value, "utf8" | "base64")) {
                return Err("unsupported encoding".to_string());
            }
            let bytes = decode_content(request.data.as_deref(), request.encoding.as_deref())?;
            if bytes.len() > MAX_WRITE_BYTES {
                return Err("write payload is too large".to_string());
            }
            let target = resolve_target(&state, &request.path, true)?;
            write_atomic(&target, &bytes, true)?;
            Ok(FileActionResult {
                action: "write".to_string(),
                path: canonical_string(&target),
                content: None,
                encoding: None,
                bytes: Some(bytes.len() as u64),
                kind: Some("file".to_string()),
                modified_ms: None,
                entries: None,
            })
        }
        "list" => {
            let target = resolve_target(&state, &request.path, false)?;
            let metadata =
                std::fs::symlink_metadata(&target).map_err(|_| "directory could not be inspected".to_string())?;
            if metadata.file_type().is_symlink() {
                return Err("symbolic links are not accessible".to_string());
            }
            if !metadata.is_dir() {
                return Err("target path is not a directory".to_string());
            }
            let mut entries = Vec::new();
            let read_dir = std::fs::read_dir(&target).map_err(|_| "directory could not be read".to_string())?;
            for entry in read_dir.flatten() {
                if entries.len() >= MAX_LIST_ENTRIES {
                    break;
                }
                let name = entry.file_name();
                let Some(name_str) = name.to_str() else {
                    continue;
                };
                if name_str.starts_with('.') {
                    continue;
                }
                let Ok(meta) = std::fs::symlink_metadata(entry.path()) else {
                    continue;
                };
                if meta.file_type().is_symlink() {
                    continue;
                }
                let kind = if meta.is_dir() { "directory" } else { "file" };
                entries.push(FileEntry {
                    name: name_str.to_string(),
                    path: canonical_string(&entry.path()),
                    kind: kind.to_string(),
                    size: if meta.is_dir() { 0 } else { meta.len() },
                    modified_ms: modified_ms(&meta),
                });
            }
            entries.sort_by(|left, right| left.name.cmp(&right.name));
            Ok(FileActionResult {
                action: "list".to_string(),
                path: canonical_string(&target),
                content: None,
                encoding: None,
                bytes: None,
                kind: Some("directory".to_string()),
                modified_ms: modified_ms(&metadata),
                entries: Some(entries),
            })
        }
        "stat" => {
            let target = resolve_target(&state, &request.path, false)?;
            let metadata =
                std::fs::symlink_metadata(&target).map_err(|_| "path could not be inspected".to_string())?;
            if metadata.file_type().is_symlink() {
                return Err("symbolic links are not accessible".to_string());
            }
            let kind = if metadata.is_dir() {
                "directory"
            } else if metadata.is_file() {
                "file"
            } else {
                return Err("unsupported file type".to_string());
            };
            Ok(FileActionResult {
                action: "stat".to_string(),
                path: canonical_string(&target),
                content: None,
                encoding: None,
                bytes: Some(metadata.len()),
                kind: Some(kind.to_string()),
                modified_ms: modified_ms(&metadata),
                entries: None,
            })
        }
        _ => Err("unsupported file action".to_string()),
    }
}
