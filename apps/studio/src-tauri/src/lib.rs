use blog_studio_core::bootstrap::{auto_bootstrap_default, BootstrapReport};
use blog_studio_core::config::{AppSettings, GitAuthMode};
use blog_studio_core::credentials::{
    CredentialStatus, CredentialStore, SystemCredentialStore, KEY_GITHUB_TOKEN, KEY_VERCEL_TOKEN,
};
use blog_studio_core::frontmatter::{parse_imported_markdown, Frontmatter, ImportParseResult};
use blog_studio_core::git_ops::{
    check_git_installed, clone_repo, fetch_origin, get_file_history, get_status,
    rebase_onto_origin_main, CommitLogItem, GitStatusSummary, RebaseOutcome,
};
use blog_studio_core::github_api::{GitHubClient, WorkflowRunSummary, DEFAULT_GITHUB_API_BASE};
use blog_studio_core::publish::{
    compute_three_way_sync, run_publish_pipeline, PublishEndpoints, PublishRequest, PublishResult,
    ThreeWaySyncStatus,
};
use blog_studio_core::repo::{
    delete_article, get_repo_overview, list_articles, list_images, read_article, read_daily_digest,
    read_image_data_url, save_article, save_image_base64, unique_article_path, ArticleDetail,
    ArticleSummary, ImageItem, RepoOverview,
};
use blog_studio_core::vercel_api::{VercelClient, DEFAULT_VERCEL_API_BASE};
use std::path::Path;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};

struct AppState {
    creds: Arc<SystemCredentialStore>,
}

fn map_err<E: std::fmt::Display>(e: E) -> String {
    blog_studio_core::error::redact_secrets(&e.to_string())
}

fn load_settings() -> Result<AppSettings, String> {
    AppSettings::load().map_err(map_err)
}

#[tauri::command]
async fn bootstrap_app(state: State<'_, AppState>) -> Result<BootstrapReport, String> {
    auto_bootstrap_default(state.creds.as_ref())
        .await
        .map_err(map_err)
}

#[tauri::command]
fn get_settings() -> Result<AppSettings, String> {
    load_settings()
}

#[tauri::command]
fn save_settings(app: tauri::AppHandle, mut settings: AppSettings) -> Result<AppSettings, String> {
    use tauri::Manager;
    let previous = load_settings()?;
    settings.validate_user_settings().map_err(map_err)?;
    let old_default = previous.default_repo_path().to_string_lossy().to_string();
    if settings.repo_path.is_empty() || settings.repo_path == old_default {
        settings.repo_path = settings.default_repo_path().to_string_lossy().to_string();
    }
    settings.save().map_err(map_err)?;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_title(&format!("LumenHUD Studio · {}", settings.site_title));
    }
    Ok(settings)
}

#[tauri::command]
fn import_site_metadata(repo_path: String) -> Result<serde_json::Value, String> {
    let mut settings = load_settings()?;
    settings
        .import_site_metadata(Path::new(&repo_path))
        .map_err(map_err)?;
    Ok(serde_json::json!({
        "site_title": settings.site_title,
        "site_url": settings.site_url,
        "git_author_name": settings.git_author_name,
        "git_author_email": settings.git_author_email,
    }))
}

#[tauri::command]
fn get_config_path() -> Result<String, String> {
    AppSettings::config_file_path()
        .map(|p| p.to_string_lossy().to_string())
        .map_err(map_err)
}

#[tauri::command]
fn get_credential_status(state: State<'_, AppState>) -> Result<CredentialStatus, String> {
    state.creds.status().map_err(map_err)
}

#[tauri::command]
fn save_credentials(
    state: State<'_, AppState>,
    github_token: Option<String>,
    vercel_token: Option<String>,
) -> Result<CredentialStatus, String> {
    if let Some(gh) = github_token {
        state
            .creds
            .set_secret(KEY_GITHUB_TOKEN, &gh)
            .map_err(map_err)?;
    }
    if let Some(vc) = vercel_token {
        state
            .creds
            .set_secret(KEY_VERCEL_TOKEN, &vc)
            .map_err(map_err)?;
    }
    state.creds.status().map_err(map_err)
}

#[tauri::command]
fn clear_credential(state: State<'_, AppState>, key: String) -> Result<CredentialStatus, String> {
    if key != KEY_GITHUB_TOKEN && key != KEY_VERCEL_TOKEN {
        return Err("不支持的凭据键".into());
    }
    state.creds.delete_secret(&key).map_err(map_err)?;
    state.creds.status().map_err(map_err)
}

