import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { generated_image } from '../../providers/images/index.ts';
import { has_notes_appearance, type notes_appearance } from './notes_appearance.ts';
import { pick_theme, type notes_source, type theme_name } from './notes_pdf.ts';
import { is_three_component, render_notes_component } from './notes_kit.ts';
import { notes_print_styles } from './notes_print_styles.ts';
import { notes_recipe_css } from './notes_recipe_css.ts';
import { html_visible_lines } from './notes_rich_pdf.ts';
import type { notes } from './notes_schema.ts';
import { default_notes_style, notes_style_meta, notes_style_spec, style_palette } from './notes_styles.ts';

type palette = {
  ink: string; muted: string; accent: string; accent_soft: string; accent2: string;
  card: string; border: string; line: string; table_alt: string;
  cover_bg: string; cover_ink: string; cover_muted: string; cover_accent: string; cover_secondary: string;
};

const palettes: Record<theme_name, palette> = {
  ocean: {
    ink: '#0f172a', muted: '#475569', accent: '#0369a1', accent_soft: '#e0f2fe', accent2: '#0ea5e9', card: '#f8fafc', border: '#dbe7f3', line: '#d7e3ee', table_alt: '#f1f7fc',
    cover_bg: '#071a2b', cover_ink: '#f4f9ff', cover_muted: '#a9c4dd', cover_accent: '#38bdf8', cover_secondary: '#fbbf24'
  },
  forest: {
    ink: '#10231a', muted: '#4b6355', accent: '#166534', accent_soft: '#dcfce7', accent2: '#16a34a', card: '#f7fbf8', border: '#d7e8dc', line: '#d5e5d9', table_alt: '#f1f8f2',
    cover_bg: '#0b241a', cover_ink: '#f3fff7', cover_muted: '#a8c9b5', cover_accent: '#4ade80', cover_secondary: '#facc15'
  },
  sunset: {
    ink: '#2a1710', muted: '#6b4a3e', accent: '#b45309', accent_soft: '#ffedd5', accent2: '#f97316', card: '#fffbf7', border: '#f1dccf', line: '#f2dfd4', table_alt: '#fdf6f0',
    cover_bg: '#2a1020', cover_ink: '#fff7ed', cover_muted: '#f0c6b8', cover_accent: '#fb923c', cover_secondary: '#f472b6'
  },
  violet: {
    ink: '#1e1236', muted: '#5b4b76', accent: '#6d28d9', accent_soft: '#ede9fe', accent2: '#8b5cf6', card: '#faf8ff', border: '#e4dcf5', line: '#e2d9f2', table_alt: '#f5f1fd',
    cover_bg: '#190b33', cover_ink: '#faf5ff', cover_muted: '#c9b8e8', cover_accent: '#a78bfa', cover_secondary: '#22d3ee'
  },
  graphite: {
    ink: '#111827', muted: '#4b5563', accent: '#334155', accent_soft: '#eef2f6', accent2: '#64748b', card: '#f8fafc', border: '#d7dee7', line: '#d8dfe7', table_alt: '#f4f6f9',
    cover_bg: '#111418', cover_ink: '#f8fafc', cover_muted: '#b6c0cc', cover_accent: '#94a3b8', cover_secondary: '#f59e0b'
  }
};

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string));
const data_url = (mime: string, data: Uint8Array) => /^image\/(?:png|jpeg|webp|gif)$/i.test(mime) ? `data:${mime};base64,${Buffer.from(data).toString('base64')}` : '';

export type notes_html_options = {
  theme?: string;
  style?: string;
  appearance?: notes_appearance;
  print?: boolean;
  book?: boolean;
  image?: generated_image | null;
  images?: Map<string, { data: Uint8Array; mime: string }>;
  sources?: notes_source[];
  date?: Date;
};

export const note_has_rich_blocks = (note: notes) =>
  note.format === 'html' || note.sections.some(section => section.blocks.some(block => block.type === 'component' || block.type === 'html'));

export const note_uses_three = (note: notes) => note.sections.some(section => section.blocks
  .some(block => block.type === 'component' && is_three_component(block.name)));

