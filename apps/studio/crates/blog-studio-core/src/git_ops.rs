use crate::error::{redact_secrets, Result, StudioError};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::path::Path;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatusSummary {
    pub branch: String,
    pub local_sha: String,
    pub local_short_sha: String,
    pub remote_main_sha: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub changed_files: Vec<String>,
    pub is_clean: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitLogItem {
    pub sha: String,
    pub short_sha: String,
    pub date: String,
    pub author: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RebaseOutcome {
    pub rebased: bool,
    pub daily_digest_merged: bool,
    pub new_head_sha: String,
    pub detail: String,
}

/// 构造带隐藏窗口标志的 git 命令（Windows 下不闪黑框）
fn git_cmd(cwd: Option<&Path>, https_token: Option<&str>) -> Command {
    let mut cmd = Command::new("git");
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    // 禁用交互式提示，避免挂起
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    // 通过单次命令行 header 传入 HTTPS PAT，绝不写入 .git/config 或磁盘
    if let Some(token) = https_token {
        if !token.trim().is_empty() {
            let basic = base64::engine::general_purpose::STANDARD
                .encode(format!("x-access-token:{}", token.trim()));
            cmd.arg("-c")
                .arg(format!("http.extraHeader=AUTHORIZATION: basic {}", basic));
        }
    }
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

async fn run_git(cwd: Option<&Path>, args: &[&str], https_token: Option<&str>) -> Result<String> {
    let first_arg = args.first().copied().unwrap_or("").to_string();
    let mut cmd = git_cmd(cwd, https_token);
    cmd.args(args);
    // Do not keep any borrowed &Path / &str across .await
    let fut = cmd.output();
    let out = fut
        .await
        .map_err(|e| StudioError::Git(format!("无法启动 git（请确认已安装 Git）: {}", e)))?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if !out.status.success() {
        let safe_err = sanitize_git_err(&stderr);
        let safe_out = sanitize_git_err(&stdout);
        return Err(StudioError::Git(format!(
            "git {} 失败: {}",
            first_arg,
            if safe_err.is_empty() {
                safe_out
            } else {
                safe_err
            }
        )));
    }
    Ok(stdout)
}

fn sanitize_git_err(s: &str) -> String {
    redact_secrets(s)
}

pub async fn check_git_installed() -> Result<String> {
    run_git(None, &["--version"], None).await
}

pub async fn clone_repo(url: &str, dest: &Path, https_token: Option<&str>) -> Result<()> {
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let dest_str = dest.to_string_lossy().to_string();
    run_git(
        None,
        &["clone", "--branch", "main", url, &dest_str],
        https_token,
    )
    .await?;
    Ok(())
}

pub async fn fetch_origin(repo: &Path, https_token: Option<&str>) -> Result<()> {
    run_git(Some(repo), &["fetch", "origin", "main"], https_token).await?;
    Ok(())
}

pub async fn get_status(repo: &Path) -> Result<GitStatusSummary> {
    let branch = run_git(Some(repo), &["rev-parse", "--abbrev-ref", "HEAD"], None)
        .await
        .unwrap_or_else(|_| "main".into());
    let local_sha = run_git(Some(repo), &["rev-parse", "HEAD"], None).await?;
    let local_short_sha = local_sha.chars().take(7).collect();
    let remote_main_sha = run_git(Some(repo), &["rev-parse", "origin/main"], None)
        .await
        .ok();

    let (ahead, behind) = if remote_main_sha.is_some() {
        let counts = run_git(
            Some(repo),
            &["rev-list", "--left-right", "--count", "HEAD...origin/main"],
            None,
        )
        .await
        .unwrap_or_else(|_| "0\t0".into());
        let parts: Vec<&str> = counts.split_whitespace().collect();
        let a = parts
            .first()
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);
        let b = parts
            .get(1)
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);
        (a, b)
    } else {
        (0, 0)
    };

    let porcelain = run_git(Some(repo), &["status", "--porcelain"], None).await?;
    let changed_files: Vec<String> = porcelain
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.trim().to_string())
        .collect();
    let is_clean = changed_files.is_empty();

    Ok(GitStatusSummary {
        branch,
        local_sha,
        local_short_sha,
        remote_main_sha,
        ahead,
        behind,
        changed_files,
        is_clean,
    })
}

pub async fn get_file_history(
    repo: &Path,
    rel_path: &str,
    limit: usize,
) -> Result<Vec<CommitLogItem>> {
    let n = format!("-n{}", limit);
    let out = run_git(
        Some(repo),
        &[
            "log",
            &n,
            "--date=format:%m-%d %H:%M",
            "--pretty=format:%H%x1f%h%x1f%ad%x1f%an%x1f%s",
            "--",
            rel_path,
        ],
        None,
    )
    .await
    .unwrap_or_default();

    let mut items = Vec::new();
    for line in out.lines() {
        let parts: Vec<&str> = line.split('\u{1f}').collect();
        if parts.len() >= 5 {
            items.push(CommitLogItem {
                sha: parts[0].to_string(),
                short_sha: parts[1].to_string(),
                date: parts[2].to_string(),
                author: parts[3].to_string(),
                message: parts[4].to_string(),
            });
        }
    }
    Ok(items)
}

