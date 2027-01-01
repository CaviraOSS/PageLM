//! Strict `pagelm://` deep-link validation.
//!
//! Deep links are untrusted external input. They are parsed into a workspace
//! route from an explicit allowlist before the frontend is allowed to navigate.

use serde::{Deserialize, Serialize};
use std::fmt;
use url::Url;

pub const MAX_DEEP_LINK_LEN: usize = 2048;
pub const MAX_QUERY_PAIRS: usize = 8;
pub const MAX_QUERY_VALUE_LEN: usize = 160;
pub const MAX_HASH_LEN: usize = 64;

const ROUTE_ALIASES: &[(&str, &str)] = &[
    ("learn", "chat"),
    ("notebooks", "notebooks"),
    ("history", "sessions"),
    ("library", "sources"),
    ("practice", "studio"),
    ("cards", "flashcards"),
    ("quiz", "quiz"),
    ("notes", "smartnotes"),
    ("report", "report"),
    ("video", "video"),
    ("learning", "learning-profile"),
    ("exam", "exam"),
    ("planner", "planner"),
    ("podcast", "podcast"),
    ("mindmap", "mindmap"),
    ("debate", "debate"),
    ("companion", "study-companion"),
    ("transcript", "transcribe"),
    ("models", "models"),
    ("simulations", "simulations"),
];

const WORKSPACE_SLUGS: &[&str] = &[
    "chat",
    "notebooks",
    "sources",
    "sessions",
    "studio",
    "flashcards",
    "quiz",
    "smartnotes",
    "report",
    "video",
    "learning-profile",
    "exam",
    "planner",
    "podcast",
    "mindmap",
    "debate",
    "study-companion",
    "transcribe",
    "models",
    "simulations",
    "answer-evaluator",
    "assignments",
    "code-lab",
    "concept-atlas",
    "courses",
    "math-lab",
];

const DETAIL_SLUGS: &[&str] = &[
    "chat",
    "notebooks",
    "sources",
    "sessions",
    "flashcards",
    "quiz",
    "smartnotes",
    "exam",
    "planner",
    "podcast",
    "mindmap",
    "debate",
    "study-companion",
    "assignments",
    "courses",
    "simulations",
    "concept-atlas",
];

const ALLOWED_QUERY_KEYS: &[&str] = &[
    "notebook", "source", "sources", "tab", "q", "focus", "model", "view", "id", "search", "sort",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeepLinkError {
    pub code: &'static str,
    pub message: String,
}

impl DeepLinkError {
    fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl fmt::Display for DeepLinkError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for DeepLinkError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepLinkTarget {
    /// Normalized `pagelm://workspace/...` link.
    pub url: String,
    /// Normalized in-app path, including allowed query string and hash.
    pub path: String,
    /// Workspace route slug (for chat, `chat`).
    pub route: String,
    pub query: Vec<(String, String)>,
    pub hash: Option<String>,
}

fn is_alias(token: &str) -> bool {
    ROUTE_ALIASES.iter().any(|(alias, _)| *alias == token)
}

fn resolve_route(token: &str) -> Option<&'static str> {
    if let Some((_, route)) = ROUTE_ALIASES.iter().find(|(alias, _)| *alias == token) {
        return Some(route);
    }
    WORKSPACE_SLUGS
        .iter()
        .find(|slug| **slug == token)
        .copied()
}

fn is_detail_slug(slug: &str) -> bool {
    DETAIL_SLUGS.iter().any(|candidate| *candidate == slug)
}

fn is_valid_segment(segment: &str) -> bool {
    if segment.is_empty() || segment.len() > 64 || segment == "." || segment == ".." {
        return false;
    }
    let mut chars = segment.chars();
    match chars.next() {
        Some(first) if first.is_ascii_alphanumeric() => {}
        _ => return false,
    }
    segment
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn is_valid_query_value(value: &str) -> bool {
    value.len() <= MAX_QUERY_VALUE_LEN
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '~' | ',' | ':' | '@' | '/' | '+' | '-' | ' '))
}

