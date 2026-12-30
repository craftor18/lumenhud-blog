use crate::error::{Result, StudioError};
use chrono::{Local, NaiveDate};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_yaml::Value;

/// LumenHUD src/content.config.ts：notes 与 logs 共用的 Frontmatter 模型
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Frontmatter {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pub_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_date: Option<String>,
    #[serde(default = "default_category")]
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub draft: bool,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub sample: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mood: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hours: Option<f64>,
    #[serde(default = "default_source")]
    pub source: String,
}

fn default_category() -> String {
    "未分类".to_string()
}

fn default_source() -> String {
    "local".to_string()
}

impl Default for Frontmatter {
    fn default() -> Self {
        Self {
            title: String::new(),
            description: String::new(),
            pub_date: Some(Local::now().format("%Y-%m-%d").to_string()),
            updated_date: None,
            category: default_category(),
            tags: Vec::new(),
            draft: true,
            pinned: false,
            sample: false,
            mood: None,
            hours: None,
            source: default_source(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedDocument {
    pub frontmatter: Frontmatter,
    pub body: String,
    pub has_frontmatter: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportParseResult {
    pub frontmatter: Frontmatter,
    pub body: String,
    pub title_source: String,
    pub date_source: String,
    pub category_source: String,
    pub has_frontmatter: bool,
    pub word_count: usize,
}

/// 拆分 YAML frontmatter 与正文。兼容 \r\n 和 UTF-8 BOM。
pub fn split_frontmatter(raw: &str) -> (Option<String>, String) {
    let cleaned = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let normalized = cleaned.replace("\r\n", "\n");
    if let Some(rest) = normalized.strip_prefix("---\n") {
        if let Some(end_idx) = rest.find("\n---") {
            let yaml_part = rest[..end_idx].to_string();
            let after = &rest[end_idx + 4..];
            let body = after
                .strip_prefix('\n')
                .unwrap_or(after)
                .trim_start_matches('\n')
                .to_string();
            return (Some(yaml_part), body);
        }
    }
    (None, normalized)
}

fn value_to_opt_string(v: Option<&Value>) -> Option<String> {
    match v? {
        Value::Null => None,
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        }
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

fn parse_tags_value(v: Option<&Value>) -> Vec<String> {
    match v {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::String(s)) => s
            .split(|c| c == ',' || c == '，')
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect(),
        Some(Value::Sequence(seq)) => seq
            .iter()
            .filter_map(|item| value_to_opt_string(Some(item)))
            .collect(),
        Some(other) => value_to_opt_string(Some(other)).into_iter().collect(),
    }
}

fn parse_category_value(v: Option<&Value>) -> Option<String> {
    match v? {
        Value::Null => None,
        Value::Sequence(seq) => {
            for item in seq {
                if let Value::Sequence(inner) = item {
                    if let Some(first) = inner.first() {
                        if let Some(s) = value_to_opt_string(Some(first)) {
                            return Some(s);
                        }
                    }
                } else if let Some(s) = value_to_opt_string(Some(item)) {
                    return Some(s);
                }
            }
            None
        }
        other => value_to_opt_string(Some(other)),
    }
}

/// 保留框架支持的日期或完整 ISO 8601 时间，避免保存时丢失时分和时区。
fn normalize_date_str(raw: &str) -> String {
    raw.trim().trim_matches('"').trim_matches('\'').to_string()
}

pub fn is_valid_date(value: &str) -> bool {
    let v = value.trim();
    if NaiveDate::parse_from_str(v, "%Y-%m-%d").is_ok() && v.len() == 10 {
        return true;
    }
    if chrono::DateTime::parse_from_rfc3339(v).is_ok() {
        return true;
    }
    for format in [
        "%Y-%m-%dT%H:%M:%S%.f",
        "%Y-%m-%dT%H:%M",
        "%Y-%m-%d %H:%M:%S%.f",
        "%Y-%m-%d %H:%M",
    ] {
        if chrono::NaiveDateTime::parse_from_str(v, format).is_ok() {
            return true;
        }
    }
    false
}

fn extract_first_h1(body: &str) -> Option<String> {
    for line in body.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("# ") {
            let h = rest.trim();
            if !h.is_empty() {
                return Some(h.to_string());
            }
        }
    }
    None
}

fn extract_date_from_filename(filename: &str) -> Option<String> {
    let re = Regex::new(r"(20\d{2})[-_.](\d{2})[-_.](\d{2})").ok()?;
    let caps = re.captures(filename)?;
    let candidate = format!("{}-{}-{}", &caps[1], &caps[2], &caps[3]);
    if NaiveDate::parse_from_str(&candidate, "%Y-%m-%d").is_ok() {
        Some(candidate)
    } else {
        None
    }
}

fn parse_yaml_mapping(yaml: &str) -> Result<serde_yaml::Mapping> {
    match serde_yaml::from_str::<Value>(yaml)? {
        Value::Null => Ok(serde_yaml::Mapping::new()),
        Value::Mapping(map) => Ok(map),
        _ => Err(StudioError::Validation(
            "Frontmatter 必须是键值形式的 YAML 对象".into(),
        )),
    }
}

/// 解析仓库中的 Markdown / MDX 文档（兼容 Hexo/Hugo 的 date 与 categories 别名）
pub fn parse_document(raw: &str, fallback_filename: Option<&str>) -> Result<ParsedDocument> {
    let (yaml_opt, body) = split_frontmatter(raw);
    let has_frontmatter = yaml_opt.is_some();

    let mut fm = Frontmatter {
        draft: false,
        pub_date: None,
        ..Default::default()
    };

    if let Some(yaml_str) = yaml_opt {
        let map: serde_yaml::Mapping = parse_yaml_mapping(&yaml_str)?;
        let get = |k: &str| map.get(Value::String(k.to_string()));

        if let Some(t) = value_to_opt_string(get("title")) {
            fm.title = t;
        }
        if let Some(d) = value_to_opt_string(get("description")) {
            fm.description = d;
        }
        if let Some(pd) =
            value_to_opt_string(get("pubDate")).or_else(|| value_to_opt_string(get("date")))
        {
            fm.pub_date = Some(normalize_date_str(&pd));
        }
        if let Some(ud) = value_to_opt_string(get("updatedDate")) {
            fm.updated_date = Some(normalize_date_str(&ud));
        }
        let primary_category = parse_category_value(get("category")).filter(|c| c != "未分类");
        if let Some(cat) = primary_category.or_else(|| parse_category_value(get("categories"))) {
            fm.category = cat;
        }
        fm.tags = parse_tags_value(get("tags"));
        if let Some(Value::Bool(b)) = get("draft") {
            fm.draft = *b;
        }
        if let Some(Value::Bool(b)) = get("pinned") {
            fm.pinned = *b;
        }
        if let Some(Value::Bool(b)) = get("sample") {
            fm.sample = *b;
        }
        fm.mood = match get("mood") {
            None | Some(Value::Null) => None,
            Some(Value::String(v)) => {
                if v.is_empty() {
                    None
                } else {
                    Some(v.clone())
                }
            }
            Some(_) => return Err(StudioError::Validation("mood 必须是字符串".into())),
        };
        fm.hours = match get("hours") {
            None | Some(Value::Null) => None,
            Some(Value::Number(n)) => Some(
                n.as_f64()
                    .ok_or_else(|| StudioError::Validation("hours 必须是有限数值".into()))?,
            ),
            Some(Value::String(v)) if v.is_empty() => None,
            Some(_) => return Err(StudioError::Validation("hours 必须是数值".into())),
        };
        match get("source") {
            None => {}
            Some(Value::String(v)) => fm.source = v.clone(),
            Some(_) => return Err(StudioError::Validation("source 必须是字符串".into())),
        }
        match get("description") {
            None | Some(Value::Null) => {}
            Some(Value::String(_)) => {}
            Some(_) => {
                return Err(StudioError::Validation(
                    "description 必须是字符串，请用引号包裹".into(),
                ))
            }
        }
        for key in ["draft", "pinned", "sample"] {
            if !matches!(get(key), None | Some(Value::Null) | Some(Value::Bool(_))) {
                return Err(StudioError::Validation(format!(
                    "{} 必须是 true 或 false",
                    key
                )));
            }
        }
        for key in ["pubDate", "date", "updatedDate"] {
            match get(key) {
                None | Some(Value::Null) => {}
                Some(v) => {
                    if let Some(d) = value_to_opt_string(Some(v)) {
                        if !is_valid_date(&d) {
                            return Err(StudioError::Validation(format!(
                                "{} 日期格式无效: {}",
                                key, d
                            )));
                        }
                    } else if v.as_str() != Some("") {
                        return Err(StudioError::Validation(format!("{} 日期格式无效", key)));
                    }
                }
            }
        }
    }

    if fm.title.is_empty() {
        if let Some(h1) = extract_first_h1(&body) {
            fm.title = h1;
        } else if let Some(fname) = fallback_filename {
            let stem = std::path::Path::new(fname)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(fname);
            fm.title = stem.to_string();
        }
    }

    Ok(ParsedDocument {
        frontmatter: fm,
        body,
        has_frontmatter,
    })
}

/// 拖入 .md / .mdx 导入解析：自动补齐标题/日期/分类，并记录每个字段的来源
pub fn parse_imported_markdown(filename: &str, raw: &str) -> Result<ImportParseResult> {
    let (yaml_opt, body) = split_frontmatter(raw);
    let has_frontmatter = yaml_opt.is_some();

    let mut parsed = parse_document(raw, Some(filename))?;

    let mut title_source = "来自文件名".to_string();
    let mut date_source = "默认今天".to_string();
    let mut category_source = "默认未分类".to_string();

    if let Some(yaml_str) = yaml_opt {
        let map: serde_yaml::Mapping = parse_yaml_mapping(&yaml_str)?;
        let get = |k: &str| map.get(Value::String(k.to_string()));
        if value_to_opt_string(get("title")).is_some() {
            title_source = "来自 frontmatter".to_string();
        } else if extract_first_h1(&body).is_some() {
            title_source = "来自正文首个 # 标题".to_string();
        }
        if value_to_opt_string(get("pubDate")).is_some() {
            date_source = "来自 frontmatter (pubDate)".to_string();
        } else if value_to_opt_string(get("date")).is_some() {
            date_source = "来自 frontmatter (date 别名)".to_string();
        }
        if parse_category_value(get("category")).is_some() {
            category_source = "来自 frontmatter".to_string();
        } else if parse_category_value(get("categories")).is_some() {
            category_source = "来自 frontmatter (categories 别名)".to_string();
        }
    } else if extract_first_h1(&body).is_some() {
        title_source = "来自正文首个 # 标题".to_string();
    }

    if parsed.frontmatter.pub_date.is_none() {
        if let Some(d) = extract_date_from_filename(filename) {
            parsed.frontmatter.pub_date = Some(d);
            date_source = "来自文件名日期".to_string();
        } else {
            parsed.frontmatter.pub_date = Some(Local::now().format("%Y-%m-%d").to_string());
            date_source = "默认今天".to_string();
        }
    }

    // 导入默认设为草稿，防止误发
    parsed.frontmatter.draft = true;

    let word_count = count_words(&body);

    Ok(ImportParseResult {
        frontmatter: parsed.frontmatter,
        body,
        title_source,
        date_source,
        category_source,
        has_frontmatter,
        word_count,
    })
}

pub fn count_words(body: &str) -> usize {
    let cjk = body
        .chars()
        .filter(|&c| ('\u{4e00}'..='\u{9fff}').contains(&c))
        .count();
    let ascii_words = body
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .count();
    cjk + ascii_words
}

/// 校验 Frontmatter 是否满足 Astro content.config.ts 构建要求
pub fn validate_frontmatter(fm: &Frontmatter, is_log: bool) -> Result<()> {
    if fm.title.trim().is_empty() {
        return Err(StudioError::Validation("标题不能为空".into()));
    }
    if let Some(ref d) = fm.pub_date {
        if !d.trim().is_empty() && !is_valid_date(d) {
            return Err(StudioError::Validation(format!(
                "发布日期 pubDate 格式无效（应为 YYYY-MM-DD 或 ISO 8601 时间）: {}",
                d
            )));
        }
    }
    if let Some(ref d) = fm.updated_date {
        if !d.trim().is_empty() && !is_valid_date(d) {
            return Err(StudioError::Validation(format!(
                "更新日期 updatedDate 格式无效（应为 YYYY-MM-DD 或 ISO 8601 时间）: {}",
                d
            )));
        }
    }
    let _ = is_log; // notes 与 logs 使用相同的 schema
    if let Some(h) = fm.hours {
        if !h.is_finite() {
            return Err(StudioError::Validation(format!(
                "工时 hours 必须是有限数值: {}",
                h
            )));
        }
    }
    Ok(())
}

/// 将 Frontmatter 与正文序列化为干净、与 Astro schema 兼容的 Markdown 文件
/// 注意：空 mood / None hours 不写出，避免与站点构建冲突
pub fn serialize_document(fm: &Frontmatter, body: &str) -> Result<String> {
    let mut map = serde_yaml::Mapping::new();
    let ins = |m: &mut serde_yaml::Mapping, k: &str, v: Value| {
        m.insert(Value::String(k.to_string()), v);
    };

    ins(
        &mut map,
        "title",
        Value::String(fm.title.trim().to_string()),
    );
    ins(
        &mut map,
        "description",
        Value::String(fm.description.trim().to_string()),
    );

    if let Some(ref d) = fm.pub_date {
        if !d.trim().is_empty() {
            ins(&mut map, "pubDate", Value::String(d.trim().to_string()));
        }
    }
    if let Some(ref d) = fm.updated_date {
        if !d.trim().is_empty() {
            ins(&mut map, "updatedDate", Value::String(d.trim().to_string()));
        }
    }

    let cat = if fm.category.trim().is_empty() {
        "未分类"
    } else {
        fm.category.trim()
    };
    ins(&mut map, "category", Value::String(cat.to_string()));

    let tags_seq: Vec<Value> = fm
        .tags
        .iter()
        .map(|t| t.trim())
        .filter(|t| !t.is_empty())
        .map(|t| Value::String(t.to_string()))
        .collect();
    ins(&mut map, "tags", Value::Sequence(tags_seq));

    ins(&mut map, "draft", Value::Bool(fm.draft));
    if fm.pinned {
        ins(&mut map, "pinned", Value::Bool(true));
    }
    if fm.sample {
        ins(&mut map, "sample", Value::Bool(true));
    }
    if let Some(ref mood) = fm.mood {
        if !mood.trim().is_empty() {
            ins(&mut map, "mood", Value::String(mood.trim().to_string()));
        }
    }
    if let Some(hours) = fm.hours {
        if hours.is_finite() {
            ins(&mut map, "hours", serde_yaml::to_value(hours)?);
        }
    }
    let src = fm.source.as_str();
    ins(&mut map, "source", Value::String(src.to_string()));

    let yaml = serde_yaml::to_string(&Value::Mapping(map))?;
    let yaml_clean = yaml.strip_prefix("---\n").unwrap_or(&yaml);
    let body_clean = body.replace("\r\n", "\n");
    let body_trimmed = body_clean.trim_start_matches('\n');
    let mut out = format!("---\n{}---\n\n{}", yaml_clean, body_trimmed);
    if !out.ends_with('\n') {
        out.push('\n');
    }
    Ok(out)
}
