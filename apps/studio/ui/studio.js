/* ===== LumenHUD Studio · Tauri 2 后端桥接与全功能工作台 ===== */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tauriCore = window.__TAURI__ && window.__TAURI__.core;
  const tauriEvent = window.__TAURI__ && window.__TAURI__.event;
  const tauriDialog = window.__TAURI__ && window.__TAURI__.dialog;
  const tauriOpener = window.__TAURI__ && window.__TAURI__.opener;
  const isTauri = !!(tauriCore && typeof tauriCore.invoke === 'function');
  async function invoke(cmd, args) { if (!isTauri) throw new Error('PREVIEW_MODE'); return await tauriCore.invoke(cmd, args || {}); }
  const proto = () => window.__proto;

  const PREVIEW_ARTICLES = [
  {
    "relPath": "src/content/logs/2026-01-03-setup-example.md",
    "collection": "logs",
    "title": "工作日志 · 用 LumenHUD 搭起示例站",
    "description": "克隆框架、修改站点配置、本地预览并准备部署的记录。",
    "category": "日常记录",
    "tags": [
      "博客",
      "Astro",
      "示例"
    ],
    "pubDate": "2026-01-03T21:30:00+08:00",
    "updatedDate": "",
    "draft": false,
    "pinned": false,
    "sample": true,
    "mood": "🙂",
    "hours": 2.0,
    "source": "local",
    "modifiedAt": "2026-01-03",
    "wordCount": 205,
    "sitePath": "/logs/2026-01-03-setup-example/"
  },
  {
    "relPath": "src/content/notes/fastq-and-phred.md",
    "collection": "notes",
    "title": "FASTQ 格式与 Phred 质量值：读懂每一条 read",
    "description": "从四行结构到 Phred+33 编码，一次搞清楚测序数据最基础的格式，以及如何快速做质控。",
    "category": "测序数据基础",
    "tags": [
      "FASTQ",
      "质量控制",
      "入门"
    ],
    "pubDate": "2026-11-18",
    "updatedDate": "",
    "draft": false,
    "pinned": false,
    "sample": true,
    "mood": "",
    "hours": "",
    "source": "local",
    "modifiedAt": "2026-11-18",
    "wordCount": 744,
    "sitePath": "/notes/fastq-and-phred/"
  },
  {
    "relPath": "src/content/notes/sequence-alignment-dp.md",
    "collection": "notes",
    "title": "序列比对入门：从 Needleman–Wunsch 到 Smith–Waterman",
    "description": "用动态规划理解全局比对与局部比对，附 30 行 Python 实现和打分矩阵推导。",
    "category": "算法",
    "tags": [
      "序列比对",
      "动态规划",
      "Python"
    ],
    "pubDate": "2026-11-24",
    "updatedDate": "2026-12-02",
    "draft": false,
    "pinned": false,
    "sample": true,
    "mood": "",
    "hours": "",
    "source": "local",
    "modifiedAt": "2026-12-02",
    "wordCount": 668,
    "sitePath": "/notes/sequence-alignment-dp/"
  }
];

  const PREVIEW_SYNC = {
    localSha: 'a3f9c21e88b1234567890abcdef1234567890abc', localShortSha: 'a3f9c21',
    githubMainSha: 'a3f9c21e88b1234567890abcdef1234567890abc', githubShortSha: 'a3f9c21',
    vercelProdSha: '9b4e10d77a9876543210fedcba9876543210fedc', vercelShortSha: '9b4e10d',
    vercelState: 'READY', vercelUrl: 'example.com',
    gitStatus: { branch: 'main', ahead: 0, behind: 0, changedFiles: ['M src/content/notes/fastq-and-phred.md'], isClean: false },
    localMatchesGithub: false, githubMatchesVercel: false, allSynced: false,
    summaryText: '本地有 1 个未提交改动；Vercel 线上停留在 9b4e10d，可一键并行发布对齐'
  };

  const DEFAULTS = window.LUMEN_DEFAULTS;
  let cachedSettings = null;
  const cfg = () => Object.assign({}, DEFAULTS, cachedSettings || {});
  const repoSlug = () => cfg().repo_owner + '/' + cfg().repo_name;
  const siteLabel = () => String(cfg().site_url || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const CONFIG_KEYS = ['repo_owner', 'repo_name', 'clone_dir_name', 'site_title', 'site_url', 'github_pages_url', 'git_author_name', 'git_author_email', 'vercel_project_id', 'vercel_project_name', 'vercel_team_id'];
  let cachedCredentials = { has_github_token: false, has_vercel_token: false };

  function configInput(prefix, key) { return document.getElementById(prefix + '_' + key); }
  function collectConfig(prefix, base) {
    const next = Object.assign({}, base || cfg());
    CONFIG_KEYS.forEach((key) => {
      const el = configInput(prefix, key);
      if (el) next[key] = el.value.trim();
    });
    next.site_title = next.site_title || DEFAULTS.site_title;
    next.git_author_name = next.git_author_name || DEFAULTS.git_author_name;
    next.clone_dir_name = next.clone_dir_name || DEFAULTS.clone_dir_name;
    return next;
  }
  function fillConfig(prefix, s) {
    CONFIG_KEYS.forEach((key) => {
      const el = configInput(prefix, key);
      if (el) el.value = s[key] ?? '';
    });
  }
  function applySiteConfig() {
    const s = cfg();
    window.__lumenConfig = s;
    document.title = 'LumenHUD Studio · ' + s.site_title;
    const bt = document.querySelector('.brand .bt');
    if (bt) bt.textContent = s.site_title;
    $('.tb-title').textContent = 'LumenHUD Studio · ' + s.site_title;
    $('#scGhSub').textContent = repoSlug();
    $('#scVcSub').textContent = siteLabel() + ' · ' + s.vercel_project_name;
$('#libSubtitle').dataset.default = '同步显示 ' + siteLabel() + ' 对应博客中的全部学习笔记与工作日志';
    if ($('#libSubtitle').textContent.startsWith('同步显示')) $('#libSubtitle').textContent = $('#libSubtitle').dataset.default;
    $('#pubSyncSummary').textContent = cachedSettings && $('#pubSyncSummary').textContent.startsWith('对比') ? '对比本地仓库、GitHub main 与 ' + siteLabel() + ' 线上生产部署版本' : $('#pubSyncSummary').textContent;
    $('#pubSub').textContent = '校验并变基提交 → 并行推送 GitHub main 与 Vercel 增量部署 → 核验 ' + siteLabel();
    $('#setRepoPath').placeholder = ['例如 D:', 'Blog', s.clone_dir_name].join(String.fromCharCode(92));
    $('#wizRepoPath').placeholder = $('#setRepoPath').placeholder;
  }
  let cachedArticles = [];
  let cachedLastLiveUrl = window.LUMEN_DEFAULTS.site_url;

  function currentRelPath() {
    const d = proto().state.doc;
    const dir = (d.dir || (d.kind === 'logs' ? 'src/content/logs/' : 'src/content/notes/')).replace(/\/+$/, '');
    return dir + '/' + d.slug + '.' + (d.ext || 'md');
  }

  function docToFrontmatter(d, forceDraft) {
    return {
      title: d.title || '无标题笔记',
      description: d.description ?? d.desc ?? '',
      pubDate: d.pubDate || new Date().toISOString().slice(0, 10),
      updatedDate: d.updatedDate || null,
      category: d.category || d.cat || '未分类',
      tags: Array.isArray(d.tags) ? d.tags : [],
      draft: typeof forceDraft === 'boolean' ? forceDraft : !!d.draft,
      pinned: !!d.pinned,
      sample: !!d.sample,
      mood: d.mood ? d.mood : null,
      hours: d.hours !== '' && d.hours !== null && d.hours !== undefined ? Number(d.hours) : null,
      source: typeof d.source === 'string' ? d.source : 'local'
    };
  }

  async function saveCurrentDoc(forceDraft) {
    if (!isTauri) return false;
    const p = proto();
    const d = p.state.doc;
    const relPath = currentRelPath();
    const fm = docToFrontmatter(d, forceDraft);
    try {
      const saved = await invoke('write_article', { relPath, frontmatter: fm, body: d.body || '' });
      d.draft = saved.frontmatter.draft;
      p.refreshHead();
      p.renderMeta();
      const t = new Date().toTimeString().slice(0, 8);
      p.setSave('', (d.draft ? '已保存草稿' : '已保存到本地仓库') + ' · ' + t);
      return true;
    } catch (e) {
      p.toast('保存失败：' + e);
      return false;
    }
  }

  async function openArticleByRelPath(relPath) {
    const p = proto();
    if (!isTauri) {
      const found = PREVIEW_ARTICLES.find((a) => a.relPath === relPath);
      if (found) {
        const parts = found.relPath.split('/');
        const fname = parts.pop();
        p.loadDoc({
          kind: found.collection, dir: parts.join('/') + '/', slug: fname.replace(/\.mdx?$/, ''),
          ext: fname.endsWith('.mdx') ? 'mdx' : 'md', title: found.title, description: found.description,
          cat: found.category, category: found.category, pubDate: found.pubDate, updatedDate: found.updatedDate || '',
          tags: found.tags.slice(), draft: found.draft, pinned: !!found.pinned, sample: !!found.sample,
          mood: found.mood || '', hours: found.hours ?? '', source: found.source || 'local', cover: '',
          body: p.SAMPLE_BODIES[found.relPath] || ''
        });
        p.showView('edit'); p.toast('已打开「' + found.title + '」');
      }
      return;
    }
    try {
      const detail = await invoke('open_article', { relPath });
      const parts = detail.relPath.split('/');
      const fname = parts.pop() || 'note.md';
      const dir = parts.join('/') + '/';
      const m = fname.match(/^(.*)\.(mdx|md)$/i);
      const fm = detail.frontmatter;
      p.loadDoc({
        kind: detail.collection, title: fm.title || fname, description: fm.description || '',
        pubDate: fm.pubDate || '', updatedDate: fm.updatedDate || '', category: fm.category || '未分类', sample: !!fm.sample,
        tags: fm.tags || [], draft: !!fm.draft, pinned: !!fm.pinned, mood: fm.mood || '',
        hours: fm.hours ?? '', source: typeof fm.source === 'string' ? fm.source : 'local', dir,
        slug: m ? m[1] : fname, ext: m ? m[2].toLowerCase() : 'md', body: detail.body || ''
      });
      p.showView('edit');
      loadArticleHistory(relPath);
    } catch (e) { p.toast('打开文章失败：' + e); }
  }

  async function loadArticleHistory(relPath) {
    if (!isTauri) return;
    try {
      const logs = await invoke('get_article_history', { relPath });
      const ul = $('#hist');
      if (ul && logs.length) {
        ul.innerHTML = logs.map((l) => '<li><span class="ht">' + esc(l.date) + '</span><span>' + esc(l.message) + ' (' + esc(l.shortSha) + ')</span></li>').join('');
      }
    } catch (_) {}
  }

  async function loadAndRenderLibrary() {
    let items = PREVIEW_ARTICLES;
    if (isTauri) { try { items = await invoke('get_articles'); } catch (_) { items = []; } }
    cachedArticles = items;
    const catSel = $('#libFilterCat');
    const prevCat = catSel.value || 'all';
    const cats = Array.from(new Set(items.map((a) => a.category).filter(Boolean))).sort();
    catSel.innerHTML = '<option value="all">全部分类</option>' + cats.map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    if (cats.includes(prevCat)) catSel.value = prevCat;
    renderLibraryGrid();
  }

  function renderLibraryGrid() {
    const q = ($('#libSearch').value || '').trim().toLowerCase();
    const col = $('#libFilterCol').value;
    const dr = $('#libFilterDraft').value;
    const cat = $('#libFilterCat').value;
    const filtered = cachedArticles.filter((a) => {
      if (col !== 'all' && a.collection !== col) return false;
      if (dr === 'draft' && !a.draft) return false;
      if (dr === 'published' && a.draft) return false;
      if (cat !== 'all' && a.category !== cat) return false;
      if (q) {
        const hay = (a.title + ' ' + a.description + ' ' + a.category + ' ' + (a.tags || []).join(' ') + ' ' + a.relPath).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sortEl = $('#libSort');
    const sortBy = sortEl ? sortEl.value : 'recent';
    filtered.sort((a, b) => {
      if (sortBy === 'title') return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
      if (sortBy === 'words') return (b.wordCount || 0) - (a.wordCount || 0);
      return String(b.modifiedAt || b.pubDate || '').localeCompare(String(a.modifiedAt || a.pubDate || ''));
    });
    $('#libSubtitle').textContent = '共 ' + cachedArticles.length + ' 篇（当前筛选 ' + filtered.length + ' 篇）· ' + repoSlug();
    const grid = $('#libGrid');
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-state"><div class="es-title">没有符合条件的文章</div><div class="es-sub">可清空搜索词与筛选条件，或直接新建一篇笔记。</div><button class="btn" id="btnResetLibFilter">清除筛选条件</button></div>';
      const resetBtn = $('#btnResetLibFilter');
      if (resetBtn) resetBtn.onclick = () => { $('#libSearch').value = ''; $('#libFilterCol').value = 'all'; $('#libFilterDraft').value = 'all'; $('#libFilterCat').value = 'all'; if ($('#libSort')) $('#libSort').value = 'recent'; renderLibraryGrid(); };
      return;
    }
    grid.innerHTML = filtered.map((a) => {
      const tagsHtml = (a.tags || []).slice(0, 5).map((t) => '<span class="pill">#' + esc(t) + '</span>').join('');
      return '<div class="glass hud-corners article-card" data-open-path="' + esc(a.relPath) + '">' +
        '<div class="ac-top">' +
          '<span class="pill ' + a.collection + '">' + (a.collection === 'notes' ? '学习笔记' : '工作日志') + '</span>' +
          '<span class="pill">' + esc(a.category || '未分类') + '</span>' +
          (a.draft ? '<span class="pill draft">草稿</span>' : '<span class="pill ok">已发布</span>') +
          (a.pinned ? '<span class="pill">置顶</span>' : '') +
        '</div>' +
        '<div class="ac-title">' + esc(a.title) + '</div>' +
        '<div class="ac-desc">' + esc(a.description || a.excerpt || '暂无摘要') + '</div>' +
        '<div class="ac-tags">' + tagsHtml + '</div>' +
        '<div class="ac-foot"><span>' + esc(a.modifiedAt || a.pubDate || '') + ' · ' + (a.wordCount || 0) + ' 字</span><span style="font-family:var(--mono);font-size:10.5px">' + esc(a.relPath.replace(/^src\/content\//, '')) + '</span></div>' +
      '</div>';
    }).join('');
    grid.querySelectorAll('[data-open-path]').forEach((card) => { card.onclick = () => openArticleByRelPath(card.dataset.openPath); });
  }

  const imgDataUrlCache = new Map();
  const MAX_IMG_CACHE = 80;
  async function resolveImageUrl(rawSrc) {
    if (!rawSrc || /^data:|^https?:|^blob:/i.test(rawSrc)) return rawSrc;
    if (!isTauri) {
      if (rawSrc.startsWith('/images/uploads/')) return 'assets/' + rawSrc.split('/').pop();
      return rawSrc;
    }
    const customImageDir = (cfg().image_dir || 'public/images/uploads').replace(/^public/, '');
    const relPath = (rawSrc.startsWith('/images/') || (customImageDir && customImageDir !== '/' && rawSrc.startsWith(customImageDir.replace(/\/?$/, '/')))) ? ('public' + rawSrc) : rawSrc.replace(/^\/+/, '');
    if (imgDataUrlCache.has(relPath)) return imgDataUrlCache.get(relPath);
    try {
      const u = await invoke('get_image_preview', { relPath });
      if (imgDataUrlCache.size >= MAX_IMG_CACHE) {
        const oldest = imgDataUrlCache.keys().next().value;
        imgDataUrlCache.delete(oldest);
      }
      imgDataUrlCache.set(relPath, u);
      return u;
    } catch (_) {
      return rawSrc;
    }
  }

  async function loadAndRenderImages() {
    const grid = $('#imgGrid');
    let imgs = [];
    if (isTauri) { try { imgs = await invoke('get_images'); } catch (_) { imgs = []; } }
    else {
      imgs = [
        { relPath: 'public/images/uploads/volcano-plot.svg', webPath: 'assets/volcano-plot.svg', name: 'volcano-plot.svg', sizeBytes: 3859, modifiedAt: '2026-01-03 10:12', referencedBy: [] },
        { relPath: 'public/images/avatar/lumen-avatar.svg', webPath: 'assets/lumen-avatar.svg', name: 'lumen-avatar.svg', sizeBytes: 1200, modifiedAt: '2026-01-03 10:12', referencedBy: ['站点头像'] },
        { relPath: 'public/images/uploads/sequencing-workflow.svg', webPath: 'assets/sequencing-workflow.svg', name: 'sequencing-workflow.svg', sizeBytes: 2000, modifiedAt: '2026-01-03 10:12', referencedBy: [] }
      ];
    }
    $('#imgSubtitle').textContent = '共发现 ' + imgs.length + ' 张仓库图片 · 点击任意缩略图即可灯箱放大查看，或一键复制 Markdown 路径';
    if (!imgs.length) {
      grid.innerHTML = '<div class="glass panel-box" style="grid-column:1/-1;text-align:center;color:var(--ink-2)">仓库 public/images/ 暂无图片，点击右上角上传。</div>';
      return;
    }
    grid.innerHTML = imgs.slice(0, 60).map((im, idx) => {
      const md = '![' + im.name.replace(/\.[^.]+$/, '') + '](' + im.webPath + ')';
      return '<div class="glass img-card">' +
        '<div class="img-thumb" title="点击打开灯箱放大查看"><img id="imgThumb_' + idx + '" loading="lazy" src="' + (isTauri ? '' : esc(im.webPath)) + '" alt="' + esc(im.name.replace(/\.[^.]+$/, '')) + '" data-name="' + esc(im.name) + '" data-md-path="' + esc(im.webPath) + '" data-size="' + (im.sizeBytes / 1024).toFixed(1) + ' KB"></div>' +
        '<div class="img-name" title="' + esc(im.relPath) + '">' + esc(im.name) + '</div>' +
        '<div class="img-meta"><span>' + (im.sizeBytes / 1024).toFixed(1) + ' KB</span><span>被引用 ' + (im.referencedBy || []).length + ' 次</span></div>' +
        '<button class="btn" data-copy-md="' + esc(md) + '" style="font-size:11.5px;padding:5px 8px">复制 Markdown 路径</button>' +
      '</div>';
    }).join('');
    grid.querySelectorAll('[data-copy-md]').forEach((b) => {
      b.onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copyMd); proto().toast('已复制：' + b.dataset.copyMd); };
    });
    if (isTauri) {
      const visible = imgs.slice(0, 60);
      let cursor = 0;
      const worker = async () => {
        while (cursor < visible.length) {
          const idx = cursor++;
          const im = visible[idx];
          const u = await resolveImageUrl('/' + im.relPath.replace(/^public\//, ''));
          const el = $('#imgThumb_' + idx);
          if (el && u) el.src = u;
        }
      };
      Promise.all([worker(), worker(), worker(), worker()]);
    }
  }

  async function loadAndRenderDaily() {
    let data = {
      localDigest: { date: '2026-12-30', items: [{ title: 'Single-cell foundation models benchmarked across 40 tissues', source: 'bioRxiv' }, { title: 'Long-read structural variant calling with pangenome graphs', source: 'bioRxiv' }, { title: 'Fast spatial transcriptomics deconvolution in Rust', source: 'bioRxiv' }] },
      runs: [{ id: 1, name: 'Daily Bioinfo Digest', status: 'completed', conclusion: 'success', headSha: 'a3f9c21', updatedAt: '2026-12-30 12:04' }]
    };
    if (isTauri) { try { data = await invoke('get_daily_digest_info'); } catch (e) { proto().toast('读取每日快报状态失败：' + e); } }
    const runs = data.runs || [];
    $('#dailyRunCount').textContent = runs.length + ' 条';
    $('#dailyRuns').innerHTML = runs.length ? runs.map((r) =>
      '<li class="run-item"><div class="ri-left"><span class="ri-name">' + esc(r.name) + '</span><span class="ri-sub">' + esc((r.headSha || '').slice(0, 7)) + ' · ' + esc(r.updatedAt || '') + '</span></div><span class="pill ' + (r.conclusion === 'success' ? 'ok' : r.status === 'in_progress' ? 'draft' : 'warn') + '">' + esc(r.conclusion || r.status) + '</span></li>'
    ).join('') : '<li class="run-item">暂无 Actions 记录</li>';
    const digest = data.localDigest || {};
    const items = Array.isArray(digest.items) ? digest.items : [];
    $('#dailyDateBadge').textContent = digest.date || (items.length + ' 条');
    $('#dailyItems').innerHTML = items.length ? items.slice(0, 10).map((it, i) =>
      '<li class="run-item"><div class="ri-left"><span class="ri-name">' + (i + 1) + '. ' + esc(it.title || it.titleZh || '快报条目') + '</span><span class="ri-sub">' + esc(it.source || it.journal || '') + '</span></div></li>'
    ).join('') : '<li class="run-item">本地仓库尚无 src/data/daily-digest.json</li>';
  }

  async function loadAndRenderSync(doFetch) {
    let st = PREVIEW_SYNC;
    if (!isTauri) {
      st = Object.assign({}, PREVIEW_SYNC, { vercelUrl: siteLabel() });
    }
    let deployRuns = { pages: [{ name: 'Deploy to GitHub Pages', status: 'completed', conclusion: 'success', headSha: 'a3f9c21', updatedAt: '2026-12-30 11:18' }], vercel: [{ name: 'Deploy to Vercel', status: 'completed', conclusion: 'success', headSha: '9b4e10d', updatedAt: '2026-12-29 18:40' }] };
    if (isTauri) {
      try {
        st = await invoke('sync_status', { doFetch: !!doFetch });
        deployRuns = await invoke('get_deploy_runs').catch(() => ({ pages: [], vercel: [] }));
      } catch (e) { proto().toast('同步状态检查失败：' + e); return; }
    }
    $('#pubSyncSummary').textContent = st.summaryText || '';
    $('#scLocalSha').textContent = st.localShortSha || '-------';
    $('#scLocalPill').textContent = st.gitStatus.isClean ? '工作区干净' : (st.gitStatus.changedFiles.length + ' 个未提交');
    $('#scLocalPill').className = 'pill ' + (st.gitStatus.isClean ? 'ok' : 'draft');
    $('#scLocalSub').textContent = '分支 ' + st.gitStatus.branch + ' · 领先 ' + st.gitStatus.ahead + ' / 落后 ' + st.gitStatus.behind;
    $('#scGhSha').textContent = st.githubShortSha || '未获取';
    $('#scGhPill').textContent = st.localMatchesGithub ? '与本地一致' : '待同步';
    $('#scGhPill').className = 'pill ' + (st.localMatchesGithub ? 'ok' : 'draft');
    $('#scVcSha').textContent = st.vercelShortSha || '未配置令牌';
    $('#scVcPill').textContent = st.githubMatchesVercel ? '线上已对齐' : (st.vercelState || '待发布');
    $('#scVcPill').className = 'pill ' + (st.githubMatchesVercel ? 'ok' : 'draft');
    $('#scVcSub').textContent = st.vercelUrl ? ('线上域名 ' + st.vercelUrl) : siteLabel() + ' · 配置 Vercel 令牌后可比对';
    $('#tbSyncLabel').textContent = '本地 ' + st.localShortSha + ' · GitHub ' + (st.githubShortSha || '--') + ' · 线上 ' + (st.vercelShortSha || '--');
    $('#tbSyncDot').className = 'sync-dot' + (st.allSynced ? '' : ' warn');
    const changed = st.gitStatus.changedFiles || [];
    $('#pubChangedCount').textContent = changed.length + ' 个文件';
    $('#pubChangedList').innerHTML = changed.length ? changed.map((f) => '<li class="run-item"><span class="ri-sub">' + esc(f) + '</span></li>').join('') : '<li class="run-item"><span class="ri-sub">工作区干净，无未提交改动</span></li>';
    const allRuns = (deployRuns.vercel || []).concat(deployRuns.pages || []).slice(0, 6);
    $('#pubActionRuns').innerHTML = allRuns.length ? allRuns.map((r) =>
      '<li class="run-item"><div class="ri-left"><span class="ri-name">' + esc(r.name) + '</span><span class="ri-sub">' + esc((r.headSha || '').slice(0, 7)) + ' · ' + esc(r.updatedAt || '') + '</span></div><span class="pill ' + (r.conclusion === 'success' ? 'ok' : 'draft') + '">' + esc(r.conclusion || r.status) + '</span></li>'
    ).join('') : '<li class="run-item"><span class="ri-sub">暂无部署记录</span></li>';
  }

  async function loadAndRenderSettings() {
    let s = cachedSettings || Object.assign({}, DEFAULTS, { repo_path: ['%USERPROFILE%', 'Documents', DEFAULTS.clone_dir_name].join('/') });
    let cred = { has_github_token: false, has_vercel_token: false, backend: 'Windows 凭据管理器 (Credential Manager)' };
    if (isTauri) { try { s = await invoke('get_settings'); cred = await invoke('get_credential_status'); } catch (_) {} }
    cachedSettings = Object.assign({}, DEFAULTS, s);
    s = cachedSettings;
    cachedCredentials = cred;
    fillConfig('set', s);
    applySiteConfig();
    if (isTauri) invoke('get_config_path').then((p) => { $('#configFilePath').textContent = p; }).catch(() => {});
      if (!new URLSearchParams(location.search).get('mode')) { let savedM = null; try { savedM = localStorage.getItem('lumenhud-editor-mode'); } catch (_) {} if (!savedM && s.default_editor_mode === 'rich' && proto().setMode) proto().setMode('rich', { silent: true, persist: false }); }
    $('#setRepoPath').value = s.repo_path || '';
    $('#setGitAuthMode').value = s.git_auth_mode || 'httpstoken';
    $('#setImageDir').value = s.image_dir || 'public/images/uploads';
    $('#setFontSize').value = s.editor_font_size || 14;
    $('#setAutosaveSec').value = s.autosave_interval_sec || 5;
    if ($('#setDefaultEditorMode')) $('#setDefaultEditorMode').value = s.default_editor_mode === 'rich' ? 'rich' : 'markdown';
    document.documentElement.style.setProperty('--editor-font-size', (s.editor_font_size || 14) + 'px');
    $('#tbRepoPath').textContent = (s.repo_path || '未配置本地仓库') + ' · main';
    $('#credBackendBadge').textContent = cred.backend || '系统凭据库';
    $('#ghCredStatus').textContent = cred.has_github_token ? '✓ 已安全存储' : '未配置';
    $('#vcCredStatus').textContent = cred.has_vercel_token ? '✓ 已安全存储' : '未配置';
  }

  async function runRealPublish(opts) {
    const dryRun = !!(opts && opts.dryRun);
    const p = proto();
    if (!isTauri) { p.openPublish(false); return; }
    if (!dryRun) {
      const creds = await invoke('get_credential_status');
      cachedCredentials = creds;
      if (!creds.has_github_token && cfg().git_auth_mode !== 'ssh') {
        window.__openLumenWizard();
        proto().toast('请先配置发布所需的令牌');
        return;
      }
    }
    if (p.state.view === 'edit' && !dryRun) { const ok = await saveCurrentDoc(false); if (!ok) return; }
    p.pubSummary();
    $('#pubOverlay').classList.add('show');
    $('#pubOpen').style.display = 'none'; $('#pubDone').style.display = 'none';
    $('#pubSub').textContent = dryRun ? '[演练模式 Dry-run] 仅扫描文件、校验 Frontmatter 与计算 SHA-1，绝不推送或真实部署' : '校验并变基提交 → 并行推送 GitHub main 与 Vercel 增量部署 → 核验 ' + siteLabel() + ' 200';
    const stepStates = ['run', 'wait', 'wait', 'wait'];
    const stepDetails = ['正在校验并提交到本地仓库…', '等待推送至 GitHub main', '等待 GitHub Actions 状态', '等待 Vercel 增量部署'];
    p.renderPub(stepStates, stepDetails);
    let unlisten = null;
    if (tauriEvent && typeof tauriEvent.listen === 'function') {
      unlisten = await tauriEvent.listen('publish:progress', (ev) => {
        const pay = ev.payload || {};
        const idxMap = { validate: 0, commit: 0, push: 1, actions: 2, vercel: 3, verify: 3 };
        const idx = idxMap[pay.step];
        if (idx !== undefined) { stepStates[idx] = pay.status === 'error' ? 'fail' : pay.status; stepDetails[idx] = pay.detail || stepDetails[idx]; p.renderPub(stepStates, stepDetails); }
        if (typeof pay.percent === 'number') $('#pubBar').style.width = pay.percent + '%';
      });
    }
    try {
      const title = p.state.doc.title || '更新博客内容';
      const relPath = p.state.view === 'edit' ? currentRelPath() : null;
      const res = await invoke('publish_now', { req: { relPath, commitMessage: 'content: 发布「' + title + '」', dryRun } });
      cachedLastLiveUrl = res.liveUrl || cfg().site_url;
      $('#pubBar').style.width = '100%'; $('#pubOpen').style.display = ''; $('#pubDone').style.display = '';
      p.setSave('', dryRun ? '演练完成（未推送）' : ('已发布 (' + res.shortSha + ') · 耗时 ' + (res.elapsedMs / 1000).toFixed(1) + 's'));
      loadAndRenderSync(false);
    } catch (e) {
      const msg = String(e); const runIdx = stepStates.indexOf('run');
      stepStates[runIdx >= 0 ? runIdx : 0] = 'fail'; stepDetails[runIdx >= 0 ? runIdx : 0] = msg;
      p.renderPub(stepStates, stepDetails); $('#pubDone').style.display = ''; p.toast('发布未完成：' + msg);
    } finally { if (typeof unlisten === 'function') unlisten(); }
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result || '')); r.onerror = reject; r.readAsDataURL(file); });
  }

  async function uploadImageFile(file) {
    try {
      const b64 = await fileToBase64(file);
      const res = await invoke('upload_image', { originalFilename: file.name || 'paste.png', dataBase64: b64 });
      return { alt: (file.name || '图片').replace(/\.[^.]+$/, ''), relPath: res.relPath, webPath: res.webPath };
    } catch (e) { proto().toast('图片保存失败：' + e); return null; }
  }

  window.__studioHooks = {
    onViewChange(v) {
      if (v === 'lib') loadAndRenderLibrary();
      if (v === 'img') loadAndRenderImages();
      if (v === 'daily') loadAndRenderDaily();
      if (v === 'pub') loadAndRenderSync(false);
      if (v === 'settings') loadAndRenderSettings();
      if (v === 'pub') { cachedLastLiveUrl = cfg().site_url; }
    },
    uploadImageFile: isTauri ? uploadImageFile : null,
    resolveImageUrl,
    runPublish: isTauri ? runRealPublish : null,
    saveCurrentDoc
  };

  function bindEvents() {
    $('#btnLibNew').onclick = () => proto().showView('new');
    $('#btnLibPull').onclick = async () => {
      if (!isTauri) return proto().toast('预览模式：已模拟拉取最新 main');
      try { const r = await invoke('pull_latest'); proto().toast(r.detail || '已拉取最新 main'); loadAndRenderLibrary(); } catch (e) { proto().toast('拉取失败：' + e); }
    };
    ['libSearch', 'libFilterCol', 'libFilterDraft', 'libFilterCat'].forEach((id) => {
      const el = $('#' + id); if (el) el.addEventListener(id === 'libSearch' ? 'input' : 'change', renderLibraryGrid);
    });
    $('#btnImgRefresh').onclick = loadAndRenderImages;
    $('#btnImgUpload').onclick = () => $('#imgUploadInput').click();
    $('#imgUploadInput').onchange = async (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      if (!isTauri) return proto().toast('预览模式：图片上传需在 Windows 本地 App 中写入仓库');
      const res = await uploadImageFile(f); if (res) { proto().toast('已保存到 ' + res.relPath); loadAndRenderImages(); }
    };
    $('#btnDailyRefresh').onclick = loadAndRenderDaily;
    $('#btnDailyTrigger').onclick = async () => {
      if (!isTauri) return proto().toast('预览模式：已模拟触发 daily-digest.yml');
      try { await invoke('trigger_daily_digest'); proto().toast('已通过 GitHub 官方 API 触发 daily-digest.yml'); setTimeout(loadAndRenderDaily, 2500); } catch (e) { proto().toast('触发失败：' + e); }
    };
    $('#btnSyncRefresh').onclick = () => loadAndRenderSync(true);
    $('#btnSyncPull').onclick = async () => {
      if (!isTauri) return proto().toast('预览模式：已完成安全变基');
      try { const r = await invoke('pull_latest'); proto().toast(r.detail); loadAndRenderSync(false); } catch (e) { proto().toast('变基失败：' + e); }
    };
    $('#btnDryRunPublish').onclick = () => runRealPublish({ dryRun: true });
    $('#btnRealPublishFromPage').onclick = () => runRealPublish({ dryRun: false });
    $('#btnDraft').addEventListener('click', () => { if (isTauri) saveCurrentDoc(true); });
    $('#pubOpen').onclick = () => { if (!cachedLastLiveUrl) cachedLastLiveUrl = cfg().site_url; if (tauriOpener && typeof tauriOpener.openUrl === 'function') tauriOpener.openUrl(cachedLastLiveUrl); else window.open(cachedLastLiveUrl, '_blank'); };
    $('#btnPickRepoDir').onclick = async () => {
      if (tauriDialog && typeof tauriDialog.open === 'function') {
        const dir = await tauriDialog.open({ directory: true, multiple: false, title: '选择 ' + cfg().repo_name + ' 本地仓库目录' });
        if (dir) $('#setRepoPath').value = dir;
      } else { proto().toast('请直接输入本地仓库绝对路径'); }
    };
    $('#btnSaveSettings').onclick = async () => {
      const next = Object.assign({}, collectConfig('set', cfg()), { repo_path: $('#setRepoPath').value.trim(), git_auth_mode: $('#setGitAuthMode').value, image_dir: $('#setImageDir').value.trim() || 'public/images/uploads', editor_font_size: Number($('#setFontSize').value) || 14, autosave_interval_sec: Number($('#setAutosaveSec').value) || 5, default_editor_mode: ($('#setDefaultEditorMode') ? $('#setDefaultEditorMode').value : 'markdown'), theme: proto().state.theme, onboarding_completed: true });
      document.documentElement.style.setProperty('--editor-font-size', (next.editor_font_size || 14) + 'px');
      if (!isTauri) { cachedSettings = next; applySiteConfig(); return proto().toast('预览模式：设置已在当前会话生效'); }
      try { cachedSettings = await invoke('save_settings', { settings: next }); $('#tbRepoPath').textContent = (cachedSettings.repo_path || '未选择仓库') + ' · main'; proto().toast('设置已保存（不含任何密钥）'); hydrateFromRepo(); } catch (e) { proto().toast('保存设置失败：' + e); }
    };
    $('#btnSaveCreds').onclick = async () => {
      const gh = $('#setGhToken').value.trim(); const vc = $('#setVcToken').value.trim();
      if (!gh && !vc) return proto().toast('请先粘贴至少一个令牌');
      if (!isTauri) return proto().toast('预览模式：真实应用将直接写入 Windows 凭据管理器');
      try { await invoke('save_credentials', { githubToken: gh || null, vercelToken: vc || null }); $('#setGhToken').value = ''; $('#setVcToken').value = ''; proto().toast('令牌已安全存入 Windows 凭据管理器'); loadAndRenderSettings(); } catch (e) { proto().toast('存入凭据失败：' + e); }
    };
    $('#btnClearGh').onclick = async () => { if (!isTauri) return; await invoke('clear_credential', { key: 'github_token' }); proto().toast('已清除 GitHub 令牌'); loadAndRenderSettings(); };
    $('#btnClearVc').onclick = async () => { if (!isTauri) return; await invoke('clear_credential', { key: 'vercel_token' }); proto().toast('已清除 Vercel 令牌'); loadAndRenderSettings(); };
    $('#btnVerifyCreds').onclick = async () => {
      const box = $('#verifyResultBox'); box.style.display = '';
      if (!isTauri) { box.textContent = '预览模式：在 Windows 本机运行后将真实校验 Git、GitHub API 与 Vercel API 连通性。'; return; }
      box.textContent = '正在通过官方接口验证连通性…';
      try { const r = await invoke('verify_credentials'); box.innerHTML = 'Git：<b>' + esc(r.gitVersion || '未检测到') + '</b> ｜ GitHub：<b>' + esc(r.githubUser || '未验证/未配置') + '</b> ｜ Vercel：<b>' + esc(r.vercelUser || '未验证/未配置') + '</b>'; } catch (e) { box.textContent = '验证失败：' + e; }
    };
    function openWizard() {
      const s = cfg();
      fillConfig('wiz', s);
      $('#wizRepoPath').value = s.repo_path || '';
      $('#wizGitAuthMode').value = s.git_auth_mode || 'httpstoken';
      $('#wizGhToken').placeholder = cachedCredentials.has_github_token ? '已保存；留空保留现有令牌' : '粘贴 GitHub 细粒度令牌（仅存 Windows 凭据管理器）';
      $('#wizVcToken').placeholder = cachedCredentials.has_vercel_token ? '已保存；留空保留现有令牌' : '粘贴 Vercel Access Token（仅存 Windows 凭据管理器）';
      $('#wizGhToken').value = '';
      $('#wizVcToken').value = '';
      $('#wizError').style.display = 'none';
      $('#wizardOverlay').classList.add('show');
    }
    window.__openLumenWizard = openWizard;
    $('#btnOpenWizard').onclick = openWizard;
    $('#wizClose').onclick = () => $('#wizardOverlay').classList.remove('show');
    $('#wizSkip').onclick = () => $('#wizardOverlay').classList.remove('show');
    $('#wizPickDir').onclick = async () => {
      if (tauriDialog && typeof tauriDialog.open === 'function') {
        const dir = await tauriDialog.open({ directory: true, multiple: false, title: '选择仓库目录' });
        if (dir) $('#wizRepoPath').value = dir;
      }
    };

    $('#btnSaveSiteConfig').onclick = () => $('#btnSaveSettings').click();
    async function openExternal(url) {
      try {
        const u = new URL(url);
        if (!['http:', 'https:'].includes(u.protocol)) throw new Error('仅支持 http 或 https 地址');
        if (tauriOpener && typeof tauriOpener.openUrl === 'function') await tauriOpener.openUrl(u.href);
        else window.open(u.href, '_blank', 'noopener');
      } catch (e) { proto().toast('无法打开地址：' + e); }
    }
    $('#btnOpenSite').onclick = () => openExternal(configInput('set', 'site_url').value.trim());
    $('#btnOpenPages').onclick = () => {
      const url = configInput('set', 'github_pages_url').value.trim();
      if (url) openExternal(url); else proto().toast('尚未配置 GitHub Pages 地址');
    };
    $('#btnImportSite').onclick = async () => {
      if (!isTauri) return proto().toast('预览模式：真实应用会读取本地博客的 src/data/site.json');
      try {
        const data = await invoke('import_site_metadata', { repoPath: $('#setRepoPath').value.trim() });
        Object.keys(data).forEach((key) => { configInput('set', key).value = data[key] ?? ''; });
        proto().toast('已读取站点信息，点击「保存设置」生效');
      } catch (e) { proto().toast('读取站点信息失败：' + e); }
    };

    async function persistWizard(completed) {
      const current = await invoke('get_settings');
      const next = collectConfig('wiz', Object.assign({}, DEFAULTS, current));
      if (!next.repo_owner || next.repo_owner === DEFAULTS.repo_owner || !next.repo_name) {
        throw new Error('请填写你自己的 GitHub 用户名和博客仓库名');
      }
      next.repo_path = $('#wizRepoPath').value.trim();
      next.git_auth_mode = $('#wizGitAuthMode').value;
      const gh = $('#wizGhToken').value.trim();
      const vc = $('#wizVcToken').value.trim();
      const creds = await invoke('get_credential_status');
      if (!gh && !creds.has_github_token && next.git_auth_mode !== 'ssh') {
        throw new Error('请填写 GitHub 细粒度令牌（仅授权自己的博客仓库，需要 Contents 和 Actions 读写权限）');
      }
      if (completed && !vc && !creds.has_vercel_token) {
        throw new Error('请填写 Vercel 令牌；暂时只想离线写作可选择「稍后配置」');
      }
      // Validate and save non-secret settings before storing credentials.
      next.onboarding_completed = false;
      cachedSettings = await invoke('save_settings', { settings: next });
      if (gh || vc) await invoke('save_credentials', { githubToken: gh || null, vercelToken: vc || null });
      $('#wizGhToken').value = '';
      $('#wizVcToken').value = '';
      cachedCredentials = await invoke('get_credential_status');
      applySiteConfig();
      return cachedSettings;
    }

    async function finishWizard(cloneOnly) {
      const buttons = [$('#wizCloneBtn'), $('#wizFinish')];
      $('#wizError').style.display = 'none';
      try {
        if (!isTauri) {
          cachedSettings = collectConfig('wiz', cfg());
          cachedSettings.repo_path = $('#wizRepoPath').value.trim();
          cachedSettings.git_auth_mode = $('#wizGitAuthMode').value;
          $('#wizGhToken').value = ''; $('#wizVcToken').value = '';
          applySiteConfig();
          $('#wizardOverlay').classList.remove('show');
          proto().toast('预览模式：未保存令牌，也未克隆仓库');
          return;
        }
        buttons.forEach((b) => { b.disabled = true; });
        let s = await persistWizard(!cloneOnly);
        let dest = s.repo_path;
        const overview = await invoke('get_overview');
        if (cloneOnly || !overview.valid) {
          proto().toast('正在克隆 ' + repoSlug() + '，请稍候…');
          await invoke('clone_blog_repo', { destPath: dest, useSsh: s.git_auth_mode === 'ssh' });
        }
        s = await invoke('get_settings');
        dest = s.repo_path;
        // Adopt template repository metadata when the user kept the default site values.
        if (!cloneOnly && (s.site_url === DEFAULTS.site_url)) {
          try {
            const data = await invoke('import_site_metadata', { repoPath: dest });
            s.site_url = data.site_url || s.site_url;
            if (s.site_title === DEFAULTS.site_title) s.site_title = data.site_title || s.site_title;
            if (s.git_author_name === DEFAULTS.git_author_name) s.git_author_name = data.git_author_name || s.git_author_name;
            if (!s.git_author_email) s.git_author_email = data.git_author_email || '';
          } catch (_) {}
        }
        const creds = await invoke('get_credential_status');
        s.onboarding_completed = !cloneOnly || (creds.has_vercel_token && (creds.has_github_token || s.git_auth_mode === 'ssh'));
        cachedSettings = await invoke('save_settings', { settings: s });
        $('#bootstrapBanner').classList.remove('show');
        if (s.onboarding_completed) {
          $('#wizardOverlay').classList.remove('show');
          proto().toast('设置已保存', 'success');
        } else {
          fillConfig('wiz', s);
          proto().toast('克隆完成，请继续填写 Vercel 令牌');
        }
        await hydrateFromRepo(true);
      } catch (e) {
        $('#wizError').textContent = String(e.message || e);
        $('#wizError').style.display = '';
      } finally {
        buttons.forEach((b) => { b.disabled = false; });
      }
    }
    $('#wizCloneBtn').onclick = () => finishWizard(true);
    $('#wizFinish').onclick = () => finishWizard(false);
  }

  function showBootstrapBanner(kind, message, actions) {
    const bar = $('#bootstrapBanner');
    if (!bar) return;
    bar.className = 'bs-banner show ' + (kind || 'ok');
    $('#bsMsg').textContent = message;
    const actBox = $('#bsActions');
    actBox.innerHTML = '';
    (actions || []).forEach((a) => {
      const btn = document.createElement('button');
      btn.className = 'btn' + (a.primary ? ' primary' : '');
      btn.style.padding = '5px 11px';
      btn.style.fontSize = '12px';
      btn.textContent = a.label;
      btn.onclick = a.onClick;
      actBox.appendChild(btn);
    });
    const closeBtn = $('#bsClose');
    if (closeBtn) closeBtn.onclick = () => bar.classList.remove('show');
  }

  async function hydrateFromRepo(skipWizard = false) {
    const sortEl = $('#libSort');
    if (sortEl && !sortEl.dataset.bound) {
      sortEl.dataset.bound = '1';
      sortEl.onchange = renderLibraryGrid;
    }
    if (!isTauri) {
      await loadAndRenderSettings();
      loadAndRenderSync(false);
      const qParams = new URLSearchParams(location.search);
      if (qParams.get('wizard') === '1') window.__openLumenWizard();
      return;
    }
    try {
      const bs = await invoke('bootstrap_app');
      await loadAndRenderSettings();
      if (!$('#wizardOverlay').classList.contains('show') && skipWizard !== true &&
          ((!cachedSettings.onboarding_completed && (bs.needsManualTokens || !bs.ready)) ||
           (!bs.hasGithubToken && cfg().git_auth_mode !== 'ssh' && !bs.embeddedGithubPresent))) {
        window.__openLumenWizard();
      }
      if (!bs.gitInstalled) {
        showBootstrapBanner('err', bs.message, [
          { label: '下载 Git for Windows', primary: true, onClick: () => { if (tauriOpener) tauriOpener.openUrl('https://git-scm.com/download/win'); } },
          { label: '重新检测', onClick: () => hydrateFromRepo() }
        ]);
        return;
      }
      if (!bs.ready) {
        showBootstrapBanner('warn', bs.message, [
          { label: '打开设置向导', primary: true, onClick: () => window.__openLumenWizard() },
          { label: '重试自动配置', onClick: () => hydrateFromRepo(true) },
          { label: '前往设置', onClick: () => proto().showView('settings') }
        ]);
        return;
      }
      if (bs.autoConfigured) {
        showBootstrapBanner('ok', bs.message, [
          { label: '前往设置', onClick: () => proto().showView('settings') }
        ]);
      } else if (bs.needsManualTokens) {
        showBootstrapBanner('warn', bs.message, [
          { label: '补充令牌', primary: true, onClick: () => proto().showView('settings') }
        ]);
      }
      const ov = await invoke('get_overview');
      if (!ov.valid) return;
      const p = proto();
      if (ov.noteDirs && ov.noteDirs.length) p.DIRS.notes = ov.noteDirs;
      if (ov.logDirs && ov.logDirs.length) p.DIRS.logs = ov.logDirs;
      if (ov.categories && ov.categories.length) p.CATS.notes = Array.from(new Set(ov.categories.concat(p.CATS.notes)));
      p.renderDirs();
      const articles = await invoke('get_articles');
      cachedArticles = articles;
      const ul = $('#recentList');
      if (ul && articles.length) {
        ul.innerHTML = articles.slice(0, 6).map((a) =>
          '<li data-rel="' + esc(a.relPath) + '"><span class="ri ' + (a.collection === 'notes' ? 'n' : 'l') + '">' + (a.collection === 'notes' ? '笔' : '志') + '</span><span class="rm"><span class="rt">' + esc(a.title) + '</span><span class="rs">' + (a.collection === 'notes' ? '学习笔记' : '工作日志') + ' · ' + esc(a.category) + ' · ' + esc(a.modifiedAt) + '</span></span>' + (a.draft ? '<span class="draft-tag">草稿</span>' : '') + '</li>'
        ).join('');
        ul.querySelectorAll('li[data-rel]').forEach((li) => { li.onclick = () => openArticleByRelPath(li.dataset.rel); });
      }
      loadAndRenderSync(true);
    } catch (e) { proto().toast('初始化仓库失败：' + e); }
  }

  bindEvents();
  const params = new URLSearchParams(location.search);
  const initialView = params.get('view');
  if (initialView && ['lib', 'img', 'daily', 'pub', 'settings'].includes(initialView)) proto().showView(initialView);
  hydrateFromRepo();
})();
