import { Editor, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import { mdToPmDoc, pmDocToMd, countRawBlocks } from './md-codec.mjs';

const CODE_LANGS = ['bash', 'python', 'r', 'javascript', 'typescript', 'rust', 'yaml', 'json', 'sql', 'html', 'css', 'text'];

function renderKatexSafe(latex, el, displayMode) {
  if (window.katex && typeof window.katex.render === 'function') {
    try {
      window.katex.render(latex || '\\text{(空公式)}', el, { displayMode, throwOnError: false });
      return;
    } catch (_) {}
  }
  el.textContent = displayMode ? '$$ ' + latex + ' $$' : '$' + latex + '$';
}

/* ==================== Custom Nodes ==================== */

const CustomTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: null,
        parseHTML: (el) => el.style.textAlign || el.getAttribute('align') || null,
        renderHTML: (attrs) => (attrs.align ? { style: 'text-align:' + attrs.align } : {}),
      },
    };
  },
});

const CustomTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: null,
        parseHTML: (el) => el.style.textAlign || el.getAttribute('align') || null,
        renderHTML: (attrs) => (attrs.align ? { style: 'text-align:' + attrs.align } : {}),
      },
    };
  },
});

const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      type: { default: 'info' },
      title: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', class: 'rt-callout rt-callout-' + (HTMLAttributes.type || 'info') }), 0];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('div');
      dom.className = 'rt-callout rt-callout-' + (node.attrs.type || 'info');
      dom.dataset.callout = 'true';

      const header = document.createElement('div');
      header.className = 'rt-callout-head';
      header.contentEditable = 'false';

      const sel = document.createElement('select');
      sel.className = 'rt-callout-type';
      sel.setAttribute('aria-label', '提示框类型');
      for (const [val, label] of [['info', '信息 info'], ['tip', '技巧 tip'], ['warn', '注意 warn'], ['danger', '警告 danger']]) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        if (val === (node.attrs.type || 'info')) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null) return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, type: sel.value }));
      });

      const titleInput = document.createElement('input');
      titleInput.className = 'rt-callout-title';
      titleInput.type = 'text';
      titleInput.placeholder = '提示框标题（可选）';
      titleInput.value = node.attrs.title || '';
      titleInput.addEventListener('input', () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null) return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, title: titleInput.value }));
      });
      titleInput.addEventListener('keydown', (e) => e.stopPropagation());

      const tag = document.createElement('span');
      tag.className = 'rt-callout-badge';
      tag.textContent = '<Callout>';

      header.append(sel, titleInput, tag);
      const contentDOM = document.createElement('div');
      contentDOM.className = 'rt-callout-body';

      dom.append(header, contentDOM);
      return {
        dom,
        contentDOM,
        update(updatedNode) {
          if (updatedNode.type.name !== 'callout') return false;
          node = updatedNode;
          dom.className = 'rt-callout rt-callout-' + (node.attrs.type || 'info');
          if (sel.value !== (node.attrs.type || 'info')) sel.value = node.attrs.type || 'info';
          if (document.activeElement !== titleInput && titleInput.value !== (node.attrs.title || '')) {
            titleInput.value = node.attrs.title || '';
          }
          return true;
        },
        stopEvent(ev) {
          return header.contains(ev.target);
        },
      };
    };
  },
});