const css_for = (palette: palette) => `
@font-face{font-family:"NoteSans";src:url("data:font/ttf;base64,__FONT__") format("truetype");font-weight:100 900;font-style:normal;font-display:block}
:root{--ink:${palette.ink};--muted:${palette.muted};--accent:${palette.accent};--accent-soft:${palette.accent_soft};--accent2:${palette.accent2};--card:${palette.card};--border:${palette.border};--line:${palette.line};--alt:${palette.table_alt};--cover-bg:${palette.cover_bg};--cover-ink:${palette.cover_ink};--cover-muted:${palette.cover_muted};--cover-accent:${palette.cover_accent};--cover-secondary:${palette.cover_secondary}}
@page{size:Letter;margin:0.55in 0.6in}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;color:var(--ink);font:10.5pt/1.55 "NoteSans","Noto Sans","DejaVu Sans",Arial,sans-serif;background:#fff;overflow-wrap:anywhere}
h1,h2,h3,h4,h5{margin:0;color:var(--ink);line-height:1.2;letter-spacing:-.025em}
p{margin:0 0 8px}
a{color:var(--accent);text-decoration:none}
.cover{min-height:9.8in;display:flex;flex-direction:column;justify-content:space-between;background:var(--cover-bg);color:var(--cover-ink);border-radius:18px;padding:.55in;position:relative;overflow:hidden;break-after:page;page-break-after:always}
.cover:before{content:"";position:absolute;right:-1.3in;top:-1.3in;width:4.4in;height:4.4in;border-radius:50%;background:var(--cover-accent);opacity:.18}
.cover:after{content:"";position:absolute;left:-1.1in;bottom:-1.7in;width:4.2in;height:4.2in;border-radius:50%;background:var(--cover-secondary);opacity:.14}
.cover-top,.cover-mid,.cover-foot{position:relative;z-index:1}
.cover-kicker{display:inline-block;font-size:9pt;letter-spacing:.16em;text-transform:uppercase;color:var(--cover-accent);border:1px solid color-mix(in srgb,var(--cover-accent) 45%,transparent);border-radius:99px;padding:5px 11px;font-weight:700}
.cover h1{color:var(--cover-ink);font-size:38pt;font-weight:750;letter-spacing:-.045em;line-height:1.06;margin:18px 0 12px;max-width:6in}
.cover-sub{font-size:14pt;color:var(--cover-muted);max-width:5.5in;line-height:1.4}
.cover-art{margin:24px 0;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);min-height:2.6in;display:flex;align-items:center;justify-content:center}
.cover-art img{display:block;width:100%;max-height:3.2in;object-fit:cover}
.cover-art.vector{height:2.8in;background:radial-gradient(circle at 25% 25%,color-mix(in srgb,var(--cover-accent) 52%,transparent),transparent 52%),radial-gradient(circle at 78% 68%,color-mix(in srgb,var(--cover-secondary) 42%,transparent),transparent 48%),rgba(255,255,255,.04)}
.cover-art.vector i{position:absolute;width:1.7in;height:1.7in;border:1px solid rgba(255,255,255,.25);border-radius:28px;transform:rotate(18deg)}
.cover-art.vector i:nth-child(2){width:1.1in;height:1.1in;transform:rotate(-22deg) translate(34px,-18px);border-color:var(--cover-accent)}
.cover-art.vector i:nth-child(3){width:.55in;height:.55in;border-radius:50%;transform:translate(-64px,34px);border-color:var(--cover-secondary)}
.cover-art.vector{position:relative}
.cover-summary{font-size:10.5pt;color:var(--cover-muted);line-height:1.55;max-width:5.8in;margin-top:12px}
.cover-foot{display:flex;justify-content:space-between;align-items:flex-end;border-top:1px solid rgba(255,255,255,.16);padding-top:14px;font-size:8.5pt;color:var(--cover-muted);letter-spacing:.04em;text-transform:uppercase}
.cover-foot strong{color:var(--cover-ink)}
.page-section{break-inside:auto}
.section-head{display:flex;gap:14px;align-items:flex-start;margin:0 0 14px;break-after:avoid}
.section-num{flex:0 0 auto;width:32px;height:32px;border-radius:9px;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;font-size:9.5pt;font-weight:700}
.section-head h2{font-size:19pt;letter-spacing:-.035em}
.section-head small{display:block;color:var(--muted);font-size:8.5pt;letter-spacing:.12em;text-transform:uppercase;margin-bottom:3px}
.block{margin:0 0 12px;break-inside:avoid}
.block p{font-size:10.5pt;line-height:1.62}
.callout{display:flex;flex-direction:column;gap:4px;border-left:4px solid var(--accent);background:var(--accent-soft);border-radius:0 10px 10px 0;padding:11px 14px}
.callout strong{font-size:9pt;text-transform:uppercase;letter-spacing:.08em;color:var(--accent)}
.callout.caution{border-color:#b45309;background:#fef3c7}.callout.caution strong{color:#92400e}
.callout.tip{border-color:#0f766e;background:#ccfbf1}.callout.tip strong{color:#115e59}
.block-list h4,.block-table h4{margin-bottom:7px;font-size:11pt}
.block-list ul{margin:0;padding-left:18px;columns:1}
.block-list li{margin:4px 0}
.table-wrap{border:1px solid var(--border);border-radius:10px;overflow:hidden}
table{width:100%;border-collapse:collapse;font-size:9pt}
th{background:var(--accent);color:#fff;text-align:left;padding:8px 10px;font-weight:650}
td{padding:7px 10px;border-top:1px solid var(--line);vertical-align:top}
tbody tr:nth-child(even){background:var(--alt)}
.example{border:1px solid var(--border);border-radius:11px;padding:12px 14px;background:var(--card)}
.example .q{font-weight:700;margin-bottom:5px}
.example .a{color:var(--muted);margin:0}
figure{margin:0}
figcaption{font-size:8.5pt;color:var(--muted);margin-top:6px;line-height:1.4}
.inline-image{border:1px solid var(--border);border-radius:12px;overflow:hidden;background:var(--card)}
.inline-image img{display:block;width:100%;max-height:3.4in;object-fit:contain;background:#fff}
.inline-image figcaption{padding:8px 11px;margin:0}
.image-missing{border:1px dashed var(--border);border-radius:10px;padding:12px;color:var(--muted);font-size:9pt}
.contents{margin:.15in 0 .35in;border:1px solid var(--border);border-radius:14px;padding:16px 18px;background:var(--card);break-inside:avoid}
.contents h3{font-size:11pt;margin-bottom:9px}
.contents ol{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:6px 24px}
.contents li{display:flex;gap:8px;font-size:9.5pt;color:var(--ink)}
.contents li span{color:var(--accent);font-weight:700;font-variant-numeric:tabular-nums}
.titled{margin:0 0 12px;break-after:avoid}
.titled small{display:block;color:var(--accent);font-size:8.5pt;letter-spacing:.12em;text-transform:uppercase;font-weight:700;margin-bottom:3px}
.titled h2{font-size:19pt}
.titled p{color:var(--muted);font-size:9.5pt;margin:4px 0 0}
.terms{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.term{border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:0 10px 10px 0;padding:10px 12px;background:var(--card);break-inside:avoid}
.term strong{display:block;color:var(--accent);font-size:10pt;margin-bottom:3px}
.term p{font-size:9pt;margin:0;line-height:1.5}
.questions{display:grid;gap:10px}
.question{border:1px solid var(--border);border-radius:11px;background:var(--card);padding:11px 13px;break-inside:avoid}
.question h5{font-size:10pt;display:flex;gap:8px}
.question h5 span{color:var(--accent)}
.answer{margin:7px 0 0;background:var(--accent-soft);border-radius:8px;padding:8px 10px;font-size:9pt;line-height:1.5}
.answer strong{color:var(--accent);text-transform:uppercase;font-size:7.5pt;letter-spacing:.08em;margin-right:5px}
.sources{display:grid;gap:9px}
.source{display:flex;gap:11px;border:1px solid var(--border);border-radius:11px;padding:11px 13px;background:var(--card);break-inside:avoid}
.source-n{flex:0 0 auto;width:25px;height:25px;border-radius:7px;background:var(--accent-soft);color:var(--accent);display:flex;align-items:center;justify-content:center;font-size:8.5pt;font-weight:700}
.source-body{min-width:0;flex:1}
.source-title{font-weight:650;font-size:10pt;color:var(--ink);margin:0 0 3px;line-height:1.35}
.source-meta{font-size:8pt;color:var(--accent);margin:0 0 4px;line-height:1.4}
.source-url{font-size:8pt;color:var(--muted);margin:0 0 5px;word-break:break-all}
.source-detail{font-size:8.8pt;color:var(--muted);margin:0;line-height:1.45}
.image-credit{font-size:8pt;color:var(--muted);margin-top:10px}
/* Component kit */
.nk-comp{margin:0 0 12px;break-inside:avoid}
.nk-panel{border:1px solid var(--border);border-radius:13px;padding:14px 16px;background:var(--card)}
.nk-c-title{font-size:11.5pt;margin:0 0 10px}
.nk-hero{background:linear-gradient(135deg,var(--accent-soft),var(--card));border:1px solid var(--border);border-radius:15px;padding:20px 22px;margin:0 0 12px}
.nk-hero h3{font-size:19pt;letter-spacing:-.035em;margin-bottom:6px}
.nk-hero p{color:var(--muted);font-size:10.5pt;margin:0 0 8px}
.nk-tags{display:flex;flex-wrap:wrap;gap:6px}
.nk-tags span{background:#fff;border:1px solid var(--border);color:var(--accent);border-radius:99px;padding:3px 9px;font-size:8.5pt;font-weight:600}
.nk-keypoints{margin:0;padding-left:18px}
.nk-keypoints li{margin:5px 0}
.nk-card-grid{display:grid;grid-template-columns:repeat(var(--cols,2),minmax(0,1fr));gap:9px}
.nk-card{border:1px solid var(--border);border-radius:11px;padding:11px 12px;background:#fff;break-inside:avoid}
.nk-card h5{font-size:10.5pt;margin-bottom:4px}
.nk-card p{margin:0;font-size:9.2pt;color:var(--muted);line-height:1.48}
.nk-chip{display:inline-block;font-size:7.5pt;text-transform:uppercase;letter-spacing:.07em;color:var(--accent);background:var(--accent-soft);border-radius:99px;padding:2px 7px;margin-bottom:5px;font-weight:700}
.nk-callout{border-left:4px solid var(--accent);background:var(--accent-soft);border-radius:0 11px 11px 0;padding:11px 14px;margin:0 0 12px;break-inside:avoid}
.nk-callout strong{display:block;color:var(--accent);font-size:9pt;text-transform:uppercase;letter-spacing:.07em;margin-bottom:3px}
.nk-callout p{margin:0;font-size:10pt}
.nk-callout.nk-tip{border-color:#0f766e;background:#ccfbf1}.nk-callout.nk-tip strong{color:#115e59}
.nk-callout.nk-caution{border-color:#b45309;background:#fef3c7}.nk-callout.nk-caution strong{color:#92400e}
.nk-compare{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.nk-compare-side{border:1px solid var(--border);border-radius:11px;padding:11px 13px;background:#fff}
.nk-compare-side.nk-left{border-top:3px solid var(--accent)}
.nk-compare-side.nk-right{border-top:3px solid var(--accent2)}
.nk-compare-side h5{margin-bottom:6px;font-size:10.5pt}
.nk-compare-side ul{margin:0;padding-left:17px}
.nk-compare-side li{font-size:9.2pt;margin:4px 0}
.nk-steps{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.nk-steps li{display:flex;gap:11px;border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:#fff;break-inside:avoid}
.nk-step-n{flex:0 0 auto;width:23px;height:23px;border-radius:50%;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;font-size:8.5pt;font-weight:700}
.nk-steps h5{font-size:10.2pt;margin-bottom:2px}
.nk-steps p{margin:0;font-size:9.2pt;color:var(--muted)}
.nk-flow{display:flex;flex-wrap:wrap;gap:7px;align-items:stretch}
.nk-flow-step{flex:1 1 105px;border:1px solid var(--border);border-radius:10px;padding:9px 10px;background:#fff}
.nk-flow-step span{display:inline-flex;width:18px;height:18px;border-radius:50%;background:var(--accent-soft);color:var(--accent);font-size:7.5pt;align-items:center;justify-content:center;font-weight:700;margin-bottom:4px}
.nk-flow-step strong{display:block;font-size:9.3pt;line-height:1.3}
.nk-flow-step small{display:block;font-size:8pt;color:var(--muted);margin-top:3px;line-height:1.35}
.nk-flow>i{color:var(--accent2);font-style:normal;font-size:13pt;align-self:center}
.nk-timeline{list-style:none;margin:0;padding:0 0 0 18px;border-left:2px solid var(--border);display:grid;gap:10px}
.nk-timeline li{position:relative;padding-left:12px}
.nk-timeline li:before{content:"";position:absolute;left:-24px;top:3px;width:10px;height:10px;border-radius:50%;background:var(--accent);border:2px solid #fff}
.nk-timeline time{display:block;font-size:8pt;color:var(--accent);font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:2px}
.nk-timeline h5{font-size:10.2pt}
.nk-timeline p{font-size:9pt;color:var(--muted);margin:3px 0 0}
.nk-checklist{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.nk-checklist li{position:relative;padding-left:22px;font-size:9.8pt}
.nk-checklist li:before{content:"";position:absolute;left:0;top:3px;width:10px;height:10px;border:1.5px solid var(--accent);border-radius:3px}
.nk-quote{margin:0 0 12px;border-left:4px solid var(--accent2);padding:8px 14px;background:var(--card);border-radius:0 10px 10px 0}
.nk-quote p{font-size:11pt;font-style:italic;margin:0 0 4px}
.nk-quote cite{font-size:8.5pt;color:var(--muted);font-style:normal}
.nk-glossary{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:8px}
.nk-glossary>div{border:1px solid var(--border);border-radius:9px;padding:9px 11px;background:#fff;break-inside:avoid}
.nk-glossary dt{font-weight:700;color:var(--accent);font-size:9.5pt}
.nk-glossary dd{margin:3px 0 0;font-size:8.9pt;color:var(--muted)}
.nk-code{background:#0f172a;color:#e2e8f0;border-radius:11px;overflow:hidden}
.nk-code pre{margin:0;padding:12px 14px;white-space:pre-wrap;font:8.8pt/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.nk-code-lang{padding:6px 12px;background:#1e293b;color:#94a3b8;font-size:7.5pt;letter-spacing:.08em;text-transform:uppercase;margin:0}
.nk-code figcaption:not(.nk-code-lang){padding:7px 12px;background:#1e293b;color:#94a3b8;margin:0}
.nk-formula{border:1px solid var(--border);border-radius:12px;background:#fff;padding:14px;text-align:center}
.nk-formula div{font:14pt/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--ink)}
.nk-formula figcaption{margin-top:6px}
.nk-table-wrap{border:1px solid var(--border);border-radius:11px;overflow:hidden}
.nk-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:8px}
.nk-stat{border:1px solid var(--border);border-radius:11px;padding:10px 11px;background:#fff}
.nk-stat strong{display:block;font-size:17pt;color:var(--accent);letter-spacing:-.04em;line-height:1.1}
.nk-stat span{display:block;font-size:8.8pt;color:var(--ink);margin-top:3px}
.nk-stat small{display:block;font-size:7.8pt;color:var(--muted);margin-top:2px}
.nk-progress{display:grid;gap:9px}
.nk-progress-row>div:first-child{display:flex;justify-content:space-between;font-size:9pt;margin-bottom:4px}
.nk-progress-track{height:8px;border-radius:99px;background:var(--accent-soft);overflow:hidden}
.nk-progress-track i{display:block;height:100%;background:var(--accent);border-radius:99px}
.nk-progress-row small{display:block;font-size:8pt;color:var(--muted);margin-top:3px}
.nk-faq{display:grid;gap:8px}
.nk-faq-item{border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:#fff;break-inside:avoid}
.nk-faq-item h5{font-size:10pt;margin-bottom:3px}
.nk-faq-item p{font-size:9.2pt;color:var(--muted);margin:0}
.nk-quiz{margin:0;padding-left:20px;display:grid;gap:10px}
.nk-quiz li{padding-left:3px;break-inside:avoid}
.nk-question{font-weight:650;font-size:10pt;margin-bottom:5px}
.nk-options{margin:0 0 5px;padding-left:18px;font-size:9.2pt;color:var(--muted);columns:2}
.nk-answer{background:var(--accent-soft);border-radius:8px;padding:6px 9px;font-size:9pt;margin:0}
.nk-answer strong{color:var(--accent);font-size:8pt;text-transform:uppercase;letter-spacing:.06em;margin-right:4px}
.nk-flashcards{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.nk-flashcard{border:1px solid var(--border);border-radius:10px;overflow:hidden;break-inside:avoid}
.nk-flashcard strong{display:block;background:var(--accent-soft);color:var(--accent);padding:8px 10px;font-size:9.3pt}
.nk-flashcard p{padding:9px 10px;margin:0;font-size:9pt;background:#fff}
.nk-details{display:grid;gap:8px}
.nk-detail{border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:#fff;break-inside:avoid}
.nk-detail h5{font-size:10pt;margin-bottom:3px}
.nk-detail p{font-size:9.2pt;color:var(--muted);margin:0}
.nk-chart{border:1px solid var(--border);border-radius:12px;padding:13px 15px;background:#fff}
.nk-chart .nk-c-title{margin-bottom:6px}
.nk-chart-svg{display:block;width:100%;height:auto}
.nk-donut{display:flex;gap:18px;align-items:center}
.nk-donut .nk-chart-svg{width:160px;flex:0 0 auto}
.nk-legend{flex:1;display:grid;gap:5px}
.nk-legend-row{display:flex;align-items:center;gap:7px;font-size:9pt}
.nk-legend-row i{width:9px;height:9px;border-radius:3px;flex:0 0 auto}
.nk-legend-row span{flex:1;color:var(--muted)}
.nk-muted{color:var(--muted);margin:0}
.nk-matrix{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.nk-matrix-cell{border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:#fff;min-height:.85in}
.nk-matrix-cell h5{font-size:9.8pt;color:var(--accent);margin-bottom:3px}
.nk-matrix-cell p{font-size:8.9pt;color:var(--muted);margin:0}
.nk-matrix-axes{display:flex;justify-content:space-between;font-size:8pt;color:var(--muted);margin-bottom:5px}
.nk-venn-circles{display:grid;grid-template-columns:1fr 1fr;gap:0}
.nk-v-left,.nk-v-right{border:1.5px solid var(--accent);border-radius:50%;padding:16px 20px;min-height:1.45in;text-align:center;font-size:8.8pt}
.nk-v-right{border-color:var(--accent2);margin-left:-12%;padding-left:28%}
.nk-v-left{background:color-mix(in srgb,var(--accent-soft) 65%,#fff);padding-right:28%}
.nk-venn ul{list-style:none;margin:5px 0 0;padding:0}
.nk-venn-both{margin-top:8px;border:1px dashed var(--accent2);border-radius:10px;padding:8px 11px;font-size:8.8pt;background:#fff}
.nk-cycle{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:8px}
.nk-cycle-stage{border:1px solid var(--border);border-radius:10px;padding:9px 10px;background:#fff}
.nk-cycle-stage span{display:inline-flex;width:18px;height:18px;border-radius:50%;background:var(--accent);color:#fff;font-size:7.5pt;align-items:center;justify-content:center;font-weight:700;margin-bottom:4px}
.nk-cycle-stage strong{display:block;font-size:9.2pt;line-height:1.3}
.nk-cycle-stage small{display:block;font-size:8pt;color:var(--muted);margin-top:3px}
.nk-pyramid{display:flex;flex-direction:column;align-items:center;gap:4px}
.nk-pyramid-level{background:var(--accent-soft);border:1px solid var(--border);border-radius:7px;padding:7px 10px;text-align:center}
.nk-pyramid-level strong{display:block;font-size:9pt;color:var(--ink)}
.nk-pyramid-level small{display:block;font-size:8pt;color:var(--muted);margin-top:1px}
.nk-three{position:relative;border:1px solid var(--border);border-radius:13px;padding:10px;background:linear-gradient(160deg,#f8fafc,#fff)}
.nk-three-canvas{display:none;width:100%;height:auto;border-radius:9px}
.nk-three-fallback .nk-chart-svg{display:block;width:100%;height:auto}
.nk-three-ready .nk-three-canvas{display:block}
.nk-three-ready .nk-three-fallback{display:none}
.nk-raw-html{border:1px solid var(--border);border-radius:12px;padding:13px 15px;background:#fff;break-inside:avoid}
.footnote{font-size:8pt;color:var(--muted);margin-top:14px}
@media print{body{orphans:3;widows:3}.page-break,.book-chapter{break-before:page}}
`;

