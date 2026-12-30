/* ===== LumenHUD-Studio · 图片灯箱预览引擎 (v0.2.0) ===== */
(function (root) {
  'use strict';

  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 5.0;

  function clampZoom(z) {
    if (!Number.isFinite(z)) return 1.0;
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
  }

  function extractFilename(src, fallbackName) {
    if (fallbackName && String(fallbackName).trim()) return String(fallbackName).trim();
    if (!src) return 'image';
    const clean = String(src).split('?')[0].split('#')[0];
    const parts = clean.split(/[\\/]/);
    return parts[parts.length - 1] || 'image';
  }

  function buildMarkdownSnippet(item) {
    const alt = (item && item.alt ? String(item.alt).trim() : '') || extractFilename(item && item.mdPath || item && item.src, item && item.name).replace(/\.[^.]+$/, '');
    const path = (item && (item.mdPath || item.webPath || item.src)) || '';
    return '![' + alt + '](' + path + ')';
  }

  /**
   * 纯状态机（可独立单测）：管理灯箱开闭、图片列表、缩放、平移、适应/100% 切换与左右切图。
   */
  function createLightboxState() {
    const s = {
      open: false,
      items: [],
      index: 0,
      mode: 'fit', // 'fit' | 'custom'
      zoom: 1.0,
      fitScale: 1.0,
      panX: 0,
      panY: 0,
      naturalWidth: 0,
      naturalHeight: 0,
    };

    return {
      get snapshot() { return { ...s, current: s.items[s.index] || null }; },
      openWith(items, startIndex = 0) {
        if (!Array.isArray(items) || !items.length) return false;
        s.items = items.map((it) => ({
          src: it.src || '',
          alt: it.alt || '',
          name: extractFilename(it.mdPath || it.src, it.name),
          mdPath: it.mdPath || it.webPath || it.src || '',
          sizeText: it.sizeText || '',
        }));
        s.index = ((startIndex % s.items.length) + s.items.length) % s.items.length;
        s.open = true;
        s.mode = 'fit';
        s.zoom = 1.0;
        s.panX = 0;
        s.panY = 0;
        return true;
      },
      close() {
        s.open = false;
        s.panX = 0;
        s.panY = 0;
      },
      setDimensions(naturalW, naturalH, viewportW, viewportH) {
        s.naturalWidth = naturalW || 0;
        s.naturalHeight = naturalH || 0;
        if (naturalW > 0 && naturalH > 0 && viewportW > 0 && viewportH > 0) {
          const padW = Math.max(120, viewportW - 150);
          const padH = Math.max(120, viewportH - 44);
          s.fitScale = clampZoom(Math.min(1.0, padW / naturalW, padH / naturalH));
        } else {
          s.fitScale = 1.0;
        }
        if (s.mode === 'fit') {
          s.zoom = s.fitScale;
          s.panX = 0;
          s.panY = 0;
        }
      },
      zoomBy(deltaFactor) {
        const next = clampZoom(s.zoom * deltaFactor);
        s.mode = 'custom';
        s.zoom = next;
        if (next <= s.fitScale) {
          s.panX = 0;
          s.panY = 0;
        }
        return s.zoom;
      },
      setZoom(z, mode = 'custom') {
        s.mode = mode;
        s.zoom = clampZoom(z);
        if (mode === 'fit') {
          s.zoom = s.fitScale;
          s.panX = 0;
          s.panY = 0;
        }
        return s.zoom;
      },
      toggleFitOr100() {
        if (s.mode === 'fit' || Math.abs(s.zoom - 1.0) > 0.04) {
          s.mode = 'custom';
          s.zoom = 1.0;
        } else {
          s.mode = 'fit';
          s.zoom = s.fitScale;
          s.panX = 0;
          s.panY = 0;
        }
        return { mode: s.mode, zoom: s.zoom };
      },
      panBy(dx, dy) {
        s.panX += dx;
        s.panY += dy;
        return { panX: s.panX, panY: s.panY };
      },
      next() {
        if (!s.items.length) return 0;
        s.index = (s.index + 1) % s.items.length;
        s.mode = 'fit';
        s.zoom = s.fitScale;
        s.panX = 0;
        s.panY = 0;
        return s.index;
      },
      prev() {
        if (!s.items.length) return 0;
        s.index = (s.index - 1 + s.items.length) % s.items.length;
        s.mode = 'fit';
        s.zoom = s.fitScale;
        s.panX = 0;
        s.panY = 0;
        return s.index;
      },
      goTo(idx) {
        if (!s.items.length) return 0;
        s.index = ((idx % s.items.length) + s.items.length) % s.items.length;
        s.mode = 'fit';
        s.zoom = s.fitScale;
        s.panX = 0;
        s.panY = 0;
        return s.index;
      },
      currentMarkdown() {
        return buildMarkdownSnippet(s.items[s.index]);
      },
    };
  }

  // Export for Node unit tests (supports both CJS and ESM via globalThis)
  if (typeof document === 'undefined') {
    root.BlogLightbox = { createLightboxState, buildMarkdownSnippet, extractFilename, clampZoom };
    return;
  }

  // Browser DOM Controller
  const ctrl = createLightboxState();
  let overlay = null;
  let stage = null;
  let imgEl = null;
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;

  function toast(msg, type) {
    if (window.__proto && typeof window.__proto.toast === 'function') {
      window.__proto.toast(msg, type);
    }
  }

  function ensureDom() {
    if (overlay) return overlay;
    overlay = document.getElementById('lightboxOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'lightboxOverlay';
      overlay.className = 'lb-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', '图片灯箱放大预览');
      overlay.innerHTML = [
        '<div class="lb-topbar">',
        '  <div class="lb-meta">',
        '    <span class="lb-counter" id="lbCounter">1 / 1</span>',
        '    <span class="lb-filename" id="lbFilename">image.png</span>',
        '    <span class="lb-dims" id="lbDims">加载中…</span>',
        '  </div>',
        '  <div class="lb-top-actions">',
        '    <span class="lb-hint">滚轮缩放 · 双击切换 100% · 拖拽平移 · ←/→ 切图 · Esc 关闭</span>',
        '    <button class="lb-icon-btn" id="lbClose" title="关闭 (Esc)" aria-label="关闭灯箱">✕</button>',
        '  </div>',
        '</div>',
        '<div class="lb-stage" id="lbStage">',
        '  <button class="lb-nav prev" id="lbPrev" title="上一张 (←)" aria-label="上一张">‹</button>',
        '  <div class="lb-canvas" id="lbCanvas"><img id="lbImg" alt="" draggable="false"></div>',
        '  <button class="lb-nav next" id="lbNext" title="下一张 (→)" aria-label="下一张">›</button>',
        '</div>',
        '<div class="lb-bottom">',
        '  <div class="lb-thumbs" id="lbThumbs"></div>',
        '  <div class="lb-toolbar">',
        '    <div class="lb-zoom-group">',
        '      <button class="lb-btn" id="lbZoomOut" title="缩小 (-)">−</button>',
        '      <span class="lb-zoom-val" id="lbZoomVal">适应 · 100%</span>',
        '      <button class="lb-btn" id="lbZoomIn" title="放大 (+)">+</button>',
        '      <button class="lb-btn" id="lbFit" title="适应窗口 (0)">适应窗口</button>',
        '      <button class="lb-btn" id="lbActual" title="100% 原尺寸">100%</button>',
        '    </div>',
        '    <div class="lb-copy-group">',
        '      <button class="lb-btn primary" id="lbCopyMd">复制 Markdown 路径</button>',
        '      <button class="lb-btn" id="lbCopyPath">复制图片路径</button>',
        '    </div>',
        '  </div>',
        '</div>',
      ].join('');
      document.body.appendChild(overlay);
    }

    stage = overlay.querySelector('#lbStage');
    imgEl = overlay.querySelector('#lbImg');

    overlay.querySelector('#lbClose').onclick = () => close();
    overlay.querySelector('#lbPrev').onclick = (e) => { e.stopPropagation(); ctrl.prev(); renderCurrent(); };
    overlay.querySelector('#lbNext').onclick = (e) => { e.stopPropagation(); ctrl.next(); renderCurrent(); };
    overlay.querySelector('#lbZoomIn').onclick = () => { ctrl.zoomBy(1.25); applyTransform(); };
    overlay.querySelector('#lbZoomOut').onclick = () => { ctrl.zoomBy(0.8); applyTransform(); };
    overlay.querySelector('#lbFit').onclick = () => { ctrl.setZoom(ctrl.snapshot.fitScale, 'fit'); applyTransform(); };
    overlay.querySelector('#lbActual').onclick = () => { ctrl.setZoom(1.0, 'custom'); applyTransform(); };
    overlay.querySelector('#lbCopyMd').onclick = () => {
      const md = ctrl.currentMarkdown();
      copyText(md, '已复制 Markdown：' + md);
    };
    overlay.querySelector('#lbCopyPath').onclick = () => {
      const cur = ctrl.snapshot.current;
      if (!cur) return;
      copyText(cur.mdPath, '已复制路径：' + cur.mdPath);
    };

    stage.addEventListener('click', (e) => {
      if (e.target === stage) close();
    });

    stage.addEventListener('wheel', (e) => {
      if (!ctrl.snapshot.open) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.16 : 0.86;
      ctrl.zoomBy(factor);
      applyTransform();
    }, { passive: false });

    imgEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      ctrl.toggleFitOr100();
      applyTransform();
    });

    imgEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      imgEl.classList.add('dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging || !ctrl.snapshot.open) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      ctrl.panBy(dx, dy);
      applyTransform();
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      if (imgEl) imgEl.classList.remove('dragging');
    });

    imgEl.addEventListener('load', () => {
      const rect = stage.getBoundingClientRect();
      ctrl.setDimensions(imgEl.naturalWidth, imgEl.naturalHeight, rect.width || window.innerWidth, rect.height || window.innerHeight);
      updateMeta();
      applyTransform();
    });

    window.addEventListener('keydown', (e) => {
      if (!ctrl.snapshot.open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        ctrl.next();
        renderCurrent();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        ctrl.prev();
        renderCurrent();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        ctrl.zoomBy(1.2);
        applyTransform();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        ctrl.zoomBy(0.84);
        applyTransform();
      } else if (e.key === '0') {
        e.preventDefault();
        ctrl.setZoom(ctrl.snapshot.fitScale, 'fit');
        applyTransform();
      }
    }, true);

    return overlay;
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast(successMsg, 'success')).catch(() => toast(successMsg, 'info'));
    } else {
      toast(successMsg, 'info');
    }
  }

  function updateMeta() {
    const snap = ctrl.snapshot;
    const cur = snap.current;
    if (!cur || !overlay) return;
    overlay.querySelector('#lbCounter').textContent = (snap.index + 1) + ' / ' + snap.items.length;
    overlay.querySelector('#lbFilename').textContent = cur.name + (cur.alt && cur.alt !== cur.name ? ' · ' + cur.alt : '');
    const dims = snap.naturalWidth && snap.naturalHeight
      ? snap.naturalWidth + ' × ' + snap.naturalHeight + ' px' + (cur.sizeText ? ' · ' + cur.sizeText : '')
      : (cur.sizeText || '原图');
    overlay.querySelector('#lbDims').textContent = dims;

    const multi = snap.items.length > 1;
    overlay.querySelector('#lbPrev').style.display = multi ? 'grid' : 'none';
    overlay.querySelector('#lbNext').style.display = multi ? 'grid' : 'none';

    const thumbs = overlay.querySelector('#lbThumbs');
    if (multi) {
      thumbs.style.display = 'flex';
      thumbs.innerHTML = snap.items.map((it, idx) =>
        '<button class="lb-thumb' + (idx === snap.index ? ' active' : '') + '" data-idx="' + idx + '" title="' + it.name.replace(/"/g, '&quot;') + '"><img src="' + it.src + '" alt=""></button>'
      ).join('');
      thumbs.querySelectorAll('.lb-thumb').forEach((btn) => {
        btn.onclick = () => { ctrl.goTo(Number(btn.dataset.idx)); renderCurrent(); };
      });
    } else {
      thumbs.style.display = 'none';
      thumbs.innerHTML = '';
    }
  }

  function applyTransform() {
    const snap = ctrl.snapshot;
    if (!imgEl || !overlay) return;
    imgEl.style.transform = 'translate3d(' + snap.panX + 'px, ' + snap.panY + 'px, 0) scale(' + snap.zoom + ')';
    const pct = Math.round(snap.zoom * 100);
    overlay.querySelector('#lbZoomVal').textContent = (snap.mode === 'fit' ? '适应 · ' : '') + pct + '%';
    overlay.querySelector('#lbFit').classList.toggle('active', snap.mode === 'fit');
    overlay.querySelector('#lbActual').classList.toggle('active', snap.mode !== 'fit' && pct === 100);
  }

  function renderCurrent() {
    const cur = ctrl.snapshot.current;
    if (!cur) return;
    imgEl.src = cur.src;
    imgEl.alt = cur.alt || cur.name;
    updateMeta();
    if (imgEl.complete && imgEl.naturalWidth) {
      const rect = stage.getBoundingClientRect();
      ctrl.setDimensions(imgEl.naturalWidth, imgEl.naturalHeight, rect.width || window.innerWidth, rect.height || window.innerHeight);
      updateMeta();
      applyTransform();
    } else {
      applyTransform();
    }
  }

  function open(items, startIndex = 0) {
    ensureDom();
    if (!ctrl.openWith(items, startIndex)) return;
    overlay.classList.add('show');
    document.body.classList.add('lb-open');
    renderCurrent();
  }

  function close() {
    ctrl.close();
    if (overlay) overlay.classList.remove('show');
    document.body.classList.remove('lb-open');
  }

  function collectFromContainer(container, clickedImg) {
    const imgs = Array.from(container.querySelectorAll('img')).filter((el) => el.src && !el.closest('.lb-overlay'));
    const items = imgs.map((el) => ({
      src: el.currentSrc || el.getAttribute('src') || '',
      alt: el.getAttribute('alt') || el.dataset.alt || '',
      name: el.dataset.name || '',
      mdPath: el.dataset.mdPath || el.getAttribute('data-md-path') || el.getAttribute('src') || '',
      sizeText: el.dataset.size || '',
    }));
    const idx = Math.max(0, imgs.indexOf(clickedImg));
    return { items, idx };
  }

  // 全局点击委托：预览区、文章区、图片库里的任何图片点一下即开灯箱
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!target || target.closest('.lb-overlay')) return;

    // 1. 预览区 / 正文图片
    const previewImg = target.closest('.preview img, .article-preview img, .rt-pane img, [data-lightbox-img]');
    if (previewImg) {
      e.preventDefault();
      e.stopPropagation();
      const container = previewImg.closest('.preview, .article-preview, .rt-pane') || document;
      const { items, idx } = collectFromContainer(container, previewImg);
      open(items, idx);
      return;
    }

    // 2. 图片库卡片缩略图（忽略底部按钮区点击）
    const thumb = target.closest('#imgGrid .img-card .img-thumb');
    if (thumb) {
      const img = thumb.querySelector('img');
      if (img) {
        e.preventDefault();
        e.stopPropagation();
        const grid = document.getElementById('imgGrid');
        const { items, idx } = collectFromContainer(grid, img);
        open(items, idx);
      }
    }
  });

  root.BlogLightbox = { open, close, openForImage(el) { const c = el.closest('.preview, .article-preview, .rt-pane') || document; const { items, idx } = collectFromContainer(c, el); open(items, idx); }, state: ctrl, createLightboxState, buildMarkdownSnippet };
})(typeof window !== 'undefined' ? window : globalThis);