const MathBlockNode = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return { latex: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'div[data-math-block]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-math-block': '', class: 'rt-math-block' })];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('div');
      dom.className = 'rt-math-block';
      dom.contentEditable = 'false';

      const preview = document.createElement('div');
      preview.className = 'rt-math-preview';
      preview.title = '点击编辑 KaTeX 块级公式';
      renderKatexSafe(node.attrs.latex, preview, true);

      const editBox = document.createElement('div');
      editBox.className = 'rt-math-editor';
      editBox.style.display = 'none';

      const ta = document.createElement('textarea');
      ta.className = 'rt-math-ta';
      ta.rows = 3;
      ta.placeholder = '输入 LaTeX 公式，例如 Q = -10 \\log_{10} P';
      ta.value = node.attrs.latex || '';

      const actions = document.createElement('div');
      actions.className = 'rt-math-actions';
      const hint = document.createElement('span');
      hint.textContent = 'KaTeX 块级公式（$$...$$） · Ctrl+Enter 完成';
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'rt-mini-btn primary';
      doneBtn.textContent = '完成';
      actions.append(hint, doneBtn);
      editBox.append(ta, actions);

      const commit = (close) => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos != null) {
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { latex: ta.value }));
        }
        renderKatexSafe(ta.value, preview, true);
        if (close) editBox.style.display = 'none';
      };

      preview.addEventListener('click', () => {
        const isOpen = editBox.style.display !== 'none';
        editBox.style.display = isOpen ? 'none' : 'block';
        if (!isOpen) { ta.focus(); ta.select(); }
      });
      ta.addEventListener('input', () => commit(false));
      ta.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); commit(true); }
        if (e.key === 'Escape') { e.preventDefault(); commit(true); }
      });
      doneBtn.addEventListener('click', () => commit(true));

      dom.append(preview, editBox);
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type.name !== 'mathBlock') return false;
          node = updatedNode;
          if (document.activeElement !== ta) ta.value = node.attrs.latex || '';
          renderKatexSafe(node.attrs.latex, preview, true);
          return true;
        },
        stopEvent(ev) {
          return editBox.contains(ev.target) || ev.target === preview;
        },
      };
    };
  },
});

const MathInlineNode = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { latex: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-math-inline]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-math-inline': '', class: 'rt-math-inline' })];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span');
      dom.className = 'rt-math-inline';
      dom.contentEditable = 'false';
      dom.title = '点击编辑行内公式：$' + (node.attrs.latex || '') + '$';
      renderKatexSafe(node.attrs.latex, dom, false);

      dom.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const next = window.prompt('编辑 KaTeX 行内公式（无需输入 $ 符号）：', node.attrs.latex || '');
        if (next === null) return;
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos != null) {
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { latex: next.trim() }));
        }
      });

      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type.name !== 'mathInline') return false;
          node = updatedNode;
          dom.title = '点击编辑行内公式：$' + (node.attrs.latex || '') + '$';
          renderKatexSafe(node.attrs.latex, dom, false);
          return true;
        },
        stopEvent(ev) {
          return ev.type === 'click';
        },
      };
    };
  },
});

