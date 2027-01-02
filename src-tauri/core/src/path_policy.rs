//! Path validation for scoped native file access.
//!
//! Every path crossing the IPC boundary is checked for traversal, symlink
//! redirection, hidden dotfiles/dot-directories and cross-platform reserved
//! names before any filesystem operation runs.

use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::{Component, Path, PathBuf};

pub const MAX_PATH_LEN: usize = 4096;
pub const MAX_SEGMENT_LEN: usize = 255;
pub const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;

const RESERVED_NAMES: &[&str] = &[
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8",
    "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PathPolicyError {
    pub code: &'static str,
    pub message: String,
}

impl PathPolicyError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl fmt::Display for PathPolicyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for PathPolicyError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PathGrant {
    pub path: PathBuf,
    pub directory: bool,
}

fn validate_segment(segment: &str) -> Result<(), PathPolicyError> {
    if segment.is_empty() || segment == "." || segment == ".." {
        return Err(PathPolicyError::new(
            "invalid_segment",
            "path contains an empty or relative segment",
        ));
    }
    if segment.starts_with('.') {
        return Err(PathPolicyError::new(
            "dotfile_forbidden",
            "hidden files and directories are not accessible",
        ));
    }
    if segment.len() > MAX_SEGMENT_LEN {
        return Err(PathPolicyError::new(
            "segment_too_long",
            "path segment is too long",
        ));
    }
    if segment.ends_with('.') || segment.ends_with(' ') {
        return Err(PathPolicyError::new(
            "invalid_segment",
            "path segment may not end with a dot or space",
        ));
    }
    if segment.chars().any(|c| {
        c.is_control()
            || matches!(c, '/' | '\\' | '<' | '>' | ':' | '"' | '|' | '?' | '*' | '\0')
    }) {
        return Err(PathPolicyError::new(
            "invalid_segment",
            "path segment contains disallowed characters",
        ));
    }
    let stem = segment.split('.').next().unwrap_or(segment).to_ascii_lowercase();
    if RESERVED_NAMES.contains(&stem.as_str()) {
        return Err(PathPolicyError::new(
            "reserved_name",
            "path segment uses a reserved device name",
        ));
    }
    Ok(())
}

fn validate_raw_path_string(raw: &str) -> Result<(), PathPolicyError> {
    if raw.is_empty() {
        return Err(PathPolicyError::new("empty_path", "path is empty"));
    }
    if raw.len() > MAX_PATH_LEN {
        return Err(PathPolicyError::new("path_too_long", "path is too long"));
    }
    if raw.contains('\0') || raw.chars().any(|c| c.is_control()) {
        return Err(PathPolicyError::new(
            "invalid_path",
            "path contains control characters",
        ));
    }
    if raw.contains('\\') {
        return Err(PathPolicyError::new(
            "invalid_path",
            "backslashes are not accepted in portable paths",
        ));
    }
    Ok(())
}

/// Validate a relative path (for OPFS/sandbox-style operations). Rejects
/// absolute paths, traversal, dotfiles, Windows drive prefixes and reserved names.
pub fn validate_relative_path(raw: &str) -> Result<PathBuf, PathPolicyError> {
    validate_raw_path_string(raw)?;
    if raw.starts_with('/') {
        return Err(PathPolicyError::new(
            "absolute_path",
            "relative path expected",
        ));
    }
    let mut result = PathBuf::new();
    for segment in raw.split('/') {
        validate_segment(segment)?;
        result.push(segment);
    }
    Ok(result)
}

fn reject_symlink_components(path: &Path) -> Result<(), PathPolicyError> {
    for component in path.components() {
        if let Component::Normal(segment) = component {
            let name = segment.to_string_lossy();
            validate_segment(&name)?;
        }
    }
    Ok(())
}

fn ensure_no_symlink(path: &Path, allow_missing_leaf: bool) -> Result<(), PathPolicyError> {
    let mut current = PathBuf::new();
    let components: Vec<Component<'_>> = path.components().collect();
    for (index, component) in components.iter().enumerate() {
        current.push(component.as_os_str());
        let is_leaf = index + 1 == components.len();
        match std::fs::symlink_metadata(&current) {
            Ok(meta) => {
                if meta.file_type().is_symlink() {
                    return Err(PathPolicyError::new(
                        "symlink_forbidden",
                        "symbolic links are not accessible",
                    ));
                }
            }
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                if !(allow_missing_leaf && is_leaf) {
                    return Err(PathPolicyError::new(
                        "path_not_found",
                        "path component does not exist",
                    ));
                }
            }
            Err(_) => {
                return Err(PathPolicyError::new(
                    "path_unavailable",
                    "path could not be inspected",
                ));
            }
        }
    }
    Ok(())
}

