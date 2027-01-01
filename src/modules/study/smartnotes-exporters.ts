import JSZip from 'jszip';
import { notes_component_text } from './notes_kit.ts';
import {
  STUDY_FORMATS,
  buildFootnoteLookup,
  extractDocumentToc,
  groupBlocksForCornell,
  type SmartNotesBlock,
  type SmartNotesDocument,
} from './smartnotes-blocks.ts';
import {
  SMARTNOTES_MATH_CSS,
  formatLatexAsUnicode,
  renderLatexToHtml,
  tokenizeInlineContent,
} from './smartnotes-math.ts';

export function slugifyFilename(title: string, fallback = 'smartnotes'): string {
  const clean = (title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || fallback;
}

const escHtml = (value: string) =>
  (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const escXml = (value: string) =>
  (value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\/[^\s"<>{}|\\^]+$/i.test(trimmed)) return trimmed;
  return null;
}

// ============================================================================
// 1. MARKDOWN (.md) EXPORTER
// ============================================================================

function mdEscapeTableCell(cell: string): string {
  return (cell || '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}

function formatMdCitations(text: string, lookup: ReadonlyMap<string, number>): string {
  if (!text) return '';
  return text.replace(/\[(?:\^?(\d{1,3})|(E\d{2}|s\d{1,2}))\]/gi, (full, digits?: string, code?: string) => {
    const num = digits ? Number(digits) : code ? lookup.get(code.toUpperCase()) : undefined;
    return num && lookup.has(String(num)) ? '[^' + num + ']' : full;
  });
}

const CODE_FENCE = String.fromCharCode(96, 96, 96);

function renderBlockMarkdown(block: SmartNotesBlock, lookup: ReadonlyMap<string, number>): string {
  const cite = (s: string) => formatMdCitations(s, lookup);
  switch (block.type) {
    case 'heading': {
      const hashes = '#'.repeat(Math.min(4, block.level + 1));
      return hashes + ' ' + cite(block.text.trim() || 'Section');
    }
    case 'paragraph':
      return cite(block.text.trim());
    case 'equation': {
      const parts: string[] = [];
      if (block.label?.trim()) parts.push('**' + cite(block.label.trim()) + '**');
      parts.push('$$\n' + block.latex.trim() + '\n$$');
      if (block.variables?.length) {
        parts.push('| Symbol | Meaning | Unit |\n| --- | --- | --- |');
        for (const v of block.variables) {
          parts.push(
            '| $' + mdEscapeTableCell(v.symbol) + '$ | ' +
            mdEscapeTableCell(cite(v.meaning)) + ' | ' +
            mdEscapeTableCell(v.unit || '—') + ' |',
          );
        }
      }
      if (block.notes?.trim()) parts.push('*Note:* ' + cite(block.notes.trim()));
      return parts.join('\n\n');
    }
    case 'callout': {
      const tagMap: Record<string, string> = {
        idea: 'NOTE',
        tip: 'TIP',
        caution: 'WARNING',
        definition: 'IMPORTANT',
        mnemonic: 'TIP',
      };
      const alertTag = tagMap[block.tone] ?? 'NOTE';
      const header = '> [!' + alertTag + '] ' + cite(block.label || block.tone.toUpperCase());
      const body = cite(block.text)
        .split(/\r?\n/)
        .map(line => '> ' + line)
        .join('\n');
      return header + '\n' + body;
    }
    case 'list': {
      const lines: string[] = [];
      if (block.title?.trim()) lines.push('**' + cite(block.title.trim()) + '**');
      block.items.forEach((item, idx) => {
        const prefix =
          block.style === 'checklist' ? '- [' + (item.checked ? 'x' : ' ') + '] ' :
          block.style === 'numbered' ? (idx + 1) + '. ' : '- ';
        lines.push(prefix + cite(item.text));
      });
      return lines.join('\n');
    }
    case 'table': {
      const lines: string[] = [];
      if (block.caption?.trim()) lines.push('*' + cite(block.caption.trim()) + '*');
      lines.push('| ' + block.columns.map(c => mdEscapeTableCell(cite(c))).join(' | ') + ' |');
      lines.push('| ' + block.columns.map(() => '---').join(' | ') + ' |');
      for (const row of block.rows) {
        const cells = Array.from({ length: block.columns.length }, (_, idx) =>
          mdEscapeTableCell(cite(row[idx] ?? '')),
        );
        lines.push('| ' + cells.join(' | ') + ' |');
      }
      return lines.join('\n');
    }
    case 'code': {
      const header = block.title?.trim() ? '**' + cite(block.title.trim()) + '**\n' : '';
      return header + CODE_FENCE + (block.language || '') + '\n' + block.code + '\n' + CODE_FENCE;
    }
    case 'collapsible':
      return (
        '<details>\n<summary><strong>' +
        escHtml(cite(block.summary || 'Details')) +
        '</strong></summary>\n\n' +
        cite(block.body) +
        '\n\n</details>'
      );
    case 'quiz': {
      const optLines = (block.options ?? [])
        .filter(Boolean)
        .map((opt, idx) => '- **' + String.fromCharCode(65 + idx) + '.** ' + cite(opt))
        .join('\n');
      const hintLine = block.hint?.trim() ? '\n\n*Hint:* ' + cite(block.hint.trim()) : '';
      return (
        '#### Self-Check: ' + cite(block.question) +
        (optLines ? '\n\n' + optLines : '') +
        hintLine +
        '\n\n<details>\n<summary>Check Answer</summary>\n\n' +
        cite(block.answer) +
        '\n\n</details>'
      );
    }
    case 'component': {
      const lines = notes_component_text(block.name, block.props);
      const title = block.caption ? '**' + cite(block.caption) + ' (' + block.name + ')**' : '**Component: ' + block.name + '**';
      return title + (lines.length ? '\n' + lines.map(l => '- ' + cite(l.replace(/^•\s*/, ''))).join('\n') : '');
    }
  }
}

export function renderSmartNotesMarkdown(doc: SmartNotesDocument): string {
  const formatMeta = STUDY_FORMATS.find(f => f.id === doc.studyFormat) ?? STUDY_FORMATS[0];
  const lookup = buildFootnoteLookup(doc.footnotes);
  const toc = extractDocumentToc(doc);
  const sections: string[] = [];

  sections.push('# ' + doc.title.trim());
  if (doc.subtitle.trim()) sections.push('*' + doc.subtitle.trim() + '*');
  sections.push('> **Format:** ' + formatMeta.label);

  if (toc.length >= 2) {
    const tocLines = ['## Table of Contents'];
    for (const item of toc) {
      const indent = '  '.repeat(item.level - 1);
      const anchor = slugifyFilename(item.text, 'section');
      tocLines.push(indent + '- [' + item.numberLabel + ' ' + item.text + '](#' + anchor + ')');
    }
    sections.push(tocLines.join('\n'));
  }

  if (doc.summary.trim() && doc.studyFormat !== 'cornell') {
    sections.push('## Overview\n\n' + formatMdCitations(doc.summary.trim(), lookup));
  }

  if (doc.studyFormat === 'cornell') {
    const rows = groupBlocksForCornell(doc.blocks);
    for (const row of rows) {
      if (row.heading) {
        sections.push('## ' + formatMdCitations(row.heading, lookup));
      }
      sections.push('> **Cornell Cue / Recall Prompt:** ' + formatMdCitations(row.cue, lookup));
      for (const blk of row.blocks) {
        const rendered = renderBlockMarkdown(blk, lookup);
        if (rendered.trim()) sections.push(rendered);
      }
    }
    if (doc.summary.trim()) {
      sections.push('---\n\n## Cornell Summary\n\n' + formatMdCitations(doc.summary.trim(), lookup));
    }
  } else {
    for (const blk of doc.blocks) {
      const rendered = renderBlockMarkdown(blk, lookup);
      if (rendered.trim()) sections.push(rendered);
    }
  }

  if (doc.glossary.length) {
    const gLines = ['## Glossary & Key Terms', '', '| Term | Definition | Formula |', '| --- | --- | --- |'];
    for (const g of doc.glossary) {
      gLines.push(
        '| **' + mdEscapeTableCell(g.term) + '** | ' +
        mdEscapeTableCell(formatMdCitations(g.definition, lookup)) + ' | ' +
        (g.formula?.trim() ? '$' + mdEscapeTableCell(g.formula.trim()) + '$' : '—') + ' |',
      );
    }
    sections.push(gLines.join('\n'));
  }

  if (doc.footnotes.length) {
    const fnLines = ['## Sources & Evidence Footnotes', ''];
    for (const fn of [...doc.footnotes].sort((a, b) => a.number - b.number)) {
      const url = safeExternalUrl(fn.url);
      const titlePart = url ? '[' + fn.title + '](' + url + ')' : '**' + fn.title + '**';
      const pagePart = fn.pageLabel ? ' (' + fn.pageLabel + ')' : '';
      const excerptPart = fn.excerpt?.trim() ? ' — *"' + fn.excerpt.trim().replace(/\s+/g, ' ').slice(0, 260) + '"*' : '';
      fnLines.push('[^' + fn.number + ']: ' + titlePart + pagePart + excerptPart);
    }
    sections.push(fnLines.join('\n'));
  }

  return sections.filter(Boolean).join('\n\n') + '\n';
}

// ============================================================================
// 2. STANDALONE PRINTABLE HTML (.html) EXPORTER
// ============================================================================

function renderRichTextHtml(text: string, lookup: ReadonlyMap<string, number>): string {
  const tokens = tokenizeInlineContent(text || '', lookup);
  return tokens
    .map(tok => {
      switch (tok.kind) {
        case 'text':
          return escHtml(tok.value).replace(/\n/g, '<br>');
        case 'bold':
          return '<strong>' + escHtml(tok.value) + '</strong>';
        case 'italic':
          return '<em>' + escHtml(tok.value) + '</em>';
        case 'code':
          return '<code class="sn-code-inline">' + escHtml(tok.value) + '</code>';
        case 'math':
          return renderLatexToHtml(tok.latex, tok.display);
        case 'footnote': {
          const target = tok.number ? '#fn-' + tok.number : '#footnotes';
          const badge = tok.number ?? tok.label;
          return '<sup class="sn-fn-sup"><a href="' + escHtml(target) + '">[' + escHtml(String(badge)) + ']</a></sup>';
        }
      }
    })
    .join('');
}

function renderHtmlBlock(block: SmartNotesBlock, lookup: ReadonlyMap<string, number>): string {
  switch (block.type) {
    case 'heading': {
      const tag = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4';
      return '<' + tag + ' id="' + escHtml(block.id) + '" class="sn-h sn-h' + block.level + '">' +
        renderRichTextHtml(block.text || 'Untitled', lookup) +
        '</' + tag + '>';
    }
    case 'paragraph':
      return block.text.trim()
        ? '<p class="sn-p">' + renderRichTextHtml(block.text, lookup) + '</p>'
        : '';
    case 'equation': {
      const varsHtml = block.variables?.length
        ? '<table class="sn-eq-vars"><thead><tr><th>Symbol</th><th>Meaning</th><th>Unit</th></tr></thead><tbody>' +
          block.variables
            .map(
              v =>
                '<tr><td>' + renderLatexToHtml(v.symbol, false) + '</td><td>' +
                renderRichTextHtml(v.meaning, lookup) + '</td><td>' +
                escHtml(v.unit || '—') + '</td></tr>',
            )
            .join('') +
          '</tbody></table>'
        : '';
      return (
        '<figure class="sn-eq-card">' +
        (block.label ? '<figcaption class="sn-eq-label">' + escHtml(block.label) + '</figcaption>' : '') +
        renderLatexToHtml(block.latex, true) +
        varsHtml +
        (block.notes ? '<p class="sn-eq-notes">' + renderRichTextHtml(block.notes, lookup) + '</p>' : '') +
        '</figure>'
      );
    }
    case 'callout':
      return (
        '<aside class="sn-callout sn-tone-' + escHtml(block.tone) + '">' +
        '<div class="sn-callout-title">' + escHtml(block.label || block.tone.toUpperCase()) + '</div>' +
        '<div class="sn-callout-body">' + renderRichTextHtml(block.text, lookup) + '</div>' +
        '</aside>'
      );
    case 'list': {
      const tag = block.style === 'numbered' ? 'ol' : 'ul';
      const itemsHtml = block.items
        .map(item => {
          const checkPrefix =
            block.style === 'checklist'
              ? '<span class="sn-chk" aria-hidden="true">' + (item.checked ? '☑' : '☐') + '</span> '
              : '';
          return '<li>' + checkPrefix + renderRichTextHtml(item.text, lookup) + '</li>';
        })
        .join('');
      return (
        '<div class="sn-list-wrap">' +
        (block.title ? '<div class="sn-list-title">' + renderRichTextHtml(block.title, lookup) + '</div>' : '') +
        '<' + tag + ' class="sn-list sn-list-' + escHtml(block.style) + '">' + itemsHtml + '</' + tag + '>' +
        '</div>'
      );
    }
    case 'table':
      return (
        '<div class="sn-table-wrap">' +
        (block.caption ? '<div class="sn-table-cap">' + renderRichTextHtml(block.caption, lookup) + '</div>' : '') +
        '<table class="sn-table"><thead><tr>' +
        block.columns.map(col => '<th>' + renderRichTextHtml(col, lookup) + '</th>').join('') +
        '</tr></thead><tbody>' +
        block.rows
          .map(
            row =>
              '<tr>' +
              Array.from({ length: block.columns.length }, (_, idx) =>
                '<td>' + renderRichTextHtml(row[idx] ?? '', lookup) + '</td>',
              ).join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table></div>'
      );
    case 'code':
      return (
        '<div class="sn-code-card">' +
        '<div class="sn-code-head"><span>' + escHtml(block.title || 'Code') + '</span><span>' + escHtml(block.language || 'text') + '</span></div>' +
        '<pre class="sn-pre"><code>' + escHtml(block.code) + '</code></pre>' +
        '</div>'
      );
    case 'collapsible':
      return (
        '<details class="sn-details"' + (block.defaultOpen ? ' open' : '') + '>' +
        '<summary>' + renderRichTextHtml(block.summary || 'Expand details', lookup) + '</summary>' +
        '<div class="sn-details-body">' + renderRichTextHtml(block.body, lookup) + '</div>' +
        '</details>'
      );
    case 'quiz': {
      const optionsHtml = block.options?.filter(Boolean).length
        ? '<ol class="sn-quiz-opts" type="A">' +
          block.options.filter(Boolean).map(o => '<li>' + renderRichTextHtml(o, lookup) + '</li>').join('') +
          '</ol>'
        : '';
      return (
        '<section class="sn-quiz-card">' +
        '<div class="sn-quiz-q"><span class="sn-quiz-badge">Self-Check</span> ' +
        renderRichTextHtml(block.question, lookup) + '</div>' +
        optionsHtml +
        (block.hint ? '<details class="sn-quiz-toggle"><summary>Show hint</summary><div class="sn-quiz-ans">' + renderRichTextHtml(block.hint, lookup) + '</div></details>' : '') +
        '<details class="sn-quiz-toggle"><summary>Reveal explanation</summary><div class="sn-quiz-ans">' +
        renderRichTextHtml(block.answer, lookup) +
        '</div></details>' +
        '</section>'
      );
    }
    case 'component': {
      const lines = notes_component_text(block.name, block.props);
      return (
        '<aside class="sn-callout sn-tone-idea">' +
        '<div class="sn-callout-title">' + escHtml(block.caption || block.name) + '</div>' +
        '<ul class="sn-list">' + lines.map(l => '<li>' + renderRichTextHtml(l.replace(/^•\s*/, ''), lookup) + '</li>').join('') + '</ul>' +
        '</aside>'
      );
    }
  }
}

export function renderSmartNotesStandaloneHtml(
  doc: SmartNotesDocument,
  options: { surface?: 'white' | 'mild-dark' | 'dark'; accent?: string } = {},
): string {
  const formatMeta = STUDY_FORMATS.find(f => f.id === doc.studyFormat) ?? STUDY_FORMATS[0];
  const lookup = buildFootnoteLookup(doc.footnotes);
  const toc = extractDocumentToc(doc);
  const handwritten = doc.studyFormat === 'handwritten';
  const surface = options.surface || 'white';
  const accent = /^#[0-9a-f]{6}$/i.test(options.accent || '') ? options.accent! : handwritten ? '#1e3a8a' : '#2563eb';

  const palette =
    handwritten && surface === 'white'
      ? {
          bg: '#fcf9f0',
          card: '#fffdf7',
          ink: '#1d2746',
          muted: '#5c5a52',
          border: '#dfd7c2',
          soft: '#fef3c7',
        }
      : surface === 'dark'
        ? {
            bg: '#0c0d10',
            card: '#13151b',
            ink: '#f1f3f8',
            muted: '#a3aab8',
            border: '#272b36',
            soft: '#1a2236',
          }
        : surface === 'mild-dark'
          ? {
              bg: '#1f232b',
              card: '#272c36',
              ink: '#f3f5fa',
              muted: '#b8c0ce',
              border: '#394150',
              soft: '#2d374d',
            }
          : {
              bg: '#ffffff',
              card: '#f8fafc',
              ink: '#0f172a',
              muted: '#475569',
              border: '#dbe3ee',
              soft: '#eff6ff',
            };

  const tocHtml =
    toc.length >= 2 && doc.studyFormat !== 'cheat-sheet'
      ? '<nav class="sn-toc" aria-label="Table of contents"><div class="sn-toc-title">Contents</div><ol>' +
        toc
          .map(
            item =>
              '<li class="sn-toc-l' + item.level + '"><a href="#' + escHtml(item.id) + '"><span>' +
              escHtml(item.numberLabel) + '</span> ' + escHtml(item.text) + '</a></li>',
          )
          .join('') +
        '</ol></nav>'
      : '';

  let bodyContent = '';
  if (doc.studyFormat === 'cornell') {
    const rows = groupBlocksForCornell(doc.blocks);
    bodyContent =
      '<div class="sn-cornell-grid">' +
      '<div class="sn-cornell-head"><div>Cue / Recall Column</div><div>Study Notes</div></div>' +
      rows
        .map(
          row =>
            '<section class="sn-cornell-row" id="' + escHtml(row.headingId || row.id) + '">' +
            '<div class="sn-cornell-cue">' + renderRichTextHtml(row.cue, lookup) + '</div>' +
            '<div class="sn-cornell-notes">' +
            (row.heading ? '<h2 class="sn-h sn-h1">' + renderRichTextHtml(row.heading, lookup) + '</h2>' : '') +
            row.blocks.map(b => renderHtmlBlock(b, lookup)).join('\n') +
            '</div></section>',
        )
        .join('\n') +
      (doc.summary.trim()
        ? '<footer class="sn-cornell-summary"><div class="sn-cornell-sum-label">Cornell Synthesis Summary</div><p>' +
          renderRichTextHtml(doc.summary, lookup) + '</p></footer>'
        : '') +
      '</div>';
  } else if (doc.studyFormat === 'cheat-sheet') {
    const rows = groupBlocksForCornell(doc.blocks);
    bodyContent =
      (doc.summary.trim() ? '<p class="sn-lead">' + renderRichTextHtml(doc.summary, lookup) + '</p>' : '') +
      '<div class="sn-cheat-grid">' +
      rows
        .map(
          row =>
            '<section class="sn-cheat-card" id="' + escHtml(row.headingId || row.id) + '">' +
            (row.heading ? '<h2 class="sn-h sn-h1">' + renderRichTextHtml(row.heading, lookup) + '</h2>' : '') +
            row.blocks.map(b => renderHtmlBlock(b, lookup)).join('\n') +
            '</section>',
        )
        .join('\n') +
      '</div>';
  } else {
    bodyContent =
      (doc.summary.trim() ? '<section class="sn-summary-box"><strong>Overview:</strong> ' + renderRichTextHtml(doc.summary, lookup) + '</section>' : '') +
      '<div class="sn-flow">' +
      doc.blocks.map(b => renderHtmlBlock(b, lookup)).join('\n') +
      '</div>';
  }

  const glossaryHtml = doc.glossary.length
    ? '<section class="sn-glossary" id="glossary"><h2 class="sn-h sn-h1">Glossary &amp; Key Terms</h2><div class="sn-glossary-grid">' +
      doc.glossary
        .map(
          g =>
            '<article class="sn-term-card"><div class="sn-term-head"><strong>' + escHtml(g.term) + '</strong>' +
            (g.formula ? renderLatexToHtml(g.formula, false) : '') +
            '</div><p>' + renderRichTextHtml(g.definition, lookup) + '</p></article>',
        )
        .join('') +
      '</div></section>'
    : '';

  const footnotesHtml = doc.footnotes.length
    ? '<footer class="sn-footnotes" id="footnotes"><h2 class="sn-h sn-h2">Sources &amp; Evidence Footnotes</h2><ol>' +
      [...doc.footnotes]
        .sort((a, b) => a.number - b.number)
        .map(fn => {
          const url = safeExternalUrl(fn.url);
          return (
            '<li id="fn-' + fn.number + '" value="' + fn.number + '">' +
            '<strong>' + (url ? '<a href="' + escHtml(url) + '" rel="noopener noreferrer">' + escHtml(fn.title) + '</a>' : escHtml(fn.title)) + '</strong>' +
            (fn.pageLabel ? ' <span class="sn-fn-meta">(' + escHtml(fn.pageLabel) + ')</span>' : '') +
            (fn.citationId ? ' <span class="sn-fn-meta">[' + escHtml(fn.citationId) + ']</span>' : '') +
            (fn.excerpt ? '<div class="sn-fn-excerpt">“' + escHtml(fn.excerpt.slice(0, 320)) + '”</div>' : '') +
            '</li>'
          );
        })
        .join('') +
      '</ol></footer>'
    : '';

  const css = [
    ':root{--bg:' + palette.bg + ';--card:' + palette.card + ';--ink:' + palette.ink + ';--muted:' + palette.muted + ';--border:' + palette.border + ';--soft:' + palette.soft + ';--accent:' + accent + '}',
    '*{box-sizing:border-box}',
    'html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);font:15px/1.62 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    'body[data-format="handwritten"]{font-family:"Segoe Print","Bradley Hand","Chalkboard SE","Marker Felt",Georgia,serif;background-image:repeating-linear-gradient(to bottom,transparent 0,transparent 29px,rgba(120,110,85,.18) 30px)}',
    '.sn-doc{max-width:' + (doc.studyFormat === 'cheat-sheet' ? '1040px' : '860px') + ';margin:0 auto;padding:36px 28px 56px}',
    'body[data-format="handwritten"] .sn-doc{border-left:2px solid rgba(217,100,100,.48);padding-left:34px}',
    '.sn-header{border-bottom:2px solid var(--border);padding-bottom:18px;margin-bottom:22px}',
    '.sn-kicker{display:inline-block;font:600 11px/1.3 ui-monospace,SFMono-Regular,Consolas,monospace;text-transform:uppercase;letter-spacing:.11em;color:var(--accent);background:var(--soft);padding:4px 9px;border-radius:99px;margin-bottom:8px}',
    '.sn-title{margin:0;font-size:2rem;line-height:1.18;letter-spacing:-.03em}',
    '.sn-sub{margin:6px 0 0;color:var(--muted);font-size:1.02rem}',
    '.sn-toc{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px 18px;margin-bottom:22px}',
    '.sn-toc-title{font-weight:700;font-size:.82rem;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin-bottom:8px}',
    '.sn-toc ol{margin:0;padding:0;list-style:none;display:grid;gap:4px}',
    '.sn-toc a{color:var(--ink);text-decoration:none}',
    '.sn-toc a:hover{color:var(--accent);text-decoration:underline}',
    '.sn-toc a span{color:var(--accent);font-family:ui-monospace,monospace;font-size:.84em;margin-right:5px}',
    '.sn-toc-l2{padding-left:16px}.sn-toc-l3{padding-left:32px}',
    '.sn-summary-box,.sn-lead{background:var(--soft);border-left:3.5px solid var(--accent);padding:12px 16px;border-radius:8px;margin:0 0 20px}',
    '.sn-flow{display:grid;gap:14px}',
    '.sn-h{margin:18px 0 6px;line-height:1.26;color:var(--ink);page-break-after:avoid;break-after:avoid}',
    '.sn-h1{font-size:1.32rem;border-bottom:1px solid var(--border);padding-bottom:5px}',
    '.sn-h2{font-size:1.12rem}.sn-h3{font-size:.98rem;color:var(--muted)}',
    '.sn-p{margin:0}',
    '.sn-code-inline{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:.88em;background:var(--card);border:1px solid var(--border);padding:1px 5px;border-radius:5px}',
    '.sn-fn-sup a{color:var(--accent);text-decoration:none;font-weight:650}',
    '.sn-eq-card{margin:4px 0;padding:13px 16px;background:var(--card);border:1px solid var(--border);border-radius:11px;break-inside:avoid}',
    '.sn-eq-label{font-weight:650;font-size:.84rem;color:var(--accent);margin-bottom:4px}',
    '.sn-eq-notes{margin:8px 0 0;font-size:.88rem;color:var(--muted)}',
    '.sn-eq-vars,.sn-table{width:100%;border-collapse:collapse;font-size:.88rem;margin-top:8px}',
    '.sn-eq-vars th,.sn-eq-vars td,.sn-table th,.sn-table td{border:1px solid var(--border);padding:7px 10px;text-align:left;vertical-align:top}',
    '.sn-eq-vars th,.sn-table th{background:var(--soft);font-weight:650}',
    '.sn-table-cap,.sn-list-title{font-weight:650;font-size:.88rem;margin-bottom:5px}',
    '.sn-callout{padding:12px 15px;border-radius:10px;border:1px solid var(--border);border-left:4px solid var(--accent);background:var(--card);break-inside:avoid}',
    '.sn-tone-caution{border-left-color:#d97706}',
    '.sn-tone-tip,.sn-tone-mnemonic{border-left-color:#059669}',
    '.sn-callout-title{font-weight:700;font-size:.83rem;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px;color:var(--accent)}',
    '.sn-tone-caution .sn-callout-title{color:#d97706}',
    '.sn-tone-tip .sn-callout-title,.sn-tone-mnemonic .sn-callout-title{color:#059669}',
    '.sn-list{margin:0;padding-left:20px;display:grid;gap:4px}',
    '.sn-list-checklist{list-style:none;padding-left:4px}',
    '.sn-code-card{border:1px solid var(--border);border-radius:10px;overflow:hidden;background:var(--card);break-inside:avoid}',
    '.sn-code-head{display:flex;justify-content:space-between;padding:6px 12px;font:600 .76rem/1.3 ui-monospace,monospace;background:var(--soft);border-bottom:1px solid var(--border)}',
    '.sn-pre{margin:0;padding:12px;overflow-x:auto;font:13px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace}',
    '.sn-details,.sn-quiz-card{border:1px solid var(--border);border-radius:10px;padding:11px 14px;background:var(--card);break-inside:avoid}',
    '.sn-details summary,.sn-quiz-toggle summary{cursor:pointer;font-weight:650;color:var(--accent)}',
    '.sn-details-body,.sn-quiz-ans{margin-top:8px;padding-top:8px;border-top:1px dashed var(--border)}',
    '.sn-quiz-badge{display:inline-block;font:700 .7rem/1 ui-monospace,monospace;text-transform:uppercase;padding:3px 7px;border-radius:5px;background:var(--soft);color:var(--accent);margin-right:6px}',
    '.sn-quiz-opts{margin:8px 0;padding-left:22px}',
    '.sn-quiz-toggle{margin-top:7px}',
    '.sn-cheat-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}',
    '.sn-cheat-card{border:1px solid var(--border);border-radius:10px;padding:12px;background:var(--card);display:grid;gap:8px;break-inside:avoid;font-size:.88rem}',
    '.sn-cheat-card .sn-h1{margin-top:0;font-size:1.04rem}',
    '.sn-cornell-grid{border:1.5px solid var(--border);border-radius:12px;overflow:hidden;background:var(--card)}',
    '.sn-cornell-head{display:grid;grid-template-columns:28% 72%;background:var(--soft);border-bottom:1.5px solid var(--border);font-weight:700;font-size:.82rem;text-transform:uppercase;letter-spacing:.06em}',
    '.sn-cornell-head > div{padding:9px 14px}',
    '.sn-cornell-head > div:first-child{border-right:1.5px solid var(--border)}',
    '.sn-cornell-row{display:grid;grid-template-columns:28% 72%;border-bottom:1px solid var(--border);break-inside:avoid}',
    '.sn-cornell-cue{padding:14px;border-right:1.5px solid var(--border);font-weight:650;color:var(--accent);font-size:.92rem}',
    '.sn-cornell-notes{padding:14px;display:grid;gap:10px}',
    '.sn-cornell-notes .sn-h1{margin-top:0}',
    '.sn-cornell-summary{padding:15px 18px;background:var(--soft);border-top:2px solid var(--accent)}',
    '.sn-cornell-sum-label{font-weight:700;font-size:.8rem;text-transform:uppercase;letter-spacing:.07em;color:var(--accent);margin-bottom:4px}',
    '.sn-glossary{margin-top:26px}',
    '.sn-glossary-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;margin-top:10px}',
    '.sn-term-card{border:1px solid var(--border);border-radius:9px;padding:10px 13px;background:var(--card);break-inside:avoid}',
    '.sn-term-head{display:flex;justify-content:space-between;gap:8px;align-items:baseline;margin-bottom:4px}',
    '.sn-term-card p{margin:0;font-size:.9rem;color:var(--muted)}',
    '.sn-footnotes{margin-top:28px;padding-top:16px;border-top:1.5px solid var(--border);font-size:.86rem}',
    '.sn-footnotes ol{margin:8px 0 0;padding-left:22px;display:grid;gap:6px}',
    '.sn-fn-meta{color:var(--muted)}',
    '.sn-fn-excerpt{color:var(--muted);font-style:italic;margin-top:2px}',
    '@media (max-width:680px){.sn-cheat-grid,.sn-cornell-head,.sn-cornell-row{grid-template-columns:1fr}.sn-cornell-cue,.sn-cornell-head > div:first-child{border-right:0;border-bottom:1px dashed var(--border)}}',
    '@media print{@page{size:letter;margin:' + (doc.studyFormat === 'cheat-sheet' ? '0.35in' : '0.55in') + '}.sn-doc{max-width:none;padding:0}}',
    SMARTNOTES_MATH_CSS,
  ].join('\n');

  return (
    '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; base-uri \'none\'; form-action \'none\'">\n' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n' +
    '<title>' + escHtml(doc.title) + ' — SmartNotes</title>\n' +
    '<style>' + css + '</style>\n</head>\n' +
    '<body data-format="' + escHtml(doc.studyFormat) + '">\n' +
    '<article class="sn-doc">\n' +
    '<header class="sn-header">' +
    '<span class="sn-kicker">PageLM SmartNotes · ' + escHtml(formatMeta.label) + '</span>' +
    '<h1 class="sn-title">' + escHtml(doc.title) + '</h1>' +
    (doc.subtitle ? '<p class="sn-sub">' + escHtml(doc.subtitle) + '</p>' : '') +
    '</header>\n' +
    tocHtml + '\n' +
    bodyContent + '\n' +
    glossaryHtml + '\n' +
    footnotesHtml + '\n' +
    '</article>\n</body>\n</html>\n'
  );
}

// ============================================================================
// 3. DOCX (.docx) OPENXML PACKAGE EXPORTER (via JSZip, zero directory entries)
// ============================================================================

type DocxRunOptions = {
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
  math?: boolean;
  superscript?: boolean;
  color?: string;
  sizeHalfPt?: number;
};

function docxRun(text: string, opts: DocxRunOptions = {}): string {
  if (!text) return '';
  const rPr: string[] = [];
  if (opts.mono) rPr.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
  else if (opts.math) rPr.push('<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math" w:cs="Cambria Math"/>');
  if (opts.bold) rPr.push('<w:b/><w:bCs/>');
  if (opts.italic) rPr.push('<w:i/><w:iCs/>');
  if (opts.color) rPr.push('<w:color w:val="' + opts.color + '"/>');
  if (opts.sizeHalfPt) rPr.push('<w:sz w:val="' + opts.sizeHalfPt + '"/><w:szCs w:val="' + opts.sizeHalfPt + '"/>');
  if (opts.superscript) rPr.push('<w:vertAlign w:val="superscript"/>');

  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const inner = lines
    .map((segment, idx) => {
      const preserve = /^\s|\s$/.test(segment) ? ' xml:space="preserve"' : '';
      const t = '<w:t' + preserve + '>' + escXml(segment) + '</w:t>';
      return idx === 0 ? t : '<w:br/>' + t;
    })
    .join('');
  return '<w:r>' + (rPr.length ? '<w:rPr>' + rPr.join('') + '</w:rPr>' : '') + inner + '</w:r>';
}

function docxInlineRuns(
  text: string,
  lookup: ReadonlyMap<string, number>,
  base: DocxRunOptions = {},
): string {
  const tokens = tokenizeInlineContent(text || '', lookup);
  return tokens
    .map(tok => {
      switch (tok.kind) {
        case 'text':
          return docxRun(tok.value, base);
        case 'bold':
          return docxRun(tok.value, { ...base, bold: true });
        case 'italic':
          return docxRun(tok.value, { ...base, italic: true });
        case 'code':
          return docxRun(tok.value, { ...base, mono: true, sizeHalfPt: 20, color: '1E293B' });
        case 'math':
          return docxRun(formatLatexAsUnicode(tok.latex), { ...base, math: true, italic: !tok.display, color: '1D4ED8' });
        case 'footnote':
          return docxRun('[' + (tok.number ?? tok.label) + ']', { ...base, superscript: true, bold: true, color: '2563EB' });
      }
    })
    .join('');
}

type DocxParaOptions = {
  style?: string;
  align?: 'left' | 'center' | 'right';
  numId?: 1 | 2;
  shadingFill?: string;
  leftBorderColor?: string;
  bottomBorderColor?: string;
  before?: number;
  after?: number;
  keepNext?: boolean;
};

function docxParagraph(runsXml: string, opts: DocxParaOptions = {}): string {
  const pPr: string[] = [];
  if (opts.style) pPr.push('<w:pStyle w:val="' + opts.style + '"/>');
  if (opts.keepNext) pPr.push('<w:keepNext/>');
  if (opts.numId) pPr.push('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="' + opts.numId + '"/></w:numPr>');
  if (opts.leftBorderColor || opts.bottomBorderColor) {
    pPr.push(
      '<w:pBdr>' +
        (opts.leftBorderColor ? '<w:left w:val="single" w:sz="18" w:space="10" w:color="' + opts.leftBorderColor + '"/>' : '') +
        (opts.bottomBorderColor ? '<w:bottom w:val="single" w:sz="6" w:space="4" w:color="' + opts.bottomBorderColor + '"/>' : '') +
      '</w:pBdr>',
    );
  }
  if (opts.shadingFill) {
    pPr.push('<w:shd w:val="clear" w:color="auto" w:fill="' + opts.shadingFill + '"/>');
  }
  if (opts.before !== undefined || opts.after !== undefined) {
    pPr.push(
      '<w:spacing w:before="' + (opts.before ?? 0) + '" w:after="' + (opts.after ?? 120) + '"/>',
    );
  }
  if (opts.align) pPr.push('<w:jc w:val="' + opts.align + '"/>');
  return '<w:p>' + (pPr.length ? '<w:pPr>' + pPr.join('') + '</w:pPr>' : '') + runsXml + '</w:p>';
}

function docxTable(
  headers: string[] | null,
  rowsXmlCells: string[][],
  colWidthsDxa: number[],
): string {
  const totalWidth = colWidthsDxa.reduce((acc, w) => acc + w, 0);
  const grid = '<w:tblGrid>' + colWidthsDxa.map(w => '<w:gridCol w:w="' + w + '"/>').join('') + '</w:tblGrid>';
  const tblPr =
    '<w:tblPr>' +
    '<w:tblW w:w="' + totalWidth + '" w:type="dxa"/>' +
    '<w:tblBorders>' +
    '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>' +
    '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>' +
    '</w:tblBorders>' +
    '<w:tblCellMar>' +
    '<w:top w:w="90" w:type="dxa"/><w:left w:w="130" w:type="dxa"/>' +
    '<w:bottom w:w="90" w:type="dxa"/><w:right w:w="130" w:type="dxa"/>' +
    '</w:tblCellMar>' +
    '</w:tblPr>';

  const headerRow = headers
    ? '<w:tr><w:trPr><w:tblHeader/></w:trPr>' +
      headers
        .map(
          (hXml, idx) =>
            '<w:tc><w:tcPr><w:tcW w:w="' + colWidthsDxa[idx] + '" w:type="dxa"/>' +
            '<w:shd w:val="clear" w:color="auto" w:fill="EFF6FF"/></w:tcPr>' +
            hXml +
            '</w:tc>',
        )
        .join('') +
      '</w:tr>'
    : '';

  const bodyRows = rowsXmlCells
    .map(
      row =>
        '<w:tr>' +
        colWidthsDxa
          .map(
            (w, idx) =>
              '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/></w:tcPr>' +
              (row[idx] || docxParagraph('')) +
              '</w:tc>',
          )
          .join('') +
        '</w:tr>',
    )
    .join('');

  return '<w:tbl>' + tblPr + grid + headerRow + bodyRows + '</w:tbl>';
}

function renderDocxBlocks(
  blocks: readonly SmartNotesBlock[],
  lookup: ReadonlyMap<string, number>,
  availWidthDxa: number,
): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    if (block.type === 'heading') {
      const style = block.level === 1 ? 'Heading1' : block.level === 2 ? 'Heading2' : 'Heading3';
      out.push(docxParagraph(docxInlineRuns(block.text || 'Untitled', lookup), { style, keepNext: true }));
    } else if (block.type === 'paragraph') {
      if (block.text.trim()) {
        out.push(docxParagraph(docxInlineRuns(block.text, lookup), { after: 140 }));
      }
    } else if (block.type === 'equation') {
      if (block.label?.trim()) {
        out.push(docxParagraph(docxRun(block.label.trim(), { bold: true, color: '1D4ED8', sizeHalfPt: 20 }), { before: 120, after: 40, keepNext: true }));
      }
      out.push(
        docxParagraph(docxRun(formatLatexAsUnicode(block.latex), { math: true, sizeHalfPt: 26, color: '0F172A' }), {
          align: 'center',
          shadingFill: 'F8FAFC',
          before: 60,
          after: 100,
        }),
      );
      if (block.variables?.length) {
        const w0 = Math.round(availWidthDxa * 0.22);
        const w2 = Math.round(availWidthDxa * 0.22);
        const w1 = availWidthDxa - w0 - w2;
        out.push(
          docxTable(
            [
              docxParagraph(docxRun('Symbol', { bold: true })),
              docxParagraph(docxRun('Meaning', { bold: true })),
              docxParagraph(docxRun('Unit', { bold: true })),
            ],
            block.variables.map(v => [
              docxParagraph(docxRun(formatLatexAsUnicode(v.symbol), { math: true, bold: true })),
              docxParagraph(docxInlineRuns(v.meaning, lookup)),
              docxParagraph(docxRun(v.unit || '—')),
            ]),
            [w0, w1, w2],
          ),
        );
      }
      if (block.notes?.trim()) {
        out.push(docxParagraph(docxInlineRuns(block.notes, lookup, { italic: true, color: '475569' }), { before: 60, after: 140 }));
      }
    } else if (block.type === 'callout') {
      const borderColor =
        block.tone === 'caution' ? 'D97706' :
        block.tone === 'tip' || block.tone === 'mnemonic' ? '059669' : '2563EB';
      const fill =
        block.tone === 'caution' ? 'FFFBEB' :
        block.tone === 'tip' || block.tone === 'mnemonic' ? 'ECFDF5' : 'F8FAFC';
      const runs =
        docxRun((block.label || block.tone.toUpperCase()) + ': ', { bold: true, color: borderColor }) +
        docxInlineRuns(block.text, lookup);
      out.push(
        docxParagraph(runs, {
          leftBorderColor: borderColor,
          shadingFill: fill,
          before: 100,
          after: 140,
        }),
      );
    } else if (block.type === 'list') {
      if (block.title?.trim()) {
        out.push(docxParagraph(docxInlineRuns(block.title, lookup, { bold: true }), { before: 80, after: 40, keepNext: true }));
      }
      for (const item of block.items) {
        if (block.style === 'checklist') {
          const checkMark = item.checked ? '[x] ' : '[ ] ';
          out.push(docxParagraph(docxRun(checkMark, { mono: true, bold: true }) + docxInlineRuns(item.text, lookup), { after: 60 }));
        } else {
          out.push(
            docxParagraph(docxInlineRuns(item.text, lookup), {
              numId: block.style === 'numbered' ? 2 : 1,
              after: 60,
            }),
          );
        }
      }
    } else if (block.type === 'table') {
      if (block.caption?.trim()) {
        out.push(docxParagraph(docxInlineRuns(block.caption, lookup, { italic: true, color: '475569' }), { before: 100, after: 40, keepNext: true }));
      }
      const cols = Math.max(2, block.columns.length);
      const baseW = Math.floor(availWidthDxa / cols);
      const widths = Array.from({ length: cols }, (_, idx) =>
        idx === cols - 1 ? availWidthDxa - baseW * (cols - 1) : baseW,
      );
      out.push(
        docxTable(
          block.columns.map(col => docxParagraph(docxInlineRuns(col, lookup, { bold: true }), { after: 40 })),
          block.rows.map(row =>
            Array.from({ length: cols }, (_, idx) =>
              docxParagraph(docxInlineRuns(row[idx] ?? '', lookup), { after: 40 }),
            ),
          ),
          widths,
        ),
      );
      out.push(docxParagraph('', { after: 80 }));
    } else if (block.type === 'code') {
      const label = (block.title ? block.title + ' · ' : '') + (block.language || 'code');
      out.push(docxParagraph(docxRun(label, { bold: true, mono: true, sizeHalfPt: 18, color: '475569' }), { before: 100, after: 20, keepNext: true }));
      out.push(
        docxParagraph(docxRun(block.code, { mono: true, sizeHalfPt: 19, color: '0F172A' }), {
          shadingFill: 'F1F5F9',
          leftBorderColor: '64748B',
          after: 140,
        }),
      );
    } else if (block.type === 'collapsible') {
      out.push(
        docxParagraph(
          docxRun(block.summary || 'Details', { bold: true, color: '1E3A8A' }) +
            docxRun('\n', {}) +
            docxInlineRuns(block.body, lookup),
          { leftBorderColor: '94A3B8', shadingFill: 'F8FAFC', before: 80, after: 140 },
        ),
      );
    } else if (block.type === 'quiz') {
      const qRuns = docxRun('Self-Check: ', { bold: true, color: '2563EB' }) + docxInlineRuns(block.question, lookup, { bold: true });
      out.push(docxParagraph(qRuns, { before: 100, after: 60, keepNext: true }));
      if (block.options?.filter(Boolean).length) {
        block.options.filter(Boolean).forEach((opt, idx) => {
          out.push(docxParagraph(docxRun('(' + String.fromCharCode(65 + idx) + ') ', { bold: true }) + docxInlineRuns(opt, lookup), { after: 40 }));
        });
      }
      out.push(
        docxParagraph(docxRun('Answer: ', { bold: true, color: '059669' }) + docxInlineRuns(block.answer, lookup), {
          leftBorderColor: '10B981',
          shadingFill: 'F0FDF4',
          after: 140,
        }),
      );
    } else if (block.type === 'component') {
      const lines = notes_component_text(block.name, block.props);
      out.push(docxParagraph(docxRun(block.caption || block.name, { bold: true, color: '1E3A8A' }), { before: 80, after: 40, keepNext: true }));
      for (const line of lines) {
        out.push(docxParagraph(docxInlineRuns(line.replace(/^•\s*/, ''), lookup), { numId: 1, after: 40 }));
      }
    }
  }
  return out;
}

export async function renderSmartNotesDocx(doc: SmartNotesDocument): Promise<Uint8Array> {
  const formatMeta = STUDY_FORMATS.find(f => f.id === doc.studyFormat) ?? STUDY_FORMATS[0];
  const lookup = buildFootnoteLookup(doc.footnotes);
  const marginDxa = doc.studyFormat === 'cheat-sheet' ? 720 : 1080;
  const contentWidthDxa = 12240 - marginDxa * 2;

  const hyperlinks: { id: string; url: string }[] = [];
  const registerLink = (url: string): string => {
    const id = 'rIdExt' + (hyperlinks.length + 1);
    hyperlinks.push({ id, url });
    return id;
  };

  const bodyElements: string[] = [];
  bodyElements.push(docxParagraph(docxRun('PageLM SmartNotes · ' + formatMeta.label, { bold: true, color: '2563EB', sizeHalfPt: 19 }), { after: 40 }));
  bodyElements.push(docxParagraph(docxRun(doc.title, { bold: true, sizeHalfPt: 44, color: '0F172A' }), { style: 'Title', after: 80 }));
  if (doc.subtitle.trim()) {
    bodyElements.push(docxParagraph(docxRun(doc.subtitle.trim(), { color: '475569', sizeHalfPt: 24 }), { style: 'Subtitle', after: 180 }));
  }

  if (doc.summary.trim() && doc.studyFormat !== 'cornell') {
    bodyElements.push(
      docxParagraph(docxRun('Overview: ', { bold: true, color: '1D4ED8' }) + docxInlineRuns(doc.summary.trim(), lookup), {
        leftBorderColor: '2563EB',
        shadingFill: 'EFF6FF',
        before: 80,
        after: 200,
      }),
    );
  }

  if (doc.studyFormat === 'cornell') {
    const rows = groupBlocksForCornell(doc.blocks);
    const cueW = Math.round(contentWidthDxa * 0.3);
    const notesW = contentWidthDxa - cueW;
    const cornellCells = rows.map(row => {
      const cueCell = docxParagraph(docxInlineRuns(row.cue, lookup, { bold: true, color: '1D4ED8' }), { after: 80 });
      const notesItems: string[] = [];
      if (row.heading) {
        notesItems.push(docxParagraph(docxInlineRuns(row.heading, lookup, { bold: true, sizeHalfPt: 26 }), { style: 'Heading2', after: 80 }));
      }
      notesItems.push(...renderDocxBlocks(row.blocks, lookup, notesW - 300));
      return [cueCell, (notesItems.length ? notesItems : [docxParagraph('')]).join('')];
    });
    bodyElements.push(
      docxTable(
        [
          docxParagraph(docxRun('Cue / Recall Prompts', { bold: true, color: '1E3A8A' })),
          docxParagraph(docxRun('Study Notes', { bold: true, color: '1E3A8A' })),
        ],
        cornellCells,
        [cueW, notesW],
      ),
    );
    if (doc.summary.trim()) {
      bodyElements.push(
        docxParagraph(
          docxRun('Cornell Synthesis Summary: ', { bold: true, color: '1D4ED8' }) + docxInlineRuns(doc.summary.trim(), lookup),
          { leftBorderColor: '2563EB', shadingFill: 'EFF6FF', before: 200, after: 180 },
        ),
      );
    }
  } else {
    bodyElements.push(...renderDocxBlocks(doc.blocks, lookup, contentWidthDxa));
  }

  if (doc.glossary.length) {
    bodyElements.push(docxParagraph(docxRun('Glossary & Key Terms'), { style: 'Heading1', keepNext: true }));
    const wTerm = Math.round(contentWidthDxa * 0.28);
    const wDef = contentWidthDxa - wTerm;
    bodyElements.push(
      docxTable(
        [
          docxParagraph(docxRun('Term', { bold: true })),
          docxParagraph(docxRun('Definition', { bold: true })),
        ],
        doc.glossary.map(g => [
          docxParagraph(
            docxRun(g.term, { bold: true }) +
              (g.formula ? docxRun('\n' + formatLatexAsUnicode(g.formula), { math: true, color: '1D4ED8' }) : ''),
          ),
          docxParagraph(docxInlineRuns(g.definition, lookup)),
        ]),
        [wTerm, wDef],
      ),
    );
  }

  if (doc.footnotes.length) {
    bodyElements.push(docxParagraph(docxRun('Sources & Evidence Footnotes'), { style: 'Heading1', keepNext: true }));
    for (const fn of [...doc.footnotes].sort((a, b) => a.number - b.number)) {
      const extUrl = safeExternalUrl(fn.url);
      const linkXml = extUrl
        ? '<w:hyperlink r:id="' + registerLink(extUrl) + '">' +
          docxRun(fn.title, { bold: true, color: '2563EB' }) +
          '</w:hyperlink>'
        : docxRun(fn.title, { bold: true });
      const meta = [fn.pageLabel ? '(' + fn.pageLabel + ')' : '', fn.citationId ? '[' + fn.citationId + ']' : '']
        .filter(Boolean)
        .join(' ');
      const excerpt = fn.excerpt?.trim() ? ' — "' + fn.excerpt.trim().replace(/\s+/g, ' ').slice(0, 280) + '"' : '';
      bodyElements.push(
        docxParagraph(
          docxRun('[' + fn.number + '] ', { bold: true, color: '1D4ED8' }) +
            linkXml +
            (meta ? docxRun(' ' + meta, { color: '64748B', sizeHalfPt: 19 }) : '') +
            (excerpt ? docxRun(excerpt, { italic: true, color: '475569', sizeHalfPt: 19 }) : ''),
          { after: 80 },
        ),
      );
    }
  }

  const sectPr =
    '<w:sectPr>' +
    '<w:pgSz w:w="12240" w:h="15840"/>' +
    '<w:pgMar w:top="' + marginDxa + '" w:right="' + marginDxa + '" w:bottom="' + marginDxa + '" w:left="' + marginDxa + '" w:header="720" w:footer="720" w:gutter="0"/>' +
    '</w:sectPr>';

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:body>' +
    bodyElements.join('') +
    sectPr +
    '</w:body></w:document>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults>' +
    '<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:color w:val="0F172A"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="80"/><w:keepNext/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="0" w:after="180"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="475569"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="260" w:after="100"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="CBD5E1"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:color w:val="0F172A"/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:color w:val="1E293B"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="140" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:b/><w:color w:val="334155"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>' +
    '</w:styles>';

  const numberingXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:abstractNum w:abstractNumId="0">' +
    '<w:multiLevelType w:val="hybridMultilevel"/>' +
    '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="540" w:hanging="270"/></w:pPr></w:lvl>' +
    '</w:abstractNum>' +
    '<w:abstractNum w:abstractNumId="1">' +
    '<w:multiLevelType w:val="hybridMultilevel"/>' +
    '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="540" w:hanging="270"/></w:pPr></w:lvl>' +
    '</w:abstractNum>' +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>' +
    '</w:numbering>';

  const docRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
    hyperlinks
      .map(
        h =>
          '<Relationship Id="' + h.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="' + escXml(h.url) + '" TargetMode="External"/>',
      )
      .join('') +
    '</Relationships>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdDoc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rIdCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '<Relationship Id="rIdApp" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
    '</Relationships>';

  const isoNow = new Date(doc.updatedAt || Date.now()).toISOString();
  const coreXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:title>' + escXml(doc.title) + '</dc:title>' +
    '<dc:subject>' + escXml(formatMeta.label) + '</dc:subject>' +
    '<dc:creator>PageLM SmartNotes</dc:creator>' +
    '<dc:description>' + escXml((doc.summary || doc.subtitle || '').slice(0, 500)) + '</dc:description>' +
    '<dcterms:created xsi:type="dcterms:W3CDTF">' + isoNow + '</dcterms:created>' +
    '<dcterms:modified xsi:type="dcterms:W3CDTF">' + isoNow + '</dcterms:modified>' +
    '</cp:coreProperties>';

  const appXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
    '<Application>PageLM SmartNotes</Application>' +
    '</Properties>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
    '</Types>';

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml, { createFolders: false });
  zip.file('_rels/.rels', rootRelsXml, { createFolders: false });
  zip.file('docProps/core.xml', coreXml, { createFolders: false });
  zip.file('docProps/app.xml', appXml, { createFolders: false });
  zip.file('word/document.xml', documentXml, { createFolders: false });
  zip.file('word/styles.xml', stylesXml, { createFolders: false });
  zip.file('word/numbering.xml', numberingXml, { createFolders: false });
  zip.file('word/_rels/document.xml.rels', docRelsXml, { createFolders: false });

  return await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
