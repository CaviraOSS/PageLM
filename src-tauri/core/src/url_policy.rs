//! URL scheme/origin policy shared by the native commands and window navigation guard.

use serde::{Deserialize, Serialize};
use std::fmt;
use url::Url;

pub const MAX_URL_LEN: usize = 4096;
pub const PRODUCTION_HOSTS: &[&str] = &["pagelm.app", "www.pagelm.app", "app.pagelm.app"];
const LOOPBACK_HOSTS: &[&str] = &["localhost", "127.0.0.1", "::1"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PolicyError {
    pub code: &'static str,
    pub message: String,
}

impl PolicyError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl fmt::Display for PolicyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for PolicyError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidatedExternalUrl {
    pub url: String,
    pub scheme: String,
    pub host: Option<String>,
}

fn has_unsafe_chars(raw: &str) -> bool {
    raw.is_empty()
        || raw.len() > MAX_URL_LEN
        || raw.chars().any(|c| c.is_control() || c.is_whitespace() || c == '\\')
}

fn is_loopback_host(host: &str) -> bool {
    LOOPBACK_HOSTS
        .iter()
        .any(|candidate| host.eq_ignore_ascii_case(candidate))
}

fn is_production_host(host: &str) -> bool {
    PRODUCTION_HOSTS
        .iter()
        .any(|candidate| host.eq_ignore_ascii_case(candidate))
}

fn looks_like_mailbox(value: &str) -> bool {
    if value.is_empty() || value.len() > 320 {
        return false;
    }
    let mut parts = value.split('@');
    let local = parts.next().unwrap_or_default();
    let domain = parts.next().unwrap_or_default();
    if parts.next().is_some() || local.is_empty() || domain.is_empty() {
        return false;
    }
    let local_ok = local.len() <= 64
        && local.chars().all(|c| {
            c.is_ascii_alphanumeric()
                || matches!(
                    c,
                    '.' | '!' | '#' | '$' | '%' | '&' | '\'' | '*' | '+' | '-' | '/' | '='
                        | '?' | '^' | '_' | '`' | '{' | '|' | '}' | '~'
                )
        });
    if !local_ok {
        return false;
    }
    let labels: Vec<&str> = domain.split('.').collect();
    labels.len() >= 2
        && labels.iter().all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        })
}

/// Validate an external URL for the restricted system opener.
///
/// Only `https://` and `mailto:` are ever handed to the OS browser/mail client.
/// `file:`, `javascript:`, `data:`, custom schemes and URLs with embedded
/// credentials are rejected outright.
pub fn validate_external_url(raw: &str) -> Result<ValidatedExternalUrl, PolicyError> {
    if has_unsafe_chars(raw) {
        return Err(PolicyError::new(
            "invalid_url",
            "URL is empty, too long or contains unsafe characters",
        ));
    }
    let parsed = Url::parse(raw)
        .map_err(|_| PolicyError::new("invalid_url", "URL could not be parsed"))?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(PolicyError::new(
            "credentials_not_allowed",
            "URLs with embedded credentials are not allowed",
        ));
    }
    match parsed.scheme() {
        "https" => {
            let host = parsed
                .host_str()
                .ok_or_else(|| PolicyError::new("missing_host", "HTTPS URL requires a host"))?;
            if host.is_empty() || host.starts_with('.') || host.ends_with('.') {
                return Err(PolicyError::new("invalid_host", "invalid HTTPS host"));
            }
            if let Some(port) = parsed.port() {
                if port == 0 {
                    return Err(PolicyError::new("invalid_port", "invalid HTTPS port"));
                }
            }
            Ok(ValidatedExternalUrl {
                url: parsed.to_string(),
                scheme: "https".to_string(),
                host: Some(host.to_string()),
            })
        }
        "mailto" => {
            let without_scheme = raw
                .strip_prefix("mailto:")
                .or_else(|| raw.strip_prefix("MAILTO:"))
                .ok_or_else(|| PolicyError::new("invalid_url", "invalid mailto URL"))?;
            let (recipients, query) = match without_scheme.split_once('?') {
                Some((left, right)) => (left, Some(right)),
                None => (without_scheme, None),
            };
            if recipients.is_empty() {
                return Err(PolicyError::new(
                    "invalid_mailto",
                    "mailto URL requires at least one recipient",
                ));
            }
            if !recipients.split(',').all(looks_like_mailbox) {
                return Err(PolicyError::new(
                    "invalid_mailto",
                    "mailto URL has an invalid recipient",
                ));
            }
            if let Some(query) = query {
                for pair in query.split('&') {
                    let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
                    if !matches!(key.to_ascii_lowercase().as_str(), "subject" | "body" | "cc" | "bcc") {
                        return Err(PolicyError::new(
                            "invalid_mailto",
                            "mailto URL contains an unsupported query field",
                        ));
                    }
                    if value.len() > 2048 {
                        return Err(PolicyError::new("invalid_mailto", "mailto value is too long"));
                    }
                }
            }
            Ok(ValidatedExternalUrl {
                url: raw.to_string(),
                scheme: "mailto".to_string(),
                host: None,
            })
        }
        _ => Err(PolicyError::new(
            "scheme_not_allowed",
            "only https:// and mailto: URLs may be opened externally",
        )),
    }
}

