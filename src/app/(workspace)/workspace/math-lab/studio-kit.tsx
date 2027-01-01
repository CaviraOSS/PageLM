'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

const CSS = `
.ssl-page{min-height:100%;width:100%;max-width:1180px;margin:0 auto;padding:clamp(18px,3.2vw,34px) clamp(14px,3vw,32px) 96px;color:#f2f2f1;font-family:var(--font,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif);box-sizing:border-box;--ssl-accent:#9db4ff;--ssl-accent-soft:rgba(157,180,255,.14);}
.ssl-page *,.ssl-page *::before,.ssl-page *::after{box-sizing:border-box;}
.ssl-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:22px;padding-bottom:18px;border-bottom:1px solid #ffffff12;}
.ssl-kicker{display:inline-flex;align-items:center;gap:7px;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ssl-accent);margin-bottom:9px;}
.ssl-kicker::before{content:"";width:16px;height:1px;background:var(--ssl-accent);opacity:.8;}
.ssl-title{margin:0;font-size:clamp(28px,3.8vw,42px);line-height:1.04;letter-spacing:-.045em;font-weight:750;color:#f6f6f4;}
.ssl-sub{margin:10px 0 0;max-width:760px;font-size:13.5px;line-height:1.55;color:#96979e;}
.ssl-head-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.ssl-card{background:#050507;border:1px solid #ffffff12;border-radius:16px;padding:18px;box-shadow:inset 0 1px 0 rgba(255,255,255,.03);min-width:0;animation:ssl-rise .32s cubic-bezier(.16,1,.3,1) both;}
.ssl-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;}
.ssl-card-title{margin:0;font-size:15px;font-weight:650;letter-spacing:-.01em;color:#f2f2f1;}
.ssl-card-sub{margin:4px 0 0;font-size:12px;color:#8a8b92;line-height:1.5;}
.ssl-grid{display:grid;gap:14px;}
.ssl-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));}
.ssl-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));}
.ssl-grid-main{grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);align-items:start;}
.ssl-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;}
.ssl-col{display:flex;flex-direction:column;gap:12px;min-width:0;}
.ssl-field{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1;}
.ssl-label{font-size:11.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#9a9ba3;}
.ssl-hint{font-size:11.5px;color:#7e7f87;line-height:1.45;margin:0;}
.ssl-input,.ssl-select,.ssl-textarea{width:100%;min-width:0;background:#030304;border:1px solid #ffffff16;border-radius:10px;color:#f2f2f1;font:inherit;font-size:13px;line-height:1.5;padding:10px 12px;outline:none;transition:border-color .16s ease,box-shadow .16s ease;}
.ssl-textarea{min-height:92px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;}
.ssl-input:focus,.ssl-select:focus,.ssl-textarea:focus{border-color:var(--ssl-accent);box-shadow:0 0 0 3px var(--ssl-accent-soft);}
.ssl-input:disabled,.ssl-select:disabled,.ssl-textarea:disabled{opacity:.5;cursor:not-allowed;}
.ssl-select{appearance:none;background-image:linear-gradient(45deg,transparent 50%,#8c8c98 50%),linear-gradient(135deg,#8c8c98 50%,transparent 50%);background-position:calc(100% - 16px) 50%,calc(100% - 11px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat;padding-right:32px;}
.ssl-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px;padding:8px 14px;border-radius:10px;border:1px solid #ffffff16;background:#09090c;color:#ececee;font:inherit;font-size:12.5px;font-weight:600;line-height:1.2;cursor:pointer;transition:background .16s ease,border-color .16s ease,color .16s ease,transform .12s ease;white-space:nowrap;}
.ssl-btn:hover:not(:disabled){background:#111114;border-color:#ffffff2c;color:#fff;}
.ssl-btn:active:not(:disabled){transform:scale(.985);}
.ssl-btn:disabled{opacity:.42;cursor:not-allowed;}
.ssl-btn-primary{background:#f2f2f1;border-color:#f2f2f1;color:#08080a;font-weight:650;}
.ssl-btn-primary:hover:not(:disabled){background:#fff;border-color:#fff;color:#000;}
.ssl-btn-accent{background:var(--ssl-accent-soft);border-color:var(--ssl-accent);color:#fff;}
.ssl-btn-danger{border-color:#58272e;color:#ffb3ba;background:#0b0506;}
.ssl-btn-danger:hover:not(:disabled){background:#160b0d;border-color:#7c333e;color:#fff;}
.ssl-btn-sm{min-height:30px;padding:6px 10px;font-size:11.5px;border-radius:8px;}
.ssl-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px;padding:4px;background:#050507;border:1px solid #ffffff12;border-radius:13px;width:fit-content;max-width:100%;}
.ssl-tab{appearance:none;border:1px solid transparent;background:transparent;color:#8a8b93;font:inherit;font-size:12.5px;font-weight:600;padding:8px 13px;border-radius:9px;cursor:pointer;white-space:nowrap;}
.ssl-tab:hover{color:#ececee;}
.ssl-tab[aria-selected="true"]{background:#ffffff12;color:#f6f6f4;border-color:#ffffff1e;}
.ssl-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;border:1px solid #ffffff14;background:#07070a;color:#b4b5bd;font-size:11.5px;font-weight:550;cursor:pointer;line-height:1.2;}
.ssl-chip:hover{border-color:#ffffff30;color:#fff;}
.ssl-chip[data-active="true"]{border-color:var(--ssl-accent);background:var(--ssl-accent-soft);color:#fff;}
.ssl-badge{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;border:1px solid #ffffff14;background:#09090c;color:#b0b1b9;line-height:1.3;}
.ssl-badge-good{border-color:#1f4a34;background:#06110b;color:#8ce6b5;}
.ssl-badge-warn{border-color:#4e3c1f;background:#0f0b05;color:#f2cf88;}
.ssl-badge-bad{border-color:#54262f;background:#11080a;color:#ffa8b1;}
.ssl-badge-accent{border-color:#33456e;background:#0a0e17;color:#c3d1ff;}
.ssl-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-ligatures:none;}
.ssl-muted{color:#8a8b93;font-size:12px;line-height:1.5;}
.ssl-error{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #53252e;background:#0e0708;color:#ffb4bc;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-success{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #214a35;background:#06110b;color:#95e8ba;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-warn{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #4e3c1f;background:#0f0b05;color:#f1d08d;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-info{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #222b42;background:#070a11;color:#a9b8e6;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;}
.ssl-list-item{padding:11px 12px;border-radius:11px;border:1px solid #ffffff10;background:#07070a;min-width:0;transition:border-color .18s ease,background .18s ease,transform .18s cubic-bezier(.16,1,.3,1);}
.ssl-list-item[data-active="true"]{border-color:var(--ssl-accent);background:#0a0c11;}
.ssl-click{text-align:left;width:100%;font:inherit;color:inherit;cursor:pointer;appearance:none;}
.ssl-click:hover{border-color:#ffffff28;background:#0c0c10;}
.ssl-kv{display:grid;grid-template-columns:minmax(0,120px) minmax(0,1fr);gap:6px 12px;font-size:12px;}
.ssl-kv dt{color:#7d7d8a;font-weight:500;}
.ssl-kv dd{margin:0;color:#e6e6ee;min-width:0;overflow-wrap:anywhere;}
.ssl-stat{padding:12px 14px;border-radius:12px;border:1px solid #ffffff10;background:#050507;}
.ssl-stat b{display:block;font-size:22px;font-weight:700;letter-spacing:-.03em;color:#f6f6f4;line-height:1.1;}
.ssl-stat span{display:block;margin-top:4px;font-size:11px;color:#83838f;text-transform:uppercase;letter-spacing:.08em;font-weight:600;}
.ssl-pre{margin:0;padding:12px;border-radius:10px;background:#000;border:1px solid #ffffff10;color:#dce0f0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;overflow:auto;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;}
.ssl-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px;counter-reset:step;}
.ssl-step{position:relative;padding:11px 12px 11px 42px;border:1px solid #ffffff10;border-radius:12px;background:#050507;}
.ssl-step::before{counter-increment:step;content:counter(step);position:absolute;left:11px;top:11px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;color:#0b0b10;background:var(--ssl-accent);}
.ssl-step h4{margin:0 0 4px;font-size:12.5px;font-weight:650;color:#f0f0f6;}
.ssl-step p{margin:0;font-size:12px;color:#9c9ca9;line-height:1.5;}
.ssl-empty{padding:26px 18px;text-align:center;border:1px dashed #ffffff18;border-radius:14px;background:#050507;}
.ssl-empty h3{margin:0 0 6px;font-size:14px;color:#e9e9f1;}
.ssl-empty p{margin:0 auto;max-width:440px;font-size:12.5px;color:#8a8b93;line-height:1.55;}
.ssl-progress{height:6px;border-radius:999px;background:#ffffff0e;overflow:hidden;border:0;}
.ssl-progress>span{display:block;height:100%;border-radius:999px;background:var(--ssl-accent);transform-origin:left center;transition:width .35s cubic-bezier(.16,1,.3,1);animation:ssl-grow .7s cubic-bezier(.16,1,.3,1) both;}
.ssl-divider{height:1px;background:#ffffff0e;margin:14px 0;border:0;}
.ssl-modal-backdrop{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.74);backdrop-filter:blur(6px);display:flex;align-items:flex-start;justify-content:center;padding:clamp(14px,4vh,48px) clamp(10px,3vw,24px);overflow:auto;}
.ssl-modal{width:min(100%,760px);background:#050507;border:1px solid #ffffff16;border-radius:18px;box-shadow:0 30px 80px rgba(0,0,0,.6);padding:20px;color:#f2f2f1;animation:ssl-rise .28s cubic-bezier(.16,1,.3,1) both;}
.ssl-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px;}
.ssl-modal-head h2{margin:0;font-size:18px;letter-spacing:-.02em;color:#f6f6f4;}
.ssl-close{appearance:none;background:#0a0a0d;border:1px solid #ffffff16;color:#a7a7b5;border-radius:9px;width:30px;height:30px;cursor:pointer;font-size:14px;line-height:1;}
.ssl-close:hover{color:#fff;border-color:#3d3d4c;}
.ssl-source-chip{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;border:1px solid #1d1d27;background:#0a0a0e;font-size:12px;color:#c9c9d5;}
.ssl-diff-old{color:#ffb3ba;text-decoration:line-through;text-decoration-color:#6f3a42;font-size:12px;line-height:1.5;}
.ssl-diff-new{color:#9be8be;font-size:12px;line-height:1.5;}
.ssl-svg{width:100%;height:auto;display:block;border-radius:14px;background:radial-gradient(circle at 30% 20%,#0c0f18,#060609 62%);border:1px solid #1b1b24;}
.ssl-scroll-x{overflow-x:auto;max-width:100%;}
.ssl-inline-list{display:flex;flex-wrap:wrap;gap:6px;}
@media(max-width:900px){.ssl-grid-main,.ssl-grid-3{grid-template-columns:minmax(0,1fr);}}
@media(max-width:720px){.ssl-grid-2{grid-template-columns:minmax(0,1fr);}.ssl-head{gap:12px;}}
@media(max-width:520px){.ssl-page{padding:16px 12px 84px;}.ssl-card{padding:14px;border-radius:14px;}.ssl-title{font-size:30px;}.ssl-btn{padding:8px 11px;}}

@keyframes ssl-rise{from{opacity:0;transform:translateY(6px);}}
@keyframes ssl-grow{from{transform:scaleX(0);}}
@media(prefers-reduced-motion:reduce){.ssl-card,.ssl-modal,.ssl-progress>span{animation:none;}.ssl-btn,.ssl-list-item{transition:background .1s ease,border-color .1s ease,color .1s ease;}}
.perf-lite .ssl-card,.optical-still .ssl-card,.perf-lite .ssl-modal,.optical-still .ssl-modal{animation:none;}
.perf-lite .ssl-progress>span,.optical-still .ssl-progress>span{animation:none;}
`;

