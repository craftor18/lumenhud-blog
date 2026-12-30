/* ===== 本地后台原型 · 交互逻辑（纯前端演示，不写仓库、不联网） ===== */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const CATS = {
    notes: ['测序数据基础', '算法', '生物信息学', '实操记录', '软件安装', '编程知识'],
    logs: ['日常记录', '项目记录'],
  };
  const ALL_TAGS = ['FASTQ', '质量控制', '入门', 'RNA-seq', 'Linux', '序列比对', '动态规划', 'Python', '实操记录', '博客', '报错排查', '论文精读', '示例'];
  const DIRS = {
    notes: ['src/content/notes/', 'src/content/notes/imported/'],
    logs: ['src/content/logs/', 'src/content/logs/imported/'],
  };
  const RECENT = [
  {
    "t": "工作日志 · 用 LumenHUD 搭起示例站",
    "k": "logs",
    "c": "日常记录",
    "d": "01-03",
    "draft": false
  },
  {
    "t": "FASTQ 格式与 Phred 质量值：读懂每一条 read",
    "k": "notes",
    "c": "测序数据基础",
    "d": "11-18",
    "draft": false
  },
  {
    "t": "序列比对入门：从 Needleman–Wunsch 到 Smith–Waterman",
    "k": "notes",
    "c": "算法",
    "d": "12-02",
    "draft": false
  }
];

  const TEMPLATES = [
    { id: 'blank', icon: '📄', name: '空白笔记', desc: '只有一个二级标题，自由发挥。', for: 'both', cat: '', skel: ['## 正文'],
      body: '## 正文\n\n' },
    { id: 'paper', icon: '📑', name: '论文精读', desc: '研究问题、数据、方法、结果、启发，按论文结构拆解。', for: 'notes', cat: '生物信息学', skel: ['研究问题', '数据与样本', '方法', '主要结果', '对我的启发'],
      body: '## 文献信息\n\n- 题目：\n- 期刊 / 年份：\n- DOI：\n\n## 研究问题\n\n\n## 数据与样本\n\n\n## 方法\n\n\n## 主要结果\n\n\n## 局限\n\n\n## 对我的启发\n\n' },
    { id: 'pipeline', icon: '🧬', name: '流程记录', desc: '输入、环境、分步命令、输出文件与参数说明。', for: 'notes', cat: '实操记录', skel: ['输入数据', '环境准备', '步骤', '输出', '参数说明'],
      body: '## 输入数据\n\n\n## 环境准备\n\n~~~bash\nmicromamba activate <env>\n~~~\n\n## 步骤\n\n### 1. \n\n~~~bash\n\n~~~\n\n### 2. \n\n## 输出文件\n\n| 文件 | 说明 |\n| --- | --- |\n|  |  |\n\n## 参数说明与注意事项\n\n' },
    { id: 'bug', icon: '🛠️', name: '报错排查', desc: '现象、报错原文、原因分析、解决办法、复盘。', for: 'both', cat: '实操记录', skel: ['现象', '报错信息', '原因', '解决办法', '复盘'],
      body: '## 现象\n\n\n## 报错信息\n\n~~~text\n\n~~~\n\n## 环境\n\n- 系统：\n- 软件版本：\n\n## 原因分析\n\n\n## 解决办法\n\n~~~bash\n\n~~~\n\n## 复盘\n\n' },
    { id: 'daily', icon: '🗓️', name: '每日日志', desc: '今日完成、遇到的问题、明日计划，适合工作日志。', for: 'logs', cat: '日常记录', skel: ['今日完成', '遇到的问题', '明日计划'],
      body: '## 今日完成\n\n- [ ] \n\n## 遇到的问题\n\n\n## 明日计划\n\n- [ ] \n' },
    { id: 'project', icon: '🧪', name: '项目记录', desc: '项目目标、样本与数据、分析步骤、结果与下一步。', for: 'logs', cat: '项目记录', skel: ['目标', '样本与数据', '分析步骤', '结果', '下一步'],
      body: '## 目标\n\n\n## 样本与数据\n\n\n## 分析步骤\n\n\n## 结果\n\n\n## 下一步\n\n' },
    { id: 'concept', icon: '💡', name: '知识点卡片', desc: '一句话定义、原理、公式、例子、易错点。', for: 'notes', cat: '编程知识', skel: ['定义', '原理', '例子', '易错点'],
      body: '## 一句话定义\n\n\n## 原理\n\n\n## 例子\n\n\n## 易错点\n\n> ⚠️ \n' },
  ];

  const SAMPLE_NOTE = "> 🧪 **示例文章**：本文用于演示博客的排版、代码高亮与数学公式功能。\n\n## FASTQ 的四行结构\n\n每条 read 在 FASTQ 文件里固定占 **4 行**：\n\n```text\n@SRR000001.1 HWI-ST1234:8:1101:1234:5678 length=36\nGATTTGGGGTTCAAAGCAGTATCGATCAAATAGTAA\n+\n!''*((((***+))%%%++)(%%%%).1***-+*''\n```\n\n| 行号 | 内容 | 说明 |\n| --- | --- | --- |\n| 1 | `@` 开头的标识符 | read 名称与仪器信息 |\n| 2 | 碱基序列 | A / T / G / C / N |\n| 3 | `+` | 分隔行，可重复标识符 |\n| 4 | 质量字符串 | 与序列等长，每个字符对应一个碱基 |\n\n## Phred 质量值\n\n质量值 $Q$ 与碱基被测错的概率 $P$ 的关系：\n\n$$\nQ = -10 \\log_{10} P \\quad\\Longleftrightarrow\\quad P = 10^{-Q/10}\n$$\n\n所以 $Q=30$ 表示错误率 $10^{-3}$，也就是 **99.9%** 的准确率。\n\n### Phred+33 编码\n\n现代 Illumina 数据使用 Phred+33：质量字符的 ASCII 码减去 33 就是 $Q$。\n\n```python\ndef phred33(qual: str) -> list[int]:\n    \"\"\"把质量字符串转换为 Phred 质量值列表\"\"\"\n    return [ord(c) - 33 for c in qual]\n\nprint(phred33(\"II?+5\"))  # [40, 40, 30, 10, 20]\n```\n\n## 快速质控\n\n```bash\n# 质量报告\nfastqc -t 8 sample_R1.fq.gz sample_R2.fq.gz -o qc/\n# 过滤 + 去接头（fastp 一步到位）\nfastp -i sample_R1.fq.gz -I sample_R2.fq.gz \\\n      -o clean_R1.fq.gz -O clean_R2.fq.gz \\\n      -q 20 -l 50 --detect_adapter_for_pe -w 8 -h qc/fastp.html\n```\n\n- [x] 看 per-base quality 是否在 3' 端明显下降\n- [x] 检查接头污染与重复率\n- [ ] 多样本用 MultiQC 汇总\n\n## 小结\n\nFASTQ 是一切下游分析的起点，**先看质量再动手**，能省掉后面大量返工。[^1]\n\n[^1]: 参考：Cock P. J. A. *et al.* The Sanger FASTQ file format. *Nucleic Acids Research*, 2010.\n";
  const SAMPLE_BODIES = {
  "src/content/logs/2026-01-03-setup-example.md": "> 🧪 **示例日志**：这是一篇示例工作日志，可以删除或改写成你自己的记录。\n\n## 今日完成\n\n- [x] 克隆 LumenHUD 框架并安装依赖\n- [x] 在 `src/data/site.json` 里修改站点名、作者和简介\n- [x] 接入 Pagefind 全文搜索（构建时自动生成）\n\n## 遇到的问题\n\n本地预览时公式没有渲染，原因是改了 Markdown 之后没有重启开发服务器。解决办法：\n\n```bash\nnpm run dev\n```\n\n## 明日计划\n\n1. 写第一篇 FASTQ 学习笔记\n2. 按 README 配置 GitHub Pages 或 Vercel 部署\n",
  "src/content/notes/fastq-and-phred.md": "> 🧪 **示例文章**：本文用于演示博客的排版、代码高亮与数学公式功能。\n\n## FASTQ 的四行结构\n\n每条 read 在 FASTQ 文件里固定占 **4 行**：\n\n```text\n@SRR000001.1 HWI-ST1234:8:1101:1234:5678 length=36\nGATTTGGGGTTCAAAGCAGTATCGATCAAATAGTAA\n+\n!''*((((***+))%%%++)(%%%%).1***-+*''\n```\n\n| 行号 | 内容 | 说明 |\n| --- | --- | --- |\n| 1 | `@` 开头的标识符 | read 名称与仪器信息 |\n| 2 | 碱基序列 | A / T / G / C / N |\n| 3 | `+` | 分隔行，可重复标识符 |\n| 4 | 质量字符串 | 与序列等长，每个字符对应一个碱基 |\n\n## Phred 质量值\n\n质量值 $Q$ 与碱基被测错的概率 $P$ 的关系：\n\n$$\nQ = -10 \\log_{10} P \\quad\\Longleftrightarrow\\quad P = 10^{-Q/10}\n$$\n\n所以 $Q=30$ 表示错误率 $10^{-3}$，也就是 **99.9%** 的准确率。\n\n### Phred+33 编码\n\n现代 Illumina 数据使用 Phred+33：质量字符的 ASCII 码减去 33 就是 $Q$。\n\n```python\ndef phred33(qual: str) -> list[int]:\n    \"\"\"把质量字符串转换为 Phred 质量值列表\"\"\"\n    return [ord(c) - 33 for c in qual]\n\nprint(phred33(\"II?+5\"))  # [40, 40, 30, 10, 20]\n```\n\n## 快速质控\n\n```bash\n# 质量报告\nfastqc -t 8 sample_R1.fq.gz sample_R2.fq.gz -o qc/\n# 过滤 + 去接头（fastp 一步到位）\nfastp -i sample_R1.fq.gz -I sample_R2.fq.gz \\\n      -o clean_R1.fq.gz -O clean_R2.fq.gz \\\n      -q 20 -l 50 --detect_adapter_for_pe -w 8 -h qc/fastp.html\n```\n\n- [x] 看 per-base quality 是否在 3' 端明显下降\n- [x] 检查接头污染与重复率\n- [ ] 多样本用 MultiQC 汇总\n\n## 小结\n\nFASTQ 是一切下游分析的起点，**先看质量再动手**，能省掉后面大量返工。[^1]\n\n[^1]: 参考：Cock P. J. A. *et al.* The Sanger FASTQ file format. *Nucleic Acids Research*, 2010.\n",
  "src/content/notes/sequence-alignment-dp.md": "> 🧪 **示例文章**：演示数学公式、代码块与目录导航。\n\n## 问题定义\n\n给定两条序列 $x = x_1 \\dots x_m$ 与 $y = y_1 \\dots y_n$，在允许插入/缺失（gap）的情况下，找到得分最高的对齐方式。\n\n## 全局比对（Needleman–Wunsch）\n\n设 $F(i,j)$ 为 $x_{1..i}$ 与 $y_{1..j}$ 的最优得分，线性 gap 罚分为 $d$：\n\n$$\nF(i,j) = \\max\n\\begin{cases}\nF(i-1,j-1) + s(x_i, y_j) \\\\\nF(i-1,j) - d \\\\\nF(i,j-1) - d\n\\end{cases}\n$$\n\n边界条件：$F(i,0) = -i\\,d$，$F(0,j) = -j\\,d$。\n\n## 局部比对（Smith–Waterman）\n\n只需在递推里加一个 $0$，并取整个矩阵的最大值作为终点：\n\n$$\nH(i,j) = \\max\\{0,\\; H(i-1,j-1)+s(x_i,y_j),\\; H(i-1,j)-d,\\; H(i,j-1)-d\\}\n$$\n\n### Python 实现\n\n```python\ndef smith_waterman(a: str, b: str, match=2, mismatch=-1, gap=2):\n    m, n = len(a), len(b)\n    H = [[0] * (n + 1) for _ in range(m + 1)]\n    best, pos = 0, (0, 0)\n    for i in range(1, m + 1):\n        for j in range(1, n + 1):\n            s = match if a[i - 1] == b[j - 1] else mismatch\n            H[i][j] = max(0, H[i-1][j-1] + s, H[i-1][j] - gap, H[i][j-1] - gap)\n            if H[i][j] > best:\n                best, pos = H[i][j], (i, j)\n    return best, pos\n\nprint(smith_waterman(\"ACACACTA\", \"AGCACACA\"))  # (12, (7, 8))\n```\n\n## 复杂度与工程实践\n\n时间与空间复杂度都是 $O(mn)$。真实工具（BLAST、BWA、minimap2）会用**种子-延伸**、**FM-index**、**SIMD 并行**等技巧把它加速成千上万倍。\n\n| 工具 | 适用场景 | 核心思想 |\n| --- | --- | --- |\n| BLAST | 数据库同源搜索 | seed-and-extend |\n| BWA-MEM | 短 read 比对到基因组 | BWT / FM-index |\n| minimap2 | 长 read / 组装 | minimizer + chaining |\n"
};

  const DEMO_IMPORT = "---\ntitle: \"导入示例笔记\"\ndescription: \"从外部 Markdown 文件导入的示例。\"\npubDate: 2026-01-01\ncategory: \"生物信息学\"\ntags: [\"示例\"]\ndraft: true\nsource: \"imported\"\n---\n\n## 正文\n\n这里是导入的示例内容。\n";

  /* ---------------- 状态 ---------------- */
  const today = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const state = {
    view: 'new', type: 'notes', tpl: 'pipeline',
    doc: {
  "kind": "notes",
  "dir": "src/content/notes/",
  "slug": "fastq-and-phred",
  "ext": "md",
  "title": "FASTQ 格式与 Phred 质量值：读懂每一条 read",
  "description": "从四行结构到 Phred+33 编码，一次搞清楚测序数据最基础的格式，以及如何快速做质控。",
  "pubDate": "2026-11-18",
  "updatedDate": "",
  "category": "测序数据基础",
  "tags": [
    "FASTQ",
    "质量控制",
    "入门"
  ],
  "draft": false,
  "pinned": false,
  "sample": true,
  "mood": "",
  "hours": "",
  "source": "local",
  "cover": "",
  "body": SAMPLE_NOTE
},
    mode: 'split', focus: false, panel: true, theme: 'light',
  };

  (function particles() {
    const box = $('#particles');
    const pts = [[8, 30], [18, 72], [30, 18], [46, 84], [62, 12], [76, 66], [90, 40], [54, 50], [24, 48], [84, 86]];
    box.innerHTML = pts.map((p, i) => `<i style="left:${p[0]}%;top:${p[1]}%;animation-delay:${(i * 0.7).toFixed(1)}s"></i>`).join('');
  })();

  const moonSvg = $('#btnTheme').innerHTML;
  function setTheme(t) {
    state.theme = t;
    document.documentElement.dataset.theme = t;
    $('#btnTheme').innerHTML = t === 'dark'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
      : moonSvg;
    try { localStorage.setItem('proto-theme', t); } catch (e) {}
  }

  const VIEW_LABELS = { new: '新建笔记', edit: '编辑', lib: '文章管理', img: '图片库', daily: '每日快报', pub: '发布与状态', settings: '设置与凭据' };
  function showView(v) {
    if (!VIEW_LABELS[v]) v = 'new';
    state.view = v;
    $$('#view-new, #view-edit, .view-page').forEach((el) => el.classList.toggle('active', el.id === 'view-' + v));
    document.body.classList.toggle('is-edit', v === 'edit');
    $$('.rail .rb[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === v));
    $('#crumb').innerHTML = v === 'edit'
      ? '<span>本地后台</span><span class="sep">/</span><span>' + (state.doc.kind === 'notes' ? '学习笔记' : '工作日志') + '</span><span class="sep">/</span><b>编辑</b>'
      : '<span>本地后台</span><span class="sep">/</span><b>' + VIEW_LABELS[v] + '</b>';
    try { history.replaceState(null, '', '#' + v); } catch (e) {}
    if (window.__studioHooks && window.__studioHooks.onViewChange) window.__studioHooks.onViewChange(v);
  }

  /* ---------------- 新建页 ---------------- */
  function renderTemplates() {
    const grid = $('#tplGrid');
    const list = TEMPLATES.filter((t) => t.for === 'both' || t.for === state.type);
    if (!list.some((t) => t.id === state.tpl)) state.tpl = list[1] ? list[1].id : list[0].id;
    grid.innerHTML = list.map((t) => `
      <button class="tpl ${t.id === state.tpl ? 'sel' : ''}" data-tpl="${t.id}">
        <span class="for">${t.for === 'both' ? '通用' : t.for === 'notes' ? '学习笔记' : '工作日志'}</span>
        <span class="th"><span class="ti">${t.icon}</span>${t.name}</span>
        <span class="ts">${t.desc}</span>
        <span class="skel">${t.skel.map((s) => `<span>${esc(s)}</span>`).join('')}</span>
      </button>`).join('');
  }
  function renderDirs() {
    $('#newDir').innerHTML = DIRS[state.type].map((d) => `<option>${d}</option>`).join('');
    $('#catList').innerHTML = CATS[state.type].map((c) => `<option value="${c}">`).join('');
  }
  function slugify(s) {
    return String(s || '').trim().toLowerCase().replace(/[\\/:*?"<>|#%&{}$!'@+`=·]/g, '').replace(/\s+/g, '-').slice(0, 60) || 'untitled';
  }
  function renderNewSummary() {
    const t = TEMPLATES.find((x) => x.id === state.tpl);
    const title = $('#newTitle').value.trim() || (t.id === 'blank' ? '未命名笔记' : t.name + ' · ' + today());
    const dir = $('#newDir').value;
    $('#newSummary').innerHTML = `<span>将创建 <code>${esc(dir + slugify(title))}.md</code></span><span>类型 <b>${state.type === 'notes' ? '学习笔记' : '工作日志'}</b></span><span>模板 <b>${t.name}</b></span><span>默认 <b>草稿</b></span>`;
  }
  function renderRecent() {
    $('#recentList').innerHTML = RECENT.map((r) => `
      <li data-open="${esc(r.t)}"><span class="ri">${r.k === 'notes' ? '📘' : '📓'}</span>
        <span style="min-width:0"><div class="rt">${esc(r.t)}${r.draft ? '<span class="tag-draft">草稿</span>' : ''}</div>
        <div class="rm">${r.k === 'notes' ? '学习笔记' : '工作日志'} · ${esc(r.c)} · ${r.d}</div></span></li>`).join('');
  }
  function setType(t) {
    state.type = t;
    $$('#typeGrid .type-card').forEach((c) => c.classList.toggle('sel', c.dataset.type === t));
    state.tpl = t === 'notes' ? 'pipeline' : 'daily';
    $('#newCat').value = '';
    renderTemplates(); renderDirs();
    const tpl = TEMPLATES.find((x) => x.id === state.tpl);
    $('#newCat').placeholder = tpl.cat || '未分类';
    renderNewSummary();
  }

  function parseFrontmatter(text) {
    const res = { data: {}, body: text, has: false };
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
    if (!m) return res;
    res.has = true;
    res.body = text.slice(m[0].length);
    m[1].split(/\r?\n/).forEach((line) => {
      const kv = /^([\w-]+)\s*:\s*(.*)$/.exec(line);
      if (!kv) return;
      let v = kv[2].trim();
      if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(/[,，]/).map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      else { v = v.replace(/^["']|["']$/g, ''); if (v === 'true') v = true; else if (v === 'false') v = false; }
      res.data[kv[1]] = v;
    });
    return res;
  }
  function dateFromName(name) { const m = /(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/.exec(name); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; }

  let importedDoc = null;
  function handleImport(name, text) {
    const fm = parseFrontmatter(text);
    const d = fm.data;
    const h1 = /^#\s+(.+)$/m.exec(fm.body);
    const base = name.replace(/\.(md|mdx)$/i, '');
    const title = d.title || (h1 ? h1[1].trim() : base);
    const titleSrc = d.title ? '来自 frontmatter' : h1 ? '来自正文首个 # 标题' : '来自文件名';
    const date = d.pubDate || d.date || dateFromName(base) || today();
    const dateSrc = (d.pubDate || d.date) ? '来自 frontmatter' : dateFromName(base) ? '来自文件名' : '未找到，用今天';
    const rawCategory = (d.category && d.category !== '未分类' ? d.category : (d.categories || d.category)) || '未分类';
    const category = Array.isArray(rawCategory) ? (rawCategory.flat(2)[0] || '未分类') : rawCategory;
    let tags = d.tags || [];
    if (typeof tags === 'string') tags = tags.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    const kind = /logs|日志|课题/.test(name + category) ? 'logs' : 'notes';
    importedDoc = {
      kind, dir: DIRS[kind][0] + 'imported/', slug: slugify(base), ext: /\.mdx$/i.test(name) ? 'mdx' : 'md',
      title: String(title), description: String(d.description || ''), pubDate: String(date), updatedDate: String(d.updatedDate || ''),
      category: String(category), tags, draft: d.draft === true, pinned: d.pinned === true, sample: d.sample === true,
      mood: d.mood || '', hours: d.hours || '', source: d.source || '导入', cover: '', body: fm.body.replace(/^\s+/, ''),
    };
    const words = countWords(importedDoc.body);
    $('#parsed').innerHTML = `
      <div class="ok-h">✓ 已解析「${esc(name)}」</div>
      <div class="pf"><span class="k">标题</span><span class="v">${esc(importedDoc.title)}</span><span class="src">${titleSrc}</span></div>
      <div class="pf"><span class="k">日期</span><span class="v">${esc(importedDoc.pubDate)}</span><span class="src">${dateSrc}</span></div>
      <div class="pf"><span class="k">分类</span><span class="v">${esc(importedDoc.category)}</span><span class="src">${d.category || d.categories ? '来自 frontmatter' : '默认'}</span></div>
      <div class="pf"><span class="k">标签</span><span class="v">${tags.length ? tags.map(esc).join('、') : '（无）'}</span></div>
      <div class="pf"><span class="k">正文</span><span class="v">${words} 字 · ${fm.has ? '已分离 frontmatter' : '文件没有 frontmatter'}</span></div>
      <div class="pf"><span class="k">导入到</span><span class="v">${kind === 'notes' ? '学习笔记' : '工作日志'} · <code>${esc(importedDoc.dir)}</code></span></div>
      <button class="btn primary" id="btnImportOpen" style="justify-content:center">导入并打开编辑</button>`;
    $('#parsed').classList.add('show');
    $('#btnImportOpen').onclick = () => { loadDoc(importedDoc); showView('edit'); toast('已导入，正文和属性都可以继续修改'); };
  }
  function readFiles(files) {
    const f = Array.from(files).find((x) => /\.(md|mdx)$/i.test(x.name));
    if (!f) { toast('请拖入 .md 或 .mdx 文件'); return; }
    const r = new FileReader();
    r.onload = () => handleImport(f.name, String(r.result));
    r.readAsText(f, 'utf-8');
  }

  function startNew(blank) {
    const t = blank ? TEMPLATES[0] : TEMPLATES.find((x) => x.id === state.tpl);
    const title = $('#newTitle').value.trim() || (t.id === 'blank' ? '' : t.name + ' · ' + today());
    const cat = $('#newCat').value.trim() || t.cat || '未分类';
    loadDoc({
      kind: state.type, dir: $('#newDir').value, slug: slugify(title || 'untitled'), ext: 'md',
      title, description: '', pubDate: today(), updatedDate: '', category: cat, tags: [],
      draft: true, pinned: false, mood: '', hours: '', source: 'local', cover: '', body: t.body,
    });
    showView('edit');
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 50);
  }

  /* ---------------- Markdown 渲染 ---------------- */
  function katexSafe(tex, display) {
    try { return katex.renderToString(tex.trim(), { displayMode: display, throwOnError: false, strict: false }); }
    catch (e) { return `<code class="math-err">${esc(tex)}</code>`; }
  }
  function renderMarkdown(src) {
    const store = [];
    const keep = (html) => { store.push(html); return `@@MATH${store.length - 1}@@`; };
    let s = src.replace(/\r\n/g, '\n');
    const codeStore = [];
    s = s.replace(/(^|\n)(~~~|```)[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/g, (m) => { codeStore.push(m); return `\n@@CODE${codeStore.length - 1}@@`; });
    s = s.replace(/`[^`\n]+`/g, (m) => { codeStore.push(m); return `@@CODE${codeStore.length - 1}@@`; });
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => keep(katexSafe(tex, true)));
    s = s.replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, pre, tex) => pre + keep(katexSafe(tex, false)));
    s = s.replace(/@@CODE(\d+)@@/g, (_, i) => codeStore[+i]);
    s = s.replace(/<Callout\s*([^>]*)>([\s\S]*?)<\/Callout>/g, (_, attrs, inner) => {
      const type = (/type=["'](\w+)["']/.exec(attrs) || [])[1] || 'info';
      const title = (/title=["']([^"']+)["']/.exec(attrs) || [])[1] || '';
      const icon = { tip: '💡', info: 'ℹ️', warn: '⚠️' }[type] || 'ℹ️';
      return `<div class="callout ${esc(type)}"><span class="ci">${icon}</span><div class="cb">${title ? `<div class="ct">${esc(title)}</div>` : ''}\n\n${marked.parse(inner.trim())}\n</div></div>`;
    });
    let html = marked.parse(s, { gfm: true, breaks: false });
    html = html.replace(/@@MATH(\d+)@@/g, (_, i) => store[+i]);
    const box = document.createElement('div');
    box.innerHTML = html;
    $$('pre code', box).forEach((code) => {
      const pre = code.parentElement;
      const lang = ((/language-([\w+-]+)/.exec(code.className) || [])[1] || '').toLowerCase();
      try {
        if (lang && hljs.getLanguage(lang)) code.innerHTML = hljs.highlight(code.textContent, { language: lang }).value;
        else code.innerHTML = hljs.highlightAuto(code.textContent).value;
      } catch (e) {}
      code.classList.add('hljs');
      const l = document.createElement('span'); l.className = 'lang'; l.textContent = lang || 'text'; pre.appendChild(l);
      const dots = document.createElement('span'); dots.className = 'dots'; dots.innerHTML = '<i></i><i></i><i></i>'; pre.appendChild(dots);
      const cp = document.createElement('button'); cp.type = 'button'; cp.className = 'code-copy-btn'; cp.textContent = '复制代码';
      cp.setAttribute('data-code-copy', '1'); pre.appendChild(cp);
    });
    $$('li input[type=checkbox]', box).forEach((cb) => { cb.disabled = true; cb.parentElement.classList.add('task'); });
    let hi = 0;
    $$('h1,h2,h3,h4', box).forEach((h) => { h.id = 'h-' + hi++; });
    $$('img', box).forEach((img) => {
      const rawSrc = img.getAttribute('src') || '';
      img.setAttribute('data-md-path', rawSrc);
      img.setAttribute('title', '点击灯箱放大查看（滚轮缩放 / 双击 100% / 拖拽平移）');
      img.setAttribute('loading', 'lazy');
    });
    $$('p > img:only-child', box).forEach((img) => {
      const fig = document.createElement('figure');
      const p = img.parentElement;
      p.replaceWith(fig);
      fig.appendChild(img);
      if (img.alt) {
        const c = document.createElement('figcaption');
        c.className = 'img-cap';
        c.textContent = img.alt;
        fig.appendChild(c);
      }
    });
    return { html: box.innerHTML, headings: $$('h1,h2,h3,h4', box).map((h) => ({ level: +h.tagName[1], text: h.textContent, id: h.id })) };
  }

  const hlStyle = document.createElement('style');
  hlStyle.textContent = `
  .hljs-comment,.hljs-quote{color:#7a8699;font-style:italic}
  .hljs-keyword,.hljs-selector-tag,.hljs-built_in{color:#a626a4}
  .hljs-string,.hljs-regexp,.hljs-addition{color:#3a7d1e}
  .hljs-number,.hljs-literal{color:#b25c00}
  .hljs-title,.hljs-section,.hljs-name{color:#1d4ed8}
  .hljs-attr,.hljs-attribute,.hljs-variable,.hljs-template-variable{color:#0b6b8a}
  .hljs-meta,.hljs-symbol,.hljs-bullet{color:#9a5200}
  :root[data-theme='dark'] .hljs-comment,:root[data-theme='dark'] .hljs-quote{color:#6b7a99}
  :root[data-theme='dark'] .hljs-keyword,:root[data-theme='dark'] .hljs-selector-tag,:root[data-theme='dark'] .hljs-built_in{color:#d59bf6}
  :root[data-theme='dark'] .hljs-string,:root[data-theme='dark'] .hljs-regexp{color:#9ee37d}
  :root[data-theme='dark'] .hljs-number,:root[data-theme='dark'] .hljs-literal{color:#ffb86b}
  :root[data-theme='dark'] .hljs-title,:root[data-theme='dark'] .hljs-section{color:#7cc4ff}
  :root[data-theme='dark'] .hljs-attr,:root[data-theme='dark'] .hljs-attribute,:root[data-theme='dark'] .hljs-variable{color:#6fe0f0}
  :root[data-theme='dark'] .hljs-meta{color:#ffc978}`;
  document.head.appendChild(hlStyle);

  /* ---------------- 编辑页 ---------------- */
  const ta = $('#mdInput');
  function loadDoc(d) {
    state.doc = Object.assign({}, d);
    $('#edTitle').value = state.doc.title;
    ta.value = state.doc.body;
    refreshHead(); renderMeta(); updateAll(); updateGutter();
    if (richInst && state.mode === 'rich') richInst.setMarkdown(ta.value);
    histLog('打开');
  }
  function refreshHead() {
    const d = state.doc;
    $('#edType').textContent = d.kind === 'notes' ? '📘 学习笔记' : '📓 工作日志';
    $('#edSlug').textContent = d.dir + d.slug + '.' + d.ext;
    const p = $('#edDraftPill');
    p.textContent = d.draft ? '草稿' : '已发布';
    p.classList.toggle('pub', !d.draft);
    if (state.view === 'edit') showView('edit');
  }
  function countWords(s) {
    const cjk = (s.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    const words = (s.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
    return cjk + words;
  }
  let headings = [];
  function updateAll() {
    state.doc.body = ta.value;
    const r = renderMarkdown(ta.value);
    $('#preview').innerHTML = r.html;
    headings = r.headings;
    renderToc();
    const w = countWords(ta.value);
    $('#stWords').textContent = w;
    $('#stChars').textContent = ta.value.length;
    $('#stRead').textContent = Math.max(1, Math.ceil(w / 400)) + ' 分钟';
    $('#stOutline').textContent = '标题 ' + headings.length;
    $('#tocStats').innerHTML = `<div><b>${w}</b><span>字数</span></div><div><b>${Math.max(1, Math.ceil(w / 400))}</b><span>阅读分钟</span></div><div><b>${headings.length}</b><span>标题</span></div>`;
    updateCursor();
  }
  function updateGutter() {
    const n = ta.value.split('\n').length;
    let out = '';
    for (let i = 1; i <= n; i++) out += i + '\n';
    $('#gutter').textContent = out;
    $('#gutter').scrollTop = ta.scrollTop;
  }
  function updateCursor() {
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos).split('\n');
    $('#stLine').textContent = before.length;
    $('#stCol').textContent = before[before.length - 1].length + 1;
  }
  function renderToc() {
    $('#toc').innerHTML = headings.length ? headings.map((h) => `<li class="l${h.level}"><a href="#" data-h="${h.id}">${esc(h.text)}</a></li>`).join('') : '<li style="color:var(--muted);font-size:12.5px;padding:6px">正文里还没有标题</li>';
  }

  let saveTimer = null;
  function setSave(cls, text) {
    const el = $('#saveState');
    el.classList.remove('saving', 'dirty');
    if (cls) el.classList.add(cls);
    $('#saveText').textContent = text;
  }
  const p2 = (n) => String(n).padStart(2, '0');
  const nowHMS = () => { const t = new Date(); return p2(t.getHours()) + ':' + p2(t.getMinutes()) + ':' + p2(t.getSeconds()); };
  function markDirty() {
    setSave('dirty', '有未保存的修改');
    $('#stSave').textContent = '等待自动保存…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      setSave('saving', '正在自动保存…');
      setTimeout(() => {
        const ts = nowHMS();
        setSave('', '已自动保存 · ' + ts);
        $('#stSave').textContent = '已自动保存到本地 ' + ts;
        histLog('自动保存');
      }, 450);
    }, 900);
  }
  const hist = [];
  function histLog(kind) {
    hist.unshift({ t: nowHMS(), k: kind, w: countWords(ta.value) });
    if (hist.length > 8) hist.pop();
    $('#hist').innerHTML = hist.map((h) => `<li><span class="ht">${h.t}</span><span>${h.w} 字</span><span class="hk">${h.k}</span></li>`).join('');
  }

  /* 属性面板 */
  function yamlPreview() {
    const d = state.doc;
    const q = (v) => (/[:#\[\]{}'"]|^\s|\s$/.test(v) || v === '' ? JSON.stringify(v) : v);
    const lines = [['title', q(d.title)], ['description', q(d.description)], ['pubDate', d.pubDate || '']];
    if (d.updatedDate) lines.push(['updatedDate', d.updatedDate]);
    lines.push(['category', q(d.category || '未分类')]);
    lines.push(['tags', '[' + d.tags.map(q).join(', ') + ']']);
    lines.push(['draft', String(!!d.draft)]);
    if (d.pinned) lines.push(['pinned', 'true']);
    if (d.sample) lines.push(['sample', 'true']);
    if (true) { if (d.mood) lines.push(['mood', JSON.stringify(d.mood)]); if (d.hours !== '' && d.hours != null) lines.push(['hours', String(d.hours)]); }
    if (d.source && d.source !== 'local') lines.push(['source', q(d.source)]);
    return '---\n' + lines.map(([k, v]) => `<span class="yk">${k}</span>: <span class="ys">${esc(v)}</span>`).join('\n') + '\n---';
  }
  function renderMeta() {
    const d = state.doc;
    const cats = Array.from(new Set([...(CATS[d.kind] || []), d.category].filter(Boolean)));
    const sugg = ALL_TAGS.filter((t) => !d.tags.includes(t)).slice(0, 8);
    $('#metaPane').innerHTML = `
      <div class="fld"><label>标题 <code>title</code></label><input class="inp" id="mTitle" value="${esc(d.title)}"></div>
      <div class="fld"><label>摘要 <code>description</code></label><textarea class="ta" id="mDesc" placeholder="一两句话概括，显示在列表卡片和搜索结果里">${esc(d.description)}</textarea></div>
      <div class="row2">
        <div class="fld"><label>发布日期 <code>pubDate</code></label><input class="inp" id="mDate" value="${esc(d.pubDate)}" placeholder="YYYY-MM-DD"></div>
        <div class="fld"><label>更新日期 <code>updatedDate</code></label><input class="inp" id="mUpd" value="${esc(d.updatedDate)}" placeholder="YYYY-MM-DD"></div>
      </div>
      <div class="fld"><label>分类 <code>category</code></label><input class="inp" id="mCat" list="mCatList" value="${esc(d.category)}"><datalist id="mCatList">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div class="fld"><label>标签 <code>tags</code></label>
        <div class="chips" id="mChips">${d.tags.map((t, i) => `<span class="chip">${esc(t)}<button data-rm="${i}" title="移除">×</button></span>`).join('')}<input id="mTagIn" placeholder="${d.tags.length ? '' : '输入后回车添加'}"></div>
        <div class="suggest" id="mSugg">${sugg.map((t) => `<button data-add="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>
      </div>
      ${(d.kind === 'logs' || d.mood || (d.hours !== '' && d.hours != null)) ? `
      <div class="row2">
        <div class="fld"><label>心情 <code>mood</code></label><div class="moods" id="mMoods">${['😆', '🙂', '😐', '😣', '🔥'].map((m) => `<button data-mood="${m}" class="${d.mood === m ? 'on' : ''}">${m}</button>`).join('')}</div></div>
        <div class="fld"><label>工时（小时） <code>hours</code></label><input class="inp" type="number" min="0" step="0.5" id="mHours" value="${esc(d.hours)}"></div>
      </div>` : ''}
      <div class="switch-row"><div class="sl">草稿 <small>draft: true 时构建不会发布到线上</small></div><button class="switch ${d.draft ? 'on' : ''}" id="mDraft"></button></div>
      <div class="switch-row"><div class="sl">置顶 <small>pinned，显示在列表最前</small></div><button class="switch ${d.pinned ? 'on' : ''}" id="mPinned"></button></div>
      <div class="switch-row"><div class="sl">示例文章 <small>sample，标记模板附带的示例内容</small></div><button class="switch ${d.sample ? 'on' : ''}" id="mSample"></button></div>
      <div class="fld"><label>内容来源 <code>source</code></label><input class="inp" id="mSource" value="${esc(d.source ?? 'local')}"></div>
      <div class="fld"><label>存放位置</label>
        <div class="row2"><select class="sel" id="mKind"><option value="notes" ${d.kind === 'notes' ? 'selected' : ''}>学习笔记</option><option value="logs" ${d.kind === 'logs' ? 'selected' : ''}>工作日志</option></select>
        <select class="sel" id="mDir">${DIRS[d.kind].map((x) => `<option ${x === d.dir ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <input class="inp" id="mSlug" style="margin-top:8px;font-family:var(--mono);font-size:12px" value="${esc(d.slug)}" title="文件名（不含扩展名）">
      </div>
      <div class="fld"><label>封面 <span class="later">后续</span></label>
        <div class="cover"><div class="cv-img">${d.cover ? `<img src="${d.cover}" alt="">` : '无'}</div><div class="cv-t">当前站点没有封面字段，第一版先不做；以后若加封面再启用。</div></div></div>
      <div class="fld"><label>将写入文件头部的 frontmatter</label><div class="yaml" id="mYaml">${yamlPreview()}</div></div>`;
    bindMeta();
  }
  function metaChanged(rerenderHead = true) {
    if (rerenderHead) refreshHead();
    const y = $('#mYaml'); if (y) y.innerHTML = yamlPreview();
    markDirty();
  }
  function addTag(t) {
    t = t.trim();
    if (t && !state.doc.tags.includes(t)) state.doc.tags.push(t);
    renderMeta(); metaChanged(false); const i = $('#mTagIn'); if (i) i.focus();
  }
  function bindMeta() {
    const d = state.doc;
    $('#mTitle').oninput = (e) => { d.title = e.target.value; $('#edTitle').value = d.title; metaChanged(); };
    $('#mDesc').oninput = (e) => { d.description = e.target.value; metaChanged(false); };
    $('#mDate').onchange = (e) => { d.pubDate = e.target.value; metaChanged(false); };
    $('#mUpd').onchange = (e) => { d.updatedDate = e.target.value; metaChanged(false); };
    $('#mCat').onchange = (e) => { d.category = e.target.value; metaChanged(false); };
    $$('#mChips [data-rm]').forEach((b) => b.onclick = () => { d.tags.splice(+b.dataset.rm, 1); renderMeta(); metaChanged(false); });
    $$('#mSugg [data-add]').forEach((b) => b.onclick = () => addTag(b.dataset.add));
    $('#mTagIn').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ',' || e.key === '，') { e.preventDefault(); addTag(e.target.value); } else if (e.key === 'Backspace' && !e.target.value && d.tags.length) { d.tags.pop(); renderMeta(); metaChanged(false); } };
    $('#mKind').onchange = (e) => { d.kind = e.target.value; d.dir = DIRS[d.kind][0]; renderMeta(); metaChanged(); };
    $('#mDir').onchange = (e) => { d.dir = e.target.value; refreshHead(); metaChanged(false); };
    $('#mSlug').onchange = (e) => { d.slug = slugify(e.target.value); e.target.value = d.slug; refreshHead(); metaChanged(false); };
    if ($('#mMoods')) $$('#mMoods button').forEach((b) => b.onclick = () => { d.mood = d.mood === b.dataset.mood ? '' : b.dataset.mood; renderMeta(); metaChanged(false); });
    if ($('#mHours')) $('#mHours').onchange = (e) => { d.hours = e.target.value; metaChanged(false); };
    $('#mDraft').onclick = () => { d.draft = !d.draft; renderMeta(); metaChanged(); };
    $('#mSample').onclick = () => { d.sample = !d.sample; renderMeta(); metaChanged(false); };
    $('#mSource').onchange = (e) => { d.source = e.target.value; metaChanged(false); };
    $('#mPinned').onclick = () => { d.pinned = !d.pinned; renderMeta(); metaChanged(false); };
  }

  /* 富文本 / 积木式编辑器实例（离线 TipTap v3） */
  let richInst = null;
  function ensureRichEditor() {
    if (richInst) return richInst;
    const mount = $('#richPane');
    if (!mount || !window.LumenRichEditor) return null;
    richInst = window.LumenRichEditor.createRichEditor({
      container: mount,
      onChange(md) {
        if (ta.value !== md) {
          ta.value = md;
          state.doc.body = md;
          const r = renderMarkdown(md);
          headings = r.headings;
          renderToc();
          const w = countWords(md);
          $('#stWords').textContent = w;
          $('#stChars').textContent = md.length;
          $('#stRead').textContent = Math.max(1, Math.ceil(w / 400)) + ' 分钟';
          $('#stOutline').textContent = '标题 ' + headings.length;
          $('#tocStats').innerHTML = `<div><b>${w}</b><span>字数</span></div><div><b>${Math.max(1, Math.ceil(w / 400))}</b><span>阅读分钟</span></div><div><b>${headings.length}</b><span>标题</span></div>`;
          markDirty();
        }
      },
      async onUploadImage(file) {
        if (window.__studioHooks && window.__studioHooks.uploadImageFile) {
          const res = await window.__studioHooks.uploadImageFile(file);
          if (res) { toast('已保存图片到仓库：' + res.webPath, 'success'); return res; }
          return null;
        }
        const url = URL.createObjectURL(file);
        toast('预览模式：已插入本地预览图片（打包安装后将自动存入仓库）');
        return { alt: (file.name || '图片').replace(/\.[^.]+$/, ''), webPath: url };
      },
      resolveImageUrl(rawSrc) {
        if (!rawSrc) return rawSrc;
        if (window.__studioHooks && window.__studioHooks.resolveImageUrl) {
          return window.__studioHooks.resolveImageUrl(rawSrc);
        }
        return rawSrc;
      },
      onToast(msg) { toast(msg); },
    });
    return richInst;
  }

  /* 模式切换（支持 Markdown 分栏/源码/预览 与 富文本积木模式无损切换） */
  function setMode(m, opts) {
    if (m === 'focus') { toggleFocus(); return; }
    const valid = ['split', 'edit', 'preview', 'rich'];
    if (!valid.includes(m)) m = 'split';
    const prevMode = state.mode;
    if (prevMode === 'rich' && m !== 'rich' && richInst) {
      const syncedMd = richInst.getMarkdown();
      if (ta.value !== syncedMd) {
        ta.value = syncedMd;
        state.doc.body = syncedMd;
      }
      updateAll();
      updateGutter();
    }
    state.mode = m;
    const p = $('#panes');
    p.classList.remove('edit', 'preview', 'rich');
    if (m !== 'split') p.classList.add(m);
    if (m === 'rich') {
      const inst = ensureRichEditor();
      if (inst) {
        inst.setMarkdown(ta.value);
        if (!opts || !opts.silent) setTimeout(() => inst.focus(), 30);
      }
    }
    $$('#modeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m || (state.focus && b.dataset.mode === 'focus')));
    if (!opts || opts.persist !== false) {
      try { localStorage.setItem('lumenhud-editor-mode', m); } catch (e) {}
    }
  }
  function toggleFocus(force) {
    state.focus = force == null ? !state.focus : force;
    document.body.classList.toggle('focus', state.focus);
    $$('#modeSeg button').forEach((b) => { if (b.dataset.mode === 'focus') b.classList.toggle('on', state.focus); });
    if (state.focus) toast('专注模式：按 Esc 或 Ctrl+Shift+F 退出');
  }
  function togglePanel(force, tab) {
    state.panel = force == null ? !state.panel : force;
    $('#edBody').classList.toggle('nopanel', !state.panel);
    document.body.classList.toggle('side-open', state.panel);
    if (tab) selectTab(tab);
  }
  function selectTab(t) {
    $$('#sideTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $$('.side-pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === t));
  }

  /* 编辑命令 */
  function replaceSel(before, after, placeholder) {
    const s = ta.selectionStart, e = ta.selectionEnd;
    const sel = ta.value.slice(s, e) || placeholder || '';
    ta.setRangeText(before + sel + after, s, e, 'end');
    ta.selectionStart = s + before.length; ta.selectionEnd = s + before.length + sel.length;
    afterEdit(); ta.focus();
  }
  function linePrefix(prefix, numbered) {
    const s = ta.selectionStart, e = ta.selectionEnd;
    const ls = ta.value.lastIndexOf('\n', s - 1) + 1;
    let le = ta.value.indexOf('\n', e); if (le === -1) le = ta.value.length;
    const block = ta.value.slice(ls, le);
    const out = block.split('\n').map((l, i) => (numbered ? `${i + 1}. ` : prefix) + l).join('\n');
    ta.setRangeText(out, ls, le, 'end');
    afterEdit(); ta.focus();
  }
  function insertBlock(text, cursorOffset) {
    const s = ta.selectionStart;
    const needNL = s > 0 && ta.value[s - 1] !== '\n' ? '\n' : '';
    ta.setRangeText(needNL + text, s, ta.selectionEnd, 'end');
    if (cursorOffset != null) { const p = s + needNL.length + cursorOffset; ta.setSelectionRange(p, p); }
    afterEdit(); ta.focus();
  }
  const CMDS = {
    h1: () => linePrefix('# '), h2: () => linePrefix('## '), h3: () => linePrefix('### '),
    bold: () => replaceSel('**', '**', '加粗文字'), italic: () => replaceSel('*', '*', '斜体文字'), strike: () => replaceSel('~~', '~~', '删除线'),
    icode: () => replaceSel('`', '`', 'code'),
    ul: () => linePrefix('- '), ol: () => linePrefix('', true), task: () => linePrefix('- [ ] '), quote: () => linePrefix('> '),
    code: () => { const s = ta.selectionStart, e = ta.selectionEnd; const sel = ta.value.slice(s, e); insertBlock('~~~bash\n' + (sel || '') + '\n~~~\n', sel ? null : 8); },
    table: () => insertBlock('| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n'),
    math: () => replaceSel('$', '$', 'Q = -10 \\log_{10} P'),
    mathblock: () => insertBlock('$$\n\n$$\n', 3),
    callout: () => insertBlock('<Callout type="tip" title="小贴士">\n在这里写提示内容\n</Callout>\n'),
    link: () => replaceSel('[', '](https://)', '链接文字'),
    image: () => $('#imgInput').click(),
    hr: () => insertBlock('\n---\n\n'),
  };
  function afterEdit() { updateGutter(); updateAll(); markDirty(); }

  /* 斜杠命令 */
  const SLASH = [
    { k: 'h2', icon: 'H2', name: '二级标题', md: '## ', cmd: 'h2' },
    { k: 'h3', icon: 'H3', name: '三级标题', md: '### ', cmd: 'h3' },
    { k: 'ul', icon: '•', name: '无序列表', md: '- ', cmd: 'ul' },
    { k: 'task', icon: '☑', name: '待办清单', md: '- [ ] ', cmd: 'task' },
    { k: 'code', icon: '</>', name: '代码块', md: '```', cmd: 'code' },
    { k: 'table', icon: '▦', name: '表格', md: '| |', cmd: 'table' },
    { k: 'math', icon: '∑', name: '公式块', md: '$$', cmd: 'mathblock' },
    { k: 'callout', icon: '💡', name: '提示框', md: '<Callout>', cmd: 'callout' },
    { k: 'image', icon: '🖼', name: '图片', md: '![]()', cmd: 'image' },
    { k: 'quote', icon: '❝', name: '引用', md: '> ', cmd: 'quote' },
    { k: 'hr', icon: '—', name: '分割线', md: '---', cmd: 'hr' },
  ];
  const slashEl = $('#slash');
  let slashState = null;
  function caretXY() {
    const div = document.createElement('div');
    const cs = getComputedStyle(ta);
    ['fontFamily', 'fontSize', 'lineHeight', 'padding', 'letterSpacing', 'tabSize'].forEach((p) => div.style[p] = cs[p]);
    Object.assign(div.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', top: 0, left: 0 });
    div.textContent = ta.value.slice(0, ta.selectionStart);
    const span = document.createElement('span'); span.textContent = '|'; div.appendChild(span);
    document.body.appendChild(div);
    const x = span.offsetLeft - ta.scrollLeft, y = span.offsetTop - ta.scrollTop;
    const lh = parseFloat(cs.lineHeight);
    document.body.removeChild(div);
    const r = ta.getBoundingClientRect(), pr = $('#editPane').getBoundingClientRect();
    return { left: r.left - pr.left + x, top: r.top - pr.top + y + lh };
  }
  function openSlash(query, start) {
    const q = query.toLowerCase();
    const items = SLASH.filter((s) => !q || s.name.includes(query) || s.k.includes(q) || s.md.includes(query));
    if (!items.length) { closeSlash(); return; }
    slashState = { items, idx: 0, start };
    slashEl.innerHTML = '<div class="sh">插入 · ↑↓ 选择 · Enter 确认</div>' + items.map((s, i) => `<div class="si ${i === 0 ? 'on' : ''}" data-i="${i}"><span class="sic">${s.icon}</span><span class="st">${s.name}</span><span class="sd">${esc(s.md)}</span></div>`).join('');
    const p = caretXY();
    const pane = $('#editPane').getBoundingClientRect();
    slashEl.style.left = Math.max(8, Math.min(p.left, pane.width - 280)) + 'px';
    slashEl.style.top = Math.max(8, Math.min(p.top, pane.height - 340)) + 'px';
    slashEl.classList.add('show');
    $$('.si', slashEl).forEach((el) => el.onmousedown = (e) => { e.preventDefault(); applySlash(+el.dataset.i); });
  }
  function closeSlash() { slashState = null; slashEl.classList.remove('show'); }
  function moveSlash(d) {
    if (!slashState) return;
    slashState.idx = (slashState.idx + d + slashState.items.length) % slashState.items.length;
    $$('.si', slashEl).forEach((el, i) => el.classList.toggle('on', i === slashState.idx));
  }
  function applySlash(i) {
    if (!slashState) return;
    const item = slashState.items[i];
    ta.setRangeText('', slashState.start, ta.selectionStart, 'end');
    closeSlash();
    CMDS[item.cmd]();
  }
  function checkSlash() {
    const pos = ta.selectionStart;
    const lineStart = ta.value.lastIndexOf('\n', pos - 1) + 1;
    const seg = ta.value.slice(lineStart, pos);
    const m = /^\/([\w\u4e00-\u9fff]*)$/.exec(seg);
    if (m) openSlash(m[1], lineStart); else closeSlash();
  }

  /* 图片：拖拽 / 粘贴 → Tauri 写入仓库 public/images/uploads 并插入相对路径 */
  function insertImages(files) {
    const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return false;
    if (window.__studioHooks && window.__studioHooks.uploadImageFile) {
      Promise.all(imgs.map((f) => window.__studioHooks.uploadImageFile(f))).then((results) => {
        const ok = results.filter(Boolean);
        const md = ok.map((r) => '![' + r.alt + '](' + r.webPath + ')').join('\n');
        if (md) { insertBlock(md + '\n'); toast('已保存 ' + ok.length + ' 张图片到仓库并插入路径'); }
      });
      return true;
    }
    const md = imgs.map((f) => { const url = URL.createObjectURL(f); const name = f.name.replace(/\.[^.]+$/, '') || '图片'; return '![' + name + '](' + url + ')'; }).join('\n');
    insertBlock(md + '\n');
    toast('已插入 ' + imgs.length + ' 张图片（预览模式使用本地临时地址）');
    return true;
  }

  /* ---------------- 发布进度（模拟） ---------------- */
  function siteDisplayName() {
    const c = window.__lumenConfig || window.LUMEN_DEFAULTS;
    return (c.site_url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }

  const PUB = [
    { icon: 'commit', t: '提交到本地仓库', d: 'git add + git commit' },
    { icon: 'push', t: '推送到 GitHub', d: 'git push origin main · 使用本机 SSH 密钥' },
    { icon: 'cloud', t: 'GitHub Actions 构建', d: 'Deploy to GitHub Pages · Deploy to Vercel' },
    { icon: 'globe', t: 'Vercel 部署上线', get d() { return siteDisplayName() + ' 更新'; } },
  ];
  const ICON = {
    commit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/></svg>',
    push: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 19V6M6 11l6-6 6 6"/><path d="M5 21h14"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  };
  let pubTimers = [];
  function renderPub(states, details) {
    $('#pubSteps').innerHTML = PUB.map((s, i) => {
      const st = states[i];
      const label = { done: '完成', run: '进行中…', wait: '等待', fail: '失败' }[st];
      return `<li class="${st}"><span class="ps-ic">${st === 'done' ? ICON.check : ICON[s.icon]}</span><span><div class="ps-t">${s.t}</div><div class="ps-d">${esc(details[i] || s.d)}</div></span><span class="ps-s">${label}</span></li>`;
    }).join('');
    const done = states.filter((s) => s === 'done').length;
    $('#pubBar').style.width = (done / PUB.length * 100 + (states.includes('run') ? 12 : 0)) + '%';
  }
  function pubSummary() {
    const d = state.doc;
    $('#pubSummary').innerHTML = `<span class="k">文件</span><code>${esc(d.dir + d.slug + '.' + d.ext)}</code><span class="k">标题</span><span>${esc(d.title || '无标题')}</span><span class="k">提交说明</span><code>content: 发布「${esc(d.title || '无标题')}」</code>`;
  }
  function openPublish(snapshot, dryRun) {
    if (!snapshot && window.__studioHooks && window.__studioHooks.runPublish) { window.__studioHooks.runPublish({ dryRun: !!dryRun }); return; }
    pubTimers.forEach(clearTimeout); pubTimers = [];
    pubSummary();
    $('#pubOverlay').classList.add('show');
    $('#pubOpen').style.display = 'none'; $('#pubDone').style.display = 'none';
    if (snapshot) {
      renderPub(['done', 'done', 'run', 'wait'], ['commit a3f9c21 · 1 个文件变更', 'origin/main ← a3f9c21 · HTTPS 令牌认证通过', '运行中 · 已用时 48 秒', '']);
      return;
    }
    const seq = [
      [['run', 'wait', 'wait', 'wait'], 0],
      [['done', 'run', 'wait', 'wait'], 900],
      [['done', 'done', 'run', 'wait'], 1900],
      [['done', 'done', 'done', 'run'], 4200],
      [['done', 'done', 'done', 'done'], 6000],
    ];
    seq.forEach(([st, t]) => pubTimers.push(setTimeout(() => {
      renderPub(st, st[3] === 'done' ? ['commit a3f9c21 · 1 个文件变更', 'origin/main ← a3f9c21 · SSH 认证通过', '两个工作流均成功', siteDisplayName() + ' 已更新'] : []);
      if (st.every((x) => x === 'done')) {
        $('#pubOpen').style.display = ''; $('#pubDone').style.display = '';
        state.doc.draft = false; refreshHead(); renderMeta();
        setSave('', '已发布 · 线上已更新');
      }
    }, t)));
  }

  let toastTimer;
  function toast(msg, type = 'info') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (type && type !== 'info' ? ' ' + type : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), type === 'error' ? 3600 : 2400);
  }

  /* ---------------- 事件绑定 ---------------- */
  $('#btnTheme').onclick = () => setTheme(state.theme === 'dark' ? 'light' : 'dark');
  $('#navNew').onclick = () => showView('new');
  $('#navEdit').onclick = () => showView('edit');
  $('#btnBack').onclick = () => showView('new');
  $$('.rail .rb[data-nav]').forEach((b) => { b.onclick = () => showView(b.dataset.nav); });
  $('#typeGrid').onclick = (e) => { const c = e.target.closest('.type-card'); if (c) setType(c.dataset.type); };
  $('#tplGrid').onclick = (e) => { const c = e.target.closest('.tpl'); if (c) { state.tpl = c.dataset.tpl; renderTemplates(); const t = TEMPLATES.find((x) => x.id === state.tpl); if (!$('#newCat').value) $('#newCat').placeholder = t.cat || '未分类'; renderNewSummary(); } };
  $('#newTitle').oninput = renderNewSummary;
  $('#newDir').onchange = renderNewSummary;
  $('#btnStart').onclick = () => startNew(false);
  $('#btnBlank').onclick = () => startNew(true);
  $('#recentList').onclick = (e) => { const li = e.target.closest('li'); if (li) { showView('edit'); toast('原型演示：打开「' + li.dataset.open + '」'); } };

  const dz = $('#dropZone');
  dz.onclick = () => $('#fileInput').click();
  $('#fileInput').onchange = (e) => readFiles(e.target.files);
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', (e) => readFiles(e.dataTransfer.files));
  $('#btnDemoImport').onclick = () => handleImport('imported-example.md', DEMO_IMPORT);
  window.addEventListener('dragover', (e) => { if (state.view === 'new') e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (state.view === 'new' && e.dataTransfer.files.length && !dz.contains(e.target)) { e.preventDefault(); readFiles(e.dataTransfer.files); } });

  $('#edTitle').oninput = (e) => { state.doc.title = e.target.value; renderMeta(); metaChanged(); };
  ta.addEventListener('input', () => { updateGutter(); updateAll(); markDirty(); checkSlash(); });
  ta.addEventListener('scroll', () => { $('#gutter').scrollTop = ta.scrollTop; syncPreview(); });
  ta.addEventListener('keyup', updateCursor); ta.addEventListener('click', () => { updateCursor(); });
  function syncPreview() {
    const pv = $('#preview');
    const ratio = ta.scrollTop / Math.max(1, ta.scrollHeight - ta.clientHeight);
    pv.scrollTop = ratio * (pv.scrollHeight - pv.clientHeight);
  }
  ta.addEventListener('keydown', (e) => {
    if (slashState) {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveSlash(1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveSlash(-1); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); applySlash(slashState.idx); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSlash(); return; }
    }
    if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); afterEdit(); }
  });
  ta.addEventListener('blur', () => setTimeout(closeSlash, 150));
  $('#toolbar').onclick = (e) => { const b = e.target.closest('.tb'); if (!b || !b.dataset.cmd) return; if (state.mode === 'rich' && richInst) { richInst.execCommand(b.dataset.cmd); return; } if (CMDS[b.dataset.cmd]) CMDS[b.dataset.cmd](); };
  $('#imgInput').onchange = (e) => insertImages(e.target.files);
  const ep = $('#editPane');
  ep.addEventListener('dragover', (e) => { if (Array.from(e.dataTransfer.items || []).some((i) => i.kind === 'file')) { e.preventDefault(); $('#imgDrop').classList.add('show'); } });
  ep.addEventListener('dragleave', (e) => { if (!ep.contains(e.relatedTarget)) $('#imgDrop').classList.remove('show'); });
  ep.addEventListener('drop', (e) => {
    e.preventDefault(); $('#imgDrop').classList.remove('show');
    const fs = e.dataTransfer.files;
    const md = Array.from(fs).find((x) => /\.(md|mdx)$/i.test(x.name));
    if (md) { const r = new FileReader(); r.onload = () => { handleImport(md.name, String(r.result)); showView('new'); }; r.readAsText(md); return; }
    insertImages(fs);
  });
  ta.addEventListener('paste', (e) => { const fs = Array.from(e.clipboardData.files || []); if (fs.some((f) => f.type.startsWith('image/'))) { e.preventDefault(); insertImages(fs); } });

  $('#modeSeg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.mode === 'focus') toggleFocus(); else { if (state.focus) toggleFocus(false); setMode(b.dataset.mode); } };
  $('#btnPanel').onclick = () => togglePanel();
  $('#sideTabs').onclick = (e) => { const b = e.target.closest('button'); if (b) selectTab(b.dataset.tab); };
  $('#stKeys').onclick = () => { togglePanel(true, 'keys'); };
  $('#toc').onclick = (e) => {
    const a = e.target.closest('a'); if (!a) return; e.preventDefault();
    $$('#toc a').forEach((x) => x.classList.toggle('cur', x === a));
    const h = document.getElementById(a.dataset.h); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const text = a.textContent;
    const lines = ta.value.split('\n');
    const idx = lines.findIndex((l) => /^#{1,4}\s/.test(l) && l.replace(/^#{1,4}\s+/, '').trim() === text.trim());
    if (idx >= 0) { const pos = lines.slice(0, idx).join('\n').length + (idx ? 1 : 0); ta.setSelectionRange(pos, pos); const lh = parseFloat(getComputedStyle(ta).lineHeight); ta.scrollTop = Math.max(0, idx * lh - 60); updateGutter(); }
  };
  $('#preview').addEventListener('scroll', () => {
    const pv = $('#preview'); const top = pv.getBoundingClientRect().top + 30;
    let cur = null;
    headings.forEach((h) => { const el = document.getElementById(h.id); if (el && el.getBoundingClientRect().top <= top) cur = h.id; });
    $$('#toc a').forEach((x) => x.classList.toggle('cur', x.dataset.h === cur));
  });

  $('#btnDraft').onclick = () => {
    if (state.view !== 'edit') { toast('请先打开一篇笔记'); return; }
    state.doc.draft = true; refreshHead(); renderMeta();
    setSave('', '草稿已保存到本地仓库 · 未推送');
    $('#stSave').textContent = '草稿已保存（draft: true）';
    histLog('保存草稿');
    toast('已保存为草稿：写入本地文件并提交，不会推送');
  };
  $('#btnPublish').onclick = () => { if (state.view !== 'edit') showView('edit'); openPublish(false); };
  $('#pubClose').onclick = $('#pubBg').onclick = $('#pubDone').onclick = () => { $('#pubOverlay').classList.remove('show'); };
  $('#pubOpen').onclick = () => toast('原型演示：将在浏览器打开线上文章页');

  $('#fabCore').onclick = () => $('#fab').classList.toggle('open');
  $$('#fab .sat').forEach((b) => b.onclick = () => { $('#fab').classList.remove('open'); const f = b.dataset.fab; if (f === 'toc') togglePanel(true, 'toc'); if (f === 'image') CMDS.image(); if (f === 'focus') toggleFocus(); });

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { if ($('#pubOverlay').classList.contains('show')) $('#pubOverlay').classList.remove('show'); else if ($('#wizardOverlay') && $('#wizardOverlay').classList.contains('show')) $('#wizardOverlay').classList.remove('show'); else if (findBar && findBar.classList.contains('show')) closeFindBar(); else if (richInst && richInst.isSlashOpen()) richInst.closeSlash(); else if (slashState) closeSlash(); else if (state.focus) toggleFocus(false); return; }
    if (!mod) return;
    const k = e.key.toLowerCase();
    if (k === 's') { e.preventDefault(); $('#btnDraft').click(); }
    else if (k === 'p' && e.shiftKey) { e.preventDefault(); $('#btnPublish').click(); }
    else if (k === 'b' && document.activeElement === ta) { e.preventDefault(); CMDS.bold(); }
    else if (k === 'i' && document.activeElement === ta) { e.preventDefault(); CMDS.italic(); }
    else if (k === 'k' && document.activeElement === ta) { e.preventDefault(); CMDS.link(); }
    else if (k === '1') { e.preventDefault(); setMode('split'); }
    else if (k === '2') { e.preventDefault(); setMode('edit'); }
    else if (k === '3') { e.preventDefault(); setMode('preview'); }
    else if (k === '4') { e.preventDefault(); setMode('rich'); }
    else if (k === 'f' && e.shiftKey) { e.preventDefault(); toggleFocus(); }
    else if (k === 'f' && !e.shiftKey && state.view === 'edit') { e.preventDefault(); if (state.mode === 'rich') { setMode('split'); toast('已切换至 Markdown 源码模式进行查找替换'); } openFindBar(); }
    else if (k === 'l' && e.shiftKey) { e.preventDefault(); setTheme(state.theme === 'dark' ? 'light' : 'dark'); }
    else if (e.key === '\\') { e.preventDefault(); togglePanel(); }
  });


  /* ---------------- v0.2 查找替换 & 拖拽提示 ---------------- */
  const findBar = $('#findBar');
  const findInput = $('#findInput');
  const replaceInput = $('#replaceInput');
  const findCount = $('#findCount');
  let findMatches = [];
  let findIdx = -1;

  function recomputeFind(jumpFirst) {
    if (!findInput || !ta) return;
    const q = findInput.value;
    findMatches = [];
    if (q) {
      const hay = ta.value.toLowerCase();
      const needle = q.toLowerCase();
      let pos = 0;
      while ((pos = hay.indexOf(needle, pos)) !== -1) {
        findMatches.push([pos, pos + needle.length]);
        pos += Math.max(1, needle.length);
      }
    }
    if (!findMatches.length) {
      findIdx = -1;
      if (findCount) findCount.textContent = '0 / 0';
      return;
    }
    if (jumpFirst || findIdx < 0 || findIdx >= findMatches.length) findIdx = 0;
    selectFindMatch();
  }

  function selectFindMatch() {
    if (!findMatches.length || findIdx < 0) return;
    const [start, end] = findMatches[findIdx];
    ta.focus();
    ta.setSelectionRange(start, end);
    if (findCount) findCount.textContent = (findIdx + 1) + ' / ' + findMatches.length;
  }

  function openFindBar() {
    if (!findBar) return;
    findBar.classList.add('show');
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (sel && !sel.includes('\n') && sel.length <= 60) findInput.value = sel;
    findInput.focus();
    findInput.select();
    recomputeFind(true);
  }

  function closeFindBar() {
    if (!findBar) return;
    findBar.classList.remove('show');
    ta.focus();
  }

  const btnFind = $('#btnFind');
  if (btnFind) btnFind.onclick = openFindBar;
  // 预览代码块一键复制 & 编辑器-预览比例同步滚动
  document.addEventListener('click', (e) => {
    const cp = e.target && e.target.closest('.code-copy-btn');
    if (!cp) return;
    const pre = cp.closest('pre');
    const code = pre && pre.querySelector('code');
    if (code && navigator.clipboard) {
      navigator.clipboard.writeText(code.textContent || '');
      toast('已复制代码块内容', 'success');
    }
  });
  let syncingScroll = false;
  const pvPane = $('#previewPane') || $('.preview');
  if (ta && pvPane) {
    ta.addEventListener('scroll', () => {
      if (syncingScroll || state.mode !== 'split') return;
      const maxTa = ta.scrollHeight - ta.clientHeight;
      const maxPv = pvPane.scrollHeight - pvPane.clientHeight;
      if (maxTa > 0 && maxPv > 0) {
        syncingScroll = true;
        pvPane.scrollTop = (ta.scrollTop / maxTa) * maxPv;
        requestAnimationFrame(() => { syncingScroll = false; });
      }
    });
  }
  if (findInput) {
    findInput.addEventListener('input', () => recomputeFind(true));
    findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!findMatches.length) return;
        findIdx = (findIdx + (e.shiftKey ? -1 : 1) + findMatches.length) % findMatches.length;
        selectFindMatch();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeFindBar();
      }
    });
    $('#findNext').onclick = () => { if (!findMatches.length) return; findIdx = (findIdx + 1) % findMatches.length; selectFindMatch(); };
    $('#findPrev').onclick = () => { if (!findMatches.length) return; findIdx = (findIdx - 1 + findMatches.length) % findMatches.length; selectFindMatch(); };
    $('#findClose').onclick = closeFindBar;
    $('#replaceOne').onclick = () => {
      if (!findMatches.length || findIdx < 0) return;
      const [start, end] = findMatches[findIdx];
      const rep = replaceInput.value;
      ta.setRangeText(rep, start, end, 'end');
      ta.dispatchEvent(new Event('input'));
      recomputeFind(false);
      toast('已替换 1 处', 'success');
    };
    $('#replaceAll').onclick = () => {
      const q = findInput.value;
      if (!q || !findMatches.length) return;
      const rep = replaceInput.value;
      const count = findMatches.length;
      const escaped = q.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
      ta.value = ta.value.replace(new RegExp(escaped, 'gi'), rep);
      ta.dispatchEvent(new Event('input'));
      recomputeFind(true);
      toast('已全部替换 ' + count + ' 处', 'success');
    };
  }

  const edBody = $('#edBody');
  const edDropOverlay = $('#edDropOverlay');
  if (edBody && edDropOverlay) {
    let dragDepth = 0;
    edBody.addEventListener('dragenter', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        dragDepth++;
        edDropOverlay.classList.add('show');
      }
    });
    edBody.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) edDropOverlay.classList.remove('show');
    });
    edBody.addEventListener('drop', () => {
      dragDepth = 0;
      edDropOverlay.classList.remove('show');
    });
  }

  /* ---------------- 启动 ---------------- */
  const params = new URLSearchParams(location.search);
  let savedTheme = null; try { savedTheme = localStorage.getItem('proto-theme'); } catch (e) {}
  setTheme(params.get('theme') || savedTheme || 'light');
  renderRecent();
  setType('notes');
  loadDoc(state.doc);
  const v = params.get('view') || (location.hash === '#edit' ? 'edit' : 'new');
  showView(v);
  togglePanel(true);
  if (params.get('side')) { togglePanel(true, params.get('side')); }
  let savedMode = null; try { savedMode = localStorage.getItem('lumenhud-editor-mode'); } catch (e) {}
  const initMode = params.get('mode') || savedMode;
  if (initMode && ['split', 'edit', 'preview', 'rich'].includes(initMode)) setMode(initMode, { silent: true, persist: !params.get('mode') });
  if (params.get('import') === 'demo') handleImport('imported-example.md', DEMO_IMPORT);
  if (params.get('slash') === '1') { ta.focus(); const i = ta.value.indexOf('## 待办'); ta.setSelectionRange(i, i); ta.setRangeText('/', i, i, 'end'); ta.setSelectionRange(i + 1, i + 1); checkSlash(); }
  if (params.get('publish')) openPublish(params.get('publish') === 'snapshot');
  if (params.get('find') === '1') openFindBar();
  if (params.get('lightbox') === '1') {
    setTimeout(() => {
      const firstImg = document.querySelector('.preview img');
      if (firstImg) firstImg.click();
    }, 180);
  }
  setSave('', v === 'edit' ? '已自动保存 · 11:26:08' : '本地仓库已同步 · 刚刚拉取');
  window.__proto = { SAMPLE_BODIES, state, setMode, getRichEditor: () => richInst, renderMarkdown, showView, loadDoc, refreshHead, renderMeta, renderPub, pubSummary, setSave, setTheme, toast, setType, renderDirs, renderRecent, CATS, DIRS, ALL_TAGS, RECENT, openPublish };
})();
