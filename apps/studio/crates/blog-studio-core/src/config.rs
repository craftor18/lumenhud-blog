use crate::error::{Result, StudioError};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const DEFAULT_REPO_OWNER: &str = "your-username";
pub const DEFAULT_REPO_NAME: &str = "lumenhud-blog";
pub const DEFAULT_SITE_URL: &str = "https://example.com";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum GitAuthMode {
    Ssh,
    #[default]
    HttpsToken,
}

/// 应用设置。严格不保存任何密钥或令牌（凭据仅存 Windows 凭据管理器）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub repo_path: String,
    pub repo_owner: String,
    pub repo_name: String,
    pub clone_dir_name: String,
    pub site_title: String,
    pub site_url: String,
    pub github_pages_url: String,
    pub git_author_name: String,
    pub git_author_email: String,
    pub git_auth_mode: GitAuthMode,
    pub theme: String,
    pub default_editor_mode: String,
    pub editor_font_size: u16,
    pub autosave_interval_sec: u32,
    pub image_dir: String,
    pub vercel_team_id: String,
    pub vercel_project_id: String,
    pub vercel_project_name: String,
    pub onboarding_completed: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            repo_path: "".to_string(),
            repo_owner: "your-username".to_string(),
            repo_name: "lumenhud-blog".to_string(),
            clone_dir_name: "lumenhud-blog".to_string(),
            site_title: "LumenHUD".to_string(),
            site_url: "https://example.com".to_string(),
            github_pages_url: "https://your-username.github.io/lumenhud-blog".to_string(),
            git_author_name: "示例作者".to_string(),
            git_author_email: "".to_string(),
            git_auth_mode: GitAuthMode::HttpsToken,
            theme: "light".to_string(),
            default_editor_mode: "markdown".to_string(),
            editor_font_size: 14,
            autosave_interval_sec: 5,
            image_dir: "public/images/uploads".to_string(),
            vercel_team_id: "".to_string(),
            vercel_project_id: "prj_YOUR_PROJECT_ID".to_string(),
            vercel_project_name: "lumenhud-blog".to_string(),
            onboarding_completed: false,
        }
    }
}

fn valid_web_url(value: &str) -> bool {
    match reqwest::Url::parse(value.trim()) {
        Ok(u) => {
            matches!(u.scheme(), "http" | "https")
                && u.host_str().is_some()
                && u.username().is_empty()
                && u.password().is_none()
                && u.query().is_none()
                && u.fragment().is_none()
        }
        Err(_) => false,
    }
}

