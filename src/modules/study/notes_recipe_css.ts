export const notes_recipe_css = `
.block:has(.nr-component){break-inside:auto}
.nr-component{margin:18px 0 22px;line-height:1.48}
.nr-component header{border-top:1px solid var(--line);padding-top:12px;margin:0 0 12px;break-inside:avoid;break-after:avoid}
.nr-component header h4{font-size:17pt;line-height:1.12;letter-spacing:-.035em}
.nr-component .nr-label{font-size:8pt;color:var(--accent);line-height:1.25;font-weight:700;letter-spacing:.025em;margin:0 0 4px;break-after:avoid}
.nr-component h5{font-size:10pt;margin:0 0 4px;break-after:avoid}
.nr-component p,.nr-component dd,.nr-component li{font-size:9.8pt}
.nr-component dd,.nr-component dl{margin:0}
.nr-component ul,.nr-component ol{padding-inline-start:20px;margin-block:0 6px}
.nr-component li{padding:2px 0}
.nr-component li::marker{color:var(--accent);font-weight:700}
.nr-component :is(aside,li,section,tr,dl>div){break-inside:avoid}
.nr-component > :last-child:not(header){break-inside:auto}
.nr-context{display:flex;flex-wrap:wrap;gap:0 16px;padding:8px 12px;border-block:1px solid var(--line);margin:0 0 12px!important;background:var(--card);break-after:avoid}
.nr-context>div{flex:1 1 210px;padding:5px 0}
.nr-component dt{color:var(--accent);font-size:8.7pt;font-weight:700;margin-bottom:2px}
.nr-note{background:var(--accent-soft);border-inline-start:3px solid var(--accent);padding:9px 12px;margin:12px 0 3px}
.nr-note p,.nr-brief p{margin-bottom:0}
.nr-brief{border-inline-start:2px solid var(--accent);padding:0 0 0 13px}
.nr-brief p+ul{margin-top:7px}
.nr-component .nr-worked-steps{counter-reset:worked;list-style:none;padding:0}
.nr-worked-steps>li{counter-increment:worked;position:relative;padding:9px 12px 9px 46px;border-bottom:1px solid var(--line)}
.nr-worked-steps>li::before{content:counter(worked);position:absolute;top:9px;left:6px;width:26px;height:26px;display:grid;place-items:center;border-radius:50%;background:var(--accent);color:var(--accent-text,#fff);font-weight:700}
.nr-worked-steps p,.nr-timeline-track p,.nr-checks p{margin:0}
.nr-compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.nr-compare section{padding:12px;border:1px solid var(--border);background:var(--card)}
.nr-compare section:nth-child(2){background:var(--accent-soft)}
.nr-compare h5{padding-bottom:5px;border-bottom:1px solid var(--line)}
.nr-component .nr-timeline-track{list-style:none;padding:0 0 0 14px;margin-inline-start:5px;border-inline-start:1px solid var(--accent)}
.nr-timeline-track>li{display:grid;grid-template-columns:minmax(60px,22%) 1fr;gap:10px;position:relative;padding:0 0 11px}
.nr-timeline-track>li::before{content:'';position:absolute;top:5px;left:-19px;width:9px;height:9px;border-radius:50%;background:var(--accent);border:1px solid var(--paper,#fff)}
.nr-timeline-track li>span{color:var(--accent);font-weight:700;font-size:8.8pt}
.nr-table{margin:5px 0 10px;table-layout:fixed}
.nr-table th{color:var(--accent-text,#fff)}
.nr-table th,.nr-table td{padding:7px 9px}
.nr-glossary>div{display:grid;grid-template-columns:minmax(100px,24%) 1fr;gap:10px;padding:8px 4px;border-bottom:1px solid var(--line)}
.nr-glossary dd span{display:block;color:var(--muted);font-size:8.4pt;margin-top:3px}
.nr-form-annotated blockquote{margin:0 0 10px;padding:14px 18px;background:var(--card);border-inline-start:3px solid var(--accent);font:11pt/1.55 Georgia,serif;white-space:pre-line}
.nr-annotations li{margin-inline-start:4px}
.nr-questions>li{padding:8px 4px;border-bottom:1px solid var(--line)}
.nr-component .nr-choices{list-style:lower-alpha}
.nr-key{border-top:1px solid var(--accent);padding:10px 12px;background:var(--card);margin-top:12px;break-inside:auto!important}
.nr-key dl>div{padding-top:5px}
.nr-component .nr-checks{list-style:none;padding:0}
.nr-checks li{display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)}
.nr-checks li>span{flex:0 0 13px;height:13px;margin-top:3px;border:1px solid var(--accent);border-radius:2px}
.nr-component .nr-bars{list-style:none;padding:8px 10px;border:1px solid var(--border);background:var(--card)}
.nr-bars li{display:grid;grid-template-columns:minmax(85px,24%) minmax(0,1fr) max-content;gap:10px;align-items:center;padding:4px 0;font-size:9pt}
.nr-bars strong{font-variant-numeric:tabular-nums}
.nr-bar-track{display:block;height:10px;background:var(--alt);position:relative}
.nr-bar-track i{position:absolute;left:0;top:0;height:100%;width:var(--bar);background:var(--accent);border-radius:2px}
.nr-bar-zero:after{content:'';position:absolute;left:50%;height:100%;border-left:1px solid var(--ink)}
.nr-bar-zero i.positive{left:50%}
.nr-bar-zero i.negative{left:auto;right:50%;background:var(--accent2)}
.nr-hub{padding:9px 14px;text-align:center;background:var(--accent);color:var(--accent-text,#fff);font-weight:700;margin:8px 0 0;break-after:avoid}
.nr-branches{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-block:6px}
.nr-branches>div{border-top:2px solid var(--accent);background:var(--card);padding:8px 11px;break-inside:avoid}
.nr-branches span{display:block;font-size:8pt;color:var(--muted)}
.nr-branches p,.nr-options p,.nr-journal section p{margin-bottom:0}
.nr-journal>section{border-bottom:1px solid var(--line);padding:10px 0}
.nr-journal .nr-note{background:none;border-width:1px;padding:2px 0 2px 10px}
.nr-error-bank>section,.nr-evidence>section{padding:10px 12px;margin:0 0 7px;background:var(--card);border-inline-start:2px solid var(--border)}
.nr-error-bank dl,.nr-options dl,.nr-evidence dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 14px}
.nr-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.nr-options section{border:1px solid var(--border);padding:10px}
.nr-options dl{grid-template-columns:1fr}
@media screen and (max-width:540px){.nr-options,.nr-compare,.nr-branches{grid-template-columns:1fr}.nr-bars li{grid-template-columns:minmax(55px,30%) minmax(0,1fr) max-content}.nr-glossary>div{grid-template-columns:1fr}}
`;
