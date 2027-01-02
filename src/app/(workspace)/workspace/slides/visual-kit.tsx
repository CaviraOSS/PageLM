'use client';

import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import SourcePicker from '../../_components/SourcePicker';
import { parseLatexMath, type MathNode } from '../../../../modules/study/smartnotes-math.ts';

export type VisualStudioTab = 'slides' | 'infographics' | 'whiteboard' | 'viva';

export type GroundingSmartNote = {
  id: string;
  title: string;
  studyFormat: string;
  updated: number;
};

export type ProvenanceSummary = {
  generatedBy: string;
  notebookId: string | null;
  notebookTitle: string | null;
  sourceIds: string[];
  sources: { id: string; filename: string; revision: number; pageCount?: number | null; excerpt: string }[];
  smartNoteId: string | null;
  smartNoteTitle: string | null;
  createdAt: number;
};

const STUDIO_LINKS: readonly { id: VisualStudioTab; href: string; label: string }[] = [
  { id: 'slides', href: '/workspace/slides', label: 'Slide Studio' },
  { id: 'infographics', href: '/workspace/infographics', label: 'Infographic Studio' },
  { id: 'whiteboard', href: '/workspace/whiteboard', label: 'Whiteboard' },
  { id: 'viva', href: '/workspace/viva', label: 'Viva Studio' },
];

const ACCENT_MAP: Record<VisualStudioTab, string> = {
  slides: '#9db4ff',
  infographics: '#6ee7b7',
  whiteboard: '#7dd3fc',
  viva: '#f0c77a',
};