const three_runtime = `
(function(){
  if(!window.THREE) return;
  var list=document.querySelectorAll('canvas[data-nk-three]');
  var colors=[0x0f766e,0x2563eb,0xd97706,0xdb2777,0x7c3aed,0x0891b2,0x65a30d,0xdc2626];
  var atomColors={H:0xf8fafc,C:0x334155,N:0x2563eb,O:0xdc2626,S:0xd97706,P:0xd97706,Cl:0x65a30d,F:0x22d3ee,Br:0x9a3412,'Na':0x7c3aed,'Fe':0xb45309};
  forEachCanvas();
  function forEachCanvas(){
    for(var i=0;i<list.length;i++){
      try{ render(list[i]); }catch(err){ /* SVG fallback stays visible */ }
    }
  }
  function render(canvas){
    var cfg=JSON.parse(canvas.dataset.nkThree||'{}'), p=cfg.props||{};
    var renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
    renderer.setPixelRatio(1); renderer.setSize(1120,520,false);
    renderer.setClearColor(0x000000,0);
    var scene=new THREE.Scene();
    var camera=new THREE.PerspectiveCamera(40,1120/520,0.1,200);
    camera.position.set(5.2,3.8,7.2); camera.lookAt(0,0,0);
    var ambient=new THREE.AmbientLight(0xffffff,2.1); scene.add(ambient);
    var d1=new THREE.DirectionalLight(0xffffff,2.6); d1.position.set(4,7,6); scene.add(d1);
    var d2=new THREE.DirectionalLight(0xbfdbfe,1.1); d2.position.set(-5,-2,-4); scene.add(d2);
    var root=new THREE.Group(); scene.add(root);
    var kind=cfg.kind;
    if(kind==='molecule-3d'){
      var atoms=Array.isArray(p.atoms)?p.atoms.slice(0,18):[];
      var points=atoms.map(function(a){ return new THREE.Vector3(Number(a.x)||0,Number(a.y)||0,Number(a.z)||0); });
      var bonds=Array.isArray(p.bonds)?p.bonds.slice(0,28):[];
      var bondGeo=new THREE.CylinderGeometry(0.055,0.055,1,10);
      bonds.forEach(function(b){
        var a=points[Number(b.a)], c=points[Number(b.b)]; if(!a||!c) return;
        var mesh=new THREE.Mesh(bondGeo,new THREE.MeshStandardMaterial({color:0x94a3b8,roughness:0.55}));
        var dir=new THREE.Vector3().subVectors(c,a), len=dir.length();
        mesh.position.copy(a).add(c).multiplyScalar(0.5);
        mesh.scale.set(1,len,1);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.clone().normalize());
        root.add(mesh);
      });
      var sphereGeo=new THREE.SphereGeometry(0.24,24,18);
      atoms.forEach(function(a,idx){
        var el=String(a.element||'C');
        var mat=new THREE.MeshStandardMaterial({color:atomColors[el]!==undefined?atomColors[el]:colors[idx%colors.length],roughness:0.32,metalness:0.08});
        var mesh=new THREE.Mesh(sphereGeo,mat); mesh.position.copy(points[idx]); root.add(mesh);
      });
      root.scale.setScalar(0.9);
    } else if(kind==='geometry-3d'){
      var shape=String(p.shape||'cube');
      var geo=shape==='sphere'?new THREE.SphereGeometry(1.5,40,28)
        :shape==='cone'?new THREE.ConeGeometry(1.4,2.6,48)
        :shape==='cylinder'?new THREE.CylinderGeometry(1.1,1.1,2.5,48)
        :shape==='torus'?new THREE.TorusGeometry(1.35,0.5,28,64)
        :shape==='tetrahedron'?new THREE.TetrahedronGeometry(1.8)
        :shape==='octahedron'?new THREE.OctahedronGeometry(1.7)
        :new THREE.BoxGeometry(2.2,2.2,2.2);
      var solid=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x2563eb,roughness:0.3,metalness:0.18}));
      root.add(solid);
      var wire=new THREE.LineSegments(new THREE.EdgesGeometry(geo,26),new THREE.LineBasicMaterial({color:0x0f172a,transparent:true,opacity:0.35}));
      root.add(wire);
      root.rotation.set(0.35,0.6,0.1);
    } else if(kind==='orbit-3d'){
      var nucleus=new THREE.Mesh(new THREE.SphereGeometry(0.32,28,20),new THREE.MeshStandardMaterial({color:0xd97706,roughness:0.35}));
      root.add(nucleus);
      var shells=Array.isArray(p.shells)?p.shells.slice(0,4):[];
      shells.forEach(function(sh,si){
        var r=1.1+Number(sh.orbit||si+1)*0.55;
        var ring=new THREE.Mesh(new THREE.TorusGeometry(r,0.012,8,96),new THREE.MeshBasicMaterial({color:0x64748b}));
        ring.rotation.x=0.62+si*0.32; ring.rotation.y=si*0.42; root.add(ring);
        var count=Math.max(1,Math.min(8,Math.round(Number(sh.electrons||2))));
        for(var e=0;e<count;e++){
          var ang=(e/count)*Math.PI*2;
          var dot=new THREE.Mesh(new THREE.SphereGeometry(0.11,16,12),new THREE.MeshStandardMaterial({color:colors[si%colors.length],roughness:0.3}));
          dot.position.set(Math.cos(ang)*r,Math.sin(ang)*r,0);
          var pivot=new THREE.Group(); pivot.rotation.copy(ring.rotation); pivot.add(dot); root.add(pivot);
        }
      });
    } else if(kind==='vector-3d'){
      var axes=new THREE.AxesHelper(2.2); root.add(axes);
      var vectors=Array.isArray(p.vectors)?p.vectors.slice(0,6):[];
      vectors.forEach(function(v,idx){
        var dir=new THREE.Vector3(Number(v.x)||0,Number(v.y)||0,Number(v.z)||0);
        if(dir.length()<0.01) return;
        var arrow=new THREE.ArrowHelper(dir.clone().normalize(),new THREE.Vector3(0,0,0),dir.length(),colors[idx%colors.length],0.22,0.14);
        root.add(arrow);
      });
      root.rotation.x=0.1;
    } else if(kind==='surface-3d'){
      var s=String(p.shape||'wave');
      var geo=new THREE.PlaneGeometry(4.4,4.4,44,44);
      geo.rotateX(-Math.PI/2);
      var pos=geo.attributes.position;
      for(var vi=0;vi<pos.count;vi++){
        var x=pos.getX(vi), z=pos.getZ(vi), y=0;
        if(s==='saddle') y=(x*x-z*z)/5;
        else if(s==='dome') y=Math.max(0,1-(x*x+z*z)/8)*1.8;
        else if(s==='cone') y=Math.max(0,1-Math.sqrt(x*x+z*z)/3.4)*2.2;
        else y=Math.sin(x*1.7)*Math.cos(z*1.7)*0.75;
        pos.setY(vi,y);
      }
      geo.computeVertexNormals();
      var mat=new THREE.MeshStandardMaterial({color:0x0f766e,roughness:0.42,metalness:0.08,side:THREE.DoubleSide});
      var mesh=new THREE.Mesh(geo,mat); root.add(mesh);
      var lines=new THREE.LineSegments(new THREE.WireframeGeometry(geo),new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.28}));
      root.add(lines);
      camera.position.set(5.6,4.7,6.2);
    } else if(kind==='lattice-3d'){
      var cols=Math.max(1,Math.min(3,Math.round(Number(p.cols||2)))), rows=Math.max(1,Math.min(3,Math.round(Number(p.rows||2)))), layers=Math.max(1,Math.min(3,Math.round(Number(p.layers||2))));
      var sphere=new THREE.SphereGeometry(0.25,20,14);
      for(var l=0;l<layers;l++) for(var r=0;r<rows;r++) for(var c=0;c<cols;c++){
        var m=new THREE.Mesh(sphere,new THREE.MeshStandardMaterial({color:colors[(c+r+l)%colors.length],roughness:0.32}));
        m.position.set((c-(cols-1)/2)*1.1,(r-(rows-1)/2)*1.1,(l-(layers-1)/2)*1.1); root.add(m);
      }
      root.rotation.set(0.15,0.45,0);
    }
    var start=performance.now();
    function frame(now){
      var t=(now-start)/1000;
      if(kind==='molecule-3d'||kind==='lattice-3d'){ root.rotation.y=0.35+t*0.18; root.rotation.x=0.12; }
      else if(kind==='orbit-3d'){ root.rotation.y=t*0.4; root.rotation.x=0.08; }
      else if(kind==='geometry-3d'||kind==='surface-3d'||kind==='vector-3d'){ root.rotation.y=0.5+t*0.22; }
      renderer.render(scene,camera);
      if(t<4) requestAnimationFrame(frame); else renderer.render(scene,camera);
    }
    renderer.render(scene,camera);
    if(canvas.parentElement) canvas.parentElement.classList.add('nk-three-ready');
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(frame);
  }
})();`;