#[tauri::command]
async fn verify_credentials(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let settings = load_settings()?;
    let gh_token = state.creds.get_secret(KEY_GITHUB_TOKEN).map_err(map_err)?;
    let vc_token = state.creds.get_secret(KEY_VERCEL_TOKEN).map_err(map_err)?;
    let git_ver = check_git_installed().await.ok();

    let gh_user = if let Some(ref t) = gh_token {
        GitHubClient::new(
            DEFAULT_GITHUB_API_BASE,
            &settings.repo_owner,
            &settings.repo_name,
            Some(t.clone()),
        )
        .map_err(map_err)?
        .verify_token()
        .await
        .ok()
    } else {
        None
    };

    let vc_user = if let Some(ref t) = vc_token {
        VercelClient::new(
            DEFAULT_VERCEL_API_BASE,
            t,
            &settings.vercel_team_id,
            &settings.vercel_project_id,
            &settings.vercel_project_name,
        )
        .map_err(map_err)?
        .verify_token()
        .await
        .ok()
    } else {
        None
    };

    Ok(serde_json::json!({
        "gitVersion": git_ver,
        "githubUser": gh_user,
        "vercelUser": vc_user,
    }))
}

#[tauri::command]
async fn clone_blog_repo(
    state: State<'_, AppState>,
    dest_path: String,
    use_ssh: bool,
) -> Result<RepoOverview, String> {
    let mut settings = load_settings()?;
    if settings.has_placeholder_repo() {
        return Err("请先填写自己的 GitHub 用户名和博客仓库名".into());
    }
    let gh_token = state.creds.get_secret(KEY_GITHUB_TOKEN).map_err(map_err)?;
    tauri::async_runtime::spawn(async move {
        let url = if use_ssh {
            settings.repo_ssh_url()
        } else {
            settings.repo_https_url()
        };
        let https_tok = if use_ssh { None } else { gh_token.as_deref() };
        clone_repo(&url, Path::new(&dest_path), https_tok)
            .await
            .map_err(map_err)?;
        settings.repo_path = dest_path.clone();
        settings.git_auth_mode = if use_ssh {
            GitAuthMode::Ssh
        } else {
            GitAuthMode::HttpsToken
        };
        settings.onboarding_completed = true;
        settings.save().map_err(map_err)?;
        get_repo_overview(Path::new(&dest_path)).map_err(map_err)
    })
    .await
    .map_err(map_err)?
}

#[tauri::command]
fn get_overview() -> Result<RepoOverview, String> {
    let settings = load_settings()?;
    get_repo_overview(Path::new(&settings.repo_path)).map_err(map_err)
}

#[tauri::command]
fn get_articles() -> Result<Vec<ArticleSummary>, String> {
    let settings = load_settings()?;
    list_articles(Path::new(&settings.repo_path)).map_err(map_err)
}

#[tauri::command]
fn open_article(rel_path: String) -> Result<ArticleDetail, String> {
    let settings = load_settings()?;
    read_article(Path::new(&settings.repo_path), &rel_path).map_err(map_err)
}

#[tauri::command]
fn write_article(
    rel_path: String,
    frontmatter: Frontmatter,
    body: String,
) -> Result<ArticleDetail, String> {
    let settings = load_settings()?;
    save_article(
        Path::new(&settings.repo_path),
        &rel_path,
        &frontmatter,
        &body,
    )
    .map_err(map_err)
}

#[tauri::command]
fn allocate_article_path(
    target_dir: String,
    base_name: String,
    ext: String,
) -> Result<String, String> {
    let settings = load_settings()?;
    unique_article_path(
        Path::new(&settings.repo_path),
        &target_dir,
        &base_name,
        &ext,
    )
    .map_err(map_err)
}

#[tauri::command]
fn remove_article(rel_path: String) -> Result<(), String> {
    let settings = load_settings()?;
    delete_article(Path::new(&settings.repo_path), &rel_path).map_err(map_err)
}

#[tauri::command]
fn parse_import_md(filename: String, content: String) -> Result<ImportParseResult, String> {
    parse_imported_markdown(&filename, &content).map_err(map_err)
}

#[tauri::command]
fn upload_image(
    original_filename: String,
    data_base64: String,
) -> Result<serde_json::Value, String> {
    let settings = load_settings()?;
    let (rel_path, web_path) = save_image_base64(
        Path::new(&settings.repo_path),
        &settings.image_dir,
        &original_filename,
        &data_base64,
    )
    .map_err(map_err)?;
    Ok(serde_json::json!({ "relPath": rel_path, "webPath": web_path }))
}

#[tauri::command]
fn get_images() -> Result<Vec<ImageItem>, String> {
    let settings = load_settings()?;
    list_images(Path::new(&settings.repo_path)).map_err(map_err)
}

#[tauri::command]
fn get_image_preview(rel_path: String) -> Result<String, String> {
    let settings = load_settings()?;
    read_image_data_url(Path::new(&settings.repo_path), &rel_path).map_err(map_err)
}

#[tauri::command]
async fn get_article_history(rel_path: String) -> Result<Vec<CommitLogItem>, String> {
    let settings = load_settings()?;
    tauri::async_runtime::spawn(async move {
        get_file_history(Path::new(&settings.repo_path), &rel_path, 15)
            .await
            .map_err(map_err)
    })
    .await
    .map_err(map_err)?
}

#[tauri::command]
async fn sync_status(
    state: State<'_, AppState>,
    do_fetch: bool,
) -> Result<ThreeWaySyncStatus, String> {
    let settings = load_settings()?;
    let endpoints = PublishEndpoints {
        site_base_url: settings.site_url.clone(),
        ..Default::default()
    };
    let creds = state.creds.clone();
    let handle = tokio::runtime::Handle::current();
    tauri::async_runtime::spawn_blocking(move || {
        handle.block_on(async move {
            compute_three_way_sync(&settings, creds.as_ref(), &endpoints, do_fetch)
                .await
                .map_err(map_err)
        })
    })
    .await
    .map_err(map_err)?
}