/// Parse and validate a `pagelm://` deep link against the workspace route allowlist.
pub fn parse_deep_link(raw: &str) -> Result<DeepLinkTarget, DeepLinkError> {
    if raw.is_empty()
        || raw.len() > MAX_DEEP_LINK_LEN
        || raw.chars().any(|c| c.is_control() || c.is_whitespace() || c == '\\')
    {
        return Err(DeepLinkError::new(
            "invalid_url",
            "deep link is empty, too long or contains unsafe characters",
        ));
    }
    // Reject traversal before the URL parser normalizes it away.
    if let Some((_, after_scheme)) = raw.split_once("://") {
        let path_part = after_scheme
            .split(['?', '#'])
            .next()
            .unwrap_or_default();
        if path_part.contains('%') {
            return Err(DeepLinkError::new(
                "invalid_path",
                "percent-encoded paths are not allowed in deep links",
            ));
        }
        let segments: Vec<&str> = path_part.split('/').skip(1).collect();
        for (index, segment) in segments.iter().enumerate() {
            let is_last = index + 1 == segments.len();
            if segment.is_empty() {
                if is_last && segments.len() <= 1 {
                    continue;
                }
                return Err(DeepLinkError::new(
                    "invalid_path",
                    "deep link path contains an empty segment",
                ));
            }
            if *segment == "." || *segment == ".." {
                return Err(DeepLinkError::new(
                    "invalid_path",
                    "deep link path contains a relative segment",
                ));
            }
        }
    } else {
        return Err(DeepLinkError::new(
            "invalid_url",
            "deep link must start with pagelm://",
        ));
    }
    let parsed = Url::parse(raw)
        .map_err(|_| DeepLinkError::new("invalid_url", "deep link could not be parsed"))?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(DeepLinkError::new(
            "invalid_url",
            "deep link must not contain credentials",
        ));
    }
    let scheme = parsed.scheme();
    if scheme != "pagelm" && scheme != "https" {
        return Err(DeepLinkError::new(
            "scheme_not_allowed",
            "deep links must use the pagelm:// scheme (or an allowlisted PageLM HTTPS universal link)",
        ));
    }
    let raw_path = parsed.path();
    if raw_path.contains('%') {
        return Err(DeepLinkError::new(
            "invalid_path",
            "percent-encoded paths are not allowed in deep links",
        ));
    }

    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    let mut tokens: Vec<String> = Vec::new();
    if scheme == "https" {
        let allowed = ["pagelm.app", "www.pagelm.app", "app.pagelm.app"]
            .iter()
            .any(|candidate| *candidate == host);
        if !allowed {
            return Err(DeepLinkError::new(
                "host_not_allowed",
                "universal link host is not an allowlisted PageLM host",
            ));
        }
        if raw_path.is_empty() || raw_path == "/" {
            tokens = Vec::new();
        } else if let Some(stripped) = raw_path.strip_prefix("/workspace") {
            if !stripped.is_empty() && !stripped.starts_with('/') {
                return Err(DeepLinkError::new(
                    "invalid_path",
                    "universal link path must start with /workspace",
                ));
            }
            tokens = split_path_tokens(stripped)?;
        } else {
            return Err(DeepLinkError::new(
                "invalid_path",
                "universal link path must start with /workspace",
            ));
        }
    } else {
        match host.as_str() {
            "workspace" => {
                if raw_path.contains("/workspace/") {
                    return Err(DeepLinkError::new(
                        "invalid_path",
                        "deep link path is duplicated",
                    ));
                }
                tokens = split_path_tokens(raw_path)?;
            }
            "" => {
                let path = if raw_path.is_empty() || raw_path == "/" {
                    ""
                } else {
                    raw_path
                };
                let stripped = path.strip_prefix("/workspace").unwrap_or(path);
                if !path.is_empty() && !path.starts_with("/workspace") {
                    return Err(DeepLinkError::new(
                        "invalid_path",
                        "deep link path must start with /workspace",
                    ));
                }
                tokens = split_path_tokens(stripped)?;
            }
            other => {
                if !is_valid_segment(other) {
                    return Err(DeepLinkError::new("invalid_host", "invalid deep link host"));
                }
                let lower_host = other.to_ascii_lowercase();
                if !is_alias(&lower_host)
                    && !WORKSPACE_SLUGS.iter().any(|slug| *slug == lower_host)
                {
                    return Err(DeepLinkError::new(
                        "unknown_route",
                        "deep link route is not allowlisted",
                    ));
                }
                tokens.push(other.to_string());
                tokens.extend(split_path_tokens(raw_path)?);
            }
        }
    }
    let query = parse_query(parsed.query())?;
    let hash = parse_hash(parsed.fragment())?;

    let (route, app_path) = if tokens.is_empty() {
        ("chat".to_string(), "/".to_string())
    } else {
        let token = tokens[0].to_ascii_lowercase();
        let token = token.as_str();
        let route = resolve_route(token).ok_or_else(|| {
            DeepLinkError::new("unknown_route", "deep link route is not allowlisted")
        })?;
        if tokens.len() > 2 {
            return Err(DeepLinkError::new(
                "invalid_path",
                "deep link path has too many segments",
            ));
        }
        let detail = tokens.get(1).map(String::as_str);
        if token == "learn" {
            match detail {
                Some(id) => (route.to_string(), format!("/workspace/chat/{id}")),
                None => (route.to_string(), "/".to_string()),
            }
        } else {
            if detail.is_some() && !is_detail_slug(route) {
                return Err(DeepLinkError::new(
                    "detail_not_allowed",
                    "deep link route does not accept a detail segment",
                ));
            }
            let mut path = format!("/workspace/{route}");
            if let Some(id) = detail {
                path.push('/');
                path.push_str(id);
            }
            (route.to_string(), path)
        }
    };

    let mut normalized = app_path.clone();
    if !query.is_empty() {
        let mut serializer = url::form_urlencoded::Serializer::new(String::new());
        for (key, value) in &query {
            serializer.append_pair(key, value);
        }
        normalized.push('?');
        normalized.push_str(&serializer.finish());
    }
    if let Some(hash) = &hash {
        normalized.push('#');
        normalized.push_str(hash);
    }

    let workspace_path = app_path.strip_prefix("/workspace").unwrap_or("/");
    let url = format!("pagelm://workspace{workspace_path}");

    Ok(DeepLinkTarget {
        url,
        path: normalized,
        route,
        query,
        hash,
    })
}