function createImageNode(name, isInline, resolveImageUrl) {
  return Node.create({
    name,
    group: isInline ? 'inline' : 'block',
    inline: isInline,
    atom: true,
    selectable: true,
    addAttributes() {
      return {
        src: { default: '' },
        alt: { default: '' },
        title: { default: '' },
      };
    },
    parseHTML() {
      return [{ tag: isInline ? 'span[data-inline-image]' : 'figure[data-blog-image]' }];
    },
    renderHTML({ HTMLAttributes }) {
      return [isInline ? 'span' : 'figure', mergeAttributes(HTMLAttributes)];
    },
    addNodeView() {
      return ({ node, editor, getPos }) => {
        const dom = document.createElement(isInline ? 'span' : 'figure');
        dom.className = isInline ? 'rt-inline-img' : 'rt-img-block';
        dom.contentEditable = 'false';

        const img = document.createElement('img');
        img.alt = node.attrs.alt || '';
        img.dataset.mdPath = node.attrs.src || '';
        img.dataset.name = (node.attrs.src || '').split('/').pop() || 'image';
        img.title = '点击灯箱放大预览';

        const applySrc = (rawSrc) => {
          img.dataset.mdPath = rawSrc || '';
          const resolved = resolveImageUrl ? resolveImageUrl(rawSrc, img) : rawSrc;
          if (resolved && typeof resolved.then === 'function') {
            img.src = rawSrc;
            resolved.then((u) => { if (u) img.src = u; }).catch(() => {});
          } else {
            img.src = resolved || rawSrc;
          }
        };
        applySrc(node.attrs.src);

        img.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (window.BlogLightbox && typeof window.BlogLightbox.openForImage === 'function') {
            window.BlogLightbox.openForImage(img);
          }
        });

        dom.appendChild(img);

        if (!isInline) {
          const cap = document.createElement('figcaption');
          cap.className = 'rt-img-bar';

          const altInput = document.createElement('input');
          altInput.type = 'text';
          altInput.className = 'rt-img-alt';
          altInput.placeholder = '图片说明（alt）';
          altInput.value = node.attrs.alt || '';
          altInput.addEventListener('input', () => {
            const pos = typeof getPos === 'function' ? getPos() : null;
            if (pos != null) {
              editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, alt: altInput.value }));
            }
          });
          altInput.addEventListener('keydown', (e) => e.stopPropagation());

          const pathTag = document.createElement('span');
          pathTag.className = 'rt-img-path';
          pathTag.textContent = node.attrs.src || '';
          pathTag.title = node.attrs.src || '';

          const zoomBtn = document.createElement('button');
          zoomBtn.type = 'button';
          zoomBtn.className = 'rt-mini-btn';
          zoomBtn.textContent = '放大';
          zoomBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (window.BlogLightbox && typeof window.BlogLightbox.openForImage === 'function') {
              window.BlogLightbox.openForImage(img);
            }
          });

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'rt-mini-btn danger';
          delBtn.textContent = '删除';
          delBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const pos = typeof getPos === 'function' ? getPos() : null;
            if (pos != null) {
              editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
            }
          });

          cap.append(altInput, pathTag, zoomBtn, delBtn);
          dom.appendChild(cap);

          return {
            dom,
            update(updatedNode) {
              if (updatedNode.type.name !== name) return false;
              const srcChanged = updatedNode.attrs.src !== node.attrs.src;
              node = updatedNode;
              if (srcChanged) applySrc(node.attrs.src);
              img.alt = node.attrs.alt || '';
              pathTag.textContent = node.attrs.src || '';
              if (document.activeElement !== altInput && altInput.value !== (node.attrs.alt || '')) {
                altInput.value = node.attrs.alt || '';
              }
              return true;
            },
            stopEvent(ev) {
              return dom.contains(ev.target);
            },
          };
        }

        return {
          dom,
          update(updatedNode) {
            if (updatedNode.type.name !== name) return false;
            if (updatedNode.attrs.src !== node.attrs.src) applySrc(updatedNode.attrs.src);
            node = updatedNode;
            img.alt = node.attrs.alt || '';
            return true;
          },
          stopEvent(ev) {
            return ev.type === 'click';
          },
        };
      };
    },
  });
}

const RawBlockNode = Node.create({
  name: 'rawBlock',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      kind: { default: 'raw' },
      raw: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-raw-block]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-raw-block': '', class: 'rt-raw-block' })];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('div');
      dom.className = 'rt-raw-block';
      dom.contentEditable = 'false';

      const head = document.createElement('div');
      head.className = 'rt-raw-head';
      const label = document.createElement('span');
      const kindMap = {
        'mdx-import': '原样保留 · MDX import/export',
        'footnote': '原样保留 · 脚注定义',
        'ref-def': '原样保留 · 引用链接定义',
        'html-jsx': '原样保留 · HTML / JSX 组件',
      };
      label.textContent = kindMap[node.attrs.kind] || '原样保留 · 扩展 Markdown 语法';
      const tip = document.createElement('span');
      tip.className = 'rt-raw-tip';
      tip.textContent = '切换回 Markdown 时原样无损输出';
      head.append(label, tip);

      const ta = document.createElement('textarea');
      ta.className = 'rt-raw-ta';
      ta.spellcheck = false;
      ta.value = node.attrs.raw || '';
      ta.rows = Math.min(8, Math.max(2, (ta.value.match(/\n/g) || []).length + 1));
      ta.addEventListener('input', () => {
        ta.rows = Math.min(10, Math.max(2, (ta.value.match(/\n/g) || []).length + 1));
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos != null) {
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, raw: ta.value }));
        }
      });
      ta.addEventListener('keydown', (e) => e.stopPropagation());

      dom.append(head, ta);
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type.name !== 'rawBlock') return false;
          node = updatedNode;
          if (document.activeElement !== ta && ta.value !== (node.attrs.raw || '')) {
            ta.value = node.attrs.raw || '';
          }
          return true;
        },
        stopEvent(ev) {
          return dom.contains(ev.target);
        },
      };
    };
  },
});

