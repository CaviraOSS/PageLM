//! OS credential store bridge.
//!
//! On desktop targets PageLM stores credentials in the operating system secret
//! store (Secret Service on Linux, Keychain on macOS, Credential Manager on
//! Windows). When the OS store is unavailable — or on mobile — the frontend
//! adapter falls back to PageLM's server-side AES-256-GCM vault.

use serde::{Deserialize, Serialize};

pub const KEYRING_SERVICE: &str = "app.pagelm.credentials";
const MAX_SECRET_LEN: usize = 8192;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialStatus {
    pub available: bool,
    pub backend: String,
    pub message: String,
}

pub fn validate_credential_name(name: &str) -> Result<String, String> {
    if name.is_empty() || name.len() > 128 {
        return Err("credential name must be 1-128 characters".to_string());
    }
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return Err("credential name is empty".to_string());
    };
    if !(first.is_ascii_alphanumeric() || first == '_') {
        return Err("credential name has an invalid prefix".to_string());
    }
    if !name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))
    {
        return Err("credential name contains disallowed characters".to_string());
    }
    Ok(name.to_string())
}

pub fn validate_secret(secret: &str) -> Result<(), String> {
    if secret.is_empty() || secret.len() > MAX_SECRET_LEN {
        return Err("credential value must be 1-8192 characters".to_string());
    }
    if secret.chars().any(|c| c.is_control()) {
        return Err("credential value must not contain control characters".to_string());
    }
    Ok(())
}

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
mod os_store {
    use super::{validate_credential_name, validate_secret, CredentialStatus, KEYRING_SERVICE};
    use keyring::Entry;

    fn backend_name() -> &'static str {
        #[cfg(target_os = "linux")]
        {
            "secret-service"
        }
        #[cfg(target_os = "macos")]
        {
            "macos-keychain"
        }
        #[cfg(target_os = "windows")]
        {
            "windows-credential-manager"
        }
    }

    fn entry(name: &str) -> Result<Entry, String> {
        let account = validate_credential_name(name)?;
        Entry::new(KEYRING_SERVICE, &account)
            .map_err(|_| "OS credential store is unavailable".to_string())
    }

    pub fn status() -> CredentialStatus {
        let probe = Entry::new(KEYRING_SERVICE, "__pagelm_probe__");
        match probe.and_then(|entry| entry.get_password()) {
            Ok(_) => CredentialStatus {
                available: true,
                backend: backend_name().to_string(),
                message: "OS credential store is available".to_string(),
            },
            Err(keyring::Error::NoEntry) => CredentialStatus {
                available: true,
                backend: backend_name().to_string(),
                message: "OS credential store is available".to_string(),
            },
            Err(_) => CredentialStatus {
                available: false,
                backend: backend_name().to_string(),
                message: "OS credential store is unavailable; use the PageLM server vault".to_string(),
            },
        }
    }

    pub fn set(name: &str, secret: &str) -> Result<(), String> {
        validate_secret(secret)?;
        entry(name)?
            .set_password(secret)
            .map_err(|_| "could not store credential in the OS credential store".to_string())
    }

    pub fn get(name: &str) -> Result<Option<String>, String> {
        match entry(name)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err("could not read credential from the OS credential store".to_string()),
        }
    }

    pub fn delete(name: &str) -> Result<bool, String> {
        match entry(name)?.delete_credential() {
            Ok(()) => Ok(true),
            Err(keyring::Error::NoEntry) => Ok(false),
            Err(_) => Err("could not delete credential from the OS credential store".to_string()),
        }
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
mod os_store {
    use super::{CredentialStatus, KEYRING_SERVICE};

    pub fn status() -> CredentialStatus {
        CredentialStatus {
            available: false,
            backend: "unsupported".to_string(),
            message: format!(
                "OS credential store via keyring is unavailable on this platform; use the PageLM server vault ({KEYRING_SERVICE} is desktop-only)"
            ),
        }
    }

    pub fn set(_name: &str, _secret: &str) -> Result<(), String> {
        Err("OS credential store is unavailable on this platform".to_string())
    }

    pub fn get(_name: &str) -> Result<Option<String>, String> {
        Err("OS credential store is unavailable on this platform".to_string())
    }

    pub fn delete(_name: &str) -> Result<bool, String> {
        Err("OS credential store is unavailable on this platform".to_string())
    }
}

pub fn status() -> CredentialStatus {
    os_store::status()
}

pub fn set(name: &str, secret: &str) -> Result<(), String> {
    os_store::set(name, secret)
}

pub fn get(name: &str) -> Result<Option<String>, String> {
    os_store::get(name)
}

pub fn delete(name: &str) -> Result<bool, String> {
    os_store::delete(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credential_inputs_are_validated() {
        assert!(validate_credential_name("OPENAI_API_KEY").is_ok());
        assert!(validate_credential_name("session.token-1").is_ok());
        assert!(validate_credential_name("").is_err());
        assert!(validate_credential_name("../escape").is_err());
        assert!(validate_credential_name("has space").is_err());
        assert!(validate_secret("sk-test-value").is_ok());
        assert!(validate_secret("").is_err());
        assert!(validate_secret("line\nbreak").is_err());
    }
}