fn split_path_tokens(path: &str) -> Result<Vec<String>, DeepLinkError> {
    if path.is_empty() || path == "/" {
        return Ok(Vec::new());
    }
    let trimmed = path.strip_prefix('/').unwrap_or(path);
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let mut tokens = Vec::new();
    for segment in trimmed.split('/') {
        if segment.is_empty() {
            return Err(DeepLinkError::new(
                "invalid_path",
                "empty path segments are not allowed",
            ));
        }
        if !is_valid_segment(segment) {
            return Err(DeepLinkError::new(
                "invalid_path",
                "path segment contains disallowed characters",
            ));
        }
        tokens.push(segment.to_string());
    }
    Ok(tokens)
}

fn parse_query(raw: Option<&str>) -> Result<Vec<(String, String)>, DeepLinkError> {
    let Some(raw) = raw else {
        return Ok(Vec::new());
    };
    if raw.is_empty() {
        return Ok(Vec::new());
    }
    let mut pairs = Vec::new();
    for pair in url::form_urlencoded::parse(raw.as_bytes()) {
        let key = pair.0.to_string();
        let value = pair.1.to_string();
        if !ALLOWED_QUERY_KEYS.contains(&key.as_str()) {
            return Err(DeepLinkError::new(
                "query_not_allowed",
                "deep link query parameter is not allowlisted",
            ));
        }
        if !is_valid_query_value(&value) {
            return Err(DeepLinkError::new(
                "invalid_query",
                "deep link query value contains disallowed characters",
            ));
        }
        pairs.push((key, value));
        if pairs.len() > MAX_QUERY_PAIRS {
            return Err(DeepLinkError::new(
                "invalid_query",
                "too many deep link query parameters",
            ));
        }
    }
    Ok(pairs)
}