const KIT_CSS = `
.vs-shell{min-height:100%;width:100%;max-width:1420px;margin:0 auto;padding:clamp(16px,2.4vw,28px) clamp(14px,2.4vw,28px) 88px;color:#eceef5;font-family:var(--font,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif);box-sizing:border-box;--vs-accent:#9db4ff;--vs-accent-soft:rgba(157,180,255,.13);}
.vs-shell *,.vs-shell *::before,.vs-shell *::after{box-sizing:border-box;}
.vs-topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px;}
.vs-back{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:#9ea4b8;text-decoration:none;padding:6px 11px;border-radius:9px;background:#0a0b10;border:1px solid #1c1f2b;transition:border-color .15s,color .15s;}
.vs-back:hover{color:#fff;border-color:#32384e;}
.vs-tabs{display:inline-flex;gap:4px;flex-wrap:wrap;padding:4px;background:#08090d;border:1px solid #1a1d28;border-radius:11px;}
.vs-tab{font-size:12px;font-weight:600;color:#959bb0;text-decoration:none;padding:6px 12px;border-radius:8px;transition:background .15s,color .15s;}
.vs-tab:hover{color:#eef0f7;background:#11131c;}
.vs-tab[data-active="true"]{color:#08090d;background:var(--vs-accent);font-weight:700;}
.vs-header{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding-bottom:18px;margin-bottom:20px;border-bottom:1px solid #181a24;}
.vs-kicker{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--vs-accent);margin-bottom:8px;}
.vs-kicker::before{content:"";width:18px;height:1px;background:var(--vs-accent);}
.vs-title{margin:0;font-size:clamp(26px,3.2vw,38px);line-height:1.06;letter-spacing:-.04em;font-weight:760;color:#fafbff;}
.vs-subtitle{margin:8px 0 0;max-width:740px;font-size:13.5px;line-height:1.55;color:#8e94a8;}
.vs-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.vs-panel{background:#090a0f;border:1px solid #1a1d29;border-radius:15px;padding:16px;box-shadow:inset 0 1px 0 rgba(255,255,255,.03);min-width:0;}
.vs-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:13px;}
.vs-panel-title{margin:0;font-size:14.5px;font-weight:680;letter-spacing:-.01em;color:#f3f5fb;}
.vs-panel-sub{margin:3px 0 0;font-size:12px;color:#82889c;line-height:1.45;}
.vs-row{display:flex;gap:9px;align-items:center;flex-wrap:wrap;}
.vs-col{display:flex;flex-direction:column;gap:11px;min-width:0;}
.vs-field{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1;}
.vs-label{font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:#99a0b5;}
.vs-input,.vs-select,.vs-textarea{width:100%;min-width:0;background:#050609;border:1px solid #202433;border-radius:9px;color:#f1f3f9;font:inherit;font-size:13px;line-height:1.48;padding:9px 11px;outline:none;transition:border-color .15s,box-shadow .15s;}
.vs-textarea{min-height:80px;resize:vertical;}
.vs-input:focus,.vs-select:focus,.vs-textarea:focus{border-color:var(--vs-accent);box-shadow:0 0 0 3px var(--vs-accent-soft);}
.vs-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;background:#10121b;border:1px solid #24293a;color:#eceef6;border-radius:9px;padding:8px 13px;font:inherit;font-size:12.5px;font-weight:620;cursor:pointer;transition:border-color .15s,background .15s,transform .08s;white-space:nowrap;text-decoration:none;}
.vs-btn:hover:not(:disabled){background:#161926;border-color:#38405a;}
.vs-btn:disabled{opacity:.45;cursor:not-allowed;}
.vs-btn-primary{background:var(--vs-accent);border-color:var(--vs-accent);color:#06070b;font-weight:720;}
.vs-btn-primary:hover:not(:disabled){filter:brightness(1.07);background:var(--vs-accent);border-color:var(--vs-accent);}
.vs-btn-accent{background:var(--vs-accent-soft);border-color:var(--vs-accent);color:#f6f8ff;}
.vs-btn-danger{background:#1d0d13;border-color:#4d2030;color:#fda4af;}
.vs-btn-danger:hover:not(:disabled){background:#2b121b;border-color:#fb7185;}
.vs-btn-sm{padding:5px 9px;font-size:11.5px;border-radius:7px;}
.vs-badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:650;background:#121520;border:1px solid #24293b;color:#c5cbe0;}
.vs-badge-accent{background:var(--vs-accent-soft);border-color:var(--vs-accent);color:var(--vs-accent);}
.vs-badge-good{background:rgba(110,231,183,.12);border-color:rgba(110,231,183,.45);color:#6ee7b7;}
.vs-badge-warn{background:rgba(245,190,107,.12);border-color:rgba(245,190,107,.45);color:#f5be6b;}
.vs-error{margin:0;padding:10px 13px;border-radius:10px;background:#1c0c12;border:1px solid #522031;color:#fecdd3;font-size:12.5px;}
.vs-notice{margin:0;padding:10px 13px;border-radius:10px;background:#0d1422;border:1px solid #233354;color:#c7d7fe;font-size:12.5px;}
.vs-chip{appearance:none;background:#0c0e15;border:1px solid #202434;color:#c2c7da;border-radius:8px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer;text-align:left;transition:border-color .14s,background .14s;}
.vs-chip:hover{border-color:#353c54;background:#121521;}
.vs-chip[data-active="true"]{border-color:var(--vs-accent);background:var(--vs-accent-soft);color:#fff;}
.vs-prov-strip{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 11px;border-radius:10px;background:#06070b;border:1px solid #191c28;font-size:11.5px;color:#9399ae;}
.vs-math{display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:1px;font-family:"Cambria Math","STIX Two Math",Georgia,serif;line-height:1.35;}
.vs-math-frac{display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;margin:0 .16em;font-size:.9em;}
.vs-math-num{border-bottom:1px solid currentColor;padding:0 .18em .06em;line-height:1.1;}
.vs-math-den{padding:.06em .18em 0;line-height:1.1;}
.vs-math-sqrt{display:inline-flex;align-items:baseline;}
.vs-math-radicand{border-top:1px solid currentColor;padding:0 .12em;}
.vs-math-matrix{display:inline-flex;align-items:center;gap:4px;vertical-align:middle;}
.vs-math-matrix table{border-collapse:collapse;}
.vs-math-matrix td{padding:1px 5px;text-align:center;}
@media(max-width:860px){.vs-header{align-items:flex-start;}}
`;

