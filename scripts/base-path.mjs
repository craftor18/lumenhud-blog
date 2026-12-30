// 站点子路径（base）规范化：供 astro.config.mjs 使用。
// BASE_PATH 未设置 → 使用 src/data/site.json 的 basePath（默认 '/'，Vercel / 自定义域名根目录部署）
// BASE_PATH=/<仓库名>/ → GitHub Pages 项目站（https://<用户名>.github.io/<仓库名>/）
/** @param {string | undefined} raw */
export function normalizeBase(raw) {
  const s = (raw ?? '').trim().replace(/^\/+|\/+$/g, '');
  return s ? `/${s}/` : '/';
}
import { readFileSync } from 'node:fs';
let cfgBase = '/';
try { cfgBase = JSON.parse(readFileSync(new URL('../src/data/site.json', import.meta.url), 'utf8')).basePath || '/'; } catch {}
export const BASE = normalizeBase(process.env.BASE_PATH ?? cfgBase);
/** 无末尾斜杠的前缀：'' 或 '/<仓库名>' */
export const BASE_PREFIX = BASE === '/' ? '' : BASE.slice(0, -1);
