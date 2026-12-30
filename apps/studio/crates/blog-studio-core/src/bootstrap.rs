use crate::config::{AppSettings, GitAuthMode};
use crate::credentials::{CredentialStore, KEY_GITHUB_TOKEN, KEY_VERCEL_TOKEN};
use crate::embedded::{embedded_github_token, embedded_vercel_token};
use crate::error::Result;
use crate::git_ops::{check_git_installed, clone_repo};
use crate::repo::get_repo_overview;
use serde::{Deserialize, Serialize};
use std::future::Future;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapReport {
    pub ready: bool,
    pub auto_configured: bool,
    pub seeded_github_token: bool,
    pub seeded_vercel_token: bool,
    pub embedded_github_present: bool,
    pub embedded_vercel_present: bool,
    pub has_github_token: bool,
    pub has_vercel_token: bool,
    pub repo_path: String,
    pub repo_cloned: bool,
    pub repo_valid: bool,
    pub git_installed: bool,
    pub git_version: Option<String>,
    pub needs_manual_tokens: bool,
    pub message: String,
}

/// 若系统凭据库尚未保存对应令牌，且存在编译期内置令牌，则自动写入。
/// 绝不覆盖用户已经手动配置过的令牌。
pub fn seed_embedded_credentials(
    creds: &dyn CredentialStore,
    embedded_gh: Option<String>,
    embedded_vc: Option<String>,
) -> Result<(bool, bool)> {
    let mut seeded_gh = false;
    let mut seeded_vc = false;

    if creds.get_secret(KEY_GITHUB_TOKEN)?.is_none() {
        if let Some(gh) = embedded_gh {
            if !gh.trim().is_empty() {
                creds.set_secret(KEY_GITHUB_TOKEN, &gh)?;
                seeded_gh = true;
            }
        }
    }

    if creds.get_secret(KEY_VERCEL_TOKEN)?.is_none() {
        if let Some(vc) = embedded_vc {
            if !vc.trim().is_empty() {
                creds.set_secret(KEY_VERCEL_TOKEN, &vc)?;
                seeded_vc = true;
            }
        }
    }

    Ok((seeded_gh, seeded_vc))
}

