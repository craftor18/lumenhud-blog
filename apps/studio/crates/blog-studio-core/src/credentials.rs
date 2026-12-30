use crate::error::{Result, StudioError};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;

pub const CREDENTIAL_SERVICE: &str = "dev.lumenhud.studio";
pub const KEY_GITHUB_TOKEN: &str = "github_token";
pub const KEY_VERCEL_TOKEN: &str = "vercel_token";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CredentialStatus {
    pub has_github_token: bool,
    pub has_vercel_token: bool,
    pub backend: String,
    pub service_name: String,
    pub embedded_github_present: bool,
    pub embedded_vercel_present: bool,
}

pub trait CredentialStore: Send + Sync {
    fn get_secret(&self, key: &str) -> Result<Option<String>>;
    fn set_secret(&self, key: &str, value: &str) -> Result<()>;
    fn delete_secret(&self, key: &str) -> Result<()>;
    fn backend_name(&self) -> &'static str;

    fn status(&self) -> Result<CredentialStatus> {
        let (embedded_github_present, embedded_vercel_present) =
            crate::embedded::has_embedded_tokens();
        Ok(CredentialStatus {
            has_github_token: self.get_secret(KEY_GITHUB_TOKEN)?.is_some(),
            has_vercel_token: self.get_secret(KEY_VERCEL_TOKEN)?.is_some(),
            backend: self.backend_name().to_string(),
            service_name: CREDENTIAL_SERVICE.to_string(),
            embedded_github_present,
            embedded_vercel_present,
        })
    }
}

/// 操作系统原生凭据库：
/// - Windows: Windows 凭据管理器（Credential Manager / wincred）
/// - 非 Windows（如 Linux 开发与单测）: 进程内安全内存存储，绝不落盘
pub struct SystemCredentialStore {
    #[cfg(not(target_os = "windows"))]
    mem: Mutex<HashMap<String, String>>,
}

impl SystemCredentialStore {
    pub fn new() -> Self {
        Self {
            #[cfg(not(target_os = "windows"))]
            mem: Mutex::new(HashMap::new()),
        }
    }
}

impl Default for SystemCredentialStore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(target_os = "windows")]
impl CredentialStore for SystemCredentialStore {
    fn get_secret(&self, key: &str) -> Result<Option<String>> {
        let entry = keyring::Entry::new(CREDENTIAL_SERVICE, key)
            .map_err(|e| StudioError::Credential(e.to_string()))?;
        match entry.get_password() {
            Ok(val) if !val.trim().is_empty() => Ok(Some(val)),
            Ok(_) => Ok(None),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(StudioError::Credential(e.to_string())),
        }
    }

    fn set_secret(&self, key: &str, value: &str) -> Result<()> {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            return self.delete_secret(key);
        }
        let entry = keyring::Entry::new(CREDENTIAL_SERVICE, key)
            .map_err(|e| StudioError::Credential(e.to_string()))?;
        entry
            .set_password(trimmed)
            .map_err(|e| StudioError::Credential(e.to_string()))
    }

    fn delete_secret(&self, key: &str) -> Result<()> {
        let entry = keyring::Entry::new(CREDENTIAL_SERVICE, key)
            .map_err(|e| StudioError::Credential(e.to_string()))?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(StudioError::Credential(e.to_string())),
        }
    }

    fn backend_name(&self) -> &'static str {
        "Windows 凭据管理器 (Credential Manager)"
    }
}

#[cfg(not(target_os = "windows"))]
impl CredentialStore for SystemCredentialStore {
    fn get_secret(&self, key: &str) -> Result<Option<String>> {
        let guard = self
            .mem
            .lock()
            .map_err(|_| StudioError::Credential("内存凭据锁异常".into()))?;
        Ok(guard.get(key).cloned())
    }

    fn set_secret(&self, key: &str, value: &str) -> Result<()> {
        let trimmed = value.trim();
        let mut guard = self
            .mem
            .lock()
            .map_err(|_| StudioError::Credential("内存凭据锁异常".into()))?;
        if trimmed.is_empty() {
            guard.remove(key);
        } else {
            guard.insert(key.to_string(), trimmed.to_string());
        }
        Ok(())
    }

    fn delete_secret(&self, key: &str) -> Result<()> {
        let mut guard = self
            .mem
            .lock()
            .map_err(|_| StudioError::Credential("内存凭据锁异常".into()))?;
        guard.remove(key);
        Ok(())
    }

    fn backend_name(&self) -> &'static str {
        "内存凭据库 (非 Windows 预览/测试模式，不落盘)"
    }
}

/// 单元测试与模拟模式使用的纯内存凭据库
#[derive(Default)]
pub struct MemoryCredentialStore {
    map: Mutex<HashMap<String, String>>,
}

impl MemoryCredentialStore {
    pub fn with_tokens(github: Option<&str>, vercel: Option<&str>) -> Self {
        let store = Self::default();
        if let Some(g) = github {
            let _ = store.set_secret(KEY_GITHUB_TOKEN, g);
        }
        if let Some(v) = vercel {
            let _ = store.set_secret(KEY_VERCEL_TOKEN, v);
        }
        store
    }
}

impl CredentialStore for MemoryCredentialStore {
    fn get_secret(&self, key: &str) -> Result<Option<String>> {
        Ok(self.map.lock().unwrap().get(key).cloned())
    }

    fn set_secret(&self, key: &str, value: &str) -> Result<()> {
        let mut m = self.map.lock().unwrap();
        if value.trim().is_empty() {
            m.remove(key);
        } else {
            m.insert(key.to_string(), value.trim().to_string());
        }
        Ok(())
    }

    fn delete_secret(&self, key: &str) -> Result<()> {
        self.map.lock().unwrap().remove(key);
        Ok(())
    }

    fn backend_name(&self) -> &'static str {
        "MemoryCredentialStore"
    }
}