export type AccentName = 'blue' | 'violet' | 'emerald' | 'amber' | 'cyan' | 'rose';

export const ACCENTS: Record<AccentName, string> = {
  blue: '#9db4ff',
  violet: '#b9a2ff',
  emerald: '#7fe0b0',
  amber: '#f0c77a',
  cyan: '#86dcf0',
  rose: '#f3a0bc',
};

export function StudioStyles() {
  return <style>{CSS}</style>;
}

export function StudioShell({
  kicker,
  title,
  subtitle,
  actions,
  accent = 'blue',
  children,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  accent?: AccentName;
  children: ReactNode;
}) {
  const style = { '--ssl-accent': ACCENTS[accent], '--ssl-accent-soft': `${ACCENTS[accent]}24` } as CSSProperties;
  return (
    <section className="ssl-page" style={style}>
      <StudioStyles />
      <header className="ssl-head">
        <div>
          <span className="ssl-kicker">{kicker}</span>
          <h1 className="ssl-title">{title}</h1>
          {subtitle && <p className="ssl-sub">{subtitle}</p>}
        </div>
        {actions && <div className="ssl-head-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Card({ title, subtitle, actions, children, style }: { title?: string; subtitle?: string; actions?: ReactNode; children: ReactNode; style?: CSSProperties }) {
  return (
    <section className="ssl-card" style={style}>
      {(title || actions) && (
        <div className="ssl-card-head">
          <div>
            {title && <h2 className="ssl-card-title">{title}</h2>}
            {subtitle && <p className="ssl-card-sub">{subtitle}</p>}
          </div>
          {actions && <div className="ssl-row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Btn({
  children,
  onClick,
  variant = 'default',
  size,
  disabled,
  type = 'button',
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'primary' | 'accent' | 'danger';
  size?: 'sm';
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
}) {
  const classes = ['ssl-btn', variant === 'primary' ? 'ssl-btn-primary' : variant === 'accent' ? 'ssl-btn-accent' : variant === 'danger' ? 'ssl-btn-danger' : '', size === 'sm' ? 'ssl-btn-sm' : ''].filter(Boolean).join(' ');
  return <button className={classes} type={type} onClick={onClick} disabled={disabled} title={title}>{children}</button>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="ssl-field">
      <span className="ssl-label">{label}</span>
      {children}
      {hint && <span className="ssl-hint">{hint}</span>}
    </label>
  );
}

export function Badge({ tone = 'default', children }: { tone?: 'default' | 'good' | 'warn' | 'bad' | 'accent'; children: ReactNode }) {
  const cls = tone === 'good' ? 'ssl-badge-good' : tone === 'warn' ? 'ssl-badge-warn' : tone === 'bad' ? 'ssl-badge-bad' : tone === 'accent' ? 'ssl-badge-accent' : '';
  return <span className={`ssl-badge ${cls}`}>{children}</span>;
}

export function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <p className="ssl-error" role="alert">{message}</p>;
}

export function WarnNote({ message }: { message: string }) {
  if (!message) return null;
  return <p className="ssl-warn" role="status">{message}</p>;
}

export function InfoNote({ children }: { children: ReactNode }) {
  return <div className="ssl-info" role="note">{children}</div>;
}

export function EmptyNote({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="ssl-empty">
      <h3>{title}</h3>
      <p>{body}</p>
      {action && <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>{action}</div>}
    </div>
  );
}

export function Modal({ open, title, onClose, children, width }: { open: boolean; title: string; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="ssl-modal-backdrop" role="dialog" aria-modal="true" aria-label={title} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="ssl-modal" style={width ? { maxWidth: width } : undefined}>
        <div className="ssl-modal-head">
          <h2>{title}</h2>
          <button type="button" className="ssl-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...init });
  let data: Record<string, unknown> | null = null;
  try { data = await response.json() as Record<string, unknown>; } catch { data = null; }
  if (!response.ok || !data || data.ok === false) {
    const message = typeof data?.error === 'string' && data.error ? data.error : typeof data?.message === 'string' && data.message ? data.message : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

export const jsonBody = (body: unknown, method: 'POST' | 'PATCH' | 'DELETE' = 'POST'): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const formatDate = (ms: number): string => {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms)); }
  catch { return new Date(ms).toLocaleString(); }
};

export const pct = (value: number): string => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;

export type ScopeNotebook = { id: string; title: string; subject: string; archivedAt: number | null };
export type ScopeSource = { id: string; filename: string; revision: number; state: string };

export function useStudioScope(initialNotebookId?: string) {
  const [notebooks, setNotebooks] = useState<ScopeNotebook[]>([]);
  const [notebookId, setNotebookId] = useState(initialNotebookId ?? '');
  const [sources, setSources] = useState<ScopeSource[]>([]);
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<{ notebooks?: ScopeNotebook[]; items?: ScopeNotebook[] }>('/api/v1/notebooks?limit=100');
        if (cancelled) return;
        const list = (data.items ?? data.notebooks ?? []).filter(item => !item.archivedAt);
        setNotebooks(list);
        if (!initialNotebookId && list.length && !notebookId) {
          // Keep empty selection by default; users can choose "No notebook (topic only)".
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load notebooks');
      }
    })();
    return () => { cancelled = true; };
  }, [initialNotebookId]);

  useEffect(() => {
    setSourceIds([]);
    if (!notebookId) { setSources([]); return; }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const data = await apiFetch<{ items: ScopeSource[] }>(`/api/v1/notebooks/${encodeURIComponent(notebookId)}/sources?limit=100`);
        if (cancelled) return;
        setSources((data.items ?? []).filter(item => item.state === 'ready'));
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load sources');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [notebookId]);

  const toggleSource = useCallback((id: string) => {
    setSourceIds(current => current.includes(id) ? current.filter(item => item !== id) : current.length >= 8 ? current : [...current, id]);
  }, []);

  return { notebooks, notebookId, setNotebookId, sources, sourceIds, setSourceIds, toggleSource, loading, error, setError };
}

export function ScopePicker({
  scope,
  topicValue,
  onTopicChange,
  topicPlaceholder,
  showTopic = true,
  disabled = false,
}: {
  scope: ReturnType<typeof useStudioScope>;
  topicValue?: string;
  onTopicChange?: (value: string) => void;
  topicPlaceholder?: string;
  showTopic?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="ssl-col">
      <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
        <Field label="Notebook" hint="Files stay scoped to your own notebooks.">
          <select className="ssl-select" value={scope.notebookId} disabled={disabled} onChange={event => scope.setNotebookId(event.target.value)}>
            <option value="">No notebook (topic only)</option>
            {scope.notebooks.map(notebook => <option key={notebook.id} value={notebook.id}>{notebook.title} · {notebook.subject}</option>)}
          </select>
        </Field>
        {showTopic && (
          <Field label="Topic or focus">
            <input className="ssl-input" value={topicValue ?? ''} placeholder={topicPlaceholder || 'e.g. Thermodynamics, Recursion, Cell division'} disabled={disabled} onChange={event => onTopicChange?.(event.target.value)} />
          </Field>
        )}
      </div>
      {scope.notebookId && (
        <div>
          <span className="ssl-label">Sources {scope.sourceIds.length > 0 ? `(${scope.sourceIds.length} selected)` : '(all notebook sources when none selected)'}</span>
          <div className="ssl-inline-list" style={{ marginTop: 7 }}>
            {scope.loading && <span className="ssl-muted">Loading sources…</span>}
            {!scope.loading && !scope.sources.length && <span className="ssl-muted">No ready sources in this notebook yet.</span>}
            {scope.sources.map(source => (
              <button key={source.id} type="button" className="ssl-chip" data-active={scope.sourceIds.includes(source.id)} disabled={disabled} onClick={() => scope.toggleSource(source.id)}>
                {source.filename} <span style={{ opacity: .65 }}>r{source.revision}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {scope.error && <ErrorNote message={scope.error} />}
    </div>
  );
}

export function useDebouncedValue<T>(value: T, delay = 180): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);
  return debounced;
}

export function useSearchParam(name: string): string {
  const [value, setValue] = useState('');
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      setValue(params.get(name) ?? '');
    } catch {}
  }, [name]);
  return value;
}

export function useSimpleState<T>(initial: T): [T, (next: T | ((current: T) => T)) => void] {
  const [value, setValue] = useState(initial);
  return [value, useCallback((next: T | ((current: T) => T)) => setValue(next), [])];
}

export function StatsRow({ items }: { items: { label: string; value: string | number }[] }) {
  const grid = useMemo(() => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit,minmax(120px,1fr))`, gap: 10 }), []);
  return (
    <div style={grid}>
      {items.map(item => (
        <div className="ssl-stat" key={item.label}>
          <b>{item.value}</b>
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
}