/* ==================== Slash Menu Items ==================== */

const SLASH_ITEMS = [
  { id: 'h1', icon: 'H1', name: '一级标题', desc: '章节主标题', kw: 'h1 title heading 标题' },
  { id: 'h2', icon: 'H2', name: '二级标题', desc: '大节标题', kw: 'h2 title heading 标题' },
  { id: 'h3', icon: 'H3', name: '三级标题', desc: '小节标题', kw: 'h3 title heading 标题' },
  { id: 'image', icon: '图', name: '插入图片', desc: '本地选择存入仓库图片目录', kw: 'img image picture 图片' },
  { id: 'table', icon: '表', name: '插入表格', desc: '3×3 表格，支持增删行列', kw: 'table 表格' },
  { id: 'code', icon: '<>', name: '代码块', desc: '带语法语言标识', kw: 'code block 代码' },
  { id: 'math', icon: '∑', name: '块级公式 (KaTeX)', desc: '$$ ... $$ 独立公式块', kw: 'math katex latex 公式' },
  { id: 'mathInline', icon: '$x$', name: '行内公式 (KaTeX)', desc: '$ ... $ 行内公式', kw: 'inline math 公式' },
  { id: 'callout', icon: '!', name: '提示框 Callout', desc: 'MDX <Callout> 信息/注意/技巧', kw: 'callout tip warn info 提示框' },
  { id: 'quote', icon: '“', name: '引用块', desc: '> 引用段落', kw: 'quote blockquote 引用' },
  { id: 'ul', icon: '•', name: '无序列表', desc: '- 项目符号列表', kw: 'ul bullet list 列表' },
  { id: 'ol', icon: '1.', name: '有序列表', desc: '1. 编号列表', kw: 'ol ordered list 编号' },
  { id: 'todo', icon: '☑', name: '待办列表', desc: '- [ ] 可勾选任务清单', kw: 'todo task checkbox 待办' },
  { id: 'hr', icon: '—', name: '分割线', desc: '--- 水平分隔线', kw: 'hr divider line 分割线' },
  { id: 'raw', icon: '{}', name: '原样保留块', desc: 'MDX / 脚注 / 自定义标签', kw: 'raw mdx html 原样' },
];

/* ==================== Factory ==================== */

