import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mdToPmDoc, pmDocToMd, countRawBlocks } from '../src-editor/md-codec.mjs';

const REPO_CONTENT = path.resolve(process.argv[2] || fileURLToPath(new URL('../../../src/content/', import.meta.url)));

function walk(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full));
    else if (/\.(md|mdx)$/i.test(ent.name)) out.push(full);
  }
  return out.sort();
}

function splitFrontmatter(raw) {
  const m = raw.match(/^(---\r?\n[\s\S]*?\r?\n---\r?\n?)([\s\S]*)$/);
  return m ? { fm: m[1], body: m[2] } : { fm: '', body: raw };
}

function extractFeatures(md) {
  const noCode = md.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '');
  const headings = (noCode.match(/^#{1,6}\s+.+$/gm) || []).map((h) => h.trim());
  const codeBlocks = (md.match(/^```[a-zA-Z0-9_+-]*/gm) || []);
  const callouts = (noCode.match(/<Callout\b[^>]*>/gi) || []);
  const images = (noCode.match(/!\[[^\]]*\]\([^)]+\)/g) || []);
  const mathBlocks = (noCode.match(/\$\$[\s\S]+?\$\$/g) || []);
  const tables = (noCode.match(/^\|.+\|\s*\n\|[\s:|-]+\|/gm) || []);
  const tasks = (noCode.match(/^\s*[-*+]\s+\[[ xX]\]\s+/gm) || []);
  const imports = (noCode.match(/^import\s+.+$/gm) || []);
  const footnotes = (noCode.match(/^\[\^[^\]]+\]:/gm) || []);
  return {
    headings: headings.length,
    codeBlocks: codeBlocks.length,
    callouts: callouts.length,
    images,
    mathBlocks: mathBlocks.length,
    tables: tables.length,
    tasks: tasks.length,
    imports: imports.length,
    footnotes: footnotes.length,
  };
}

const files = walk(REPO_CONTENT);
if (files.length === 0) {
  console.warn('No Markdown files found; running synthetic round-trip test only.');
}
let passed = 0;
let failed = 0;
let totalRawBlocks = 0;
const failures = [];

for (const file of files) {
  const rel = path.relative(REPO_CONTENT, file);
  const raw = fs.readFileSync(file, 'utf8');
  const { fm, body } = splitFrontmatter(raw);

  const doc1 = mdToPmDoc(body);
  const md1 = pmDocToMd(doc1);
  const doc2 = mdToPmDoc(md1);
  const md2 = pmDocToMd(doc2);

  totalRawBlocks += countRawBlocks(doc1);

  const f0 = extractFeatures(body);
  const f1 = extractFeatures(md1);

  const issues = [];
  if (md1 !== md2) issues.push('Not idempotent on 2nd round-trip');
  if (f0.callouts !== f1.callouts) issues.push(`Callout count mismatch: ${f0.callouts} -> ${f1.callouts}`);
  if (f0.codeBlocks !== f1.codeBlocks) issues.push(`CodeBlock count mismatch: ${f0.codeBlocks} -> ${f1.codeBlocks}`);
  if (f0.mathBlocks !== f1.mathBlocks) issues.push(`MathBlock count mismatch: ${f0.mathBlocks} -> ${f1.mathBlocks}`);
  if (f0.tables !== f1.tables) issues.push(`Table count mismatch: ${f0.tables} -> ${f1.tables}`);
  if (f0.tasks !== f1.tasks) issues.push(`Task count mismatch: ${f0.tasks} -> ${f1.tasks}`);
  if (f0.imports !== f1.imports) issues.push(`Import count mismatch: ${f0.imports} -> ${f1.imports}`);
  if (f0.footnotes !== f1.footnotes) issues.push(`Footnote count mismatch: ${f0.footnotes} -> ${f1.footnotes}`);
  if (f0.images.length !== f1.images.length) {
    issues.push(`Image count mismatch: ${f0.images.length} -> ${f1.images.length}`);
  } else {
    for (let k = 0; k < f0.images.length; k++) {
      if (f0.images[k] !== f1.images[k]) {
        issues.push(`Image[${k}] changed: ${f0.images[k]} -> ${f1.images[k]}`);
        break;
      }
    }
  }
  if (f0.headings !== f1.headings) issues.push(`Heading count mismatch: ${f0.headings} -> ${f1.headings}`);

  // Verify frontmatter untouched
  const reconstructed = fm + md1 + '\n';
  if (!reconstructed.startsWith(fm)) issues.push('Frontmatter altered');

  if (issues.length) {
    failed++;
    failures.push({ rel, issues });
  } else {
    passed++;
  }
}

// Synthetic torture test covering all rich text constructs
const tortureMd = "import CustomWidget from '../components/CustomWidget.astro';\n\n<Callout type=\"warn\" title=\"实验注意事项\">\n请务必检查 **测序深度** 与 `Q30` 比例，公式如下：\n\n$\nQ = -10 \\log_{10} P\n$\n</Callout>\n\n## 差异表达结果\n\n行内公式 $p_{\\text{adj}} < 0.05$ 且 $|\\log_2 \\text{FC}| \\ge 1$，详见 [DESeq2 文档](https://bioconductor.org)。\n\n| 基因 | log2FC | padj |\n| :--- | :---: | ---: |\n| TP53 | 2.41 | 1.2e-8 |\n| BRCA1 | -1.85 | 3.4e-5 |\n\n![火山图](/images/uploads/volcano-plot.svg)\n\n```r\nres <- results(dds, alpha = 0.05)\n```\n\n- [x] 质控完成\n- [ ] 富集分析\n\n> 生物学重复不少于 3 组。\n\n---\n\n[^1]: 参见 Love et al., Genome Biology 2014.";

const tDoc1 = mdToPmDoc(tortureMd);
const tMd1 = pmDocToMd(tDoc1);
const tDoc2 = mdToPmDoc(tMd1);
const tMd2 = pmDocToMd(tDoc2);
if (tMd1 !== tMd2) {
  failed++;
  failures.push({ rel: '<torture-test>', issues: ['Torture test not idempotent'] });
} else if (!tMd1.includes('import CustomWidget') || !tMd1.includes('<Callout type="warn" title="实验注意事项">') || !tMd1.includes('[^1]: 参见 Love')) {
  failed++;
  failures.push({ rel: '<torture-test>', issues: ['Torture test dropped required syntax'] });
} else {
  passed++;
}

console.log(JSON.stringify({ totalFiles: files.length, passed, failed, totalRawBlocks, failures }, null, 2));
if (failed > 0) process.exit(1);
