// Lossless Markdown <-> ProseMirror JSON codec for LumenHUD-Studio Rich Text Editor
// Supports: Headings, Paragraphs, Bold/Italic/Strike/Code/Links, Inline & Block KaTeX Math,
// Fenced Code Blocks (with language), GFM Tables (with alignment), Task Lists, Bullet/Ordered Lists,
// Blockquotes, Horizontal Rules, Images, MDX <Callout>, and Raw Blocks/Inlines for lossless preservation.

/**
 * Normalize line endings to \n while preserving content.
 */
function normalizeLf(md) {
  return String(md ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Parse inline markdown text into ProseMirror inline JSON nodes.
 */
export function parseInline(text) {
  if (!text) return [];
  const nodes = [];
  let i = 0;
  const len = text.length;

  const pushText = (str, marks) => {
    if (!str) return;
    const prev = nodes[nodes.length - 1];
    if (
      prev &&
      prev.type === 'text' &&
      JSON.stringify(prev.marks || []) === JSON.stringify(marks || [])
    ) {
      prev.text += str;
    } else {
      const n = { type: 'text', text: str };
      if (marks && marks.length) n.marks = marks;
      nodes.push(n);
    }
  };

  while (i < len) {
    // 1. Escaped backslash character (preserve literally or handle)
    if (text[i] === '\\' && i + 1 < len && /[\\*_`\[\]()#$~<>!]/.test(text[i + 1])) {
      pushText(text.slice(i, i + 2));
      i += 2;
      continue;
    }

    // 2. Inline code: `...` (supports multiple backticks)
    if (text[i] === '`') {
      let ticks = 0;
      while (i + ticks < len && text[i + ticks] === '`') ticks++;
      const delim = '`'.repeat(ticks);
      const end = text.indexOf(delim, i + ticks);
      if (end !== -1) {
        const inner = text.slice(i + ticks, end);
        if (inner.length > 0 && !inner.includes('\n')) {
          pushText(inner, [{ type: 'code' }]);
          i = end + ticks;
          continue;
        }
      }
      pushText(delim);
      i += ticks;
      continue;
    }

    // 3. Inline math: $...$ (not $$ and not preceded/followed by space inside)
    if (text[i] === '$' && text[i + 1] !== '$' && text[i + 1] !== ' ' && text[i + 1] !== '\t') {
      let end = -1;
      for (let j = i + 1; j < len; j++) {
        if (text[j] === '\\') { j++; continue; }
        if (text[j] === '\n') break;
        if (text[j] === '$' && text[j - 1] !== ' ' && text[j - 1] !== '\t' && text[j + 1] !== '$') {
          end = j;
          break;
        }
      }
      if (end !== -1) {
        const latex = text.slice(i + 1, end);
        // Avoid matching currency like "$5 and $10" if it starts with digit and has spaces+words
        const looksLikeCurrency = /^\d+[\d,.]*\s+[a-zA-Z\u4e00-\u9fa5]/.test(latex);
        if (latex.length > 0 && !looksLikeCurrency) {
          nodes.push({ type: 'mathInline', attrs: { latex } });
          i = end + 1;
          continue;
        }
      }
    }

    // 4. Inline image: ![alt](src "title")
    if (text[i] === '!' && text[i + 1] === '[') {
      const m = matchLinkOrImage(text, i + 1);
      if (m) {
        nodes.push({
          type: 'inlineImage',
          attrs: { src: m.href, alt: m.label, title: m.title || '' },
        });
        i = m.end;
        continue;
      }
    }

    // 5. Link: [label](href "title") (skip footnote refs [^id])
    if (text[i] === '[' && text[i + 1] !== '^') {
      const m = matchLinkOrImage(text, i);
      if (m) {
        const innerNodes = parseInline(m.label);
        const linkMark = { type: 'link', attrs: { href: m.href, target: null, title: m.title || null } };
        if (innerNodes.length === 0) {
          pushText(m.label, [linkMark]);
        } else {
          for (const cn of innerNodes) {
            if (cn.type === 'text') {
              const marks = [...(cn.marks || []), linkMark];
              pushText(cn.text, marks);
            } else {
              nodes.push(cn);
            }
          }
        }
        i = m.end;
        continue;
      }
    }

    // 6. Bold + Italic ***...***
    if (text.startsWith('***', i) && text[i + 3] && text[i + 3] !== ' ') {
      const end = text.indexOf('***', i + 3);
      if (end !== -1 && text[end - 1] !== ' ') {
        const inner = parseInline(text.slice(i + 3, end));
        for (const cn of inner) {
          if (cn.type === 'text') pushText(cn.text, [...(cn.marks || []), { type: 'bold' }, { type: 'italic' }]);
          else nodes.push(cn);
        }
        i = end + 3;
        continue;
      }
    }

    // 7. Bold **...**
    if (text.startsWith('**', i) && text[i + 2] && text[i + 2] !== ' ' && text[i + 2] !== '*') {
      const end = findClosingDelim(text, i + 2, '**');
      if (end !== -1) {
        const inner = parseInline(text.slice(i + 2, end));
        for (const cn of inner) {
          if (cn.type === 'text') pushText(cn.text, [...(cn.marks || []), { type: 'bold' }]);
          else nodes.push(cn);
        }
        i = end + 2;
        continue;
      }
    }

    // 8. Strikethrough ~~...~~
    if (text.startsWith('~~', i) && text[i + 2] && text[i + 2] !== ' ') {
      const end = findClosingDelim(text, i + 2, '~~');
      if (end !== -1) {
        const inner = parseInline(text.slice(i + 2, end));
        for (const cn of inner) {
          if (cn.type === 'text') pushText(cn.text, [...(cn.marks || []), { type: 'strike' }]);
          else nodes.push(cn);
        }
        i = end + 2;
        continue;
      }
    }

    // 9. Italic *...*
    if (text[i] === '*' && text[i + 1] && text[i + 1] !== ' ' && text[i + 1] !== '*') {
      const end = findSingleStarClose(text, i + 1);
      if (end !== -1) {
        const inner = parseInline(text.slice(i + 1, end));
        for (const cn of inner) {
          if (cn.type === 'text') pushText(cn.text, [...(cn.marks || []), { type: 'italic' }]);
          else nodes.push(cn);
        }
        i = end + 1;
        continue;
      }
    }

    // 10. Hard line break inside paragraph (\n)
    if (text[i] === '\n') {
      nodes.push({ type: 'hardBreak' });
      i++;
      continue;
    }

    // Default: plain char
    pushText(text[i]);
    i++;
  }

  return nodes;
}

function findClosingDelim(text, start, delim) {
  let j = start;
  while (j < text.length) {
    if (text[j] === '\\') { j += 2; continue; }
    if (text[j] === '`') {
      const endTick = text.indexOf('`', j + 1);
      if (endTick !== -1) { j = endTick + 1; continue; }
    }
    if (text.startsWith(delim, j) && text[j - 1] !== ' ') {
      return j;
    }
    j++;
  }
  return -1;
}

function findSingleStarClose(text, start) {
  let j = start;
  while (j < text.length) {
    if (text[j] === '\\') { j += 2; continue; }
    if (text[j] === '`') {
      const endTick = text.indexOf('`', j + 1);
      if (endTick !== -1) { j = endTick + 1; continue; }
    }
    if (text[j] === '*' && text[j - 1] !== ' ' && text[j + 1] !== '*' && text[j - 1] !== '*') {
      return j;
    }
    j++;
  }
  return -1;
}

function matchLinkOrImage(text, openBracketIdx) {
  // Find matching ] allowing nested brackets (e.g. ![img](a) inside link)
  let depth = 0;
  let closeBracket = -1;
  for (let j = openBracketIdx; j < text.length; j++) {
    if (text[j] === '\\') { j++; continue; }
    if (text[j] === '[') depth++;
    else if (text[j] === ']') {
      depth--;
      if (depth === 0) { closeBracket = j; break; }
    }
  }
  if (closeBracket === -1 || text[closeBracket + 1] !== '(') return null;

  // Find matching ) allowing balanced parens inside URL
  let pDepth = 0;
  let closeParen = -1;
  for (let j = closeBracket + 1; j < text.length; j++) {
    if (text[j] === '\\') { j++; continue; }
    if (text[j] === '\n') return null;
    if (text[j] === '(') pDepth++;
    else if (text[j] === ')') {
      pDepth--;
      if (pDepth === 0) { closeParen = j; break; }
    }
  }
  if (closeParen === -1) return null;

  const label = text.slice(openBracketIdx + 1, closeBracket);
  const rawDest = text.slice(closeBracket + 2, closeParen).trim();
  let href = rawDest;
  let title = '';
  const titleMatch = rawDest.match(/^(\S+)\s+"([^"]*)"$/);
  if (titleMatch) {
    href = titleMatch[1];
    title = titleMatch[2];
  }
  return { label, href, title, end: closeParen + 1 };
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '\\|';
      i++;
      continue;
    }
    if (s[i] === '`') inCode = !inCode;
    if (s[i] === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += s[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line) {
  const s = line.trim();
  if (!s.includes('|') || !s.includes('-')) return false;
  const cells = splitTableRow(s);
  return cells.length >= 1 && cells.every((c) => /^:?-{1,}:?$/.test(c.trim()));
}

function parseTableAlignments(line) {
  return splitTableRow(line).map((c) => {
    const t = c.trim();
    if (t.startsWith(':') && t.endsWith(':')) return 'center';
    if (t.endsWith(':')) return 'right';
    if (t.startsWith(':')) return 'left';
    return null;
  });
}

function isBlockStart(lines, i) {
  const line = lines[i];
  if (line == null) return true;
  if (/^\s*$/.test(line)) return true;
  if (/^#{1,6}\s+/.test(line)) return true;
  if (/^(```|~~~)/.test(line)) return true;
  if (/^\$\$/.test(line.trim())) return true;
  if (/^<Callout\b/i.test(line.trim())) return true;
  if (/^(\s*[-*_]\s*){3,}$/.test(line) && !/^\s*-\s+/.test(line)) return true;
  if (/^>/.test(line)) return true;
  if (/^\s*[-*+]\s+/.test(line)) return true;
  if (/^\s*\d+\.\s+/.test(line)) return true;
  if (/^!\[[^\]]*\]\([^)]+\)\s*$/.test(line.trim())) return true;
  if (/^(import|export)\s+/.test(line)) return true;
  if (/^\[\^[^\]]+\]:/.test(line)) return true;
  if (/^\[[^\]^]+\]:\s+\S+/.test(line)) return true;
  if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) return true;
  return false;
}

/**
 * Parse block-level markdown into an array of ProseMirror block JSON nodes.
 */
export function parseBlocks(md) {
  const lines = normalizeLf(md).split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // 1. MDX import / export lines -> rawBlock
    if (/^(import|export)\s+/.test(line)) {
      const start = i;
      while (i < lines.length && /^(import|export)\s+/.test(lines[i])) i++;
      blocks.push({
        type: 'rawBlock',
        attrs: { kind: 'mdx-import', raw: lines.slice(start, i).join('\n') },
      });
      continue;
    }

    // 2. Footnote definition [^id]: ... -> rawBlock
    if (/^\[\^[^\]]+\]:/.test(line)) {
      const start = i;
      i++;
      while (i < lines.length && (/^(  |\t)/.test(lines[i]) || (/^\[\^[^\]]+\]:/.test(lines[i])))) i++;
      blocks.push({
        type: 'rawBlock',
        attrs: { kind: 'footnote', raw: lines.slice(start, i).join('\n') },
      });
      continue;
    }

    // 3. Reference link definition [id]: url -> rawBlock
    if (/^\[[^\]^]+\]:\s+\S+/.test(line)) {
      const start = i;
      while (i < lines.length && /^\[[^\]^]+\]:\s+\S+/.test(lines[i])) i++;
      blocks.push({
        type: 'rawBlock',
        attrs: { kind: 'ref-def', raw: lines.slice(start, i).join('\n') },
      });
      continue;
    }

    // 4. MDX <Callout type="..." title="..."> ... </Callout>
    const calloutOpen = line.trim().match(/^<Callout\b([^>]*)>([\s\S]*)$/i);
    if (calloutOpen) {
      const attrStr = calloutOpen[1] || '';
      const restOfOpenLine = calloutOpen[2] || '';
      const typeM = attrStr.match(/type=["']([^"']+)["']/);
      const titleM = attrStr.match(/title=["']([^"']+)["']/);
      const cType = typeM ? typeM[1] : 'info';
      const cTitle = titleM ? titleM[1] : '';

      // Single-line Callout
      if (restOfOpenLine.includes('</Callout>')) {
        const inner = restOfOpenLine.replace(/<\/Callout>\s*$/i, '').trim();
        const innerBlocks = parseBlocks(inner);
        blocks.push({
          type: 'callout',
          attrs: { type: cType, title: cTitle },
          content: innerBlocks.length ? innerBlocks : [{ type: 'paragraph' }],
        });
        i++;
        continue;
      }

      const start = i;
      const bodyLines = [];
      if (restOfOpenLine.trim()) bodyLines.push(restOfOpenLine);
      i++;
      let closed = false;
      while (i < lines.length) {
        if (/<\/Callout>\s*$/i.test(lines[i])) {
          const beforeClose = lines[i].replace(/<\/Callout>\s*$/i, '');
          if (beforeClose.trim()) bodyLines.push(beforeClose);
          i++;
          closed = true;
          break;
        }
        bodyLines.push(lines[i]);
        i++;
      }
      if (closed) {
        const innerBlocks = parseBlocks(bodyLines.join('\n'));
        blocks.push({
          type: 'callout',
          attrs: { type: cType, title: cTitle },
          content: innerBlocks.length ? innerBlocks : [{ type: 'paragraph' }],
        });
      } else {
        // Unclosed -> preserve verbatim as rawBlock
        blocks.push({
          type: 'rawBlock',
          attrs: { kind: 'mdx-component', raw: lines.slice(start, i).join('\n') },
        });
      }
      continue;
    }

    // 5. Fenced code block ``` or ~~~
    const fenceM = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (fenceM) {
      const fenceChar = fenceM[1][0];
      const fenceLen = fenceM[1].length;
      const lang = (fenceM[2] || '').trim();
      const codeLines = [];
      i++;
      while (i < lines.length) {
        if (new RegExp('^' + fenceChar + '{' + fenceLen + ',}\s*$').test(lines[i])) {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      const codeText = codeLines.join('\n');
      blocks.push({
        type: 'codeBlock',
        attrs: { language: lang || null },
        content: codeText ? [{ type: 'text', text: codeText }] : [],
      });
      continue;
    }

    // 6. Block math $$...$$
    if (line.trim().startsWith('$$')) {
      const trimmed = line.trim();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const latex = trimmed.slice(2, -2).trim();
        blocks.push({ type: 'mathBlock', attrs: { latex } });
        i++;
        continue;
      }
      const mathLines = [];
      const afterOpen = trimmed.slice(2);
      if (afterOpen.trim()) mathLines.push(afterOpen);
      i++;
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (cur === '$$') {
          i++;
          break;
        }
        if (cur.endsWith('$$')) {
          mathLines.push(lines[i].replace(/\$\$\s*$/, ''));
          i++;
          break;
        }
        mathLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'mathBlock', attrs: { latex: mathLines.join('\n').trim() } });
      continue;
    }

    // 7. Heading #..######
    const headM = line.match(/^(#{1,6})\s+(.*)$/);
    if (headM) {
      const level = headM[1].length;
      const content = parseInline(headM[2].replace(/\s+#+\s*$/, ''));
      blocks.push({
        type: 'heading',
        attrs: { level },
        content: content.length ? content : undefined,
      });
      i++;
      continue;
    }

    // 8. Horizontal rule
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: 'horizontalRule' });
      i++;
      continue;
    }

    // 9. Standalone image block ![alt](src "title")
    const imgTrim = line.trim();
    if (imgTrim.startsWith('![')) {
      const m = matchLinkOrImage(imgTrim, 1);
      if (m && m.end === imgTrim.length) {
        blocks.push({
          type: 'blogImage',
          attrs: { src: m.href, alt: m.label, title: m.title || '' },
        });
        i++;
        continue;
      }
    }

    // 10. GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      const aligns = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      // Header row
      rows.push({
        type: 'tableRow',
        content: headers.map((cell, idx) => {
          const inline = parseInline(cell);
          return {
            type: 'tableHeader',
            attrs: { colspan: 1, rowspan: 1, colwidth: null, align: aligns[idx] || null },
            content: [{ type: 'paragraph', content: inline.length ? inline : undefined }],
          };
        }),
      });
      // Body rows
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const cols = splitTableRow(lines[i]);
        while (cols.length < headers.length) cols.push('');
        rows.push({
          type: 'tableRow',
          content: cols.slice(0, Math.max(headers.length, cols.length)).map((cell, idx) => {
            const inline = parseInline(cell);
            return {
              type: 'tableCell',
              attrs: { colspan: 1, rowspan: 1, colwidth: null, align: aligns[idx] || null },
              content: [{ type: 'paragraph', content: inline.length ? inline : undefined }],
            };
          }),
        });
        i++;
      }
      blocks.push({ type: 'table', content: rows });
      continue;
    }

    // 11. Blockquote
    if (/^>/.test(line)) {
      const qLines = [];
      while (i < lines.length && (/^>/.test(lines[i]) || (lines[i].trim() && qLines.length && !isBlockStart(lines, i)))) {
        qLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      const inner = parseBlocks(qLines.join('\n'));
      blocks.push({
        type: 'blockquote',
        content: inner.length ? inner : [{ type: 'paragraph' }],
      });
      continue;
    }

    // 12. Task list: - [ ] / - [x]
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
        const checked = m[1].toLowerCase() === 'x';
        const inline = parseInline(m[2]);
        items.push({
          type: 'taskItem',
          attrs: { checked },
          content: [{ type: 'paragraph', content: inline.length ? inline : undefined }],
        });
        i++;
      }
      blocks.push({ type: 'taskList', content: items });
      continue;
    }

    // 13. Bullet list (- / * / +)
    if (/^\s*[-*+]\s+/.test(line)) {
      const { node, nextIdx } = parseList(lines, i, 'bullet');
      blocks.push(node);
      i = nextIdx;
      continue;
    }

    // 14. Ordered list (1. )
    if (/^\s*\d+\.\s+/.test(line)) {
      const { node, nextIdx } = parseList(lines, i, 'ordered');
      blocks.push(node);
      i = nextIdx;
      continue;
    }

    // 15. Raw block-level HTML/JSX tag (e.g. <details>, <div>, <CustomComp>)
    if (/^<(div|details|summary|table|iframe|video|audio|script|style|section|figure|[A-Z][A-Za-z0-9]*)\b/.test(line.trim())) {
      const tagName = line.trim().match(/^<([A-Za-z][A-Za-z0-9]*)/)[1];
      const start = i;
      if (new RegExp('<\/' + tagName + '>|\/>\s*$').test(line)) {
        i++;
      } else {
        i++;
        while (i < lines.length) {
          if (new RegExp('<\/' + tagName + '>').test(lines[i])) { i++; break; }
          i++;
        }
      }
      blocks.push({
        type: 'rawBlock',
        attrs: { kind: 'html-jsx', raw: lines.slice(start, i).join('\n') },
      });
      continue;
    }

    // 16. Default: Paragraph
    const pLines = [];
    while (i < lines.length && !isBlockStart(lines, i)) {
      pLines.push(lines[i]);
      i++;
    }
    if (pLines.length === 0) {
      // Safety valve: consume current line so we never infinite loop
      pLines.push(lines[i]);
      i++;
    }
    const inline = parseInline(pLines.join('\n'));
    blocks.push({
      type: 'paragraph',
      content: inline.length ? inline : undefined,
    });
  }

  return blocks;
}

function parseList(lines, startIdx, kind) {
  const baseIndent = lines[startIdx].match(/^(\s*)/)[1].length;
  const itemRe = kind === 'ordered' ? /^(\s*)(\d+)\.\s+(.*)$/ : /^(\s*)[-*+]\s+(.*)$/;
  let startNum = 1;
  if (kind === 'ordered') {
    const firstM = lines[startIdx].match(itemRe);
    if (firstM) startNum = parseInt(firstM[2], 10) || 1;
  }

  const items = [];
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) {
      // Peek ahead: if next non-empty line continues same list at same indent, keep going
      let k = i + 1;
      while (k < lines.length && /^\s*$/.test(lines[k])) k++;
      if (k < lines.length) {
        const nextM = lines[k].match(itemRe);
        if (nextM && nextM[1].length === baseIndent && !/^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[k])) {
          i = k;
          continue;
        }
      }
      break;
    }
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) break;
    const m = line.match(itemRe);
    if (!m || m[1].length !== baseIndent) break;

    const firstText = kind === 'ordered' ? m[3] : m[2];
    const itemContentLines = [firstText];
    i++;

    // Collect indented continuation lines (nested lists, continuation paragraphs, code blocks)
    while (i < lines.length) {
      const sub = lines[i];
      if (/^\s*$/.test(sub)) {
        // Check if next non-blank line is indented deeper than baseIndent
        let k = i + 1;
        while (k < lines.length && /^\s*$/.test(lines[k])) k++;
        if (k < lines.length && lines[k].match(/^(\s*)/)[1].length > baseIndent) {
          itemContentLines.push('');
          i++;
          continue;
        }
        break;
      }
      const subIndent = sub.match(/^(\s*)/)[1].length;
      if (subIndent > baseIndent) {
        // Strip at least baseIndent + 2 spaces
        const strip = Math.min(subIndent, baseIndent + (kind === 'ordered' ? 3 : 2));
        itemContentLines.push(sub.slice(strip));
        i++;
      } else {
        break;
      }
    }

    const innerBlocks = parseBlocks(itemContentLines.join('\n'));
    items.push({
      type: 'listItem',
      content: innerBlocks.length ? innerBlocks : [{ type: 'paragraph' }],
    });
  }

  const node =
    kind === 'ordered'
      ? { type: 'orderedList', attrs: { start: startNum }, content: items }
      : { type: 'bulletList', content: items };
  return { node, nextIdx: i };
}