/// Validate an absolute path that is about to be granted (for example the
/// result of a native file dialog), rejecting symlinks, dotfiles and traversal.
/// `allow_missing_leaf` permits a save destination that does not yet exist.
pub fn validate_absolute_path(
    raw: &str,
    allow_missing_leaf: bool,
) -> Result<PathBuf, PathPolicyError> {
    validate_raw_path_string(raw)?;
    let path = Path::new(raw);
    if !path.is_absolute() {
        return Err(PathPolicyError::new(
            "absolute_path_required",
            "an absolute path is required",
        ));
    }
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Prefix(prefix) => normalized.push(prefix.as_os_str()),
            Component::RootDir => normalized.push(component.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                return Err(PathPolicyError::new(
                    "traversal_forbidden",
                    "parent directory traversal is not allowed",
                ))
            }
            Component::Normal(segment) => {
                let text = segment.to_str().ok_or_else(|| {
                    PathPolicyError::new("invalid_path", "path is not valid UTF-8")
                })?;
                validate_segment(text)?;
                normalized.push(segment);
            }
        }
    }
    if normalized.file_name().is_none() {
        return Err(PathPolicyError::new(
            "invalid_path",
            "path must name a file or directory",
        ));
    }
    // Validate every existing component before canonicalization so symlinks
    // cannot be used to escape an allowed root.
    let existing_probe = if allow_missing_leaf {
        match normalized.parent() {
            Some(parent) => parent.to_path_buf(),
            None => normalized.clone(),
        }
    } else {
        normalized.clone()
    };
    reject_symlink_components(&existing_probe)?;
    if allow_missing_leaf {
        ensure_no_symlink(&normalized, true)?;
        if normalized.exists() {
            let meta = std::fs::symlink_metadata(&normalized)
                .map_err(|_| PathPolicyError::new("path_unavailable", "path could not be inspected"))?;
            if meta.file_type().is_symlink() {
                return Err(PathPolicyError::new(
                    "symlink_forbidden",
                    "symbolic links are not accessible",
                ));
            }
            let canonical = std::fs::canonicalize(&normalized).map_err(|_| {
                PathPolicyError::new("path_unavailable", "path could not be resolved")
            })?;
            Ok(canonical)
        } else {
            let parent = normalized
                .parent()
                .ok_or_else(|| PathPolicyError::new("invalid_path", "missing parent directory"))?;
            let canonical_parent = std::fs::canonicalize(parent).map_err(|_| {
                PathPolicyError::new("path_not_found", "parent directory does not exist")
            })?;
            let name = normalized
                .file_name()
                .ok_or_else(|| PathPolicyError::new("invalid_path", "missing file name"))?;
            Ok(canonical_parent.join(name))
        }
    } else {
        ensure_no_symlink(&normalized, false)?;
        let canonical = std::fs::canonicalize(&normalized)
            .map_err(|_| PathPolicyError::new("path_not_found", "path does not exist"))?;
        Ok(canonical)
    }
}

/// Resolve a relative path strictly inside `root`, rejecting symlinks that
/// would escape the canonical root.
pub fn validate_scoped_path(
    root: &Path,
    raw_relative: &str,
    allow_missing_leaf: bool,
) -> Result<PathBuf, PathPolicyError> {
    let relative = validate_relative_path(raw_relative)?;
    let canonical_root = std::fs::canonicalize(root)
        .map_err(|_| PathPolicyError::new("root_unavailable", "storage root is unavailable"))?;
    let root_meta = std::fs::symlink_metadata(&canonical_root)
        .map_err(|_| PathPolicyError::new("root_unavailable", "storage root is unavailable"))?;
    if !root_meta.is_dir() {
        return Err(PathPolicyError::new(
            "root_unavailable",
            "storage root is not a directory",
        ));
    }
    let candidate = canonical_root.join(&relative);
    let probe = if allow_missing_leaf {
        candidate.parent().unwrap_or(&canonical_root).to_path_buf()
    } else {
        candidate.clone()
    };
    ensure_no_symlink(&probe, false)?;
    if allow_missing_leaf {
        if candidate.exists() {
            let canonical = std::fs::canonicalize(&candidate)
                .map_err(|_| PathPolicyError::new("path_unavailable", "path could not be resolved"))?;
            if !canonical.starts_with(&canonical_root) {
                return Err(PathPolicyError::new(
                    "outside_root",
                    "path escapes the storage root",
                ));
            }
            return Ok(canonical);
        }
        let parent = candidate
            .parent()
            .ok_or_else(|| PathPolicyError::new("invalid_path", "missing parent directory"))?;
        let canonical_parent = std::fs::canonicalize(parent)
            .map_err(|_| PathPolicyError::new("path_not_found", "parent directory does not exist"))?;
        if !canonical_parent.starts_with(&canonical_root) {
            return Err(PathPolicyError::new(
                "outside_root",
                "path escapes the storage root",
            ));
        }
        let name = candidate
            .file_name()
            .ok_or_else(|| PathPolicyError::new("invalid_path", "missing file name"))?;
        return Ok(canonical_parent.join(name));
    }
    let canonical = std::fs::canonicalize(&candidate)
        .map_err(|_| PathPolicyError::new("path_not_found", "path does not exist"))?;
    if !canonical.starts_with(&canonical_root) {
        return Err(PathPolicyError::new(
            "outside_root",
            "path escapes the storage root",
        ));
    }
    Ok(canonical)
}

