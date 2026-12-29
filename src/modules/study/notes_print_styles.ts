import { has_notes_appearance, notes_appearance_palette, type notes_appearance } from './notes_appearance.ts';
import { notes_print_designs } from './notes_print_designs.ts';

const shared_css = `
.cover{min-height:9.68in;justify-content:flex-start;gap:.28in;padding:.48in;overflow:visible;border-radius:0}
.cover::before,.cover::after{content:none}
.cover-mid{min-width:0;margin-block:auto;break-after:avoid}
.cover-kicker{padding:0;border:0;border-radius:0;color:var(--cover-accent);letter-spacing:.11em}
.cover h1{max-width:none;margin:0 0 .12in;font-size:var(--cover-size);line-height:1.04;overflow-wrap:anywhere;text-wrap:balance}
.cover-sub{max-width:5.6in;margin:0;font-size:13pt;line-height:1.4}
.cover-art,.cover-art.vector{min-height:0;height:auto;margin:.28in auto;border:0;border-radius:0;background:var(--art-bg);break-inside:avoid}
.cover-art.vector i{display:none}
.cover-art > svg{display:block;width:100%;height:auto;max-height:2.9in}
.cover-art img{display:block;width:100%;height:auto;max-height:2.65in;object-fit:contain}
.cover-summary{max-width:none;margin:.22in 0 0;font-size:10.5pt;line-height:1.55}
.cover-foot{display:table;width:100%;padding-top:.14in;border-color:var(--border);break-inside:avoid;break-before:avoid}
.cover-foot > div{display:table-cell;vertical-align:bottom}
.cover-foot > div:last-child{padding-inline-start:12px;text-align:right}
.section-head{align-items:center;gap:12px;margin:0 0 .16in;padding:.16in 0 .14in;border-block:1px solid var(--line)}
.section-head > div:last-child{min-width:0}
.section-head small{margin-bottom:3px;color:var(--accent);font-size:8pt;font-weight:700}
.section-head h2,.titled h2{font-family:var(--section-font);font-size:22pt;line-height:1.13}
.section-num{width:34px;height:34px;border-radius:var(--corner);color:var(--accent-text);font-variant-numeric:tabular-nums}
.page-section + .page-section{margin-top:.28in}
.titled{padding-bottom:.12in;border-bottom:1px solid var(--line);break-inside:avoid}
.glossary-start{break-inside:avoid}
.glossary-start + .terms{margin-top:9px}
.contents{margin:0 0 .28in;padding:.18in .22in;border-radius:var(--corner)}
.contents h3{margin-bottom:.12in;font-family:var(--section-font);font-size:16pt}
.contents ol{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 .22in}
.contents li{padding:.08in 0;border-top:1px solid var(--line)}
.contents li span{flex:none;min-width:1.55em}
.block{margin-bottom:.13in}
.block p{line-height:1.58}
.block:has(> p, > .callout, > .example, > .nk-code, > .nk-raw-html, > .nk-table-wrap),.block-list,.block-table,
.block :is(.nk-code,.nk-raw-html,.nk-table-wrap){break-inside:auto}
.block-list h4,.block-table h4,.callout strong,.example .q{break-after:avoid}
.block-list li,table tr{break-inside:avoid}
.callout{display:block}
.callout strong{display:block;margin-bottom:4px}
.callout p{margin-bottom:0}
.callout.caution,.nk-callout.nk-caution{background:var(--caution-bg);border-color:var(--caution)}
.callout.caution strong,.nk-callout.nk-caution strong{color:var(--caution)}
.callout.tip,.nk-callout.nk-tip{background:var(--tip-bg);border-color:var(--tip)}
.callout.tip strong,.nk-callout.nk-tip strong{color:var(--tip)}
th,.nk-step-n,.nk-cycle-stage span{color:var(--accent-text)}
thead{display:table-header-group}
.table-wrap,.nk-table-wrap,.nk-code{overflow:visible}
:is(.callout,.table-wrap,.example,.inline-image,.term,.question,.source,.nk-panel,.nk-hero,.nk-card,.nk-callout,.nk-compare-side,
    .nk-steps li,.nk-flow-step,.nk-quote,.nk-glossary > div,.nk-code,.nk-formula,.nk-table-wrap,.nk-stat,.nk-faq-item,
    .nk-flashcard,.nk-detail,.nk-chart,.nk-matrix-cell,.nk-venn-both,.nk-cycle-stage,.nk-pyramid-level,.nk-three,.nk-raw-html){border-radius:var(--corner)}
:is(.nk-tags span,.nk-card,.nk-compare-side,.nk-steps li,.nk-flow-step,.nk-glossary > div,.nk-formula,.nk-stat,.nk-faq-item,
    .nk-flashcard p,.nk-detail,.nk-chart,.nk-matrix-cell,.nk-venn-both,.nk-cycle-stage,.nk-raw-html){background:var(--card)}
.nk-v-left{background:var(--accent-soft)}
.nk-timeline li::before{border-color:var(--paper)}
.nk-three{background:linear-gradient(155deg,var(--accent-soft),var(--card))}
.nk-chart-svg text:not([fill="#fff"]){fill:var(--ink)}
.nk-chart-svg [stroke="#e2e8f0"]{stroke:var(--line)}
.nk-chart-svg path[stroke="#2563eb"]{stroke:var(--accent)}
.nk-chart-svg circle[fill="#2563eb"]{fill:var(--accent)}
.nk-card h5{color:var(--ink)}
.nk-raw-html :where(pre){white-space:pre-wrap;overflow-wrap:anywhere}
.nk-raw-html :where(img,svg){max-width:100%;height:auto}
@media screen and (max-width:600px){
  .cover{min-height:0;padding:.26in;gap:.22in}
  .cover h1{font-size:clamp(26pt,9vw,var(--cover-size))}
  .contents ol{grid-template-columns:1fr}
}
`;