/**
 * Convert Markdown string -> ProseMirror Doc JSON.
 */
export function mdToPmDoc(md) {
  const blocks = parseBlocks(md);
  return {
    type: 'doc',
    content: blocks.length ? blocks : [{ type: 'paragraph' }],
  };
}

/* ==================== SERIALIZER: ProseMirror JSON -> Markdown ==================== */

function serializeInline(nodes) {
  if (!nodes || !nodes.length) return '';
  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') return '\n';
      if (node.type === 'mathInline') return '$' + (node.attrs?.latex ?? '') + '$';
      if (node.type === 'inlineImage') {
        const alt = node.attrs?.alt ?? '';
        const src = node.attrs?.src ?? '';
        const title = node.attrs?.title ? ' "' + node.attrs.title + '"' : '';
        return '![' + alt + '](' + src + title + ')';
      }
      if (node.type === 'text') {
        let out = node.text ?? '';
        const marks = node.marks || [];
        // Apply code mark first (innermost), then bold/italic/strike, then link (outermost)
        const hasCode = marks.some((m) => m.type === 'code');
        const hasBold = marks.some((m) => m.type === 'bold');
        const hasItalic = marks.some((m) => m.type === 'italic');
        const hasStrike = marks.some((m) => m.type === 'strike');
        const link = marks.find((m) => m.type === 'link');

        if (hasCode) {
          const ticks = out.includes('`') ? '``' : '`';
          out = ticks + out + ticks;
        }
        if (hasStrike) out = '~~' + out + '~~';
        if (hasBold && hasItalic) out = '***' + out + '***';
        else if (hasBold) out = '**' + out + '**';
        else if (hasItalic) out = '*' + out + '*';
        if (link && link.attrs?.href) {
          const t = link.attrs.title ? ' "' + link.attrs.title + '"' : '';
          out = '[' + out + '](' + link.attrs.href + t + ')';
        }
        return out;
      }
      return '';
    })
    .join('');
}