/// Check whether an already validated canonical path is covered by a grant.
pub fn grant_covers(grant: &PathGrant, canonical_target: &Path) -> bool {
    if grant.directory {
        canonical_target.starts_with(&grant.path)
    } else {
        canonical_target == grant.path
    }
}

/// Validate an absolute target for a granted file read/write/list/stat action.
pub fn validate_granted_path(
    raw: &str,
    grants: &[PathGrant],
    allow_missing_leaf: bool,
) -> Result<PathBuf, PathPolicyError> {
    let canonical = validate_absolute_path(raw, allow_missing_leaf)?;
    if grants.iter().any(|grant| grant_covers(grant, &canonical)) {
        Ok(canonical)
    } else {
        Err(PathPolicyError::new(
            "path_not_granted",
            "path is outside the granted file scope",
        ))
    }
}

/// Lexical path normalizer used by the TypeScript OPFS adapter and the server
/// validator. Rejects absolute paths, traversal and dotfiles.
pub fn normalize_portable_relative(raw: &str) -> Result<String, PathPolicyError> {
    let path = validate_relative_path(raw)?;
    Ok(path
        .components()
        .filter_map(|component| match component {
            Component::Normal(part) => Some(part.to_string_lossy().to_string()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_root(label: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("pagelm-policy-{label}-{nonce}"));
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn relative_paths_reject_traversal_dotfiles_and_drive_prefixes() {
        assert_eq!(
            validate_relative_path("exports/study-guide.pdf").unwrap(),
            PathBuf::from("exports/study-guide.pdf")
        );
        for blocked in [
            "../secret.txt",
            "a/../../b",
            "/etc/passwd",
            ".env",
            "folder/.git/config",
            "C:/windows/system32",
            "a//b",
            "con.txt",
            "name\\file",
            "trail.",
        ] {
            assert!(validate_relative_path(blocked).is_err(), "{blocked} should be rejected");
        }
    }

    #[test]
    fn scoped_paths_stay_inside_root() {
        let root = temp_root("scoped");
        fs::create_dir_all(root.join("exports")).unwrap();
        fs::write(root.join("exports/guide.txt"), "hello").unwrap();
        let resolved = validate_scoped_path(&root, "exports/guide.txt", false).unwrap();
        assert!(resolved.starts_with(fs::canonicalize(&root).unwrap()));
        assert!(validate_scoped_path(&root, "../outside.txt", false).is_err());
        fs::remove_dir_all(&root).ok();
    }

    #[cfg(unix)]
    #[test]
    fn symlink_escape_is_rejected() {
        use std::os::unix::fs::symlink;
        let root = temp_root("symlink");
        let outside = temp_root("outside");
        fs::write(outside.join("secret.txt"), "secret").unwrap();
        symlink(outside.join("secret.txt"), root.join("link.txt")).unwrap();
        assert!(validate_scoped_path(&root, "link.txt", false).is_err());
        assert!(validate_absolute_path(
            root.join("link.txt").to_str().unwrap(),
            false
        )
        .is_err());
        fs::remove_dir_all(&root).ok();
        fs::remove_dir_all(&outside).ok();
    }

    #[test]
    fn grants_cover_directories_and_exact_files() {
        let root = temp_root("grants");
        fs::create_dir_all(root.join("notes")).unwrap();
        fs::write(root.join("notes/a.md"), "a").unwrap();
        fs::write(root.join("b.md"), "b").unwrap();
        let dir_grant = PathGrant {
            path: fs::canonicalize(root.join("notes")).unwrap(),
            directory: true,
        };
        let file_grant = PathGrant {
            path: fs::canonicalize(root.join("b.md")).unwrap(),
            directory: false,
        };
        let target = root.join("notes/a.md").to_str().unwrap().to_string();
        assert_eq!(
            validate_granted_path(&target, &[dir_grant.clone(), file_grant.clone()], false).unwrap(),
            fs::canonicalize(root.join("notes/a.md")).unwrap()
        );
        let b = root.join("b.md").to_str().unwrap().to_string();
        assert!(validate_granted_path(&b, &[dir_grant], false).is_err());
        let outside = temp_root("outside-grant");
        fs::write(outside.join("x.txt"), "x").unwrap();
        assert!(validate_granted_path(
            outside.join("x.txt").to_str().unwrap(),
            &[file_grant],
            false
        )
        .is_err());
        fs::remove_dir_all(&root).ok();
        fs::remove_dir_all(&outside).ok();
    }

    #[test]
    fn missing_leaf_is_allowed_for_save_destinations() {
        let root = temp_root("save");
        let target = root.join("new-note.md");
        let validated = validate_absolute_path(target.to_str().unwrap(), true).unwrap();
        assert_eq!(validated, fs::canonicalize(&root).unwrap().join("new-note.md"));
        assert!(validate_absolute_path(target.to_str().unwrap(), false).is_err());
        fs::remove_dir_all(&root).ok();
    }
}
