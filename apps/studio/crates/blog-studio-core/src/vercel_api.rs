use crate::error::{redact_secrets, Result, StudioError};
use futures::stream::{self, StreamExt};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::Duration;
use walkdir::WalkDir;

pub const DEFAULT_VERCEL_API_BASE: &str = "https://api.vercel.com";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalDeployFile {
    pub file: String,
    pub sha: String,
    pub size: u64,
    #[serde(skip)]
    pub abs_path: PathBuf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VercelProductionInfo {
    pub deployment_id: String,
    pub url: String,
    pub ready_state: String,
    pub commit_sha: Option<String>,
    pub created_at: i64,
    pub inspector_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VercelDeployOutcome {
    pub deployment_id: String,
    pub url: String,
    pub ready_state: String,
    pub inspector_url: Option<String>,
    pub total_files: usize,
    pub uploaded_files: usize,
    pub reused_files: usize,
}

#[derive(Debug, Clone)]
pub struct VercelGitMeta {
    pub commit_sha: String,
    pub commit_message: String,
    pub commit_author_name: String,
    pub remote_url: String,
}

#[derive(Debug, Clone)]
pub struct VercelClient {
    http: Client,
    api_base: String,
    token: String,
    team_id: String,
    project_id: String,
    project_name: String,
}

/// 扫描仓库可部署文件并计算 SHA-1（自动排除 .git、node_modules、dist、.astro、.vercel、target 等）
pub fn collect_deploy_files(repo_root: &Path) -> Result<Vec<LocalDeployFile>> {
    let mut files = Vec::new();
    let skip_dirs: HashSet<&str> = [
        ".git",
        "node_modules",
        "dist",
        ".astro",
        ".vercel",
        ".cache",
        "target",
        ".vscode",
        ".idea",
    ]
    .into_iter()
    .collect();

    for entry in WalkDir::new(repo_root)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if e.file_type().is_dir() && skip_dirs.contains(name.as_ref()) {
                return false;
            }
            if name == ".DS_Store" || name == "Thumbs.db" || name.starts_with(".env") {
                return false;
            }
            true
        })
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let rel = match entry.path().strip_prefix(repo_root) {
            Ok(r) => r.to_string_lossy().replace('\\', "/"),
            Err(_) => continue,
        };
        let mut fh = std::fs::File::open(entry.path())?;
        let mut reader = std::io::BufReader::with_capacity(64 * 1024, &mut fh);
        let mut hasher = Sha1::new();
        let mut buf = [0u8; 64 * 1024];
        let mut total_size = 0u64;
        loop {
            let n = std::io::Read::read(&mut reader, &mut buf)?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
            total_size += n as u64;
        }
        let sha = hex::encode(hasher.finalize());
        files.push(LocalDeployFile {
            file: rel,
            sha,
            size: total_size,
            abs_path: entry.path().to_path_buf(),
        });
    }
    files.sort_by(|a, b| a.file.cmp(&b.file));
    Ok(files)
}

impl VercelClient {
    pub fn new(
        api_base: impl Into<String>,
        token: impl Into<String>,
        team_id: impl Into<String>,
        project_id: impl Into<String>,
        project_name: impl Into<String>,
    ) -> Result<Self> {
        let token_s = token.into().trim().to_string();
        if token_s.is_empty() {
            return Err(StudioError::Credential("未设置 Vercel 令牌".into()));
        }
        let http = Client::builder()
            .timeout(Duration::from_secs(60))
            .user_agent("lumenhud-studio/0.3.0")
            .build()?;
        Ok(Self {
            http,
            api_base: api_base.into().trim_end_matches('/').to_string(),
            token: token_s,
            team_id: team_id.into(),
            project_id: project_id.into(),
            project_name: project_name.into(),
        })
    }

    fn team_query(&self) -> String {
        if self.team_id.trim().is_empty() {
            String::new()
        } else {
            format!("teamId={}", urlencoding::encode(self.team_id.trim()))
        }
    }

    pub async fn verify_token(&self) -> Result<String> {
        let url = format!("{}/v2/user", self.api_base);
        let resp = self.http.get(&url).bearer_auth(&self.token).send().await?;
        if !resp.status().is_success() {
            return Err(StudioError::Vercel(format!(
                "Vercel 令牌验证失败: HTTP {}",
                resp.status()
            )));
        }
        let body: serde_json::Value = resp.json().await?;
        Ok(body
            .pointer("/user/username")
            .or_else(|| body.pointer("/user/email"))
            .and_then(|v| v.as_str())
            .unwrap_or("vercel-user")
            .to_string())
    }