export function VisualStudioShell({
  tab,
  kicker,
  title,
  subtitle,
  actions,
  children,
}: {
  tab: VisualStudioTab;
  kicker: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const accent = ACCENT_MAP[tab];
  const style = {
    '--vs-accent': accent,
    '--vs-accent-soft': accent + '22',
  } as CSSProperties;

  return (
    <section className="vs-shell" style={style}>
      <style>{KIT_CSS}</style>
      <div className="vs-topbar">
        <Link href="/workspace/studio" className="vs-back">
          ← Studio Hub
        </Link>
        <nav className="vs-tabs" aria-label="Visual and Spoken Studios">
          {STUDIO_LINKS.map(item => (
            <Link key={item.id} href={item.href} className="vs-tab" data-active={item.id === tab}>
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
      <header className="vs-header">
        <div>
          <span className="vs-kicker">{kicker}</span>
          <h1 className="vs-title">{title}</h1>
          {subtitle ? <p className="vs-subtitle">{subtitle}</p> : null}
        </div>
        {actions ? <div className="vs-actions">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  style,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <section className="vs-panel" style={style}>
      {(title || actions) && (
        <div className="vs-panel-head">
          <div>
            {title ? <h2 className="vs-panel-title">{title}</h2> : null}
            {subtitle ? <p className="vs-panel-sub">{subtitle}</p> : null}
          </div>
          {actions ? <div className="vs-row">{actions}</div> : null}
        </div>
      )}
      {children}
    </section>
  );
}

export function VisualGroundingBar({
  topic,
  onTopicChange,
  topicPlaceholder = 'e.g. Second Law of Thermodynamics, Transformer Attention, Cardiac Cycle',
  notebookId,
  onNotebookChange,
  selectedSourceIds,
  onSourcesChange,
  smartNotes,
  smartNoteId,
  onSmartNoteChange,
  disabled,
}: {
  topic: string;
  onTopicChange: (next: string) => void;
  topicPlaceholder?: string;
  notebookId: string;
  onNotebookChange: (next: string) => void;
  selectedSourceIds: string[];
  onSourcesChange: (ids: string[]) => void;
  smartNotes?: GroundingSmartNote[];
  smartNoteId?: string;
  onSmartNoteChange?: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="vs-col">
      <div className="vs-row" style={{ alignItems: 'flex-end' }}>
        <label className="vs-field" style={{ flex: 2, minWidth: 220 }}>
          <span className="vs-label">Topic or Prompt</span>
          <input
            className="vs-input"
            value={topic}
            maxLength={380}
            placeholder={topicPlaceholder}
            disabled={disabled}
            onChange={e => onTopicChange(e.target.value)}
          />
        </label>
        {smartNotes && onSmartNoteChange ? (
          <label className="vs-field" style={{ flex: 1, minWidth: 200 }}>
            <span className="vs-label">Ground in Existing SmartNotes (Optional)</span>
            <select
              className="vs-select"
              value={smartNoteId ?? ''}
              disabled={disabled}
              onChange={e => onSmartNoteChange(e.target.value)}
            >
              <option value="">None (use topic / notebook sources)</option>
              {smartNotes.map(sn => (
                <option key={sn.id} value={sn.id}>
                  {sn.title} ({sn.studyFormat})
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <div>
        <SourcePicker
          notebookId={notebookId || undefined}
          onNotebookChange={onNotebookChange}
          selectedSourceIds={selectedSourceIds}
          onSourcesChange={onSourcesChange}
          compact
          disabled={disabled}
          label="Notebook & Selected Sources (Provenance)"
        />
      </div>
    </div>
  );
}

export function ProvenanceStrip({ provenance }: { provenance?: ProvenanceSummary | null }) {
  if (!provenance) return null;
  const hasSources = provenance.sources && provenance.sources.length > 0;
  return (
    <div className="vs-prov-strip">
      <span className="vs-badge vs-badge-accent">{provenance.generatedBy}</span>
      {provenance.notebookTitle ? <span>Notebook: <strong>{provenance.notebookTitle}</strong></span> : null}
      {provenance.smartNoteTitle ? <span>SmartNotes: <strong>{provenance.smartNoteTitle}</strong></span> : null}
      {hasSources
        ? provenance.sources.map(src => (
            <span key={src.id} className="vs-badge">
              {src.filename} · r{src.revision}
            </span>
          ))
        : !provenance.smartNoteTitle && <span>Topic-grounded synthesis</span>}
    </div>
  );
}

// ============================================================================
// XSS-SAFE PURE REACT LATEX AST FORMULA VIEW (NO dangerouslySetInnerHTML)
// ============================================================================

const MATRIX_DELIMS: Record<string, [string, string]> = {
  matrix: ['', ''],
  pmatrix: ['(', ')'],
  bmatrix: ['[', ']'],
  Bmatrix: ['{', '}'],
  vmatrix: ['|', '|'],
  Vmatrix: ['‖', '‖'],
  cases: ['{', ''],
  aligned: ['', ''],
};

function RenderMathNode({ node }: { node: MathNode }) {
  switch (node.kind) {
    case 'row':
      return (
        <>
          {node.items.map((item, i) => (
            <RenderMathNode key={i} node={item} />
          ))}
        </>
      );
    case 'ident':
      return <span style={{ fontStyle: /^[A-ZΓΔΘΛΞΠΣΥΦΨΩ∞∂∇]$/.test(node.value) ? 'normal' : 'italic' }}>{node.value}</span>;
    case 'num':
      return <span>{node.value}</span>;
    case 'op':
      return <span style={{ padding: '0 0.14em', fontSize: node.large ? '1.3em' : undefined }}>{node.value}</span>;
    case 'text':
      return <span style={{ fontWeight: node.style === 'bold' ? 700 : 400 }}>{node.value}</span>;
    case 'space':
      return <span style={{ display: 'inline-block', width: node.size === 'quad' ? '0.9em' : '0.28em' }} />;
    case 'frac':
      return (
        <span className="vs-math-frac">
          <span className="vs-math-num">
            <RenderMathNode node={node.num} />
          </span>
          <span className="vs-math-den">
            <RenderMathNode node={node.den} />
          </span>
        </span>
      );
    case 'sqrt':
      return (
        <span className="vs-math-sqrt">
          {node.degree ? <sup style={{ fontSize: '0.68em' }}><RenderMathNode node={node.degree} /></sup> : null}
          <span>√</span>
          <span className="vs-math-radicand">
            <RenderMathNode node={node.body} />
          </span>
        </span>
      );
    case 'subsup':
      return (
        <span>
          <RenderMathNode node={node.base} />
          {node.sub ? <sub style={{ fontSize: '0.72em' }}><RenderMathNode node={node.sub} /></sub> : null}
          {node.sup ? <sup style={{ fontSize: '0.72em' }}><RenderMathNode node={node.sup} /></sup> : null}
        </span>
      );
    case 'delim':
      return (
        <span>
          <span>{node.left}</span>
          <RenderMathNode node={node.body} />
          <span>{node.right}</span>
        </span>
      );
    case 'accent':
      return (
        <span style={{ textDecoration: node.accent === 'overline' || node.accent === 'bar' ? 'overline' : node.accent === 'underline' ? 'underline' : undefined }}>
          <RenderMathNode node={node.body} />
          {node.accent === 'vec' ? '⃗' : node.accent === 'hat' ? '̂' : node.accent === 'dot' ? '̇' : ''}
        </span>
      );
    case 'matrix': {
      const [l, r] = MATRIX_DELIMS[node.env] ?? ['[', ']'];
      return (
        <span className="vs-math-matrix">
          {l ? <span style={{ fontSize: '1.35em' }}>{l}</span> : null}
          <table>
            <tbody>
              {node.rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>
                      <RenderMathNode node={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {r ? <span style={{ fontSize: '1.35em' }}>{r}</span> : null}
        </span>
      );
    }
  }
}

export function SafeMathFormula({ latex, style }: { latex: string; style?: CSSProperties }) {
  try {
    const ast = parseLatexMath(latex || '');
    return (
      <span className="vs-math" style={style}>
        <RenderMathNode node={ast} />
      </span>
    );
  } catch {
    return <code style={style}>{latex}</code>;
  }
}

export async function studioApi<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...init });
  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }
  if (!res.ok || !payload || payload.ok === false) {
    const msg =
      (typeof payload?.error === 'string' && payload.error) ||
      (typeof payload?.message === 'string' && payload.message) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return payload as T;
}

export const studioJson = (body: unknown, method: 'POST' | 'PATCH' | 'DELETE' = 'POST'): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function useQueryId(param = 'id'): string {
  const [val, setVal] = useState('');
  useEffect(() => {
    try {
      setVal(new URLSearchParams(window.location.search).get(param) ?? '');
    } catch {}
  }, [param]);
  return val;
}

export function formatShortTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
  } catch {
    return '';
  }
}