pub async fn auto_bootstrap_with<F, Fut>(
    settings_path: &Path,
    creds: &dyn CredentialStore,
    embedded_gh: Option<String>,
    embedded_vc: Option<String>,
    default_repo: PathBuf,
    git_version: Option<String>,
    clone_fn: F,
) -> Result<BootstrapReport>
where
    F: FnOnce(String, PathBuf, Option<String>) -> Fut,
    Fut: Future<Output = Result<()>>,
{
    let embedded_github_present = embedded_gh
        .as_ref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let embedded_vercel_present = embedded_vc
        .as_ref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);

    let (seeded_github_token, seeded_vercel_token) =
        seed_embedded_credentials(creds, embedded_gh, embedded_vc)?;

    let mut settings = AppSettings::load_from(settings_path)?;
    let mut settings_dirty = false;

    if settings.repo_path.trim().is_empty() {
        settings.repo_path = default_repo.to_string_lossy().to_string();
        settings_dirty = true;
    }

    let gh_token = creds.get_secret(KEY_GITHUB_TOKEN)?;
    let vc_token = creds.get_secret(KEY_VERCEL_TOKEN)?;
    let has_github_token = gh_token.is_some();
    let has_vercel_token = vc_token.is_some();
    let git_installed = git_version.is_some();

    let repo_dir = PathBuf::from(&settings.repo_path);
    let mut repo_valid = get_repo_overview(&repo_dir)
        .map(|o| o.valid)
        .unwrap_or(false);
    let mut repo_cloned = false;
    let mut clone_err: Option<String> = None;

    // 默认首次启动不访问占位仓库：先让用户在设置向导中填写自己的配置和令牌。
    let first_manual_setup = !settings.onboarding_completed;
    let can_auto_clone = !settings.has_placeholder_repo()
        && (!first_manual_setup
            || embedded_github_present
            || has_github_token
            || matches!(settings.git_auth_mode, GitAuthMode::Ssh));

    if !repo_valid && git_installed && can_auto_clone {
        let (clone_url, clone_token) = match settings.git_auth_mode {
            GitAuthMode::Ssh => (settings.repo_ssh_url(), None),
            GitAuthMode::HttpsToken => (settings.repo_https_url(), gh_token.clone()),
        };
        match clone_fn(clone_url, repo_dir.clone(), clone_token).await {
            Ok(()) => {
                repo_cloned = true;
                repo_valid = get_repo_overview(&repo_dir)
                    .map(|o| o.valid)
                    .unwrap_or(false);
            }
            Err(e) => {
                clone_err = Some(e.to_string());
            }
        }
    }

    if repo_valid && !settings.onboarding_completed && gh_token.is_some()
        || repo_valid
            && !settings.onboarding_completed
            && matches!(settings.git_auth_mode, GitAuthMode::Ssh)
            && vc_token.is_some()
    {
        settings.onboarding_completed = true;
        settings_dirty = true;
    }

    if settings_dirty {
        settings.save_to(settings_path)?;
    }

    let auto_configured = seeded_github_token || seeded_vercel_token || repo_cloned;
    let needs_manual_tokens = !has_github_token || !has_vercel_token;
    let ready = repo_valid && git_installed;

    let message = if !git_installed {
        "未检测到 Git for Windows：请先安装 Git（https://git-scm.com/download/win）后重启本软件，安装完成后将自动克隆博客仓库并进入工作台。".to_string()
    } else if let Some(err) = clone_err {
        format!(
            "首次自动克隆博客仓库失败（可能处于离线状态或网络受限）：{}。可在联网后点击「重试自动配置」，或在「设置」中手动指定已有仓库目录。",
            err
        )
    } else if !repo_valid && !can_auto_clone {
        "欢迎使用 LumenHUD Studio：请在设置向导中填写自己的博客仓库、站点配置和 GitHub / Vercel 令牌。".to_string()
    } else if !repo_valid {
        format!(
            "默认目录 {} 尚不是有效的博客仓库，请在「设置」中选择本地仓库目录或点击一键克隆。",
            settings.repo_path
        )
    } else if auto_configured {
        let mut parts = Vec::new();
        if seeded_github_token || seeded_vercel_token {
            parts.push("内置令牌已写入系统凭据库");
        }
        if repo_cloned {
            parts.push("博客仓库已自动克隆就绪");
        }
        format!(
            "首次启动自动配置完成：{}，已直接进入工作台。",
            parts.join("、")
        )
    } else if needs_manual_tokens {
        "本地仓库已就绪；当前缺少部分发布令牌，请在「设置」中补充 GitHub / Vercel 令牌以开启一键发布。".to_string()
    } else {
        "本地仓库与系统凭据均已就绪。".to_string()
    };

    Ok(BootstrapReport {
        ready,
        auto_configured,
        seeded_github_token,
        seeded_vercel_token,
        embedded_github_present,
        embedded_vercel_present,
        has_github_token,
        has_vercel_token,
        repo_path: settings.repo_path,
        repo_cloned,
        repo_valid,
        git_installed,
        git_version,
        needs_manual_tokens,
        message,
    })
}

pub async fn auto_bootstrap_default(creds: &dyn CredentialStore) -> Result<BootstrapReport> {
    let settings_path = AppSettings::config_file_path()?;
    let default_repo = AppSettings::load_from(&settings_path)?.default_repo_path();
    let git_version = check_git_installed().await.ok();
    auto_bootstrap_with(
        &settings_path,
        creds,
        embedded_github_token(),
        embedded_vercel_token(),
        default_repo,
        git_version,
        |url, dest, token| async move { clone_repo(&url, &dest, token.as_deref()).await },
    )
    .await
}