fn valid_segment(value: &str) -> bool {
    !value.is_empty()
        && value != "."
        && value != ".."
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

impl AppSettings {
    pub fn default_repo_path(&self) -> PathBuf {
        let base = dirs::document_dir()
            .or_else(dirs::home_dir)
            .unwrap_or_else(|| PathBuf::from("."));
        let name = self.clone_dir_name.trim();
        if valid_segment(name) {
            base.join(name)
        } else {
            base.join(DEFAULT_REPO_NAME)
        }
    }

    pub fn config_file_path() -> Result<PathBuf> {
        let base =
            dirs::config_dir().ok_or_else(|| StudioError::Config("无法获取系统配置目录".into()))?;
        Ok(base.join("lumenhud-studio").join("settings.json"))
    }

    pub fn load() -> Result<Self> {
        let path = Self::config_file_path()?;
        Self::load_from(&path)
    }

    pub fn load_from(path: &Path) -> Result<Self> {
        if !path.exists() {
            return Ok(Self::default());
        }
        let raw = std::fs::read_to_string(path)?;
        let parsed: Self = serde_json::from_str(raw.trim_start_matches('\u{feff}'))?;
        Ok(parsed)
    }

    pub fn save(&self) -> Result<PathBuf> {
        let path = Self::config_file_path()?;
        self.save_to(&path)?;
        Ok(path)
    }

    pub fn save_to(&self, path: &Path) -> Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(self)?;
        std::fs::write(path, json)?;
        Ok(())
    }

    pub fn repo_https_url(&self) -> String {
        format!(
            "https://github.com/{}/{}.git",
            self.repo_owner, self.repo_name
        )
    }

    pub fn repo_ssh_url(&self) -> String {
        format!("git@github.com:{}/{}.git", self.repo_owner, self.repo_name)
    }

    pub fn has_placeholder_repo(&self) -> bool {
        self.repo_owner.trim().is_empty()
            || self.repo_owner.trim() == DEFAULT_REPO_OWNER
            || self.repo_name.trim().is_empty()
    }

    pub fn has_vercel_project(&self) -> bool {
        let id = self.vercel_project_id.trim();
        !id.is_empty() && id != "prj_YOUR_PROJECT_ID"
    }

    pub fn validate_user_settings(&mut self) -> Result<()> {
        for value in [
            &mut self.repo_path,
            &mut self.repo_owner,
            &mut self.repo_name,
            &mut self.clone_dir_name,
            &mut self.site_title,
            &mut self.site_url,
            &mut self.github_pages_url,
            &mut self.git_author_name,
            &mut self.git_author_email,
            &mut self.image_dir,
            &mut self.vercel_team_id,
            &mut self.vercel_project_id,
            &mut self.vercel_project_name,
        ] {
            *value = value.trim().to_string();
        }
        if !valid_segment(&self.repo_owner) || !valid_segment(&self.repo_name) {
            return Err(StudioError::Config(
                "GitHub 用户名和仓库名只能包含字母、数字、点、下划线和连字符，且不能为空".into(),
            ));
        }
        if !valid_segment(&self.clone_dir_name) {
            return Err(StudioError::Config(
                "克隆目录名只能是单个文件夹名称（字母、数字、点、下划线或连字符）".into(),
            ));
        }
        if !valid_web_url(&self.site_url) {
            return Err(StudioError::Config(
                "站点地址必须是 http 或 https 地址".into(),
            ));
        }
        if !self.github_pages_url.is_empty() && !valid_web_url(&self.github_pages_url) {
            return Err(StudioError::Config(
                "GitHub Pages 地址必须是 http 或 https 地址，或留空".into(),
            ));
        }
        if !self.vercel_team_id.is_empty() && !valid_segment(&self.vercel_team_id) {
            return Err(StudioError::Config("Vercel 团队 ID 格式无效".into()));
        }
        if !self.vercel_project_id.is_empty() && !valid_segment(&self.vercel_project_id) {
            return Err(StudioError::Config("Vercel 项目 ID 格式无效".into()));
        }
        let image = self.image_dir.replace('\\', "/");
        if !(image == "public" || image.starts_with("public/"))
            || image.split('/').any(|s| s == "..")
        {
            return Err(StudioError::Config(
                "图片保存目录必须位于仓库的 public/ 目录下".into(),
            ));
        }
        if self.site_title.is_empty() {
            self.site_title = "LumenHUD".into();
        }
        if self.git_author_name.is_empty() {
            self.git_author_name = "示例作者".into();
        }
        Ok(())
    }

    pub fn import_site_metadata(&mut self, repo: &Path) -> Result<()> {
        let raw = std::fs::read_to_string(repo.join("src/data/site.json"))?;
        let data: serde_json::Value = serde_json::from_str(raw.trim_start_matches('\u{feff}'))?;
        let text = |key: &str| {
            data.get(key)
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
        };
        if let Some(title) = text("title") {
            self.site_title = title.to_string();
        }
        if let Some(author) = text("author") {
            self.git_author_name = author.to_string();
        }
        if let Some(email) = text("email") {
            self.git_author_email = email.to_string();
        }
        if let Some(url) = text("url") {
            if valid_web_url(url) {
                let base = text("basePath").unwrap_or("/").trim_matches('/');
                let url = url.trim_end_matches('/');
                self.site_url = if base.is_empty() || url.ends_with(&format!("/{}", base)) {
                    url.to_string()
                } else {
                    format!("{}/{}", url, base)
                };
            }
        }
        Ok(())
    }
}
