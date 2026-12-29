const glass = {
  name: 'Liquid Glass',
  tokens: '--corner:11px;--cover-size:46pt;--section-font:"NoteSans",Arial,sans-serif;',
  cover: `<svg class="print-glass-arches" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 300" aria-hidden="true">
    <defs>
      <linearGradient id="note-glass-ribbon" x1="0" y1="1" x2="1" y2="0"><stop stop-color="var(--accent)" stop-opacity=".78"/><stop offset=".5" stop-color="var(--custom-accent)" stop-opacity=".24"/><stop offset="1" stop-color="white" stop-opacity=".34"/></linearGradient>
      <linearGradient id="note-glass-halo"><stop stop-color="white" stop-opacity=".5"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".22"/></linearGradient>
    </defs>
    <g fill="none" stroke-linecap="round"><path d="M38 216C200 216 177 67 324 67s114 149 298 149" stroke="var(--accent)" stroke-opacity=".13" stroke-width="91"/>
    <path d="M38 201C200 201 177 67 324 67s114 134 298 134" stroke="url(#note-glass-ribbon)" stroke-width="76"/>
    <path d="M38 170C188 170 180 39 324 39s124 129 298 129" stroke="url(#note-glass-halo)" stroke-width="2.5"/>
    <path d="M108 230C213 230 224 106 324 106s129 124 226 124" stroke="white" stroke-opacity=".48" stroke-width="1.7"/></g>
    <circle cx="324" cy="106" r="62" fill="url(#note-glass-halo)" stroke="white" stroke-opacity=".45"/>
    <circle cx="324" cy="106" r="42" fill="var(--custom-accent)" fill-opacity=".25" stroke="var(--accent)" stroke-opacity=".4"/>
  </svg>`,
  css: `
    .cover{border:1px solid var(--border);border-radius:24px;padding:.46in;background:linear-gradient(152deg,var(--cover-bg),var(--paper) 70%);gap:.24in}
    .cover-top{border:0;padding:.07in 0 0}.cover-kicker{display:inline-block;background:var(--accent-soft);border:1px solid var(--border);padding:5px 11px;border-radius:20px}
    .cover h1{font-family:"NoteSans",Arial,sans-serif;letter-spacing:-.065em}
    .cover-art,.cover-art.vector{border:1px solid var(--border);border-radius:20px;background:linear-gradient(146deg,var(--accent-soft),var(--card));overflow:hidden}
    .section-head{border:1px solid var(--border);border-radius:14px;padding:.11in .14in;background:linear-gradient(135deg,var(--accent-soft),var(--card))}
    .section-num{border:0;border-radius:12px;background:var(--accent);color:var(--accent-text)}
    :is(.contents,.nr-context,.nr-note,.nr-compare section,.nk-panel,.term){border:1px solid var(--border);border-radius:13px}
    .nr-note{background:linear-gradient(145deg,var(--accent-soft),var(--card))}
  `
};

const nothing = {
  name: 'Nothing',
  tokens: '--corner:0;--cover-size:42pt;--section-font:ui-monospace,"DejaVu Sans Mono",monospace;',
  cover: `<svg class="print-nothing-dots" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 300" aria-hidden="true">
    <defs><pattern id="note-nothing-fine" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="1.2" fill="var(--muted)" opacity=".28"/></pattern>
    <pattern id="note-nothing-bold" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="4.3" fill="var(--accent)"/></pattern></defs>
    <rect x="22" y="19" width="616" height="262" fill="url(#note-nothing-fine)" stroke="var(--border)" stroke-dasharray="2 5"/>
    <path d="M91 54h37m-37 0v33m478-33h-37m37 0v33M91 246h37m-37 0v-33m478 33h-37m37 0v-33" fill="none" stroke="var(--accent)" stroke-width="2"/>
    <path d="M158 227V78h48l103 91V78h42v149h-47l-104-91v91z" fill="url(#note-nothing-bold)"/>
    <path d="M397 78h105v42H397zm0 53h105v42H397zm0 54h105v42H397z" fill="url(#note-nothing-bold)" opacity=".63"/>
    <circle cx="553" cy="230" r="5" fill="var(--accent)"/>
  </svg>`,
  css: `
    .cover{border:1px solid var(--border);border-radius:0;background:var(--paper);gap:.25in;text-align:left}
    .cover-top,.cover-foot{border-color:var(--line);border-style:dashed;font-family:ui-monospace,"DejaVu Sans Mono",monospace}
    .cover-top{border-width:0 0 1px;padding-bottom:.13in;text-align:left}.cover-foot{border-width:1px 0 0}
    .cover h1,.cover-sub{text-align:left}.cover h1,:is(.section-head h2,.titled h2,.nr-component h4){font-family:ui-monospace,"DejaVu Sans Mono",monospace;letter-spacing:-.055em}
    .cover-art,.cover-art.vector{border:1px solid var(--border);border-radius:0;background:var(--card)}
    .section-head{padding:.11in 0;border-block:1px dashed var(--line);border-inline:0;background:none}.section-num{border:1px dotted var(--accent);border-radius:0;color:var(--accent);background:none;font-family:ui-monospace,monospace}
    .nr-component .nr-label,.section-head small{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:.04em}
    :is(.contents,.nr-context,.nr-note,.nr-compare section,.nk-panel,.term){border:1px dashed var(--border);border-radius:0}
  `
};

const material = {
  name: 'Material',
  tokens: '--corner:13px;--cover-size:46pt;--section-font:"NoteSans",Arial,sans-serif;',
  cover: `<svg class="print-material-shapes" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 300" aria-hidden="true">
    <rect x="84" y="51" width="492" height="198" rx="43" fill="var(--paper)" opacity=".72"/>
    <rect x="118" y="83" width="198" height="134" rx="67" fill="var(--accent)"/>
    <path d="M331 83h78a67 67 0 0 1 67 67v67H331z" fill="var(--custom-accent)" opacity=".72" stroke="var(--accent)"/>
    <circle cx="480" cy="150" r="67" fill="none" stroke="var(--accent)" stroke-width="13"/>
    <circle cx="216" cy="150" r="34" fill="var(--accent-text)"/><circle cx="216" cy="150" r="16" fill="var(--accent)"/>
  </svg>`,
  css: `
    .cover{padding:.45in;border:0;border-radius:27px;background:var(--accent-soft);gap:.2in;text-align:left}
    .cover-top,.cover-foot{border:0;text-align:left}.cover-kicker{border-radius:20px;background:var(--accent);color:var(--accent-text);padding:5px 12px;letter-spacing:.06em}
    .cover h1,.cover-sub{text-align:left}.cover h1,:is(.section-head h2,.titled h2){font-family:"NoteSans",Arial,sans-serif;letter-spacing:-.045em}
    .cover-art,.cover-art.vector{border:0;border-radius:34px;background:var(--cover-bg)}
    .section-head{padding:.12in .14in;border:0;border-radius:16px;background:var(--accent-soft)}.section-num{border:0;border-radius:99px;background:var(--accent);color:var(--accent-text)}
    :is(.contents,.nr-context,.nr-note,.nr-compare section,.nk-panel,.term){border:1px solid var(--line);border-radius:15px}
    .nr-compare section:nth-child(2),.nr-note{background:var(--accent-soft)}
  `
};

export const notes_print_designs = { 'liquid-glass': glass, nothing, material };