#[tauri::command]
async fn pull_latest(state: State<'_, AppState>) -> Result<RebaseOutcome, String> {
    let settings = load_settings()?;
    let gh_token = state.creds.get_secret(KEY_GITHUB_TOKEN).map_err(map_err)?;
    tauri::async_runtime::spawn(async move {
        let https_tok = match settings.git_auth_mode {
            GitAuthMode::HttpsToken => gh_token.as_deref(),
            GitAuthMode::Ssh => None,
        };
        rebase_onto_origin_main(Path::new(&settings.repo_path), https_tok)
            .await
            .map_err(map_err)
    })
    .await
    .map_err(map_err)?
}

#[tauri::command]
async fn get_git_status() -> Result<GitStatusSummary, String> {
    let settings = load_settings()?;
    tauri::async_runtime::spawn(async move {
        let _ = fetch_origin(Path::new(&settings.repo_path), None).await;
        get_status(Path::new(&settings.repo_path))
            .await
            .map_err(map_err)
    })
    .await
    .map_err(map_err)?
}

#[tauri::command]
async fn publish_now(
    app: AppHandle,
    state: State<'_, AppState>,
    req: PublishRequest,
) -> Result<PublishResult, String> {
    let settings = load_settings()?;
    let endpoints = PublishEndpoints {
        site_base_url: settings.site_url.clone(),
        ..Default::default()
    };
    let creds = state.creds.clone();
    let handle = tokio::runtime::Handle::current();
    tauri::async_runtime::spawn_blocking(move || {
        handle.block_on(async move {
            run_publish_pipeline(&settings, creds.as_ref(), &endpoints, &req, move |ev| {
                let _ = app.emit("publish:progress", ev);
            })
            .await
            .map_err(map_err)
        })
    })
    .await
    .map_err(map_err)?
}

#[tauri::command]
async fn get_daily_digest_info(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let settings = load_settings()?;
    let local_json = read_daily_digest(Path::new(&settings.repo_path)).unwrap_or_default();
    let gh_token = state.creds.get_secret(KEY_GITHUB_TOKEN).map_err(map_err)?;
    let gh = GitHubClient::new(
        DEFAULT_GITHUB_API_BASE,
        &settings.repo_owner,
        &settings.repo_name,
        gh_token,
    )
    .map_err(map_err)?;
    let runs: Vec<WorkflowRunSummary> = gh
        .list_workflow_runs("daily-digest.yml", 6)
        .await
        .unwrap_or_default();
    Ok(serde_json::json!({
        "localDigest": local_json,
        "runs": runs,
    }))
}

#[tauri::command]
async fn trigger_daily_digest(state: State<'_, AppState>) -> Result<(), String> {
    let settings = load_settings()?;
    let gh_token = state.creds.get_secret(KEY_GITHUB_TOKEN).map_err(map_err)?;
    let gh = GitHubClient::new(
        DEFAULT_GITHUB_API_BASE,
        &settings.repo_owner,
        &settings.repo_name,
        gh_token,
    )
    .map_err(map_err)?;
    gh.dispatch_workflow("daily-digest.yml", "main")
        .await
        .map_err(map_err)
}

#[tauri::command]
async fn get_deploy_runs(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let settings = load_settings()?;
    let gh_token = state.creds.get_secret(KEY_GITHUB_TOKEN).map_err(map_err)?;
    let gh = GitHubClient::new(
        DEFAULT_GITHUB_API_BASE,
        &settings.repo_owner,
        &settings.repo_name,
        gh_token,
    )
    .map_err(map_err)?;
    let pages = gh
        .list_workflow_runs("deploy-pages.yml", 5)
        .await
        .unwrap_or_default();
    let vercel = gh
        .list_workflow_runs("deploy-vercel.yml", 5)
        .await
        .unwrap_or_default();
    Ok(serde_json::json!({ "pages": pages, "vercel": vercel }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState {
        creds: Arc::new(SystemCredentialStore::new()),
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(state)
        .setup(|app| {
            use tauri::Manager;
            if let (Some(window), Ok(settings)) =
                (app.get_webview_window("main"), AppSettings::load())
            {
                let _ = window.set_title(&format!("LumenHUD Studio · {}", settings.site_title));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap_app,
            get_settings,
            save_settings,
            import_site_metadata,
            get_config_path,
            get_credential_status,
            save_credentials,
            clear_credential,
            verify_credentials,
            clone_blog_repo,
            get_overview,
            get_articles,
            open_article,
            write_article,
            allocate_article_path,
            remove_article,
            parse_import_md,
            upload_image,
            get_images,
            get_image_preview,
            get_article_history,
            sync_status,
            pull_latest,
            get_git_status,
            publish_now,
            get_daily_digest_info,
            trigger_daily_digest,
            get_deploy_runs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LumenHUD Studio");
}