    /// 读取 Vercel 当前生产部署及其关联的 commitSha
    pub async fn get_current_production(&self) -> Result<Option<VercelProductionInfo>> {
        let mut url = format!(
            "{}/v6/deployments?projectId={}&target=production&limit=1",
            self.api_base,
            urlencoding::encode(
                if self.project_id.trim().is_empty() || self.project_id == "prj_YOUR_PROJECT_ID" {
                    &self.project_name
                } else {
                    &self.project_id
                }
            )
        );
        let tq = self.team_query();
        if !tq.is_empty() {
            url.push('&');
            url.push_str(&tq);
        }
        let resp = self.http.get(&url).bearer_auth(&self.token).send().await?;
        if !resp.status().is_success() {
            return Err(StudioError::Vercel(format!(
                "查询 Vercel 生产部署失败: HTTP {}",
                resp.status()
            )));
        }
        let body: serde_json::Value = resp.json().await?;
        let first = match body
            .get("deployments")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
        {
            Some(d) => d,
            None => return Ok(None),
        };
        let commit_sha = first
            .pointer("/meta/githubCommitSha")
            .or_else(|| first.pointer("/meta/gitCommitSha"))
            .or_else(|| first.pointer("/gitMetadata/commitSha"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        Ok(Some(VercelProductionInfo {
            deployment_id: first
                .get("uid")
                .or_else(|| first.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            url: first
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            ready_state: first
                .get("state")
                .or_else(|| first.get("readyState"))
                .and_then(|v| v.as_str())
                .unwrap_or("UNKNOWN")
                .to_string(),
            commit_sha,
            created_at: first.get("created").and_then(|v| v.as_i64()).unwrap_or(0),
            inspector_url: first
                .get("inspectorUrl")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
        }))
    }

    /// 增量上传并创建生产部署：
    /// 1) 先用文件 SHA-1 清单提交 POST /v13/deployments
    /// 2) 若 Vercel 返回 missing_files，仅并发上传缺失的 SHA-1 文件（POST /v2/files）
    /// 3) 再次提交 POST /v13/deployments，携带 gitMetadata + meta.githubCommitSha，避免自动同步重复部署
    pub async fn deploy_incremental(
        &self,
        files: &[LocalDeployFile],
        git_meta: &VercelGitMeta,
        max_concurrency: usize,
    ) -> Result<VercelDeployOutcome> {
        let manifest: Vec<serde_json::Value> = files
            .iter()
            .map(|f| {
                serde_json::json!({
                    "file": f.file,
                    "sha": f.sha,
                    "size": f.size,
                })
            })
            .collect();

        let payload = serde_json::json!({
            "name": self.project_name,
            "project": self.project_id,
            "target": "production",
            "files": manifest,
            "projectSettings": {
                "framework": "astro"
            },
            "gitMetadata": {
                "commitSha": git_meta.commit_sha,
                "commitMessage": git_meta.commit_message,
                "commitAuthorName": git_meta.commit_author_name,
                "commitRef": "main",
                "remoteUrl": git_meta.remote_url,
                "dirty": false
            },
            "meta": {
                "githubCommitSha": git_meta.commit_sha,
                "githubCommitRef": "main",
                "githubCommitMessage": git_meta.commit_message,
                "deployedBy": "lumenhud-studio"
            }
        });

        let mut deploy_url = format!(
            "{}/v13/deployments?skipAutoDetectionConfirmation=1",
            self.api_base
        );
        let tq = self.team_query();
        if !tq.is_empty() {
            deploy_url.push('&');
            deploy_url.push_str(&tq);
        }

        // 第一次提交：探测 Vercel 缺少哪些 SHA-1
        let resp = self
            .http
            .post(&deploy_url)
            .bearer_auth(&self.token)
            .json(&payload)
            .send()
            .await?;

        let status = resp.status();
        let body: serde_json::Value = resp.json().await?;

        let (final_body, uploaded_count) = if status.is_success() {
            (body, 0usize)
        } else if body.pointer("/error/code").and_then(|v| v.as_str()) == Some("missing_files") {
            let missing: HashSet<String> = body
                .pointer("/error/missing")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            // 按 SHA 去重，只上传缺失的唯一文件内容
            let mut by_sha: HashMap<String, &LocalDeployFile> = HashMap::new();
            for f in files {
                if missing.contains(&f.sha) {
                    by_sha.entry(f.sha.clone()).or_insert(f);
                }
            }
            let to_upload: Vec<&LocalDeployFile> = by_sha.into_values().collect();
            let upload_count = to_upload.len();

            let mut upload_url = format!("{}/v2/files", self.api_base);
            if !tq.is_empty() {
                upload_url.push('?');
                upload_url.push_str(&tq);
            }

            let concurrency = max_concurrency.clamp(1, 16);
            let results: Vec<Result<()>> = stream::iter(to_upload)
                .map(|f| {
                    let http = self.http.clone();
                    let token = self.token.clone();
                    let url = upload_url.clone();
                    let sha = f.sha.clone();
                    let abs = f.abs_path.clone();
                    async move {
                        let bytes = tokio::fs::read(&abs).await?;
                        let mut last_err = None;
                        for try_idx in 0..2u8 {
                            let res = http
                                .post(&url)
                                .bearer_auth(&token)
                                .header("x-vercel-digest", &sha)
                                .header("Content-Type", "application/octet-stream")
                                .body(bytes.clone())
                                .send()
                                .await;
                            match res {
                                Ok(r) if r.status().is_success() => {
                                    last_err = None;
                                    break;
                                }
                                Ok(r) => {
                                    let st = r.status();
                                    let txt = redact_secrets(&r.text().await.unwrap_or_default());
                                    last_err = Some(StudioError::Vercel(format!(
                                        "上传文件 {} 失败 ({}): {}",
                                        sha, st, txt
                                    )));
                                    if !st.is_server_error() || try_idx == 1 {
                                        break;
                                    }
                                }
                                Err(e) => {
                                    last_err = Some(StudioError::Http(e));
                                    if try_idx == 1 {
                                        break;
                                    }
                                }
                            }
                            tokio::time::sleep(Duration::from_millis(500)).await;
                        }
                        if let Some(err) = last_err {
                            return Err(err);
                        }
                        Ok(())
                    }
                })
                .buffer_unordered(concurrency)
                .collect()
                .await;

            for res in results {
                res?;
            }

            // 缺失文件全部上传完毕，正式创建部署
            let resp2 = self
                .http
                .post(&deploy_url)
                .bearer_auth(&self.token)
                .json(&payload)
                .send()
                .await?;
            let status2 = resp2.status();
            let body2: serde_json::Value = resp2.json().await?;
            if !status2.is_success() {
                return Err(StudioError::Vercel(format!(
                    "创建 Vercel 部署失败 (HTTP {}): {}",
                    status2, body2
                )));
            }
            (body2, upload_count)
        } else {
            return Err(StudioError::Vercel(format!(
                "创建 Vercel 部署失败 (HTTP {}): {}",
                status, body
            )));
        };

        let deployment_id = final_body
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let url = final_body
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let ready_state = final_body
            .get("readyState")
            .or_else(|| final_body.get("status"))
            .and_then(|v| v.as_str())
            .unwrap_or("QUEUED")
            .to_string();
        let inspector_url = final_body
            .get("inspectorUrl")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let total_files = files.len();
        let reused_files = total_files.saturating_sub(uploaded_count);

        Ok(VercelDeployOutcome {
            deployment_id,
            url,
            ready_state,
            inspector_url,
            total_files,
            uploaded_files: uploaded_count,
            reused_files,
        })
    }

    pub async fn get_deployment_status(&self, deployment_id: &str) -> Result<VercelProductionInfo> {
        let mut url = format!(
            "{}/v13/deployments/{}",
            self.api_base,
            urlencoding::encode(deployment_id)
        );
        let tq = self.team_query();
        if !tq.is_empty() {
            url.push('?');
            url.push_str(&tq);
        }
        let resp = self.http.get(&url).bearer_auth(&self.token).send().await?;
        if !resp.status().is_success() {
            return Err(StudioError::Vercel(format!(
                "轮询部署状态失败: HTTP {}",
                resp.status()
            )));
        }
        let d: serde_json::Value = resp.json().await?;
        Ok(VercelProductionInfo {
            deployment_id: d
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or(deployment_id)
                .to_string(),
            url: d
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            ready_state: d
                .get("readyState")
                .or_else(|| d.get("status"))
                .and_then(|v| v.as_str())
                .unwrap_or("BUILDING")
                .to_string(),
            commit_sha: d
                .pointer("/gitMetadata/commitSha")
                .or_else(|| d.pointer("/meta/githubCommitSha"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            created_at: d.get("createdAt").and_then(|v| v.as_i64()).unwrap_or(0),
            inspector_url: d
                .get("inspectorUrl")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
        })
    }
}
