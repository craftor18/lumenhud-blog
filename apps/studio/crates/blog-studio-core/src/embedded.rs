//! 高级选项：编译期内置令牌。默认构建不嵌入任何令牌。
//!
//! 构建时由 build.rs 读取 LUMENHUD_EMBED_GITHUB_TOKEN 与 LUMENHUD_EMBED_VERCEL_TOKEN。
//! 混淆是可逆的，任何拿到安装包的人都能提取令牌，因此带令牌的安装包不能分发。
//! 运行时仅在 Windows 凭据管理器尚无对应凭据时还原并写入。

include!(concat!(env!("OUT_DIR"), "/embedded_tokens.rs"));

pub const OBFUSCATION_KEY: [u8; 32] = [
    0x4B, 0x91, 0x2E, 0xD7, 0x63, 0xA8, 0x15, 0xF0, 0x3C, 0x84, 0xE9, 0x52, 0x7B, 0xC6, 0x0D, 0x9A,
    0x61, 0xB3, 0x48, 0xDF, 0x27, 0x8E, 0xA4, 0x19, 0x55, 0xCE, 0x70, 0x3A, 0xF2, 0x69, 0x8B, 0xE1,
];

pub fn obfuscate_token(plain: &str, key: &[u8]) -> Vec<u8> {
    let trimmed = plain.trim();
    if trimmed.is_empty() || key.is_empty() {
        return Vec::new();
    }
    trimmed
        .as_bytes()
        .iter()
        .enumerate()
        .map(|(i, &b)| {
            let salt = ((i as u8).wrapping_mul(37)).wrapping_add(0x5A);
            b ^ key[i % key.len()] ^ salt
        })
        .collect()
}

pub fn deobfuscate_token(encoded: &[u8], key: &[u8]) -> Option<String> {
    if encoded.is_empty() || key.is_empty() {
        return None;
    }
    let decoded: Vec<u8> = encoded
        .iter()
        .enumerate()
        .map(|(i, &b)| {
            let salt = ((i as u8).wrapping_mul(37)).wrapping_add(0x5A);
            b ^ key[i % key.len()] ^ salt
        })
        .collect();
    let s = String::from_utf8(decoded).ok()?;
    let trimmed = s.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

pub fn embedded_github_token() -> Option<String> {
    deobfuscate_token(EMBEDDED_GITHUB_TOKEN_ENC, &OBFUSCATION_KEY)
}

pub fn embedded_vercel_token() -> Option<String> {
    deobfuscate_token(EMBEDDED_VERCEL_TOKEN_ENC, &OBFUSCATION_KEY)
}

pub fn has_embedded_tokens() -> (bool, bool) {
    (
        !EMBEDDED_GITHUB_TOKEN_ENC.is_empty(),
        !EMBEDDED_VERCEL_TOKEN_ENC.is_empty(),
    )
}
