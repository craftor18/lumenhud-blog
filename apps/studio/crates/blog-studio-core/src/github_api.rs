use crate::error::{Result, StudioError};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::Duration;

pub const DEFAULT_GITHUB_API_BASE: &str = "https://api.github.com";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowRunSummary {
    pub id: u64,
    pub name: String,
    pub status: String,
    pub conclusion: Option<String>,
    pub head_sha: String,
    pub html_url: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone)]
pub struct GitHubClient {
    http: Client,
    api_base: String,
    owner: String,
    repo: String,
    token: Option<String>,
}

impl GitHubClient {
    pub fn new(
        api_base: impl Into<String>,
        owner: impl Into<String>,
        repo: impl Into<String>,
        token: Option<String>,
    ) -> Result<Self> {
        let http = Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent("lumenhud-studio/0.3.0")
            .build()?;
        Ok(Self {
            http,
            api_base: api_base.into().trim_end_matches('/').to_string(),
            owner: owner.into(),
            repo: repo.into(),
            token: token.filter(|t| !t.trim().is_empty()),
        })
    }

    fn apply_auth(&self, req: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        let req = req.header("Accept", "application/vnd.github+json");
        if let Some(ref t) = self.token {
            req.bearer_auth(t.trim())
        } else {
            req
        }
    }

    /// 获取 GitHub main 分支最新提交 SHA（公开仓库无 token 也可读）
    pub async fn get_main_sha(&self) -> Result<String> {
        let url = format!(
            "{}/repos/{}/{}/commits/main",
            self.api_base, self.owner, self.repo
        );
        let resp = self.apply_auth(self.http.get(&url)).send().await?;
        if !resp.status().is_success() {
            return Err(StudioError::GitHub(format!(
                "获取 main 最新提交失败: HTTP {}",
                resp.status()
            )));
        }
        let body: serde_json::Value = resp.json().await?;
        body.get("sha")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .ok_or_else(|| StudioError::GitHub("GitHub 响应缺少 sha 字段".into()))
    }

    /// 列出指定工作流最近运行记录（如 daily-digest.yml / deploy-pages.yml / deploy-vercel.yml）
    pub async fn list_workflow_runs(
        &self,
        workflow_file: &str,
        per_page: usize,
    ) -> Result<Vec<WorkflowRunSummary>> {
        let url = format!(
            "{}/repos/{}/{}/actions/workflows/{}/runs?per_page={}",
            self.api_base, self.owner, self.repo, workflow_file, per_page
        );
        let resp = self.apply_auth(self.http.get(&url)).send().await?;
        if !resp.status().is_success() {
            return Err(StudioError::GitHub(format!(
                "读取工作流 {} 运行记录失败: HTTP {}",
                workflow_file,
                resp.status()
            )));
        }
        let body: serde_json::Value = resp.json().await?;
        let arr = body
            .get("workflow_runs")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let mut runs = Vec::new();
        for r in arr {
            runs.push(WorkflowRunSummary {
                id: r.get("id").and_then(|v| v.as_u64()).unwrap_or(0),
                name: r
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(workflow_file)
                    .to_string(),
                status: r
                    .get("status")
                    .and_then(|v| v.as_str())
                    .unwrap_or("unknown")
                    .to_string(),
                conclusion: r
                    .get("conclusion")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                head_sha: r
                    .get("head_sha")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                html_url: r
                    .get("html_url")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                created_at: r
                    .get("created_at")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                updated_at: r
                    .get("updated_at")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
            });
        }
        Ok(runs)
    }

    /// 列出指定 commit SHA 关联的所有 Actions 运行
    pub async fn list_runs_for_sha(&self, head_sha: &str) -> Result<Vec<WorkflowRunSummary>> {
        let url = format!(
            "{}/repos/{}/{}/actions/runs?head_sha={}&per_page=10",
            self.api_base, self.owner, self.repo, head_sha
        );
        let resp = self.apply_auth(self.http.get(&url)).send().await?;
        if !resp.status().is_success() {
            return Err(StudioError::GitHub(format!(
                "查询提交 {} 的 Actions 状态失败: HTTP {}",
                head_sha,
                resp.status()
            )));
        }
        let body: serde_json::Value = resp.json().await?;
        let arr = body
            .get("workflow_runs")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        Ok(arr
            .into_iter()
            .map(|r| WorkflowRunSummary {
                id: r.get("id").and_then(|v| v.as_u64()).unwrap_or(0),
                name: r
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Workflow")
                    .to_string(),
                status: r
                    .get("status")
                    .and_then(|v| v.as_str())
                    .unwrap_or("unknown")
                    .to_string(),
                conclusion: r
                    .get("conclusion")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                head_sha: r
                    .get("head_sha")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                html_url: r
                    .get("html_url")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                created_at: r
                    .get("created_at")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                updated_at: r
                    .get("updated_at")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
            })
            .collect())
    }

    /// 手动触发工作流（如 daily-digest.yml）
    pub async fn dispatch_workflow(&self, workflow_file: &str, git_ref: &str) -> Result<()> {
        if self.token.is_none() {
            return Err(StudioError::Credential(
                "手动触发 GitHub Actions 需要先配置 GitHub 令牌（workflow 写权限）".into(),
            ));
        }
        let url = format!(
            "{}/repos/{}/{}/actions/workflows/{}/dispatches",
            self.api_base, self.owner, self.repo, workflow_file
        );
        let resp = self
            .apply_auth(self.http.post(&url))
            .json(&serde_json::json!({ "ref": git_ref }))
            .send()
            .await?;
        if !resp.status().is_success() {
            let txt = resp.text().await.unwrap_or_default();
            return Err(StudioError::GitHub(format!(
                "触发工作流 {} 失败: {}",
                workflow_file, txt
            )));
        }
        Ok(())
    }

    /// 验证令牌是否有效，返回登录用户名
    pub async fn verify_token(&self) -> Result<String> {
        if self.token.is_none() {
            return Err(StudioError::Credential("未设置 GitHub 令牌".into()));
        }
        let url = format!("{}/user", self.api_base);
        let resp = self.apply_auth(self.http.get(&url)).send().await?;
        if !resp.status().is_success() {
            return Err(StudioError::GitHub(format!(
                "GitHub 令牌验证失败: HTTP {}",
                resp.status()
            )));
        }
        let body: serde_json::Value = resp.json().await?;
        Ok(body
            .get("login")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown")
            .to_string())
    }
}