const cover_svg = (art: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 300" aria-hidden="true" focusable="false">${art}</svg>`;

const themes = {
  'light-daylight': {
    paper: '#fcfbf8',
    accent: '#174d9a',
    palette: `
      --ink:#172538;--muted:#4f5f70;--accent:#174d9a;--accent-soft:#e9f0fa;--accent2:#286aa9;--accent-text:#fff;
      --card:#f4f6f8;--border:#cbd5e0;--line:#d7dee7;--alt:#edf2f7;
      --cover-bg:#fcfbf8;--cover-ink:#13263f;--cover-muted:#4c6076;--cover-accent:#174d9a;--cover-secondary:#edb760;
      --art-bg:#e8eff6;--caution:#894908;--caution-bg:#f9edd9;--tip:#1b665b;--tip-bg:#e6f2ee;
      --corner:2px;--cover-size:46pt;--section-font:"NoteSans","Noto Sans",Arial,sans-serif;
    `,
    layout: `
      .cover-top{border-top:5px solid var(--cover-accent);padding-top:.16in}
      .cover h1{font-weight:800;letter-spacing:-.06em}
      .cover-art{border-block:1px solid var(--border)}
      .cover-foot{letter-spacing:.065em}
      .section-head{border-top:0}
      .section-num{background:var(--accent-soft);color:var(--accent)}
      .contents{border-width:1px 0;background:transparent;padding-inline:0}
      .nk-card{background:var(--paper)}
    `,
    cover: cover_svg(`
      <path d="M44 35h572M44 265h572M44 35v230m572-230v230M166 35v230m328-230v230" fill="none" stroke="#9eb1ca" stroke-width="1"/>
      <path d="M117 100h146v146H117z" fill="#b9cde5"/>
      <path d="M195 254V153a101 101 0 0 1 101-101h141v202z" style="fill:var(--cover-accent)"/>
      <circle cx="421" cy="152" r="101" fill="#346db3"/>
      <path d="M421 51a101 101 0 0 1 0 202z" fill="#a9bfdb"/>
      <path d="M567 63v188m-21-188v188m-21-188v188m-21-188v188" fill="none" stroke="#45688f" stroke-width="1"/>
      <path d="M195 153h226M421 51v202" fill="none" stroke="#e0eaf6" stroke-width="1"/>
      <circle cx="421" cy="153" r="39" style="fill:var(--cover-secondary)"/>
      <path d="M44 91h18m-9-9v18m545 109h18m-9-9v18" fill="none" stroke="#45688f" stroke-width="1.3"/>
    `)
  },
  'light-field-guide': {
    paper: '#f8f3e8',
    accent: '#535a32',
    palette: `
      --ink:#302d20;--muted:#615945;--accent:#535a32;--accent-soft:#eae9d5;--accent2:#a15334;--accent-text:#fff9ed;
      --card:#f0ebdc;--border:#c9bea5;--line:#dad0bb;--alt:#f2ead8;
      --cover-bg:#eee5cf;--cover-ink:#322916;--cover-muted:#655944;--cover-accent:#6b3125;--cover-secondary:#505b35;
      --art-bg:#e5dbc0;--caution:#8a432e;--caution-bg:#f2e0ce;--tip:#526034;--tip-bg:#e5e9d1;
      --corner:0;--cover-size:49pt;--section-font:Georgia,"Liberation Serif","Times New Roman",serif;
    `,
    layout: `
      .cover{border:1px solid var(--border);gap:.22in}
      .cover-top,.cover h1,.cover-sub{text-align:center}
      .cover-top{padding:.13in 0;border-block:3px double var(--border)}
      .cover h1{font-family:var(--section-font);font-weight:700;letter-spacing:-.035em}
      .cover-sub{margin-inline:auto}
      .cover-art{outline:1px solid var(--border);outline-offset:4px}
      .cover-summary{max-width:5.6in;margin-inline:auto}
      .cover-foot{border-top:3px double var(--border)}
      .section-head{border-top-width:3px;border-top-style:double}
      .contents{border-top:3px double var(--border)}
      .nk-card{border-top:2px solid var(--accent)}
    `,
    cover: cover_svg(`
      <defs>
        <path id="notes-field-contour" d="M-205 20C-215-17-173-41-130-48C-95-54-85-82-36-93C20-105 63-78 101-71C156-61 185-54 205-19C235 32 147 89 88 81C46 76 22 94-23 97C-83 102-99 79-137 67C-176 55-196 50-205 20Z"/>
      </defs>
      <path d="M34 23h592v254H34zM34 75h592M34 125h592M34 175h592M34 225h592M112 23v254m73-254v254m73-254v254m73-254v254m73-254v254m73-254v254m73-254v254" fill="none" stroke="#a79b78" stroke-opacity=".44"/>
      <g transform="translate(333 149) rotate(-9)" style="stroke:var(--cover-secondary)" stroke-width="1.4">
        <use href="#notes-field-contour" transform="scale(1.22)" fill="#d8cea9"/>
        <use href="#notes-field-contour" transform="scale(1.08)" fill="#d3c9a0"/>
        <use href="#notes-field-contour" transform="scale(.94)" fill="#c9c39a"/>
        <use href="#notes-field-contour" transform="scale(.80)" fill="#c4bf95"/>
        <use href="#notes-field-contour" transform="scale(.66)" fill="#bbb98b"/>
        <use href="#notes-field-contour" transform="scale(.52)" fill="#b4b384"/>
        <use href="#notes-field-contour" transform="scale(.38)" fill="#aaae7e"/>
        <use href="#notes-field-contour" transform="scale(.24)" fill="#a0a675"/>
      </g>
      <path d="M94 209c65 23 112 8 147-7 37-17 55-40 92-53s68-10 113-37" fill="none" style="stroke:var(--cover-accent)" stroke-width="2" stroke-dasharray="5 5"/>
      <circle cx="333" cy="149" r="7" style="fill:var(--cover-accent)" stroke="#f4edd9" stroke-width="2"/>
      <g transform="translate(583 223)" style="stroke:var(--cover-secondary)">
        <circle r="23" fill="#e5dbc0"/><path d="M0-18V18M-18 0h36" fill="none"/><path d="M0-16 5 5 0 2-5 5Z" style="fill:var(--cover-secondary)"/>
      </g>
    `)
  },
  'dark-midnight': {
    paper: '#11132b',
    accent: '#b2b9ff',
    palette: `
      --ink:#eeeffa;--muted:#b3b9d4;--accent:#b4baff;--accent-soft:#262a51;--accent2:#8fd8ee;--accent-text:#151933;
      --card:#1b1e39;--border:#393f68;--line:#333859;--alt:#202448;
      --cover-bg:#171936;--cover-ink:#f2f1fd;--cover-muted:#c2c5e1;--cover-accent:#b4baff;--cover-secondary:#94dff3;
      --art-bg:#171936;--cover-halo:#242852;--caution:#f7cb83;--caution-bg:#382c35;--tip:#9fddce;--tip-bg:#1e3945;
      --corner:7px;--cover-size:47pt;--section-font:"NoteSans","Noto Sans",Arial,sans-serif;
    `,
    layout: `
      .cover{border:1px solid var(--border);background:radial-gradient(ellipse at 50% 48%,var(--cover-halo) 0%,var(--cover-bg) 68%);gap:.29in}
      .cover-top,.cover-mid{text-align:center}
      .cover-top::after{content:"";display:block;width:.35in;margin:.14in auto 0;border-top:1px solid var(--cover-accent)}
      .cover-mid{display:flex;flex-direction:column}
      .cover h1{max-width:5.7in;margin-inline:auto;font-weight:750;letter-spacing:-.045em}
      .cover-sub,.cover-summary{max-width:5.5in;margin-inline:auto}
      .cover-art{order:-1;width:100%;max-width:5.95in;margin-top:0;background:none}
      .cover-art:has(> img){background:var(--art-bg);border:1px solid var(--border)}
      .section-head{padding-inline:.14in;background:var(--card);border-block:0;border-inline-start:3px solid var(--accent)}
      .contents{border-top:2px solid var(--accent)}
    `,
    cover: cover_svg(`
      <defs>
        <radialGradient id="notes-midnight-orb" cx="41%" cy="36%" r="64%">
          <stop stop-color="#6268bb"/><stop offset=".72" stop-color="#32396e"/><stop offset="1" stop-color="#1a1d3d"/>
        </radialGradient>
      </defs>
      <g fill="none" stroke="#717bb1" stroke-width="1">
        <circle cx="330" cy="150" r="136" stroke-dasharray="2 7"/>
        <path d="M54 150h552M330 8v284" stroke-opacity=".55"/>
        <ellipse cx="330" cy="150" rx="232" ry="80" transform="rotate(16 330 150)" stroke-opacity=".65"/>
      </g>
      <circle cx="330" cy="150" r="108" fill="url(#notes-midnight-orb)" stroke="#929adb" stroke-width="1.4"/>
      <g fill="none" stroke="#aab1f2" stroke-opacity=".55">
        <ellipse cx="330" cy="150" rx="64" ry="108"/><ellipse cx="330" cy="150" rx="22" ry="108"/>
        <path d="M222 150h216m-201-54c54 23 132 23 186 0m-186 108c54-23 132-23 186 0"/>
      </g>
      <ellipse cx="330" cy="150" rx="260" ry="54" transform="rotate(-13 330 150)" fill="none" style="stroke:var(--cover-accent)" stroke-width="1.5"/>
      <path d="M98 87l38-32 39 20 22-33m291 190 19-37 48 6 48-32" fill="none" stroke="#8c97cc" stroke-width="1"/>
      <g style="fill:var(--cover-secondary)">
        <circle cx="98" cy="87" r="2.5"/><circle cx="136" cy="55" r="3.5"/><circle cx="175" cy="75" r="2"/><circle cx="197" cy="42" r="2.5"/>
        <circle cx="488" cy="232" r="2.5"/><circle cx="507" cy="195" r="3"/><circle cx="555" cy="201" r="2"/><circle cx="603" cy="169" r="3.5"/>
        <circle cx="100" cy="184" r="5"/><circle cx="563" cy="102" r="5"/>
      </g>
      <path d="M472 50h22m-11-11v22M177 248h16m-8-8v16" fill="none" style="stroke:var(--cover-secondary)"/>
    `)
  },
  'dark-carbon': {
    paper: '#171a1c',
    accent: '#a6ebce',
    palette: `
      --ink:#f0f1ec;--muted:#b6bcb9;--accent:#ace5c7;--accent-soft:#283b33;--accent2:#edba76;--accent-text:#182820;
      --card:#232729;--border:#484f50;--line:#3c4445;--alt:#252b2d;
      --cover-bg:#1c2022;--cover-ink:#f4f4ed;--cover-muted:#b9c4be;--cover-accent:#ace5c7;--cover-secondary:#edba76;
      --art-bg:#181e20;--caution:#f0c381;--caution-bg:#3b3127;--tip:#ace5c7;--tip-bg:#283b33;
      --corner:0;--cover-size:44pt;--section-font:"NoteSans","Noto Sans",Arial,sans-serif;
    `,
    layout: `
      .cover{padding-inline-start:.53in;border:1px solid var(--border);border-inline-start:5px solid var(--cover-accent)}
      .cover-top,.cover-foot,.section-head small,.section-num{font-family:ui-monospace,"DejaVu Sans Mono",monospace}
      .cover-top{border-bottom:1px solid var(--border);padding-bottom:.13in}
      .cover h1{max-width:5.6in;font-weight:850;letter-spacing:-.05em}
      .cover-art{border:1px solid var(--border)}
      .cover-summary{padding-inline-start:.16in;border-inline-start:1px solid var(--cover-accent)}
      .section-head{border:1px solid var(--border);padding-inline:.12in}
      .section-num{background:transparent;border:1px solid var(--accent);color:var(--accent)}
      .contents{border-inline-start:3px solid var(--accent)}
      .nk-card{border-top:2px solid var(--accent)}
    `,
    cover: cover_svg(`
      <defs><pattern id="notes-carbon-grid" width="23" height="23" patternUnits="userSpaceOnUse"><path d="M0 23V0h23" fill="none" stroke="#39464a" stroke-width="1"/></pattern></defs>
      <path d="M25 19h610v262H25z" fill="url(#notes-carbon-grid)" stroke="#485652"/>
      <path d="M72 88V52h72m444 160v36h-72M52 145h38m-19-19v38m499-9h38m-19-19v38" fill="none" stroke="#71847e"/>
      <path d="M302 44 193 96v148m209-200 76 61v128M122 186h82m252-68h82" fill="none" stroke="#7b9188" stroke-dasharray="3 5"/>
      <g stroke-linejoin="round" stroke-width="1.6" style="stroke:var(--cover-accent)">
        <path d="m161 202 176-83 167 75-177 83Z" fill="#263b33"/><path d="m161 202 166 75 177-83v12l-177 83-166-75Z" fill="#1d2b26"/>
        <path d="m161 151 176-83 167 75-177 83Z" fill="#30463b"/><path d="m161 151 166 75 177-83v10l-177 83-166-75Z" fill="#26382f"/>
        <path d="m161 100 176-83 167 75-177 83Z" fill="#385247"/><path d="m161 100 166 75 177-83v10l-177 83-166-75Z" fill="#2a3d34"/>
        <path d="m221 99 115-54 108 48-117 55Z" fill="#22312b"/><path d="m274 100 61-29 59 25-62 30Z" fill="#507366"/>
      </g>
      <g style="fill:var(--cover-secondary)">
        <circle cx="197" cy="99" r="3"/><circle cx="337" cy="33" r="3"/><circle cx="472" cy="92" r="3"/><circle cx="327" cy="161" r="3"/>
        <circle cx="197" cy="151" r="3"/><circle cx="472" cy="144" r="3"/><circle cx="327" cy="212" r="3"/>
      </g>
      <path d="M57 258h44m-44-7h29m471-207h43m-28 7h28" fill="none" stroke="#7b9188" stroke-width="1.5"/>
    `)
  }
};

export const notes_print_styles = (style: string, appearance?: notes_appearance, palette_accent?: string, legacy_paper?: string) => {
  const featured = Object.hasOwn(themes, style);
  const id = featured ? style as keyof typeof themes : 'light-daylight';
  const { paper, accent, palette, layout, cover } = themes[id];
  const class_name = `notes-print-${id}`;
  const design = appearance?.design && Object.hasOwn(notes_print_designs, appearance.design) ? appearance.design : null;
  const design_style = design ? notes_print_designs[design] : null;
  const custom = appearance && has_notes_appearance(appearance)
    ? notes_appearance_palette(featured ? paper : legacy_paper ?? paper, palette_accent ?? accent, appearance, !!palette_accent) : null;
  const colors = custom ? `
    --paper:${custom.bg};--ink:${custom.ink};--muted:${custom.muted};--accent:${custom.accent};--accent2:${custom.accent2};
    --custom-accent:${custom.accent_raw};--accent-soft:${custom.accent_soft};--accent-text:${custom.on_accent};--card:${custom.card};
    --border:${custom.border};--line:${custom.line};--alt:${custom.table_alt};--cover-bg:${custom.cover_bg};--cover-ink:${custom.cover_ink};
    --cover-muted:${custom.cover_muted};--cover-accent:${custom.cover_accent};--cover-secondary:${custom.cover_secondary};--art-bg:${custom.accent_soft};--cover-halo:${custom.accent_soft};
    --tip:${custom.dark ? '#a8e6cb' : '#216454'};--tip-bg:${custom.dark ? '#20352f' : '#e7f3ee'};
    --caution:${custom.dark ? '#ffd29a' : '#8a432e'};--caution-bg:${custom.dark ? '#382e24' : '#f9eddb'};
    ` : '';
  return {
    class_name,
    design,
    design_name: design_style?.name,
    css: `
@page{size:Letter;margin:.55in .6in;background:${custom?.bg ?? paper}}
body.${class_name}{--paper:${paper};${palette}${colors}${design_style?.tokens ?? ''}background:var(--paper);color:var(--ink)}
${shared_css}
${design_style?.css ?? layout}`,
    cover: design_style?.cover ?? cover
  };
};
