use crate::error::{Result, StudioError};
use crate::frontmatter::{
    count_words, parse_document, serialize_document, validate_frontmatter, Frontmatter,
};
use base64::Engine;
use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};
use std::path::{Component, Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum CollectionKind {
    Notes,
    Logs,
}

impl CollectionKind {
    pub fn base_rel(&self) -> &'static str {
        match self {
            Self::Notes => "src/content/notes",
            Self::Logs => "src/content/logs",
        }
    }

    pub fn from_rel_path(rel: &str) -> Self {
        let norm = rel.replace('\\', "/");
        if norm.starts_with("src/content/logs/") || norm == "src/content/logs" {
            Self::Logs
        } else {
            Self::Notes
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArticleSummary {
    pub rel_path: String,
    pub collection: CollectionKind,
    pub title: String,
    pub description: String,
    pub category: String,
    pub tags: Vec<String>,
    pub pub_date: Option<String>,
    pub updated_date: Option<String>,
    pub draft: bool,
    pub pinned: bool,
    pub mood: Option<String>,
    pub hours: Option<f64>,
    pub source: String,
    pub modified_at: String,
    pub modified_ts: i64,
    pub word_count: usize,
    pub excerpt: String,
    pub slug: String,
    pub site_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArticleDetail {
    pub rel_path: String,
    pub collection: CollectionKind,
    pub frontmatter: Frontmatter,
    pub body: String,
    pub raw: String,
    pub modified_at: String,
    pub slug: String,
    pub site_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoOverview {
    pub valid: bool,
    pub repo_path: String,
    pub notes_count: usize,
    pub logs_count: usize,
    pub drafts_count: usize,
    pub categories: Vec<String>,
    pub tags: Vec<String>,
    pub note_dirs: Vec<String>,
    pub log_dirs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageItem {
    pub rel_path: String,
    pub web_path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified_at: String,
    pub referenced_by: Vec<String>,
}

/// 防止目录穿越，将仓库内相对路径解析为安全绝对路径
pub fn resolve_repo_rel(repo_root: &Path, rel_path: &str) -> Result<PathBuf> {
    let cleaned = rel_path.replace('\\', "/");
    let p = Path::new(&cleaned);
    if p.is_absolute() {
        return Err(StudioError::InvalidPath(format!(
            "不允许绝对路径: {}",
            rel_path
        )));
    }
    for comp in p.components() {
        if matches!(
            comp,
            Component::ParentDir | Component::RootDir | Component::Prefix(_)
        ) {
            return Err(StudioError::InvalidPath(format!(
                "路径包含非法父级跳转: {}",
                rel_path
            )));
        }
    }
    Ok(repo_root.join(p))
}

pub fn compute_slug_and_site_path(rel_path: &str) -> (String, String) {
    let norm = rel_path.replace('\\', "/");
    let (prefix, stripped) = if let Some(rest) = norm.strip_prefix("src/content/notes/") {
        ("notes", rest)
    } else if let Some(rest) = norm.strip_prefix("src/content/logs/") {
        ("logs", rest)
    } else {
        ("notes", norm.as_str())
    };
    let slug = stripped
        .strip_suffix(".mdx")
        .or_else(|| stripped.strip_suffix(".md"))
        .unwrap_or(stripped)
        .to_string();
    let encoded = slug
        .split('/')
        .map(|seg| urlencoding::encode(seg).into_owned())
        .collect::<Vec<_>>()
        .join("/");
    let site_path = format!("/{}/{}/", prefix, encoded);
    (slug, site_path)
}

pub fn is_valid_blog_repo(repo_root: &Path) -> bool {
    repo_root.join("src/content/notes").is_dir() && repo_root.join("package.json").is_file()
}

pub fn list_subdirs(repo_root: &Path, kind: CollectionKind) -> Vec<String> {
    let base_rel = kind.base_rel();
    let base = repo_root.join(base_rel);
    let mut dirs_set = BTreeSet::new();
    dirs_set.insert(format!("{}/", base_rel));
    if base.is_dir() {
        for entry in WalkDir::new(&base).into_iter().filter_map(|e| e.ok()) {
            if entry.file_type().is_dir() {
                if let Ok(rel) = entry.path().strip_prefix(repo_root) {
                    let mut s = rel.to_string_lossy().replace('\\', "/");
                    if !s.ends_with('/') {
                        s.push('/');
                    }
                    dirs_set.insert(s);
                }
            }
        }
    }
    dirs_set.into_iter().collect()
}

pub fn list_articles(repo_root: &Path) -> Result<Vec<ArticleSummary>> {
    let mut items = Vec::new();
    for kind in [CollectionKind::Notes, CollectionKind::Logs] {
        let base = repo_root.join(kind.base_rel());
        if !base.is_dir() {
            continue;
        }
        for entry in WalkDir::new(&base).into_iter().filter_map(|e| e.ok()) {
            if !entry.file_type().is_file() {
                continue;
            }
            let ext = entry
                .path()
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if ext != "md" && ext != "mdx" {
                continue;
            }
            let rel = match entry.path().strip_prefix(repo_root) {
                Ok(r) => r.to_string_lossy().replace('\\', "/"),
                Err(_) => continue,
            };
            let raw = match std::fs::read_to_string(entry.path()) {
                Ok(s) => s,
                Err(_) => continue,
            };
            let filename = entry.file_name().to_string_lossy().to_string();
            let parsed = match parse_document(&raw, Some(&filename)) {
                Ok(p) => p,
                Err(_) => continue,
            };
            let meta = entry.metadata().ok();
            let mtime = meta
                .and_then(|m| m.modified().ok())
                .map(DateTime::<Local>::from)
                .unwrap_or_else(Local::now);
            let excerpt: String = parsed
                .body
                .lines()
                .map(|l| l.trim())
                .filter(|l| !l.is_empty() && !l.starts_with('#') && !l.starts_with("!["))
                .take(2)
                .collect::<Vec<_>>()
                .join(" ")
                .chars()
                .take(160)
                .collect();
            let (slug, site_path) = compute_slug_and_site_path(&rel);
            items.push(ArticleSummary {
                rel_path: rel,
                collection: kind.clone(),
                title: parsed.frontmatter.title,
                description: parsed.frontmatter.description,
                category: parsed.frontmatter.category,
                tags: parsed.frontmatter.tags,
                pub_date: parsed.frontmatter.pub_date,
                updated_date: parsed.frontmatter.updated_date,
                draft: parsed.frontmatter.draft,
                pinned: parsed.frontmatter.pinned,
                mood: parsed.frontmatter.mood,
                hours: parsed.frontmatter.hours,
                source: parsed.frontmatter.source,
                modified_at: mtime.format("%Y-%m-%d %H:%M").to_string(),
                modified_ts: mtime.timestamp(),
                word_count: count_words(&parsed.body),
                excerpt,
                slug,
                site_path,
            });
        }
    }
    items.sort_by(|a, b| b.modified_ts.cmp(&a.modified_ts));
    Ok(items)
}

pub fn get_repo_overview(repo_root: &Path) -> Result<RepoOverview> {
    let valid = is_valid_blog_repo(repo_root);
    if !valid {
        return Ok(RepoOverview {
            valid: false,
            repo_path: repo_root.to_string_lossy().to_string(),
            notes_count: 0,
            logs_count: 0,
            drafts_count: 0,
            categories: Vec::new(),
            tags: Vec::new(),
            note_dirs: Vec::new(),
            log_dirs: Vec::new(),
        });
    }
    let articles = list_articles(repo_root)?;
    let mut notes_count = 0;
    let mut logs_count = 0;
    let mut drafts_count = 0;
    let mut cats = BTreeSet::new();
    let mut tags = BTreeSet::new();
    for a in &articles {
        match a.collection {
            CollectionKind::Notes => notes_count += 1,
            CollectionKind::Logs => logs_count += 1,
        }
        if a.draft {
            drafts_count += 1;
        }
        if !a.category.trim().is_empty() {
            cats.insert(a.category.clone());
        }
        for t in &a.tags {
            if !t.trim().is_empty() {
                tags.insert(t.clone());
            }
        }
    }
    Ok(RepoOverview {
        valid: true,
        repo_path: repo_root.to_string_lossy().to_string(),
        notes_count,
        logs_count,
        drafts_count,
        categories: cats.into_iter().collect(),
        tags: tags.into_iter().collect(),
        note_dirs: list_subdirs(repo_root, CollectionKind::Notes),
        log_dirs: list_subdirs(repo_root, CollectionKind::Logs),
    })
}

pub fn read_article(repo_root: &Path, rel_path: &str) -> Result<ArticleDetail> {
    let abs = resolve_repo_rel(repo_root, rel_path)?;
    let raw = std::fs::read_to_string(&abs)?;
    let fname = abs.file_name().and_then(|s| s.to_str());
    let parsed = parse_document(&raw, fname)?;
    let mtime = std::fs::metadata(&abs)
        .ok()
        .and_then(|m| m.modified().ok())
        .map(DateTime::<Local>::from)
        .unwrap_or_else(Local::now);
    let (slug, site_path) = compute_slug_and_site_path(rel_path);
    Ok(ArticleDetail {
        rel_path: rel_path.replace('\\', "/"),
        collection: CollectionKind::from_rel_path(rel_path),
        frontmatter: parsed.frontmatter,
        body: parsed.body,
        raw,
        modified_at: mtime.format("%Y-%m-%d %H:%M").to_string(),
        slug,
        site_path,
    })
}

pub fn save_article(
    repo_root: &Path,
    rel_path: &str,
    fm: &Frontmatter,
    body: &str,
) -> Result<ArticleDetail> {
    let norm = rel_path.replace('\\', "/");
    let in_collection =
        norm.starts_with("src/content/notes/") || norm.starts_with("src/content/logs/");
    if !in_collection || !(norm.ends_with(".md") || norm.ends_with(".mdx")) {
        return Err(crate::error::StudioError::InvalidPath(
            "文章只能保存为 src/content/notes/ 或 src/content/logs/ 下的 .md / .mdx 文件".into(),
        ));
    }
    let kind = CollectionKind::from_rel_path(rel_path);
    validate_frontmatter(fm, kind == CollectionKind::Logs)?;
    let abs = resolve_repo_rel(repo_root, rel_path)?;
    if let Some(parent) = abs.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let content = serialize_document(fm, body)?;
    std::fs::write(&abs, &content)?;
    read_article(repo_root, rel_path)
}

/// 生成不重名的目标文件路径（重名自动加 -2, -3...）
pub fn unique_article_path(
    repo_root: &Path,
    target_dir: &str,
    base_name: &str,
    ext: &str,
) -> Result<String> {
    let dir_clean = target_dir.trim_matches('/').replace('\\', "/");
    let sanitized: String = base_name
        .trim()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            c if c.is_whitespace() => '-',
            _ => c,
        })
        .collect();
    let stem = if sanitized.is_empty() {
        format!("note-{}", Local::now().format("%Y-%m-%d"))
    } else {
        sanitized
    };
    let ext_clean = ext.trim_start_matches('.');
    for i in 1..1000 {
        let candidate = if i == 1 {
            format!("{}/{}.{}", dir_clean, stem, ext_clean)
        } else {
            format!("{}/{}-{}.{}", dir_clean, stem, i, ext_clean)
        };
        let abs = resolve_repo_rel(repo_root, &candidate)?;
        if !abs.exists() {
            return Ok(candidate);
        }
    }
    Err(StudioError::InvalidPath("无法生成唯一文件名".into()))
}

pub fn delete_article(repo_root: &Path, rel_path: &str) -> Result<()> {
    let abs = resolve_repo_rel(repo_root, rel_path)?;
    if abs.is_file() {
        std::fs::remove_file(&abs)?;
    }
    Ok(())
}

/// 保存上传/粘贴/拖拽的图片到仓库图片目录（如 public/images/uploads），返回站内绝对路径 /images/...
pub fn save_image_base64(
    repo_root: &Path,
    image_dir: &str,
    original_filename: &str,
    data_base64: &str,
) -> Result<(String, String)> {
    let b64_clean = match data_base64.split_once(",") {
        Some((_, rhs)) => rhs,
        None => data_base64,
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64_clean.trim())
        .map_err(|e| StudioError::Validation(format!("图片 Base64 解码失败: {}", e)))?;
    const MAX_UPLOAD_IMAGE_BYTES: usize = 20 * 1024 * 1024;
    if bytes.len() > MAX_UPLOAD_IMAGE_BYTES {
        return Err(StudioError::Validation(format!(
            "图片体积过大（{:.1} MB），单张图片上限为 20 MB，请先压缩后再上传",
            bytes.len() as f64 / (1024.0 * 1024.0)
        )));
    }

    let dir_clean = image_dir.trim_matches('/').replace('\\', "/");
    let orig_path = Path::new(original_filename);
    let ext = orig_path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let raw_stem = orig_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image");
    let safe_stem: String = raw_stem
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' || ('\u{4e00}'..='\u{9fff}').contains(&c)
            {
                c
            } else {
                '-'
            }
        })
        .collect();
    let ts = Local::now().format("%Y%m%d-%H%M%S");
    let rel_path = format!(
        "{}/{}-{}.{}",
        dir_clean,
        safe_stem.trim_matches('-'),
        ts,
        ext
    );
    let abs = resolve_repo_rel(repo_root, &rel_path)?;
    if let Some(parent) = abs.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&abs, &bytes)?;

    let web_path = if let Some(rest) = rel_path.strip_prefix("public/") {
        format!("/{}", rest)
    } else {
        format!("/{}", rel_path)
    };
    Ok((rel_path, web_path))
}

pub fn list_images(repo_root: &Path) -> Result<Vec<ImageItem>> {
    let img_root = repo_root.join("public/images");
    if !img_root.is_dir() {
        return Ok(Vec::new());
    }
    // 收集所有文章正文用于反向引用统计
    let mut article_contents: HashMap<String, String> = HashMap::new();
    for kind in [CollectionKind::Notes, CollectionKind::Logs] {
        let base = repo_root.join(kind.base_rel());
        if !base.is_dir() {
            continue;
        }
        for entry in WalkDir::new(&base).into_iter().filter_map(|e| e.ok()) {
            if entry.file_type().is_file() {
                if let (Ok(rel), Ok(text)) = (
                    entry.path().strip_prefix(repo_root),
                    std::fs::read_to_string(entry.path()),
                ) {
                    article_contents.insert(rel.to_string_lossy().replace('\\', "/"), text);
                }
            }
        }
    }

    let mut out = Vec::new();
    for entry in WalkDir::new(&img_root).into_iter().filter_map(|e| e.ok()) {
        if !entry.file_type().is_file() {
            continue;
        }
        let ext = entry
            .path()
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if !matches!(
            ext.as_str(),
            "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg"
        ) {
            continue;
        }
        let rel = match entry.path().strip_prefix(repo_root) {
            Ok(r) => r.to_string_lossy().replace('\\', "/"),
            Err(_) => continue,
        };
        let web_path = format!("/{}", rel.strip_prefix("public/").unwrap_or(&rel));
        let name = entry.file_name().to_string_lossy().to_string();
        let meta = entry.metadata().ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let mtime = meta
            .and_then(|m| m.modified().ok())
            .map(DateTime::<Local>::from)
            .unwrap_or_else(Local::now);
        let referenced_by: Vec<String> = article_contents
            .iter()
            .filter(|(_, txt)| txt.contains(&web_path) || txt.contains(&name))
            .map(|(p, _)| p.clone())
            .collect();
        out.push(ImageItem {
            rel_path: rel,
            web_path,
            name,
            size_bytes,
            modified_at: mtime.format("%Y-%m-%d %H:%M").to_string(),
            referenced_by,
        });
    }
    out.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    Ok(out)
}

pub fn read_image_data_url(repo_root: &Path, rel_path: &str) -> Result<String> {
    let abs = resolve_repo_rel(repo_root, rel_path)?;
    const MAX_PREVIEW_IMAGE_BYTES: u64 = 15 * 1024 * 1024;
    let meta = std::fs::metadata(&abs)?;
    if meta.len() > MAX_PREVIEW_IMAGE_BYTES {
        return Err(StudioError::Validation(format!(
            "图片体积超过预览上限（{:.1} MB > 15 MB）",
            meta.len() as f64 / (1024.0 * 1024.0)
        )));
    }
    let bytes = std::fs::read(&abs)?;
    let ext = abs
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        _ => "image/png",
    };
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{};base64,{}", mime, b64))
}

pub fn read_daily_digest(repo_root: &Path) -> Result<serde_json::Value> {
    let path = repo_root.join("src/data/daily-digest.json");
    if !path.is_file() {
        return Ok(serde_json::json!({ "exists": false, "items": [] }));
    }
    let raw = std::fs::read_to_string(&path)?;
    let val: serde_json::Value = serde_json::from_str(&raw)?;
    Ok(val)
}