function serializeBlock(node, listDepth = 0) {
  switch (node.type) {
    case 'paragraph':
      return serializeInline(node.content);

    case 'heading': {
      const level = Math.min(6, Math.max(1, node.attrs?.level || 1));
      return '#'.repeat(level) + ' ' + serializeInline(node.content);
    }

    case 'horizontalRule':
      return '---';

    case 'codeBlock': {
      const lang = node.attrs?.language || '';
      const text = (node.content || []).map((c) => c.text || '').join('');
      const fence = text.includes('```') ? '~~~~' : '```';
      return fence + lang + '\n' + text + '\n' + fence;
    }

    case 'mathBlock': {
      const latex = (node.attrs?.latex ?? '').trim();
      return '$$\n' + latex + '\n$$';
    }

    case 'blogImage': {
      const alt = node.attrs?.alt ?? '';
      const src = node.attrs?.src ?? '';
      const title = node.attrs?.title ? ' "' + node.attrs.title + '"' : '';
      return '![' + alt + '](' + src + title + ')';
    }

    case 'callout': {
      const type = node.attrs?.type || 'info';
      const title = node.attrs?.title || '';
      const attrStr =
        'type="' + type + '"' + (title ? ' title="' + title.replace(/"/g, '&quot;') + '"' : '');
      const inner = serializeBlocks(node.content || []);
      return '<Callout ' + attrStr + '>\n' + inner + '\n</Callout>';
    }

    case 'rawBlock':
      return node.attrs?.raw ?? '';

    case 'blockquote': {
      const inner = serializeBlocks(node.content || []);
      return inner
        .split('\n')
        .map((l) => (l ? '> ' + l : '>'))
        .join('\n');
    }

    case 'bulletList': {
      return (node.content || [])
        .map((item) => serializeListItem(item, '- ', '  ', listDepth))
        .join('\n');
    }

    case 'orderedList': {
      const start = node.attrs?.start || 1;
      return (node.content || [])
        .map((item, idx) => {
          const prefix = String(start + idx) + '. ';
          return serializeListItem(item, prefix, ' '.repeat(prefix.length), listDepth);
        })
        .join('\n');
    }

    case 'taskList': {
      return (node.content || [])
        .map((item) => {
          const mark = item.attrs?.checked ? '- [x] ' : '- [ ] ';
          return serializeListItem(item, mark, '  ', listDepth);
        })
        .join('\n');
    }

    case 'table': {
      const rows = node.content || [];
      if (!rows.length) return '';
      const matrix = rows.map((r) =>
        (r.content || []).map((cell) => {
          const text = serializeBlocks(cell.content || []).replace(/\n/g, '<br>');
          return { text, align: cell.attrs?.align || null };
        })
      );
      const colCount = Math.max(...matrix.map((r) => r.length), 1);
      const fmtRow = (cells) => {
        const padded = [];
        for (let c = 0; c < colCount; c++) {
          padded.push(cells[c]?.text ?? '');
        }
        return '| ' + padded.join(' | ') + ' |';
      };
      const sepCells = [];
      for (let c = 0; c < colCount; c++) {
        const al = matrix[0][c]?.align;
        if (al === 'center') sepCells.push(':---:');
        else if (al === 'right') sepCells.push('---:');
        else if (al === 'left') sepCells.push(':---');
        else sepCells.push('---');
      }
      const lines = [fmtRow(matrix[0]), '| ' + sepCells.join(' | ') + ' |'];
      for (let r = 1; r < matrix.length; r++) {
        lines.push(fmtRow(matrix[r]));
      }
      return lines.join('\n');
    }

    default:
      return '';
  }
}

function serializeListItem(item, prefix, indent, listDepth) {
  const children = item.content || [];
  if (!children.length) return prefix;
  const parts = children.map((child, idx) => {
    const s = serializeBlock(child, listDepth + 1);
    if (idx === 0) {
      const lines = s.split('\n');
      return prefix + lines[0] + (lines.length > 1 ? '\n' + lines.slice(1).map((l) => indent + l).join('\n') : '');
    }
    return s
      .split('\n')
      .map((l) => (l ? indent + l : ''))
      .join('\n');
  });
  return parts.join('\n');
}

function serializeBlocks(blocks) {
  if (!blocks || !blocks.length) return '';
  return blocks
    .map((b) => serializeBlock(b, 0))
    .join('\n\n');
}

/**
 * Convert ProseMirror Doc JSON -> Markdown string.
 */
export function pmDocToMd(doc) {
  if (!doc || !doc.content) return '';
  return serializeBlocks(doc.content).replace(/\n{3,}/g, '\n\n').trimEnd();
}

/**
 * Analyze what lossless rawBlocks exist in a ProseMirror doc (for UI transparency badge).
 */
export function countRawBlocks(doc) {
  let count = 0;
  const walk = (n) => {
    if (!n) return;
    if (n.type === 'rawBlock') count++;
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(doc);
  return count;
}