export const render_notes_html = async (note: notes, options: notes_html_options = {}): Promise<string> => {
  const theme = pick_theme(options.theme, note.title);
  const palette = palettes[theme];
  const has_palette = !!options.theme && Object.hasOwn(palettes, options.theme);
  const customized = has_notes_appearance(options.appearance);
  const spec = notes_style_spec(options.style);
  const layout_colors = style_palette({ bg: '#ffffff', ...palette }, spec);
  const print = options.print ? notes_print_styles(options.style ?? default_notes_style, options.appearance, has_palette ? palette.accent : undefined, layout_colors.bg) : null;
  const accents = print && !customized && has_palette ? (() => {
    return `body.${print.class_name}{--accent:${layout_colors.accent};--accent2:${layout_colors.accent2};--accent-soft:color-mix(in srgb,var(--accent) ${spec.surface === 'night' ? 17 : 12}%,var(--paper));--cover-accent:var(--accent)}`;
  })() : '';
  const font = await readFile(join(process.cwd(), 'public', 'assets', 'fonts', 'opsans.ttf'));
  const font_b64 = font.toString('base64');
  const three = !options.print && note_uses_three(note) ? (await readFile(join(process.cwd(), 'public', 'assets', 'lessons', 'vendor', 'three.min.js'), 'utf8')).replace(/<\/script/gi, '<\\/script') : '';
  const sources = (options.sources || []).slice(0, 8);
  const date = (options.date || new Date()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const images = options.images || new Map();
  const extended_summary = !!print && note.summary.length > 420;
  const cover_summary = extended_summary ? `${note.summary.slice(0, 420).replace(/\s+\S*$/, '')}…` : note.summary;
  const cover_url = options.image ? data_url(options.image.mime, options.image.data) : '';
  const image_for = (src: string | undefined) => {
    if (!src) return '';
    const found = images.get(src);
    return found ? data_url(found.mime, found.data) : '';
  };
  const used_credits: string[] = [];
  const render_block = (block: notes['sections'][number]['blocks'][number]) => {
    if (block.type === 'paragraph') return `<div class="block"><p>${esc(block.text)}</p></div>`;
    if (block.type === 'callout') return `<div class="block"><aside class="callout ${esc(block.tone)}"><strong>${esc(block.label)}</strong><p>${esc(block.text)}</p></aside></div>`;
    if (block.type === 'list') return `<div class="block block-list">${block.title ? `<h4>${esc(block.title)}</h4>` : ''}<ul>${block.items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div>`;
    if (block.type === 'table') return `<div class="block block-table">${block.columns.length ? '' : ''}<div class="table-wrap"><table><thead><tr>${block.columns.map(column => `<th>${esc(column)}</th>`).join('')}</tr></thead><tbody>${block.rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    if (block.type === 'example') return `<div class="block"><div class="example"><div class="q">${esc(block.question)}</div><p class="a"><strong>Explanation.</strong> ${esc(block.explanation)}</p></div></div>`;
    if (block.type === 'image') {
      const url = image_for(block.src);
      const credit = [block.credit, block.license].filter(Boolean).join(' · ');
      if (credit) used_credits.push(`${credit}${block.sourceUrl ? ` (${block.sourceUrl})` : ''}`);
      if (!url) return `<div class="block"><figure><div class="image-missing">${esc(block.alt || block.caption || 'Image')}</div>${block.caption ? `<figcaption>${esc(block.caption)}${credit ? ` — ${esc(credit)}` : ''}</figcaption>` : ''}</figure></div>`;
      return `<div class="block"><figure class="inline-image"><img src="${url}" alt="${esc(block.alt || block.caption || '')}"><figcaption>${esc(block.caption)}${credit ? ` — ${esc(credit)}` : ''}</figcaption></figure></div>`;
    }
    if (block.type === 'component') {
      const html = render_notes_component(block.name, block.props);
      if (!html) return '';
      return `<div class="block">${html}${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</div>`;
    }
    if (block.type === 'html') {
      const markup = options.print ? html_visible_lines(block.html).map(line => `<p>${esc(line)}</p>`).join('') : block.html;
      return `<div class="block"><section class="nk-raw-html">${options.print && block.title ? `<h4>${esc(block.title)}</h4>` : ''}${markup}</section>${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</div>`;
    }
    return '';
  };

  const sections = note.sections.map((section, index) => {
    const blocks = section.blocks.map(render_block).join('');
    const number = String(index + 1).padStart(2, '0');
    return `<section class="page-section${options.book ? ' book-chapter' : ''}" data-section="${index + 1}"${options.book ? ` id="chapter-${index + 1}"` : ''}><div class="section-head"><div class="section-num">${number}</div><div><small>${options.book ? 'Chapter' : 'Section'} ${number}</small><h2>${esc(section.heading)}</h2></div></div>${blocks}</section>`;
  }).join('');

  const toc = note.sections.map((section, index) => {
    const heading = esc(section.heading);
    return `<li><span>${String(index + 1).padStart(2, '0')}</span>${options.book ? `<a href="#chapter-${index + 1}">${heading}</a>` : heading}</li>`;
  }).join('');
  const terms = (() => {
    if (!note.keyTerms.length) return '';
    const heading = '<div class="titled"><small>Glossary</small><h2>Key terms</h2><p>The vocabulary worth remembering</p></div>';
    const cards = note.keyTerms.map(term => `<div class="term"><strong>${esc(term.term)}</strong><p>${esc(term.definition)}</p></div>`);
    const rows = (items: string[]) => items.length ? `<div class="terms">${items.join('')}</div>` : '';
    const body = options.print
      ? `<div class="glossary-start">${heading}${rows(cards.slice(0, 2))}</div>${rows(cards.slice(2))}`
      : `${heading}${rows(cards)}`;
    return `<section class="page-section">${body}</section>`;
  })();
  const quiz = note.questions.length ? `<section class="page-section"><div class="titled"><small>Recall</small><h2>Check your understanding</h2><p>Answer from memory, then check the solution</p></div><div class="questions">${note.questions.map((item, index) => `<div class="question"><h5><span>${String(index + 1).padStart(2, '0')}</span>${esc(item.question)}</h5><p class="answer"><strong>Answer</strong>${esc(item.answer)}</p></div>`).join('')}</div></section>` : '';
  const diagram = note.diagram.nodes.length >= 2 ? `<section class="page-section"><div class="titled"><small>Visual summary</small><h2>${esc(note.diagram.title.trim() || 'Concept map')}</h2></div>${render_notes_component('concept-map', { ...note.diagram, title: '' })}</section>` : '';
  const sources_html = sources.length || used_credits.length ? `<section class="page-section"><div class="titled"><small>References</small><h2>Sources consulted</h2><p>Material retrieved from the web and image credits</p></div><div class="sources">${sources.map((source, index) => {
    const domain = source.domain?.trim() || (() => { try { return new URL(source.url).hostname; } catch { return ''; } })();
    const detail = source.snippet?.trim() || source.excerpt?.trim() || '';
    const meta = [source.id ? `[${source.id}]` : '', domain].filter(Boolean).join(' · ');
    return `<article class="source"><span class="source-n">${String(index + 1).padStart(2, '0')}</span><div class="source-body"><p class="source-title">${esc(source.title || 'Source')}</p>${meta ? `<p class="source-meta">${esc(meta)}</p>` : ''}<p class="source-url">${esc(source.url)}</p>${detail ? `<p class="source-detail">${esc(detail.length > 420 ? `${detail.slice(0, 420)}…` : detail)}</p>` : ''}</div></article>`;
  }).join('')}</div>${used_credits.length ? `<p class="image-credit">Image credits: ${used_credits.map(item => esc(item)).join(' · ')}</p>` : ''}</section>` : '';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src ${options.print ? "'none'" : "'unsafe-inline'"}; font-src data:; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(note.title)}</title>
<style>${css_for(palette).replace('__FONT__', font_b64)}${notes_recipe_css}${print?.css ?? ''}${accents}</style>
</head>
<body${print ? ` class="${print.class_name}"${print.design ? ` data-notes-design="${print.design}"` : ''}` : ''}>
<article class="notes">
<header class="cover">
  <div class="cover-top"><span class="cover-kicker">SmartNotes · Study guide</span></div>
  <div class="cover-mid">
    <h1>${esc(note.title)}</h1>
    ${note.subtitle ? `<p class="cover-sub">${esc(note.subtitle)}</p>` : ''}
    ${cover_url ? `<div class="cover-art"><img src="${cover_url}" alt=""></div>` : `<div class="cover-art vector" aria-hidden="true">${print?.cover ?? '<i></i><i></i><i></i>'}</div>`}
    ${cover_summary ? `<p class="cover-summary">${esc(cover_summary)}</p>` : ''}
  </div>
  <div class="cover-foot"><div><strong>PageLM SmartNotes</strong><br>${note.sections.length} ${options.book ? 'chapters' : 'sections'} · ${esc(print?.design_name ?? (print ? notes_style_meta(options.style).name : `${theme} edition`))}</div><div>${esc(date)}</div></div>
</header>
${toc ? `<nav class="contents"><h3>What’s inside</h3><ol>${toc}</ol></nav>` : ''}
${extended_summary ? `<section class="page-section"><div class="titled"><h2>Overview</h2></div><div class="block"><p>${esc(note.summary)}</p></div></section>` : ''}
${sections}
${diagram}
${terms}
${quiz}
${sources_html}
</article>
${three ? `<script>${three}</script><script>${three_runtime}</script>` : ''}
</body>
</html>`;
  return html;
};