export function createRichEditor(options) {
  const {
    container,
    onChange,
    onUploadImage,
    resolveImageUrl,
    onToast,
    onRawCountChange,
  } = options;

  container.innerHTML = '';
  container.classList.add('rt-shell');

  // Top-level drag handle overlay
  const handleEl = document.createElement('div');
  handleEl.className = 'rt-drag-handle';
  handleEl.style.display = 'none';
  handleEl.innerHTML =
    '<button type="button" class="rt-dh-btn" data-act="up" title="上移此块">↑</button>' +
    '<div class="rt-dh-grip" draggable="true" title="拖拽调整块顺序">⋮⋮</div>' +
    '<button type="button" class="rt-dh-btn" data-act="down" title="下移此块">↓</button>';

  // Drop indicator line
  const dropLine = document.createElement('div');
  dropLine.className = 'rt-drop-line';
  dropLine.style.display = 'none';

  // Table floating toolbar
  const tableBar = document.createElement('div');
  tableBar.className = 'rt-table-bar glass';
  tableBar.style.display = 'none';
  tableBar.innerHTML = [
    ['addRowBefore', '+上行'],
    ['addRowAfter', '+下行'],
    ['deleteRow', '删行'],
    ['addColBefore', '+左列'],
    ['addColAfter', '+右列'],
    ['deleteCol', '删列'],
    ['deleteTable', '删表'],
  ]
    .map(([act, lbl]) => '<button type="button" class="rt-tb-btn" data-tact="' + act + '">' + lbl + '</button>')
    .join('');

  // Slash command menu
  const slashEl = document.createElement('div');
  slashEl.className = 'rt-slash glass';
  slashEl.style.display = 'none';

  // Raw-block indicator banner (shown only when document contains rawBlocks)
  const rawNotice = document.createElement('div');
  rawNotice.className = 'rt-raw-notice';
  rawNotice.style.display = 'none';

  const editorMount = document.createElement('div');
  editorMount.className = 'rt-editor-mount';

  container.append(rawNotice, tableBar, handleEl, dropLine, slashEl, editorMount);

  let sourceMd = '';
  let dirty = false;
  let suppressUpdate = false;
  let hoveredIndex = -1;
  let dragFromIndex = -1;
  let dropTargetIndex = -1;
  let slashState = null; // { from, to, query, idx, items }

  // Custom CodeBlock extension with language selector header
  const CodeBlockExt = StarterKit.options?.codeBlock === false ? null : null;

  const editor = new Editor({
    element: editorMount,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        link: { openOnClick: false, autolink: true },
        codeBlock: { HTMLAttributes: { class: 'rt-codeblock' } },
      }),
      Table.configure({ resizable: false }),
      TableRow,
      CustomTableCell,
      CustomTableHeader,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: '开始像搭积木一样写作… 输入 / 插入标题、图片、表格、公式、提示框',
      }),
      CalloutNode,
      MathBlockNode,
      MathInlineNode,
      createImageNode('blogImage', false, resolveImageUrl),
      createImageNode('inlineImage', true, resolveImageUrl),
      RawBlockNode,
    ],
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    onUpdate({ editor: ed }) {
      if (suppressUpdate) return;
      dirty = true;
      updateRawNotice(ed.getJSON());
      if (onChange) onChange(pmDocToMd(ed.getJSON()));
      detectSlash(ed);
    },
    onSelectionUpdate({ editor: ed }) {
      updateTableBar(ed);
      detectSlash(ed);
    },
    editorProps: {
      attributes: {
        class: 'rt-prosemirror',
        spellcheck: 'false',
      },
      handleDrop(view, event) {
        const files = Array.from(event.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
        if (files.length && onUploadImage) {
          event.preventDefault();
          insertUploadedImages(files);
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        const files = Array.from(event.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
        if (files.length && onUploadImage) {
          event.preventDefault();
          insertUploadedImages(files);
          return true;
        }
        return false;
      },
      handleKeyDown(view, event) {
        if (slashState) {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            slashState.idx = (slashState.idx + 1) % Math.max(1, slashState.items.length);
            renderSlash();
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            slashState.idx = (slashState.idx - 1 + Math.max(1, slashState.items.length)) % Math.max(1, slashState.items.length);
            renderSlash();
            return true;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            const picked = slashState.items[slashState.idx];
            if (picked) runSlashCommand(picked.id);
            return true;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            closeSlash();
            return true;
          }
        }
        return false;
      },
    },
  });

  // Add code block language selector badges via DOM observer / click handler
  function syncCodeBlockLangBadges() {
    const pres = editorMount.querySelectorAll('pre.rt-codeblock');
    pres.forEach((pre) => {
      const code = pre.querySelector('code');
      if (!code) return;
      const langClass = Array.from(code.classList).find((c) => c.startsWith('language-'));
      const lang = langClass ? langClass.slice(9) : 'text';
      pre.dataset.lang = lang;
    });
  }
  editor.on('update', syncCodeBlockLangBadges);

  function updateRawNotice(docJson) {
    const n = countRawBlocks(docJson);
    if (n > 0) {
      rawNotice.style.display = 'flex';
      rawNotice.textContent = '已自动用「原样保留块」保护 ' + n + ' 处扩展语法（MDX / 脚注等），切回 Markdown 时 100% 无损保留。';
    } else {
      rawNotice.style.display = 'none';
    }
    if (onRawCountChange) onRawCountChange(n);
  }

  /* ==================== Table Floating Toolbar ==================== */
  function updateTableBar(ed) {
    if (!ed.isActive('table')) {
      tableBar.style.display = 'none';
      return;
    }
    const { from } = ed.state.selection;
    const domAtPos = ed.view.domAtPos(from);
    let el = domAtPos.node instanceof Element ? domAtPos.node : domAtPos.node.parentElement;
    const tableEl = el ? el.closest('table') : null;
    if (!tableEl) { tableBar.style.display = 'none'; return; }
    const shellRect = container.getBoundingClientRect();
    const tblRect = tableEl.getBoundingClientRect();
    tableBar.style.display = 'flex';
    tableBar.style.top = Math.max(8, tblRect.top - shellRect.top + container.scrollTop - 38) + 'px';
    tableBar.style.left = Math.max(44, tblRect.left - shellRect.left) + 'px';
  }

  tableBar.addEventListener('mousedown', (e) => e.preventDefault());
  tableBar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tact]');
    if (!btn) return;
    const act = btn.dataset.tact;
    const c = editor.chain().focus();
    if (act === 'addRowBefore') c.addRowBefore().run();
    else if (act === 'addRowAfter') c.addRowAfter().run();
    else if (act === 'deleteRow') c.deleteRow().run();
    else if (act === 'addColBefore') c.addColumnBefore().run();
    else if (act === 'addColAfter') c.addColumnAfter().run();
    else if (act === 'deleteCol') c.deleteColumn().run();
    else if (act === 'deleteTable') c.deleteTable().run();
    updateTableBar(editor);
  });

  /* ==================== Block Drag-and-Drop Reordering ==================== */
  function getTopLevelChildren() {
    const pm = editorMount.querySelector('.ProseMirror');
    return pm ? Array.from(pm.children) : [];
  }

  function moveTopLevelBlock(fromIdx, toIdx) {
    const doc = editor.state.doc;
    const count = doc.childCount;
    if (fromIdx < 0 || fromIdx >= count || toIdx < 0 || toIdx >= count || fromIdx === toIdx) return;

    const nodes = [];
    for (let i = 0; i < count; i++) nodes.push(doc.child(i));
    const [moved] = nodes.splice(fromIdx, 1);
    nodes.splice(toIdx, 0, moved);

    const tr = editor.state.tr.replaceWith(0, doc.content.size, nodes);
    editor.view.dispatch(tr);
    editor.commands.focus();
    if (onToast) onToast('已调整块顺序');
  }

  container.addEventListener('mousemove', (e) => {
    if (dragFromIndex !== -1) return;
    const children = getTopLevelChildren();
    if (!children.length) { handleEl.style.display = 'none'; return; }
    const shellRect = container.getBoundingClientRect();
    let found = -1;
    for (let i = 0; i < children.length; i++) {
      const r = children[i].getBoundingClientRect();
      if (e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4) {
        found = i;
        break;
      }
    }
    if (found === -1) return;
    hoveredIndex = found;
    const r = children[found].getBoundingClientRect();
    handleEl.style.display = 'flex';
    handleEl.style.top = (r.top - shellRect.top + container.scrollTop + 2) + 'px';
  });

  container.addEventListener('mouseleave', () => {
    if (dragFromIndex === -1) handleEl.style.display = 'none';
  });

  handleEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || hoveredIndex < 0) return;
    const act = btn.dataset.act;
    if (act === 'up' && hoveredIndex > 0) {
      moveTopLevelBlock(hoveredIndex, hoveredIndex - 1);
      hoveredIndex--;
    } else if (act === 'down' && hoveredIndex < editor.state.doc.childCount - 1) {
      moveTopLevelBlock(hoveredIndex, hoveredIndex + 1);
      hoveredIndex++;
    }
  });

  const grip = handleEl.querySelector('.rt-dh-grip');
  grip.addEventListener('dragstart', (e) => {
    if (hoveredIndex < 0) { e.preventDefault(); return; }
    dragFromIndex = hoveredIndex;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragFromIndex));
    const children = getTopLevelChildren();
    if (children[dragFromIndex]) children[dragFromIndex].classList.add('rt-dragging');
  });

  grip.addEventListener('dragend', () => {
    getTopLevelChildren().forEach((el) => el.classList.remove('rt-dragging'));
    dropLine.style.display = 'none';
    dragFromIndex = -1;
    dropTargetIndex = -1;
  });

  container.addEventListener('dragover', (e) => {
    if (dragFromIndex === -1) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const children = getTopLevelChildren();
    const shellRect = container.getBoundingClientRect();
    let target = children.length;
    let lineY = 0;
    for (let i = 0; i < children.length; i++) {
      const r = children[i].getBoundingClientRect();
      const mid = (r.top + r.bottom) / 2;
      if (e.clientY < mid) {
        target = i;
        lineY = r.top - shellRect.top + container.scrollTop - 2;
        break;
      }
      lineY = r.bottom - shellRect.top + container.scrollTop + 2;
    }
    dropTargetIndex = target;
    dropLine.style.display = 'block';
    dropLine.style.top = lineY + 'px';
  });

  container.addEventListener('drop', (e) => {
    if (dragFromIndex === -1) return;
    e.preventDefault();
    const from = dragFromIndex;
    let to = dropTargetIndex;
    if (to > from) to = to - 1;
    if (to >= 0 && from !== to) moveTopLevelBlock(from, to);
    dropLine.style.display = 'none';
    getTopLevelChildren().forEach((el) => el.classList.remove('rt-dragging'));
    dragFromIndex = -1;
    dropTargetIndex = -1;
  });

  /* ==================== Slash Command Menu ==================== */
  function detectSlash(ed) {
    const { from, empty } = ed.state.selection;
    if (!empty) { closeSlash(); return; }
    const $from = ed.state.doc.resolve(from);
    if ($from.parent.type.name !== 'paragraph') { closeSlash(); return; }
    const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
    const m = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9\u4e00-\u9fa5]*)$/);
    if (!m) { closeSlash(); return; }
    const query = (m[1] || '').toLowerCase();
    const slashStart = from - m[1].length - 1;
    const items = SLASH_ITEMS.filter(
      (it) => !query || it.name.toLowerCase().includes(query) || it.kw.toLowerCase().includes(query) || it.id.toLowerCase().includes(query)
    );
    if (!items.length) { closeSlash(); return; }
    slashState = { from: slashStart, to: from, query, idx: 0, items };
    renderSlash();
    const coords = ed.view.coordsAtPos(from);
    const shellRect = container.getBoundingClientRect();
    slashEl.style.display = 'block';
    slashEl.style.left = Math.min(Math.max(44, coords.left - shellRect.left), Math.max(44, shellRect.width - 280)) + 'px';
    slashEl.style.top = (coords.bottom - shellRect.top + container.scrollTop + 6) + 'px';
  }

  function renderSlash() {
    if (!slashState) return;
    slashEl.innerHTML =
      '<div class="rt-slash-head"><span>插入积木块</span><span>↑↓ 选择 · Enter 确认</span></div>' +
      slashState.items
        .map(
          (it, idx) =>
            '<button type="button" class="rt-slash-item' +
            (idx === slashState.idx ? ' on' : '') +
            '" data-sid="' +
            it.id +
            '"><span class="rt-si-ic">' +
            it.icon +
            '</span><span class="rt-si-tx"><b>' +
            it.name +
            '</b><small>' +
            it.desc +
            '</small></span></button>'
        )
        .join('');
    slashEl.querySelectorAll('.rt-slash-item').forEach((b) => {
      b.onmousedown = (e) => {
        e.preventDefault();
        runSlashCommand(b.dataset.sid);
      };
    });
  }

  function closeSlash() {
    slashState = null;
    slashEl.style.display = 'none';
  }

  function runSlashCommand(id) {
    if (slashState) {
      editor.chain().focus().deleteRange({ from: slashState.from, to: slashState.to }).run();
      closeSlash();
    }
    execCommand(id);
  }

  /* ==================== Image Upload Helper ==================== */
  async function insertUploadedImages(files) {
    if (!onUploadImage) return;
    const results = await Promise.all(files.map((f) => onUploadImage(f)));
    for (const r of results) {
      if (!r || !r.webPath) continue;
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'blogImage',
          attrs: { src: r.webPath, alt: r.alt || '', title: '' },
        })
        .run();
    }
  }

  function triggerImagePicker() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.onchange = () => {
      const files = Array.from(inp.files || []).filter((f) => f.type.startsWith('image/'));
      if (files.length) insertUploadedImages(files);
    };
    inp.click();
  }

  /* ==================== Unified Toolbar / Slash Command Executor ==================== */
  function execCommand(cmd) {
    const c = editor.chain().focus();
    switch (cmd) {
      case 'bold': c.toggleBold().run(); break;
      case 'italic': c.toggleItalic().run(); break;
      case 'strike': c.toggleStrike().run(); break;
      case 'code': c.toggleCode().run(); break;
      case 'h1': c.toggleHeading({ level: 1 }).run(); break;
      case 'h2': c.toggleHeading({ level: 2 }).run(); break;
      case 'h3': c.toggleHeading({ level: 3 }).run(); break;
      case 'ul': c.toggleBulletList().run(); break;
      case 'ol': c.toggleOrderedList().run(); break;
      case 'todo': c.toggleTaskList().run(); break;
      case 'quote': c.toggleBlockquote().run(); break;
      case 'hr': c.setHorizontalRule().run(); break;
      case 'codeblock':
      case 'code_block': {
        const lang = window.prompt('代码块语言（如 bash / python / r / yaml / text）：', 'bash');
        if (lang !== null) c.toggleCodeBlock({ language: lang.trim() || 'text' }).run();
        break;
      }
      case 'table':
        c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        break;
      case 'math':
        c.insertContent({ type: 'mathBlock', attrs: { latex: 'Q = -10 \\log_{10} P' } }).run();
        break;
      case 'mathInline': {
        const latex = window.prompt('输入 KaTeX 行内公式（无需 $ 符号）：', 'p_{\\text{adj}} < 0.05');
        if (latex && latex.trim()) {
          c.insertContent({ type: 'mathInline', attrs: { latex: latex.trim() } }).run();
        }
        break;
      }
      case 'callout':
        c.insertContent({
          type: 'callout',
          attrs: { type: 'info', title: '小贴士' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '在这里输入提示内容…' }] }],
        }).run();
        break;
      case 'raw':
        c.insertContent({
          type: 'rawBlock',
          attrs: { kind: 'html-jsx', raw: '<!-- 原样保留块 -->' },
        }).run();
        break;
      case 'link': {
        const href = window.prompt('输入链接地址（https://...）：', 'https://');
        if (href && href.trim()) {
          c.extendMarkRange('link').setLink({ href: href.trim() }).run();
        }
        break;
      }
      case 'image':
        triggerImagePicker();
        break;
      default:
        break;
    }
  }

  return {
    editor,
    setMarkdown(md) {
      sourceMd = String(md ?? '');
      dirty = false;
      suppressUpdate = true;
      try {
        const doc = mdToPmDoc(sourceMd);
        editor.commands.setContent(doc, { emitUpdate: false });
        updateRawNotice(doc);
        syncCodeBlockLangBadges();
      } finally {
        suppressUpdate = false;
      }
    },
    getMarkdown() {
      if (!dirty) return sourceMd;
      return pmDocToMd(editor.getJSON());
    },
    isDirty() {
      return dirty;
    },
    execCommand,
    insertUploadedImages,
    closeSlash,
    isSlashOpen() {
      return !!slashState;
    },
    focus() {
      editor.commands.focus();
    },
    destroy() {
      editor.destroy();
    },
  };
}

window.LumenRichEditor = {
  createRichEditor,
  mdToPmDoc,
  pmDocToMd,
  countRawBlocks,
};
