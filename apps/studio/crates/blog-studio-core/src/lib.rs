pub mod bootstrap;
pub mod config;
pub mod credentials;
pub mod embedded;
pub mod error;
pub mod frontmatter;
pub mod git_ops;
pub mod github_api;
pub mod publish;
pub mod repo;
pub mod vercel_api;

#[cfg(test)]
mod tests {
    use crate::config::{AppSettings, GitAuthMode};
    use crate::credentials::MemoryCredentialStore;
    use crate::error::StudioError;
    use crate::frontmatter::{
        parse_document, parse_imported_markdown, serialize_document, validate_frontmatter,
        Frontmatter,
    };
    use crate::git_ops::{commit_changes, rebase_onto_origin_main};
    use crate::publish::{run_publish_pipeline, PublishEndpoints, PublishRequest};
    use crate::vercel_api::collect_deploy_files;
    use std::path::Path;
    use std::process::Command;
    use std::sync::{Arc, Mutex};
    use tempfile::TempDir;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    fn run_git_sync(dir: &Path, args: &[&str]) {
        let out = Command::new("git")
            .current_dir(dir)
            .args(args)
            .output()
            .expect("git command failed");
        assert!(
            out.status.success(),
            "git {:?} failed: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
    }

    #[test]
    fn test_frontmatter_roundtrip_and_aliases() {
        let raw = r#"---
title: "RNA-seq 差异表达分析"
description: "DESeq2 标准流程"
date: 2026-12-28
categories:
  - 转录组
tags: "RNA-seq, DESeq2，R"
draft: true
pinned: true
mood: "专注"
hours: 4.5
---

## 正文

测试内容
"#;
        let parsed = parse_document(raw, Some("test.md")).unwrap();
        assert_eq!(parsed.frontmatter.title, "RNA-seq 差异表达分析");
        assert_eq!(parsed.frontmatter.pub_date.as_deref(), Some("2026-12-28"));
        assert_eq!(parsed.frontmatter.category, "转录组");
        assert_eq!(parsed.frontmatter.tags, vec!["RNA-seq", "DESeq2", "R"]);
        assert!(parsed.frontmatter.draft);
        assert!(parsed.frontmatter.pinned);
        assert_eq!(parsed.frontmatter.hours, Some(4.5));

        validate_frontmatter(&parsed.frontmatter, true).unwrap();
        let serialized = serialize_document(&parsed.frontmatter, &parsed.body).unwrap();
        assert!(serialized.contains("pubDate:"));
        assert!(serialized.contains("category:"));

        let reparsed = parse_document(&serialized, None).unwrap();
        assert_eq!(reparsed.frontmatter.title, parsed.frontmatter.title);
        assert_eq!(reparsed.frontmatter.pub_date, parsed.frontmatter.pub_date);
        assert_eq!(reparsed.frontmatter.tags, parsed.frontmatter.tags);
        assert_eq!(reparsed.body.trim(), parsed.body.trim());
    }

    #[test]
    fn test_frontmatter_validation_rejects_bad_date_and_empty_title() {
        let mut fm = Frontmatter::default();
        fm.title = "".into();
        assert!(validate_frontmatter(&fm, false).is_err());

        fm.title = "有效标题".into();
        fm.pub_date = Some("2026/13/99".into());
        assert!(validate_frontmatter(&fm, false).is_err());

        fm.pub_date = Some("2026-12-30".into());
        // LumenHUD accepts any finite numeric value for hours.
        fm.hours = Some(30.0);
        assert!(validate_frontmatter(&fm, true).is_ok());
        fm.hours = Some(f64::NAN);
        assert!(validate_frontmatter(&fm, true).is_err());

        fm.hours = None;
        fm.pub_date = Some("2026-12-30garbage".into());
        assert!(validate_frontmatter(&fm, true).is_err());
    }

    #[test]
    fn test_import_markdown_provenance() {
        let raw = "# 单细胞聚类原理\n\n这里记录 Leiden 与 Louvain 的区别。";
        let res = parse_imported_markdown("2026-11-08-sc-clustering.md", raw).unwrap();
        assert_eq!(res.frontmatter.title, "单细胞聚类原理");
        assert_eq!(res.title_source, "来自正文首个 # 标题");
        assert_eq!(res.frontmatter.pub_date.as_deref(), Some("2026-11-08"));
        assert_eq!(res.date_source, "来自文件名日期");
        assert!(res.frontmatter.draft);
    }

    #[test]
    fn test_sha1_collect_deploy_files_excludes_git_and_node_modules() {
        let tmp = TempDir::new().unwrap();
        std::fs::create_dir_all(tmp.path().join(".git")).unwrap();
        std::fs::write(tmp.path().join(".git/HEAD"), "ref: refs/heads/main").unwrap();
        std::fs::create_dir_all(tmp.path().join("node_modules/pkg")).unwrap();
        std::fs::write(tmp.path().join("node_modules/pkg/index.js"), "x").unwrap();
        std::fs::create_dir_all(tmp.path().join("src/content/notes")).unwrap();
        std::fs::write(tmp.path().join("src/content/notes/a.md"), "hello").unwrap();

        let files = collect_deploy_files(tmp.path()).unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].file, "src/content/notes/a.md");
        assert_eq!(files[0].size, 5);
        // SHA1("hello") == aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d
        assert_eq!(files[0].sha, "aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d");
    }

    #[tokio::test]
    async fn test_rebase_merges_daily_digest_and_detects_conflict() {
        let root = TempDir::new().unwrap();
        let bare = root.path().join("origin.git");
        let work_a = root.path().join("work-a");
        let work_b = root.path().join("work-b");

        std::fs::create_dir_all(&bare).unwrap();
        run_git_sync(&bare, &["init", "--bare", "-b", "main"]);

        // 克隆 work-a 并初始化提交
        run_git_sync(
            root.path(),
            &["clone", bare.to_str().unwrap(), work_a.to_str().unwrap()],
        );
        run_git_sync(&work_a, &["config", "user.name", "示例作者"]);
        run_git_sync(&work_a, &["config", "user.email", "author@example.com"]);
        std::fs::create_dir_all(work_a.join("src/content/notes")).unwrap();
        std::fs::create_dir_all(work_a.join("src/data")).unwrap();
        std::fs::write(work_a.join("src/content/notes/note1.md"), "v1\n").unwrap();
        std::fs::write(work_a.join("src/data/daily-digest.json"), "{\"day\":1}\n").unwrap();
        run_git_sync(&work_a, &["add", "-A"]);
        run_git_sync(&work_a, &["commit", "-m", "init"]);
        run_git_sync(&work_a, &["push", "-u", "origin", "main"]);

        // 克隆 work-b 模拟远端 GitHub Actions 每天自动提交 daily-digest.json
        run_git_sync(
            root.path(),
            &["clone", bare.to_str().unwrap(), work_b.to_str().unwrap()],
        );
        run_git_sync(&work_b, &["config", "user.name", "github-actions"]);
        run_git_sync(&work_b, &["config", "user.email", "actions@github.com"]);
        std::fs::write(work_b.join("src/data/daily-digest.json"), "{\"day\":2}\n").unwrap();
        run_git_sync(&work_b, &["add", "-A"]);
        run_git_sync(&work_b, &["commit", "-m", "chore: daily digest"]);
        run_git_sync(&work_b, &["push", "origin", "main"]);

        // work-a 本地写了新笔记，再安全变基 -> 应自动合并 daily-digest.json
        std::fs::write(work_a.join("src/content/notes/note2.md"), "new note\n").unwrap();
        commit_changes(
            &work_a,
            &[],
            "content: add note2",
            Some("示例作者"),
            Some("author@example.com"),
        )
        .await
        .unwrap();
        let outcome = rebase_onto_origin_main(&work_a, None).await.unwrap();
        assert!(outcome.rebased);
        assert!(outcome.daily_digest_merged);
        let digest = std::fs::read_to_string(work_a.join("src/data/daily-digest.json")).unwrap();
        assert!(digest.contains("\"day\":2"));

        // 制造同文件冲突：work-b 和 work-a 同时修改 note1.md
        run_git_sync(&work_a, &["push", "origin", "main"]);
        run_git_sync(&work_b, &["pull", "--rebase", "origin", "main"]);
        std::fs::write(work_b.join("src/content/notes/note1.md"), "remote edit\n").unwrap();
        run_git_sync(&work_b, &["add", "-A"]);
        run_git_sync(&work_b, &["commit", "-m", "remote edit"]);
        run_git_sync(&work_b, &["push", "origin", "main"]);

        std::fs::write(work_a.join("src/content/notes/note1.md"), "local edit\n").unwrap();
        commit_changes(
            &work_a,
            &[],
            "local edit",
            Some("示例作者"),
            Some("author@example.com"),
        )
        .await
        .unwrap();
        let err = rebase_onto_origin_main(&work_a, None).await.unwrap_err();
        match err {
            StudioError::RebaseConflict(msg) => {
                assert!(msg.contains("note1.md"), "unexpected conflict msg: {}", msg);
            }
            other => panic!("expected RebaseConflict, got {:?}", other),
        }
        // 确认变基已中止，本地编辑完好无损
        let local_content =
            std::fs::read_to_string(work_a.join("src/content/notes/note1.md")).unwrap();
        assert_eq!(local_content, "local edit\n");
    }

    /// 端到端模拟测试：本地裸仓库 + 本地 Mock HTTP 服务器（模拟 GitHub API + Vercel 增量缺失上传 + 线上 200）
    #[tokio::test]
    async fn test_publish_pipeline_mock_e2e_incremental_upload() {
        let root = TempDir::new().unwrap();
        let bare = root.path().join("origin.git");
        let work = root.path().join("work");
        std::fs::create_dir_all(&bare).unwrap();
        run_git_sync(&bare, &["init", "--bare", "-b", "main"]);
        run_git_sync(
            root.path(),
            &["clone", bare.to_str().unwrap(), work.to_str().unwrap()],
        );
        run_git_sync(&work, &["config", "user.name", "示例作者"]);
        run_git_sync(&work, &["config", "user.email", "author@example.com"]);
        std::fs::create_dir_all(work.join("src/content/notes")).unwrap();
        std::fs::write(work.join("package.json"), "{\"name\":\"blog\"}").unwrap();
        std::fs::write(
            work.join("src/content/notes/demo.md"),
            "---\ntitle: 模拟发布测试\ndescription: 增量上传验证\npubDate: 2026-12-30\ncategory: 实操记录\ntags: [Rust]\ndraft: false\n---\n\n正文内容\n",
        )
        .unwrap();
        run_git_sync(&work, &["add", "-A"]);
        run_git_sync(&work, &["commit", "-m", "init"]);
        run_git_sync(&work, &["push", "-u", "origin", "main"]);

        // 修改文章
        std::fs::write(
            work.join("src/content/notes/demo.md"),
            "---\ntitle: 模拟发布测试\ndescription: 增量上传验证v2\npubDate: 2026-12-30\ncategory: 实操记录\ntags: [Rust, Tauri]\ndraft: false\n---\n\n正文更新\n",
        )
        .unwrap();

        // 启动极简 Mock HTTP 服务器
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let uploaded_shas: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        let deploy_attempts: Arc<Mutex<u32>> = Arc::new(Mutex::new(0));
        let uploaded_clone = uploaded_shas.clone();
        let attempts_clone = deploy_attempts.clone();

        tokio::spawn(async move {
            loop {
                let (mut sock, _) = match listener.accept().await {
                    Ok(v) => v,
                    Err(_) => break,
                };
                let up = uploaded_clone.clone();
                let att = attempts_clone.clone();
                tokio::spawn(async move {
                    let mut buf = vec![0u8; 65536];
                    let n = sock.read(&mut buf).await.unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    let first_line = req.lines().next().unwrap_or("");
                    let parts: Vec<&str> = first_line.split_whitespace().collect();
                    let method = parts.first().copied().unwrap_or("GET");
                    let path = parts.get(1).copied().unwrap_or("/");

                    let (status, body) = if path.starts_with("/v13/deployments?")
                        && method == "POST"
                    {
                        let mut c = att.lock().unwrap();
                        *c += 1;
                        if *c == 1 {
                            // 模拟仅缺少其中一个文件（提取请求体里第一个 sha）
                            let body_part = req.split("\r\n\r\n").nth(1).unwrap_or("{}");
                            let v: serde_json::Value =
                                serde_json::from_str(body_part).unwrap_or_default();
                            let first_sha = v
                                .pointer("/files/0/sha")
                                .and_then(|s| s.as_str())
                                .unwrap_or("dummy")
                                .to_string();
                            (
                                "400 Bad Request",
                                serde_json::json!({
                                    "error": { "code": "missing_files", "missing": [first_sha] }
                                })
                                .to_string(),
                            )
                        } else {
                            (
                                "200 OK",
                                serde_json::json!({
                                    "id": "dpl_mock_123",
                                    "url": "lumenhud-blog-mock.vercel.app",
                                    "readyState": "READY",
                                    "inspectorUrl": "https://vercel.com/your-team/lumenhud-blog/mock"
                                })
                                .to_string(),
                            )
                        }
                    } else if path.starts_with("/v2/files") && method == "POST" {
                        for line in req.lines() {
                            if let Some((k, v)) = line.split_once(':') {
                                if k.eq_ignore_ascii_case("x-vercel-digest") {
                                    up.lock().unwrap().push(v.trim().to_string());
                                }
                            }
                        }
                        ("200 OK", "{}".to_string())
                    } else if path.contains("/actions/runs") {
                        (
                            "200 OK",
                            serde_json::json!({
                                "workflow_runs": [{
                                    "id": 999,
                                    "name": "Deploy to GitHub Pages",
                                    "status": "queued",
                                    "conclusion": null,
                                    "head_sha": "abc1234",
                                    "html_url": "https://github.com/your-username/lumenhud-blog/actions/runs/999",
                                    "created_at": "2026-12-30T03:00:00Z",
                                    "updated_at": "2026-12-30T03:00:05Z"
                                }]
                            })
                            .to_string(),
                        )
                    } else if path.starts_with("/notes/") {
                        ("200 OK", "<html>ok</html>".to_string())
                    } else {
                        ("200 OK", "{}".to_string())
                    };

                    let resp = format!(
                        "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        status,
                        body.len(),
                        body
                    );
                    let _ = sock.write_all(resp.as_bytes()).await;
                });
            }
        });

        let mut settings = AppSettings::default();
        settings.repo_path = work.to_string_lossy().to_string();
        settings.repo_owner = "demo-user".into();
        settings.vercel_project_id = "prj_mock_project".into();
        settings.git_auth_mode = GitAuthMode::Ssh; // 本地裸仓库不需要 HTTP header

        let creds = MemoryCredentialStore::with_tokens(Some("mock_gh_tok"), Some("mock_vc_tok"));
        let base = format!("http://{}", addr);
        let endpoints = PublishEndpoints {
            github_api_base: base.clone(),
            vercel_api_base: base.clone(),
            site_base_url: base,
        };
        let req = PublishRequest {
            rel_path: Some("src/content/notes/demo.md".into()),
            commit_message: "content: 更新模拟发布测试".into(),
            dry_run: false,
        };

        let mut events = Vec::new();
        let res = run_publish_pipeline(&settings, &creds, &endpoints, &req, |ev| {
            events.push(ev);
        })
        .await
        .unwrap();

        assert!(!res.dry_run);
        assert!(res.pushed_to_github);
        assert_eq!(res.live_http_status, Some(200));
        let vd = res.vercel_deploy.unwrap();
        assert_eq!(vd.ready_state, "READY");
        assert_eq!(vd.total_files, 2);
        assert_eq!(vd.uploaded_files, 1); // 仅上传缺失的 1 个文件
        assert_eq!(vd.reused_files, 1); // 复用未变更的 1 个文件
        assert_eq!(uploaded_shas.lock().unwrap().len(), 1);
        assert!(!events.is_empty());
    }

    #[test]
    fn test_token_obfuscation_roundtrip_and_no_plaintext() {
        use crate::embedded::{deobfuscate_token, obfuscate_token, OBFUSCATION_KEY};

        let sample_gh = concat!("github", "_pat_", "11EXAMPLE_TEST_TOKEN_9876543210");
        let sample_vc = "vc_tok_example_0123456789_ABCDEF";

        let enc_gh = obfuscate_token(sample_gh, &OBFUSCATION_KEY);
        let enc_vc = obfuscate_token(sample_vc, &OBFUSCATION_KEY);

        assert!(!enc_gh.is_empty());
        assert!(!enc_vc.is_empty());
        // 确认混淆后字节流中不包含任何明文子串
        assert!(!enc_gh.windows(6).any(|w| w == b"github"));
        assert!(!enc_vc.windows(6).any(|w| w == b"vc_tok"));
        assert_ne!(enc_gh, sample_gh.as_bytes());
        assert_ne!(enc_vc, sample_vc.as_bytes());

        assert_eq!(
            deobfuscate_token(&enc_gh, &OBFUSCATION_KEY).as_deref(),
            Some(sample_gh)
        );
        assert_eq!(
            deobfuscate_token(&enc_vc, &OBFUSCATION_KEY).as_deref(),
            Some(sample_vc)
        );
        // 空输入安全返回 None
        assert_eq!(deobfuscate_token(&[], &OBFUSCATION_KEY), None);
        assert!(obfuscate_token("   ", &OBFUSCATION_KEY).is_empty());
    }

    #[tokio::test]
    async fn test_first_launch_auto_bootstrap_seeds_tokens_and_clones() {
        use crate::bootstrap::auto_bootstrap_with;
        use crate::credentials::{CredentialStore, KEY_GITHUB_TOKEN, KEY_VERCEL_TOKEN};

        let tmp = TempDir::new().unwrap();
        let settings_path = tmp.path().join("settings.json");
        let default_repo = tmp.path().join("lumenhud-blog");
        let creds = MemoryCredentialStore::with_tokens(None, None);
        let mut initial = AppSettings::default();
        initial.repo_owner = "demo-user".into();
        initial.save_to(&settings_path).unwrap();

        let cloned_url = Arc::new(Mutex::new(String::new()));
        let cloned_url_c = cloned_url.clone();

        let report = auto_bootstrap_with(
            &settings_path,
            &creds,
            Some("gh_mock_token_abc".into()),
            Some("vc_mock_token_xyz".into()),
            default_repo.clone(),
            Some("git version 2.47.0".into()),
            move |url, dest, token| async move {
                assert_eq!(token.as_deref(), Some("gh_mock_token_abc"));
                *cloned_url_c.lock().unwrap() = url;
                std::fs::create_dir_all(dest.join(".git"))?;
                std::fs::create_dir_all(dest.join("src/content/notes"))?;
                std::fs::create_dir_all(dest.join("src/content/logs"))?;
                std::fs::write(dest.join("package.json"), "{}")?;
                Ok(())
            },
        )
        .await
        .unwrap();

        assert!(report.ready);
        assert!(report.auto_configured);
        assert!(report.seeded_github_token);
        assert!(report.seeded_vercel_token);
        assert!(report.repo_cloned);
        assert!(report.repo_valid);
        assert!(!report.needs_manual_tokens);
        assert!(cloned_url
            .lock()
            .unwrap()
            .starts_with("https://github.com/demo-user/lumenhud-blog.git"));

        // 确认令牌已写入凭据存储
        assert_eq!(
            creds.get_secret(KEY_GITHUB_TOKEN).unwrap().as_deref(),
            Some("gh_mock_token_abc")
        );
        assert_eq!(
            creds.get_secret(KEY_VERCEL_TOKEN).unwrap().as_deref(),
            Some("vc_mock_token_xyz")
        );

        // 确认 settings.json 已保存且绝对不含任何明文令牌
        let saved_json = std::fs::read_to_string(&settings_path).unwrap();
        assert!(!saved_json.contains("gh_mock_token_abc"));
        assert!(!saved_json.contains("vc_mock_token_xyz"));
        let saved_cfg = AppSettings::load_from(&settings_path).unwrap();
        assert!(saved_cfg.onboarding_completed);
        assert_eq!(saved_cfg.git_auth_mode, GitAuthMode::HttpsToken);
    }

    #[tokio::test]
    async fn test_auto_bootstrap_preserves_existing_manual_tokens() {
        use crate::bootstrap::auto_bootstrap_with;
        use crate::credentials::{CredentialStore, KEY_GITHUB_TOKEN, KEY_VERCEL_TOKEN};

        let tmp = TempDir::new().unwrap();
        let settings_path = tmp.path().join("settings.json");
        let existing_repo = tmp.path().join("existing-blog");
        std::fs::create_dir_all(existing_repo.join(".git")).unwrap();
        std::fs::create_dir_all(existing_repo.join("src/content/notes")).unwrap();
        std::fs::create_dir_all(existing_repo.join("src/content/logs")).unwrap();
        std::fs::write(existing_repo.join("package.json"), "{}").unwrap();

        let creds = MemoryCredentialStore::with_tokens(None, None);
        creds
            .set_secret(KEY_GITHUB_TOKEN, "user_manual_gh")
            .unwrap();
        creds
            .set_secret(KEY_VERCEL_TOKEN, "user_manual_vc")
            .unwrap();

        let report = auto_bootstrap_with(
            &settings_path,
            &creds,
            Some("embedded_gh_should_not_override".into()),
            Some("embedded_vc_should_not_override".into()),
            existing_repo.clone(),
            Some("git version 2.47.0".into()),
            |_url, _dest, _token| async move {
                panic!("should not clone when repo is already valid");
            },
        )
        .await
        .unwrap();

        assert!(report.ready);
        assert!(!report.seeded_github_token);
        assert!(!report.seeded_vercel_token);
        assert!(!report.repo_cloned);
        assert_eq!(
            creds.get_secret(KEY_GITHUB_TOKEN).unwrap().as_deref(),
            Some("user_manual_gh")
        );
        assert_eq!(
            creds.get_secret(KEY_VERCEL_TOKEN).unwrap().as_deref(),
            Some("user_manual_vc")
        );
    }

    #[tokio::test]
    async fn test_auto_bootstrap_handles_missing_git_and_offline_clone() {
        use crate::bootstrap::auto_bootstrap_with;

        let tmp = TempDir::new().unwrap();
        let settings_path = tmp.path().join("settings.json");
        let default_repo = tmp.path().join("lumenhud-blog");
        let creds = MemoryCredentialStore::with_tokens(None, None);

        // 1. 缺少 Git
        let report_no_git = auto_bootstrap_with(
            &settings_path,
            &creds,
            None,
            None,
            default_repo.clone(),
            None,
            |_u, _d, _t| async move { Ok(()) },
        )
        .await
        .unwrap();
        assert!(!report_no_git.ready);
        assert!(!report_no_git.git_installed);
        assert!(report_no_git.message.contains("Git for Windows"));

        let mut configured = AppSettings::load_from(&settings_path).unwrap();
        configured.repo_owner = "demo-user".into();
        configured.onboarding_completed = true;
        configured.save_to(&settings_path).unwrap();

        // 2. 有 Git 但离线克隆失败
        let report_offline = auto_bootstrap_with(
            &settings_path,
            &creds,
            None,
            None,
            default_repo.clone(),
            Some("git version 2.47.0".into()),
            |_u, _d, _t| async move { Err(StudioError::Git("network unreachable".into())) },
        )
        .await
        .unwrap();
        assert!(!report_offline.ready);
        assert!(report_offline.git_installed);
        assert!(!report_offline.repo_valid);
        assert!(report_offline.message.contains("离线") || report_offline.message.contains("失败"));
    }

    #[test]
    fn test_redact_secrets_strips_all_token_formats() {
        let gh_a = ["github", "_pat_", "11ABC_secret123"].concat();
        let vc_a = ["vcp", "_", "xyz987654"].concat();
        let sample = format!("fatal: http.extraHeader=AUTHORIZATION: basic dXNlcjpwYXNz\nfailed with {} and {} and Bearer my_secret_bearer and ghp_legacy123456", gh_a, vc_a);
        let sample = sample.as_str();
        let scrubbed = crate::error::redact_secrets(sample);
        assert!(!scrubbed.contains(&gh_a));
        assert!(!scrubbed.contains(&vc_a));
        assert!(!scrubbed.contains("my_secret_bearer"));
        assert!(!scrubbed.contains("ghp_legacy123456"));
        assert!(!scrubbed.contains("dXNlcjpwYXNz"));
        assert!(scrubbed.contains("[REDACTED_AUTH_HEADER]"));
        assert!(scrubbed.contains("[REDACTED_TOKEN]"));
    }

    #[test]
    fn test_settings_default_editor_mode_roundtrip() {
        let tmp = TempDir::new().unwrap();
        let cfg = tmp.path().join("settings.json");
        let mut s = AppSettings::default();
        assert_eq!(s.default_editor_mode, "markdown");
        s.default_editor_mode = "rich".into();
        s.save_to(&cfg).unwrap();
        let loaded = AppSettings::load_from(&cfg).unwrap();
        assert_eq!(loaded.default_editor_mode, "rich");
    }

    #[test]
    fn test_save_image_rejects_oversized_payload() {
        use base64::Engine;
        let tmp = TempDir::new().unwrap();
        let huge = vec![0u8; 21 * 1024 * 1024];
        let b64 = base64::engine::general_purpose::STANDARD.encode(huge);
        let err =
            crate::repo::save_image_base64(tmp.path(), "public/images/uploads", "huge.png", &b64)
                .unwrap_err();
        assert!(err.to_string().contains("上限为 20 MB"));
    }

    #[tokio::test]
    async fn test_rebase_autostash_preserves_unstaged_edits() {
        let tmp = TempDir::new().unwrap();
        let bare = tmp.path().join("remote.git");
        let local = tmp.path().join("local");
        let other = tmp.path().join("other");

        std::fs::create_dir_all(&bare).unwrap();
        run_git_sync(&bare, &["init", "--bare", "--initial-branch=main"]);
        run_git_sync(
            tmp.path(),
            &["clone", bare.to_str().unwrap(), local.to_str().unwrap()],
        );
        run_git_sync(&local, &["config", "user.name", "示例作者"]);
        run_git_sync(&local, &["config", "user.email", "author@example.com"]);
        std::fs::write(local.join("note.md"), "line1\n").unwrap();
        run_git_sync(&local, &["add", "."]);
        run_git_sync(&local, &["commit", "-m", "init"]);
        run_git_sync(&local, &["push", "-u", "origin", "main"]);

        run_git_sync(
            tmp.path(),
            &["clone", bare.to_str().unwrap(), other.to_str().unwrap()],
        );
        run_git_sync(&other, &["config", "user.name", "Bot"]);
        run_git_sync(&other, &["config", "user.email", "bot@example.com"]);
        std::fs::create_dir_all(other.join("src/data")).unwrap();
        std::fs::write(
            other.join("src/data/daily-digest.json"),
            "{\"date\":\"2026-12-30\"}",
        )
        .unwrap();
        run_git_sync(&other, &["add", "."]);
        run_git_sync(&other, &["commit", "-m", "chore: daily digest"]);
        run_git_sync(&other, &["push", "origin", "main"]);

        std::fs::write(local.join("note.md"), "line1\nlocal unstaged edit\n").unwrap();

        let rb = rebase_onto_origin_main(&local, None).await.unwrap();
        assert!(rb.rebased);
        assert!(rb.daily_digest_merged);
        let note = std::fs::read_to_string(local.join("note.md")).unwrap();
        assert!(note.contains("local unstaged edit"));
    }

    #[tokio::test]
    async fn test_first_launch_without_tokens_requests_setup() {
        let tmp = TempDir::new().unwrap();
        let settings_path = tmp.path().join("settings.json");
        let default_repo = tmp.path().join("lumenhud-blog");
        let creds = MemoryCredentialStore::with_tokens(None, None);
        let report = crate::bootstrap::auto_bootstrap_with(
            &settings_path,
            &creds,
            None,
            None,
            default_repo,
            Some("git version 2.47.0".into()),
            |_u, _d, _t| async move { panic!("first launch must wait for user setup") },
        )
        .await
        .unwrap();
        assert!(!report.ready);
        assert!(report.needs_manual_tokens);
        assert!(!report.repo_cloned);
        assert!(
            !AppSettings::load_from(&settings_path)
                .unwrap()
                .onboarding_completed
        );
    }

    #[test]
    fn test_configurable_site_settings_roundtrip() {
        let tmp = TempDir::new().unwrap();
        let path = tmp.path().join("settings.json");
        let mut s = AppSettings::default();
        assert_eq!(s.repo_owner, "your-username");
        assert_eq!(s.site_url, "https://example.com");
        s.repo_owner = "demo-user".into();
        s.repo_name = "my-blog".into();
        s.clone_dir_name = "my-blog".into();
        s.site_title = "Demo Blog".into();
        s.site_url = "https://blog.example.org/sub".into();
        s.github_pages_url = "https://demo-user.github.io/my-blog".into();
        s.git_author_name = "Demo Author".into();
        s.vercel_project_id = "prj_demo".into();
        s.vercel_team_id = "team_demo".into();
        s.validate_user_settings().unwrap();
        s.save_to(&path).unwrap();
        let loaded = AppSettings::load_from(&path).unwrap();
        assert_eq!(
            loaded.repo_https_url(),
            "https://github.com/demo-user/my-blog.git"
        );
        assert_eq!(loaded.site_title, "Demo Blog");
        assert_eq!(loaded.github_pages_url, s.github_pages_url);
        assert!(loaded.default_repo_path().ends_with("my-blog"));
        s.clone_dir_name = "../outside".into();
        assert!(s.validate_user_settings().is_err());
        s.clone_dir_name = "my-blog".into();
        s.site_url = "javascript:alert(1)".into();
        assert!(s.validate_user_settings().is_err());
    }

    #[test]
    fn test_lumenhud_collections_and_sample_content() {
        use crate::repo::{
            is_valid_blog_repo, list_articles, read_article, save_article, CollectionKind,
        };
        let framework = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../..");
        let collections = [
            (
                "notes/fastq-and-phred.md",
                include_str!("../../../../../src/content/notes/fastq-and-phred.md"),
            ),
            (
                "notes/sequence-alignment-dp.md",
                include_str!("../../../../../src/content/notes/sequence-alignment-dp.md"),
            ),
            (
                "logs/2026-01-03-setup-example.md",
                include_str!("../../../../../src/content/logs/2026-01-03-setup-example.md"),
            ),
        ];
        assert!(is_valid_blog_repo(&framework));
        let tmp = TempDir::new().unwrap();
        for (rel, raw) in collections {
            let rel = format!("src/content/{}", rel);
            let path = tmp.path().join(&rel);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, raw).unwrap();
            let before = read_article(tmp.path(), &rel).unwrap();
            let after = save_article(tmp.path(), &rel, &before.frontmatter, &before.body).unwrap();
            assert_eq!(before.frontmatter, after.frontmatter, "{}", rel);
            assert_eq!(before.body.trim(), after.body.trim(), "{}", rel);
            assert!(after.frontmatter.sample);
        }
        let articles = list_articles(tmp.path()).unwrap();
        assert_eq!(articles.len(), 3);
        let log = read_article(tmp.path(), "src/content/logs/2026-01-03-setup-example.md").unwrap();
        assert_eq!(log.collection, CollectionKind::Logs);
        assert_eq!(
            log.frontmatter.pub_date.as_deref(),
            Some("2026-01-03T21:30:00+08:00")
        );
        assert_eq!(log.frontmatter.hours, Some(2.0));
        assert!(save_article(
            tmp.path(),
            "src/content/other/a.md",
            &log.frontmatter,
            "body"
        )
        .is_err());
        assert!(save_article(
            tmp.path(),
            "src/content/notes/a.txt",
            &log.frontmatter,
            "body"
        )
        .is_err());

        // Optional output for cross-checking serialized files against the Astro schema.
        if let Ok(out) = std::env::var("LUMENHUD_TEST_OUTPUT") {
            for a in &articles {
                let dest = Path::new(&out).join(&a.rel_path);
                std::fs::create_dir_all(dest.parent().unwrap()).unwrap();
                std::fs::copy(tmp.path().join(&a.rel_path), dest).unwrap();
            }
        }
    }
}
