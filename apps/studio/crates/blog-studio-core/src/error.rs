use thiserror::Error;

#[derive(Debug, Error)]
pub enum StudioError {
    #[error("IO 错误: {0}")]
    Io(#[from] std::io::Error),

    #[error("JSON 序列化错误: {0}")]
    Json(#[from] serde_json::Error),

    #[error("YAML Frontmatter 解析错误: {0}")]
    Yaml(#[from] serde_yaml::Error),

    #[error("网络请求错误: {0}")]
    Http(#[from] reqwest::Error),

    #[error("Frontmatter 校验失败: {0}")]
    Validation(String),

    #[error("Git 操作失败: {0}")]
    Git(String),

    #[error("变基冲突: {0}")]
    RebaseConflict(String),

    #[error("凭据错误: {0}")]
    Credential(String),

    #[error("GitHub API 错误: {0}")]
    GitHub(String),

    #[error("Vercel API 错误: {0}")]
    Vercel(String),

    #[error("配置错误: {0}")]
    Config(String),

    #[error("路径非法: {0}")]
    InvalidPath(String),
}

pub type Result<T> = std::result::Result<T, StudioError>;

/// 脱敏任意错误输出或日志中的令牌/认证头，防止 GitHub / Vercel 密钥泄露到界面或日志。
pub fn redact_secrets(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for line in input.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.contains("authorization:") || lower.contains("http.extraheader") {
            out.push_str("[REDACTED_AUTH_HEADER]");
            out.push('\n');
            continue;
        }
        out.push_str(&scrub_token_patterns(line));
        out.push('\n');
    }
    if !input.ends_with('\n') && out.ends_with('\n') {
        out.pop();
    }
    out
}

fn scrub_token_patterns(line: &str) -> String {
    let mut s = line.to_string();
    for prefix in [
        "github_pat_",
        "ghp_",
        "gho_",
        "ghu_",
        "ghs_",
        "ghr_",
        "vcp_",
        "x-access-token:",
        "Bearer ",
        "bearer ",
        "basic ",
        "Basic ",
    ] {
        let mut start = 0;
        while let Some(pos) = s[start..].find(prefix) {
            let abs = start + pos;
            let val_start = abs + prefix.len();
            let mut end = val_start;
            let bytes = s.as_bytes();
            while end < bytes.len()
                && !bytes[end].is_ascii_whitespace()
                && !matches!(
                    bytes[end],
                    b'"' | b'\'' | b')' | b']' | b',' | b';' | b'@' | b'/'
                )
            {
                end += 1;
            }
            if end > val_start {
                let replacement = if prefix.ends_with(' ') || prefix.ends_with(':') {
                    format!("{}[REDACTED]", prefix)
                } else {
                    "[REDACTED_TOKEN]".to_string()
                };
                s.replace_range(abs..end, &replacement);
                start = abs + replacement.len();
            } else {
                start = val_start;
            }
        }
    }
    s
}
