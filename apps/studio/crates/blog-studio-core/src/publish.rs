use crate::config::{AppSettings, GitAuthMode};
use crate::credentials::{CredentialStore, KEY_GITHUB_TOKEN, KEY_VERCEL_TOKEN};
use crate::error::{Result, StudioError};
use crate::frontmatter::validate_frontmatter;
use crate::git_ops::{
    commit_changes, fetch_origin, get_status, push_main, rebase_onto_origin_main, GitStatusSummary,
};
use crate::github_api::{GitHubClient, WorkflowRunSummary, DEFAULT_GITHUB_API_BASE};
use crate::repo::{read_article, CollectionKind};
use crate::vercel_api::{
    collect_deploy_files, VercelClient, VercelDeployOutcome, VercelGitMeta, VercelProductionInfo,
    DEFAULT_VERCEL_API_BASE,
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreeWaySyncStatus {
    pub local_sha: String,
    pub local_short_sha: String,
    pub github_main_sha: Option<String>,
    pub github_short_sha: Option<String>,
    pub vercel_prod_sha: Option<String>,
    pub vercel_short_sha: Option<String>,
    pub vercel_state: Option<String>,
    pub vercel_url: Option<String>,
    pub git_status: GitStatusSummary,
    pub local_matches_github: bool,
    pub github_matches_vercel: bool,
    pub all_synced: bool,
    pub summary_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishEndpoints {
    pub github_api_base: String,
    pub vercel_api_base: String,
    pub site_base_url: String,
}

impl Default for PublishEndpoints {
    fn default() -> Self {
        Self {
            github_api_base: DEFAULT_GITHUB_API_BASE.to_string(),
            vercel_api_base: DEFAULT_VERCEL_API_BASE.to_string(),
            site_base_url: crate::config::DEFAULT_SITE_URL.to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishRequest {
    pub rel_path: Option<String>,
    pub commit_message: String,
    pub dry_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishProgressEvent {
    pub step: String, // "validate" | "commit" | "push" | "actions" | "vercel" | "verify"
    pub status: String, // "wait" | "run" | "done" | "error"
    pub detail: String,
    pub percent: u8,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishResult {
    pub dry_run: bool,
    pub commit_sha: String,
    pub short_sha: String,
    pub rebased: bool,
    pub daily_digest_merged: bool,
    pub pushed_to_github: bool,
    pub github_actions: Vec<WorkflowRunSummary>,
    pub vercel_deploy: Option<VercelDeployOutcome>,
    pub live_url: String,
    pub live_http_status: Option<u16>,
    pub elapsed_ms: u64,
    pub estimated_typical_sec: u32,
}

pub async fn compute_three_way_sync<C: CredentialStore + ?Sized>(
    settings: &AppSettings,
    creds: &C,
    endpoints: &PublishEndpoints,
    do_fetch: bool,
) -> Result<ThreeWaySyncStatus> {
    let repo = PathBuf::from(&settings.repo_path);
    let gh_token = creds.get_secret(KEY_GITHUB_TOKEN)?;
    let vercel_token = creds.get_secret(KEY_VERCEL_TOKEN)?;

    let git_https_token = match settings.git_auth_mode {
        GitAuthMode::HttpsToken => gh_token.as_deref(),
        GitAuthMode::Ssh => None,
    };

    if do_fetch {
        let _ = fetch_origin(&repo, git_https_token).await;
    }

    let git_status = get_status(&repo).await?;
    let gh = GitHubClient::new(
        &endpoints.github_api_base,
        &settings.repo_owner,
        &settings.repo_name,
        gh_token.clone(),
    )?;

    let gh_fut = async { gh.get_main_sha().await.ok() };
    let vc_fut = async {
        if let Some(vt) = vercel_token {
            if let Ok(vc) = VercelClient::new(
                &endpoints.vercel_api_base,
                vt,
                &settings.vercel_team_id,
                &settings.vercel_project_id,
                &settings.vercel_project_name,
            ) {
                return vc.get_current_production().await.ok().flatten();
            }
        }
        None
    };

    let (github_main_sha, vercel_prod): (Option<String>, Option<VercelProductionInfo>) =
        tokio::join!(gh_fut, vc_fut);

    let local_sha = git_status.local_sha.clone();
    let local_short_sha = git_status.local_short_sha.clone();
    let github_short_sha = github_main_sha
        .as_ref()
        .map(|s| s.chars().take(7).collect());
    let vercel_prod_sha = vercel_prod.as_ref().and_then(|v| v.commit_sha.clone());
    let vercel_short_sha = vercel_prod_sha
        .as_ref()
        .map(|s| s.chars().take(7).collect());

    let local_matches_github = github_main_sha
        .as_deref()
        .map(|g| g == local_sha && git_status.is_clean)
        .unwrap_or(false);
    let github_matches_vercel = match (&github_main_sha, &vercel_prod_sha) {
        (Some(g), Some(v)) => g == v,
        _ => false,
    };
    let all_synced = local_matches_github && github_matches_vercel;

    let summary_text = if all_synced {
        format!("本地、GitHub main 与 {} 线上完全一致", settings.site_url)
    } else if !git_status.is_clean {
        format!(
            "本地有 {} 个未提交改动，待发布",
            git_status.changed_files.len()
        )
    } else if git_status.behind > 0 {
        format!(
            "远端 main 有 {} 个新提交（含每日快报等），建议先拉取",
            git_status.behind
        )
    } else if !local_matches_github {
        format!("本地领先 GitHub {} 个提交，待推送发布", git_status.ahead)
    } else if vercel_prod_sha.is_none() {
        "本地与 GitHub 已同步（配置 Vercel 令牌后可比对线上版本）".into()
    } else {
        "GitHub 已更新，Vercel 线上版本尚未对齐，可一键重新发布".into()
    };

    Ok(ThreeWaySyncStatus {
        local_sha,
        local_short_sha,
        github_main_sha,
        github_short_sha,
        vercel_prod_sha,
        vercel_short_sha,
        vercel_state: vercel_prod.as_ref().map(|v| v.ready_state.clone()),
        vercel_url: vercel_prod.map(|v| v.url),
        git_status,
        local_matches_github,
        github_matches_vercel,
        all_synced,
        summary_text,
    })
}

/// 并行一键发布管线：
/// 1. Frontmatter 校验
/// 2. 本地提交 + fetch + 安全变基到最新 origin/main（自动合并每日快报，绝不强推）
/// 3. 并行：
///    - 推送到 GitHub main，并轮询 Actions 运行状态
///    - 直接调用 Vercel 官方 REST API：本地算 SHA-1，仅并发上传缺失文件，带 gitMetadata 创建生产部署并轮询至 READY
/// 4. 检查用户配置的站点对应页面返回 HTTP 200
pub async fn run_publish_pipeline<C, F>(
    settings: &AppSettings,
    creds: &C,
    endpoints: &PublishEndpoints,
    req: &PublishRequest,
    mut on_progress: F,
) -> Result<PublishResult>
where
    C: CredentialStore + ?Sized,
    F: FnMut(PublishProgressEvent) + Send,
{
    let started = Instant::now();
    let repo = PathBuf::from(&settings.repo_path);

    fn emit_ev<F: FnMut(PublishProgressEvent)>(
        cb: &mut F,
        started: Instant,
        step: &str,
        status: &str,
        detail: String,
        percent: u8,
    ) {
        cb(PublishProgressEvent {
            step: step.to_string(),
            status: status.to_string(),
            detail,
            percent,
            elapsed_ms: started.elapsed().as_millis() as u64,
        });
    }

    // Step 1: 校验 Frontmatter
    emit_ev(
        &mut on_progress,
        started,
        "validate",
        "run",
        "正在校验 Frontmatter 与内容结构…".into(),
        8,
    );
    let live_path = if let Some(ref rel) = req.rel_path {
        let article = read_article(&repo, rel)?;
        validate_frontmatter(
            &article.frontmatter,
            article.collection == CollectionKind::Logs,
        )?;
        article.site_path
    } else {
        "/".to_string()
    };
    let live_url = format!(
        "{}{}",
        endpoints.site_base_url.trim_end_matches('/'),
        live_path
    );
    emit_ev(
        &mut on_progress,
        started,
        "validate",
        "done",
        "Frontmatter 校验通过".into(),
        15,
    );

    // 读取凭据（不写日志）
    let gh_token = creds.get_secret(KEY_GITHUB_TOKEN)?;
    let vercel_token = creds.get_secret(KEY_VERCEL_TOKEN)?;
    let git_https_token = match settings.git_auth_mode {
        GitAuthMode::HttpsToken => gh_token.as_deref(),
        GitAuthMode::Ssh => None,
    };

    // Dry-run 模式：只做扫描、SHA-1 计算与计划演示，绝不推送、绝不触发真实部署
    if req.dry_run {
        emit_ev(
            &mut on_progress,
            started,
            "commit",
            "done",
            "[演练模式] 已跳过实际写入提交与远端变基".into(),
            35,
        );
        let files = collect_deploy_files(&repo)?;
        emit_ev(
            &mut on_progress,
            started,
            "push",
            "done",
            "[演练模式] 已跳过推送至 GitHub main".into(),
            55,
        );
        emit_ev(
            &mut on_progress,
            started,
            "actions",
            "done",
            "[演练模式] 已跳过 GitHub Actions 触发".into(),
            75,
        );
        emit_ev(
            &mut on_progress,
            started,
            "vercel",
            "done",
            format!(
                "[演练模式] 已扫描 {} 个部署文件并计算 SHA-1，未调用真实 Vercel 部署",
                files.len()
            ),
            95,
        );
        let status = get_status(&repo).await?;
        emit_ev(
            &mut on_progress,
            started,
            "verify",
            "done",
            format!("[演练模式] 目标上线地址: {}", live_url),
            100,
        );
        return Ok(PublishResult {
            dry_run: true,
            commit_sha: status.local_sha,
            short_sha: status.local_short_sha,
            rebased: false,
            daily_digest_merged: false,
            pushed_to_github: false,
            github_actions: Vec::new(),
            vercel_deploy: Some(VercelDeployOutcome {
                deployment_id: "dry-run".into(),
                url: live_url.clone(),
                ready_state: "DRY_RUN".into(),
                inspector_url: None,
                total_files: files.len(),
                uploaded_files: 0,
                reused_files: files.len(),
            }),
            live_url,
            live_http_status: None,
            elapsed_ms: started.elapsed().as_millis() as u64,
            estimated_typical_sec: 45,
        });
    }

    if settings.has_placeholder_repo() {
        return Err(StudioError::Config(
            "请先在设置中填写自己的 GitHub 用户名和博客仓库名".into(),
        ));
    }
    crate::git_ops::ensure_origin_matches(&repo, settings).await?;
    if vercel_token.is_some() && !settings.has_vercel_project() {
        return Err(StudioError::Config(
            "请先在设置中填写自己的 Vercel 项目 ID（Project ID）".into(),
        ));
    }

    // Step 2: 本地提交 + fetch + 安全变基到 origin/main
    emit_ev(
        &mut on_progress,
        started,
        "commit",
        "run",
        "正在提交本地改动并变基到最新 origin/main…".into(),
        22,
    );
    let author_name = if settings.git_author_name.trim().is_empty() {
        None
    } else {
        Some(settings.git_author_name.as_str())
    };
    let author_email = if settings.git_author_email.trim().is_empty() {
        None
    } else {
        Some(settings.git_author_email.as_str())
    };
    let (_, committed_new) =
        commit_changes(&repo, &[], &req.commit_message, author_name, author_email).await?;
    let rebase = rebase_onto_origin_main(&repo, git_https_token).await?;
    let commit_sha = rebase.new_head_sha.clone();
    let short_sha: String = commit_sha.chars().take(7).collect();
    emit_ev(
        &mut on_progress,
        started,
        "commit",
        "done",
        format!(
            "{}（{}）· {}",
            if committed_new {
                "已创建本地提交"
            } else {
                "工作区无新改动，复用当前提交"
            },
            short_sha,
            rebase.detail
        ),
        35,
    );

    // Step 3: 并行执行（A: GitHub 推送 + Actions 状态；B: Vercel 官方 REST API 增量部署）
    emit_ev(
        &mut on_progress,
        started,
        "push",
        "run",
        format!(
            "正在并行推送到 GitHub main（{}）并启动 Vercel 增量部署…",
            short_sha
        ),
        45,
    );

    let deploy_files = collect_deploy_files(&repo)?;
    let git_meta = VercelGitMeta {
        commit_sha: commit_sha.clone(),
        commit_message: req.commit_message.clone(),
        commit_author_name: settings.git_author_name.clone(),
        remote_url: settings.repo_https_url(),
    };

    let gh_client = GitHubClient::new(
        &endpoints.github_api_base,
        &settings.repo_owner,
        &settings.repo_name,
        gh_token.clone(),
    )?;

    let push_and_actions_fut = async {
        let mut head_sha = commit_sha.clone();
        let mut attempt = 0u8;
        loop {
            match push_main(&repo, git_https_token).await {
                Ok(()) => break,
                Err(e) if attempt < 2 => {
                    let msg = e.to_string().to_ascii_lowercase();
                    if msg.contains("non-fast-forward")
                        || msg.contains("fetch first")
                        || msg.contains("rejected")
                    {
                        attempt += 1;
                        let rb = rebase_onto_origin_main(&repo, git_https_token).await?;
                        head_sha = rb.new_head_sha;
                        continue;
                    }
                    return Err(e);
                }
                Err(e) => return Err(e),
            }
        }
        let runs = gh_client
            .list_runs_for_sha(&head_sha)
            .await
            .unwrap_or_default();
        Ok::<Vec<WorkflowRunSummary>, StudioError>(runs)
    };

    let vercel_fut = async {
        if let Some(ref vt) = vercel_token {
            let vc = VercelClient::new(
                &endpoints.vercel_api_base,
                vt,
                &settings.vercel_team_id,
                &settings.vercel_project_id,
                &settings.vercel_project_name,
            )?;
            let mut outcome = vc.deploy_incremental(&deploy_files, &git_meta, 8).await?;
            // 轮询直到 READY / ERROR / CANCELED（最多 180 秒）
            let poll_start = Instant::now();
            while !matches!(outcome.ready_state.as_str(), "READY" | "ERROR" | "CANCELED")
                && poll_start.elapsed() < Duration::from_secs(180)
            {
                tokio::time::sleep(Duration::from_millis(1200)).await;
                if let Ok(st) = vc.get_deployment_status(&outcome.deployment_id).await {
                    outcome.ready_state = st.ready_state;
                    if !st.url.is_empty() {
                        outcome.url = st.url;
                    }
                    if st.inspector_url.is_some() {
                        outcome.inspector_url = st.inspector_url;
                    }
                }
            }
            if outcome.ready_state == "ERROR" || outcome.ready_state == "CANCELED" {
                return Err(StudioError::Vercel(format!(
                    "Vercel 部署未就绪，状态: {}",
                    outcome.ready_state
                )));
            }
            Ok::<Option<VercelDeployOutcome>, StudioError>(Some(outcome))
        } else {
            Ok(None)
        }
    };

    let (gh_res, vc_res) = tokio::join!(push_and_actions_fut, vercel_fut);
    let github_actions = gh_res?;
    emit_ev(
        &mut on_progress,
        started,
        "push",
        "done",
        format!("已推送至 origin/main（{}）", short_sha),
        62,
    );
    emit_ev(
        &mut on_progress,
        started,
        "actions",
        "done",
        if github_actions.is_empty() {
            "GitHub Actions 已触发（deploy-pages / deploy-vercel 排队中）".into()
        } else {
            format!("已关联 {} 条 GitHub Actions 运行记录", github_actions.len())
        },
        74,
    );

    let vercel_deploy = vc_res?;
    if let Some(ref vd) = vercel_deploy {
        emit_ev(
            &mut on_progress,
            started,
            "vercel",
            "done",
            if vd.ready_state == "READY" {
                format!(
                    "Vercel 生产部署就绪（READY）· 共 {} 个文件，仅增量上传 {} 个，复用 {} 个",
                    vd.total_files, vd.uploaded_files, vd.reused_files
                )
            } else {
                format!(
                    "Vercel 部署已提交（当前状态: {}，云端仍在构建中）· 共 {} 个文件，增量上传 {} 个",
                    vd.ready_state, vd.total_files, vd.uploaded_files
                )
            },
            90,
        );
    } else {
        emit_ev(
            &mut on_progress,
            started,
            "vercel",
            "done",
            "未配置 Vercel 令牌，已由 GitHub Actions 自动接管 Vercel 部署".into(),
            90,
        );
    }

    // Step 4: 检查线上页面返回 HTTP 200
    emit_ev(
        &mut on_progress,
        started,
        "verify",
        "run",
        format!("正在核验线上页面 {}", live_url),
        95,
    );
    let http = Client::builder().timeout(Duration::from_secs(15)).build()?;
    let live_http_status = match http.get(&live_url).send().await {
        Ok(r) => Some(r.status().as_u16()),
        Err(_) => None,
    };
    emit_ev(
        &mut on_progress,
        started,
        "verify",
        "done",
        match live_http_status {
            Some(code) => format!("线上页面核验返回 HTTP {}", code),
            None => "线上页面核验请求超时，请稍后刷新查看".into(),
        },
        100,
    );

    Ok(PublishResult {
        dry_run: false,
        commit_sha,
        short_sha,
        rebased: rebase.rebased,
        daily_digest_merged: rebase.daily_digest_merged,
        pushed_to_github: true,
        github_actions,
        vercel_deploy,
        live_url,
        live_http_status,
        elapsed_ms: started.elapsed().as_millis() as u64,
        estimated_typical_sec: 45,
    })
}