/// Validate the application frontend URL and return its canonical origin.
///
/// Production builds only accept HTTPS on the PageLM hosts. Debug builds may
/// additionally target loopback HTTP (`localhost` / `127.0.0.1` / `[::1]`).
pub fn validate_app_url(raw: &str, allow_dev_loopback: bool) -> Result<String, PolicyError> {
    if has_unsafe_chars(raw) {
        return Err(PolicyError::new(
            "invalid_url",
            "application URL is empty, too long or contains unsafe characters",
        ));
    }
    let parsed = Url::parse(raw)
        .map_err(|_| PolicyError::new("invalid_url", "application URL could not be parsed"))?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(PolicyError::new(
            "credentials_not_allowed",
            "application URL must not contain credentials",
        ));
    }
    if !matches!(parsed.path(), "" | "/") || parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(PolicyError::new(
            "invalid_url",
            "application URL must be an origin without path, query or fragment",
        ));
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| PolicyError::new("missing_host", "application URL requires a host"))?;
    match parsed.scheme() {
        "https" => {
            if !is_production_host(host) {
                return Err(PolicyError::new(
                    "host_not_allowed",
                    "application URL host is not an allowlisted PageLM host",
                ));
            }
        }
        "http" => {
            if !allow_dev_loopback || !is_loopback_host(host) {
                return Err(PolicyError::new(
                    "scheme_not_allowed",
                    "production builds require an HTTPS application URL",
                ));
            }
            if parsed.port().is_none() {
                return Err(PolicyError::new(
                    "invalid_port",
                    "development application URL must include an explicit port",
                ));
            }
        }
        _ => {
            return Err(PolicyError::new(
                "scheme_not_allowed",
                "application URL must use https://",
            ))
        }
    }
    if let Some(port) = parsed.port() {
        if port == 0 {
            return Err(PolicyError::new("invalid_port", "invalid application URL port"));
        }
    }
    Ok(parsed.origin().ascii_serialization())
}

/// Resolve the start URL for the single primary WebView.
pub fn resolve_start_url(
    debug: bool,
    dev_override: Option<&str>,
    production_url: &str,
) -> Result<String, PolicyError> {
    let candidate = if debug {
        dev_override
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or(crate::DEVELOPMENT_APP_URL)
    } else {
        production_url
    };
    let origin = validate_app_url(candidate, debug)?;
    Ok(format!("{origin}/"))
}

/// Navigation guard: only same-origin navigation inside the PageLM frontend is
/// allowed. External links must go through the restricted opener command.
pub fn is_allowed_navigation(
    target: &str,
    app_origin: &str,
    allow_dev_loopback: bool,
) -> bool {
    if target.len() > MAX_URL_LEN || target.chars().any(|c| c.is_control()) {
        return false;
    }
    let Ok(target_url) = Url::parse(target) else {
        return false;
    };
    if !matches!(target_url.scheme(), "https" | "http") {
        return false;
    }
    if !target_url.username().is_empty() || target_url.password().is_some() {
        return false;
    }
    let Ok(app_url) = Url::parse(app_origin) else {
        return false;
    };
    if target_url.origin() == app_url.origin() {
        return true;
    }
    if allow_dev_loopback {
        let target_host = target_url.host_str().unwrap_or_default();
        let app_host = app_url.host_str().unwrap_or_default();
        if target_url.scheme() == "http"
            && app_url.scheme() == "http"
            && is_loopback_host(target_host)
            && is_loopback_host(app_host)
        {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn external_urls_allow_only_https_and_mailto() {
        assert!(validate_external_url("https://example.com/learn?x=1#top").is_ok());
        assert!(validate_external_url("mailto:hello@example.com?subject=Study").is_ok());
        for blocked in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,hi",
            "ftp://example.com",
            "pagelm://workspace/chat",
            "https://user:pass@example.com",
            "https://example.com\n",
            "ms-msdt:/id",
            "mailto:not-an-email",
            "mailto:hello@example.com?bcc=x@y.com&evil=1",
        ] {
            assert!(validate_external_url(blocked).is_err(), "{blocked} should be blocked");
        }
    }

    #[test]
    fn app_url_policy_enforces_https_production_and_loopback_debug() {
        assert_eq!(
            validate_app_url("https://pagelm.app", false).unwrap(),
            "https://pagelm.app"
        );
        assert_eq!(
            validate_app_url("https://app.pagelm.app/", false).unwrap(),
            "https://app.pagelm.app"
        );
        assert!(validate_app_url("http://localhost:2001", false).is_err());
        assert_eq!(
            validate_app_url("http://localhost:2001", true).unwrap(),
            "http://localhost:2001"
        );
        assert!(validate_app_url("http://example.com:2001", true).is_err());
        assert!(validate_app_url("https://pagelm.app/workspace", false).is_err());
        assert!(validate_app_url("https://evil.example.com", false).is_err());
    }

    #[test]
    fn navigation_is_same_origin_only() {
        assert!(is_allowed_navigation(
            "https://pagelm.app/workspace/notebooks/abc",
            "https://pagelm.app",
            false
        ));
        assert!(!is_allowed_navigation(
            "https://evil.example.com/phish",
            "https://pagelm.app",
            false
        ));
        assert!(!is_allowed_navigation(
            "javascript:alert(1)",
            "https://pagelm.app",
            false
        ));
        assert!(is_allowed_navigation(
            "http://127.0.0.1:2001/studio",
            "http://localhost:2001",
            true
        ));
        assert!(!is_allowed_navigation(
            "http://127.0.0.1:2001/studio",
            "http://localhost:2001",
            false
        ));
    }

    #[test]
    fn start_url_uses_dev_override_only_in_debug() {
        assert_eq!(
            resolve_start_url(false, Some("http://localhost:9999"), "https://pagelm.app").unwrap(),
            "https://pagelm.app/"
        );
        assert_eq!(
            resolve_start_url(true, Some("http://localhost:2001"), "https://pagelm.app").unwrap(),
            "http://localhost:2001/"
        );
        assert!(resolve_start_url(false, None, "http://localhost:2001").is_err());
    }
}