fn parse_hash(raw: Option<&str>) -> Result<Option<String>, DeepLinkError> {
    let Some(raw) = raw else {
        return Ok(None);
    };
    if raw.is_empty() || raw.len() > MAX_HASH_LEN {
        return Err(DeepLinkError::new("invalid_hash", "invalid deep link hash"));
    }
    if !raw
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '~' | '-'))
    {
        return Err(DeepLinkError::new(
            "invalid_hash",
            "deep link hash contains disallowed characters",
        ));
    }
    Ok(Some(raw.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_allowlisted_workspace_routes() {
        let target = parse_deep_link(
            "pagelm://workspace/notebooks/123e4567-e89b-12d3-a456-426614174000?notebook=123e4567-e89b-12d3-a456-426614174000&tab=sources#progress",
        )
        .unwrap();
        assert_eq!(target.route, "notebooks");
        assert_eq!(
            target.path,
            "/workspace/notebooks/123e4567-e89b-12d3-a456-426614174000?notebook=123e4567-e89b-12d3-a456-426614174000&tab=sources#progress"
        );
        assert_eq!(
            target.url,
            "pagelm://workspace/notebooks/123e4567-e89b-12d3-a456-426614174000"
        );

        let learn = parse_deep_link("pagelm://workspace/learn/abc").unwrap();
        assert_eq!(learn.route, "chat");
        assert_eq!(learn.path, "/workspace/chat/abc");

        let root = parse_deep_link("pagelm://workspace").unwrap();
        assert_eq!(root.route, "chat");
        assert_eq!(root.path, "/");

        let alias_host = parse_deep_link("pagelm://library/source-1").unwrap();
        assert_eq!(alias_host.route, "sources");
        assert_eq!(alias_host.path, "/workspace/sources/source-1");

        let empty_host = parse_deep_link("pagelm:///workspace/planner").unwrap();
        assert_eq!(empty_host.path, "/workspace/planner");
    }

    #[test]
    fn accepts_allowlisted_universal_links_for_mobile() {
        let target = parse_deep_link("https://pagelm.app/workspace/notebooks/abc?tab=progress").unwrap();
        assert_eq!(target.route, "notebooks");
        assert_eq!(target.path, "/workspace/notebooks/abc?tab=progress");
        assert_eq!(target.url, "pagelm://workspace/notebooks/abc");
        let root = parse_deep_link("https://pagelm.app/").unwrap();
        assert_eq!(root.path, "/");
        for blocked in [
            "https://evil.example/workspace/chat",
            "https://user@pagelm.app/workspace/chat",
            "https://pagelm.app/admin",
            "https://pagelm.app/workspace/%2e%2e/chat",
        ] {
            assert!(parse_deep_link(blocked).is_err(), "{blocked} should be rejected");
        }
    }

    #[test]
    fn rejects_untrusted_or_malformed_links() {
        for blocked in [
            "http://pagelm.app/workspace/chat",
            "javascript:alert(1)",
            "pagelm://workspace/../etc/passwd",
            "pagelm://workspace/notebooks/..",
            "pagelm://workspace/notebooks/%2e%2e",
            "pagelm://workspace/unknown-page",
            "pagelm://workspace/models/extra",
            "pagelm://workspace/chat/a/b",
            "pagelm://workspace/chat?evil=1",
            "pagelm://workspace/chat?q=<script>",
            "pagelm://evil.example/workspace/chat",
            "pagelm://workspace/chat#<script>",
            "pagelm://workspace/chat\n",
            "pagelm://workspace//chat",
            "pagelm:///etc/passwd",
        ] {
            assert!(parse_deep_link(blocked).is_err(), "{blocked} should be rejected");
        }
    }
}