pub async fn commit_changes(
    repo: &Path,
    paths: &[String],
    message: &str,
    author_name: Option<&str>,
    author_email: Option<&str>,
) -> Result<(String, bool)> {
    if paths.is_empty() {
        run_git(Some(repo), &["add", "-A"], None).await?;
    } else {
        let mut args: Vec<&str> = vec!["add", "--"];
        for p in paths {
            args.push(p.as_str());
        }
        run_git(Some(repo), &args, None).await?;
    }

    // 检查暂存区是否有实质改动
    let mut diff_cmd = git_cmd(Some(repo), None);
    diff_cmd.args(["diff", "--cached", "--quiet"]);
    let diff_status = diff_cmd.status().await?;
    if diff_status.success() {
        let head = run_git(Some(repo), &["rev-parse", "HEAD"], None).await?;
        return Ok((head, false));
    }

    let mut args: Vec<String> = Vec::new();
    if let Some(name) = author_name {
        if !name.trim().is_empty() {
            args.push("-c".into());
            args.push(format!("user.name={}", name.trim()));
        }
    }
    if let Some(email) = author_email {
        if !email.trim().is_empty() {
            args.push("-c".into());
            args.push(format!("user.email={}", email.trim()));
        }
    }
    args.push("commit".into());
    args.push("-m".into());
    args.push(message.to_string());

    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    run_git(Some(repo), &arg_refs, None).await?;
    let head = run_git(Some(repo), &["rev-parse", "HEAD"], None).await?;
    Ok((head, true))
}

/// 安全变基到 origin/main：
/// - 正确合并 GitHub Actions 每天自动提交的 src/data/daily-digest.json
/// - 绝不使用强推
/// - 若发生冲突，立刻列出冲突文件并中止变基恢复工作区，返回明确提示
pub async fn rebase_onto_origin_main(
    repo: &Path,
    https_token: Option<&str>,
) -> Result<RebaseOutcome> {
    fetch_origin(repo, https_token).await?;

    let status_before = get_status(repo).await?;
    if status_before.behind == 0 {
        return Ok(RebaseOutcome {
            rebased: false,
            daily_digest_merged: false,
            new_head_sha: status_before.local_sha,
            detail: "本地已包含最新 origin/main，无需变基".into(),
        });
    }

    // 检查远端领先的提交里是否包含每日快报更新
    let remote_files = run_git(
        Some(repo),
        &["diff", "--name-only", "HEAD..origin/main"],
        None,
    )
    .await
    .unwrap_or_default();
    let has_daily = remote_files
        .lines()
        .any(|f| f.trim() == "src/data/daily-digest.json");

    let mut cmd = git_cmd(Some(repo), None);
    cmd.args(["rebase", "--autostash", "origin/main"]);
    let out = cmd.output().await?;

    if !out.status.success() {
        // 读取冲突文件清单
        let conflicted = run_git(
            Some(repo),
            &["diff", "--name-only", "--diff-filter=U"],
            None,
        )
        .await
        .unwrap_or_default();
        let files: Vec<&str> = conflicted
            .lines()
            .filter(|l| !l.trim().is_empty())
            .collect();

        // 中止变基，保持用户本地提交完整不丢失
        let _ = run_git(Some(repo), &["rebase", "--abort"], None).await;

        let msg = if files.is_empty() {
            format!(
                "变基到 origin/main 时发生冲突，已自动中止变基，本地改动完好保留。详情: {}",
                sanitize_git_err(String::from_utf8_lossy(&out.stderr).trim())
            )
        } else {
            format!(
                "变基到 origin/main 时以下文件存在冲突：{}。已自动中止变基（绝不强推覆盖），请先手工核对后再发布。",
                files.join("、")
            )
        };
        return Err(StudioError::RebaseConflict(msg));
    }

    let new_head_sha = run_git(Some(repo), &["rev-parse", "HEAD"], None).await?;
    let detail = if has_daily {
        format!(
            "已变基到最新 origin/main（自动合并了远端每日快报更新），新提交 {}",
            &new_head_sha[..7.min(new_head_sha.len())]
        )
    } else {
        format!(
            "已变基到最新 origin/main，新提交 {}",
            &new_head_sha[..7.min(new_head_sha.len())]
        )
    };

    Ok(RebaseOutcome {
        rebased: true,
        daily_digest_merged: has_daily,
        new_head_sha,
        detail,
    })
}

/// 正常快进推送到 origin main（绝不使用 --force / --force-with-lease 覆盖远端）
pub async fn push_main(repo: &Path, https_token: Option<&str>) -> Result<()> {
    run_git(Some(repo), &["push", "origin", "HEAD:main"], https_token).await?;
    Ok(())
}

/// 防止配置与本地仓库的 GitHub origin 不一致时，把文章发布到错误的仓库。
pub async fn ensure_origin_matches(
    repo: &Path,
    settings: &crate::config::AppSettings,
) -> Result<()> {
    let origin = run_git(Some(repo), &["remote", "get-url", "origin"], None).await?;
    let push = run_git(Some(repo), &["remote", "get-url", "--push", "origin"], None).await?;
    let expected = format!(
        "{}/{}",
        settings.repo_owner.trim(),
        settings.repo_name.trim()
    )
    .to_lowercase();
    for remote in [origin, push] {
        let lower = remote.trim().to_lowercase();
        let rest = lower
            .strip_prefix("git@github.com:")
            .or_else(|| lower.strip_prefix("ssh://git@github.com/"))
            .or_else(|| {
                lower
                    .strip_prefix("https://")
                    .and_then(|r| r.split_once('/'))
                    .filter(|(host, _)| *host == "github.com" || host.ends_with("@github.com"))
                    .map(|(_, path)| path)
            });
        if let Some(path) = rest {
            let actual = path.trim_end_matches('/');
            let actual = actual.strip_suffix(".git").unwrap_or(actual);
            if actual != expected {
                return Err(crate::error::StudioError::Config(format!(
                    "本地仓库的 origin 与设置中的 GitHub 仓库 {} 不一致，已停止发布。请检查设置或本地仓库的远程地址。",
                    expected
                )));
            }
        }
    }
    Ok(())
}
