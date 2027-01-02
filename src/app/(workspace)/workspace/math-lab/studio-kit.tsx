'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

const CSS = `
.ssl-page{min-height:100%;width:100%;background:#000000;color:#f5f5f5;font-family:var(--lm-font,'PageLM OPSans',OPSans,Inter,-apple-system,sans-serif);box-sizing:border-box;--ssl-accent:#f5f5f5;--ssl-accent-soft:rgba(255,255,255,.08);}
.ssl-inner{width:100%;max-width:1180px;margin:0 auto;padding:clamp(18px,3vw,32px) clamp(14px,3vw,30px) 96px;}
.ssl-page *,.ssl-page *::before,.ssl-page *::after{box-sizing:border-box;}
.ssl-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:20px;padding-bottom:16px;border-bottom:1px solid #1e1e21;}
.ssl-kicker{display:none;}
.ssl-title{margin:0;font-size:clamp(24px,3vw,32px);line-height:1.12;letter-spacing:-0.03em;font-weight:500;color:#f5f5f5;}
.ssl-sub{margin:7px 0 0;max-width:740px;font-size:13.5px;line-height:1.55;color:#9a9aa2;}
.ssl-head-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.ssl-card{background:#080809;border:1px solid #222225;border-radius:14px;padding:18px;min-width:0;}
.ssl-card .ssl-card{background:transparent;border:0;border-top:1px solid #1c1c1f;border-radius:0;padding:14px 0 0;margin-top:12px;}
.ssl-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;}
.ssl-card-title{margin:0;font-size:14.5px;font-weight:600;letter-spacing:-0.015em;color:#f5f5f5;}
.ssl-card-sub{margin:3px 0 0;font-size:12px;color:#8a8a92;line-height:1.5;}
.ssl-grid{display:grid;gap:14px;}
.ssl-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));}
.ssl-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));}
.ssl-grid-main{grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);align-items:start;}
.ssl-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;}
.ssl-col{display:flex;flex-direction:column;gap:12px;min-width:0;}
.ssl-field{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1;}
.ssl-label{font-size:12px;font-weight:500;letter-spacing:0;color:#b0b0b8;}
.ssl-hint{font-size:11.5px;color:#85858c;line-height:1.45;margin:0;}
.ssl-input,.ssl-select,.ssl-textarea{width:100%;min-width:0;background:#050506;border:1px solid #242428;border-radius:10px;color:#f5f5f5;font:inherit;font-size:13px;line-height:1.5;padding:9px 12px;outline:none;transition:border-color .16s ease,background .16s ease;}
.ssl-textarea{min-height:92px;resize:vertical;font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12.5px;}
.ssl-input:focus,.ssl-select:focus,.ssl-textarea:focus{border-color:#52525b;background:#0a0a0c;}
.ssl-input:disabled,.ssl-select:disabled,.ssl-textarea:disabled{opacity:.48;cursor:not-allowed;}
.ssl-select{appearance:none;background-image:linear-gradient(45deg,transparent 50%,#8c8c94 50%),linear-gradient(135deg,#8c8c94 50%,transparent 50%);background-position:calc(100% - 16px) 50%,calc(100% - 11px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat;padding-right:32px;}
.ssl-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px;padding:8px 14px;border-radius:10px;border:1px solid #252529;background:#101012;color:#ececf0;font:inherit;font-size:12.5px;font-weight:500;line-height:1.2;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease,transform .12s ease;white-space:nowrap;}
.ssl-btn:hover:not(:disabled){background:#18181b;border-color:#36363c;color:#ffffff;}
.ssl-btn:active:not(:disabled){transform:scale(.985);}
.ssl-btn:disabled{opacity:.42;cursor:not-allowed;}
.ssl-btn-primary{background:#f5f5f5;border-color:#f5f5f5;color:#050506;font-weight:600;}
.ssl-btn-primary:hover:not(:disabled){background:#ffffff;border-color:#ffffff;color:#000000;}
.ssl-btn-accent{background:#18181b;border-color:#3f3f46;color:#ffffff;}
.ssl-btn-danger{border-color:#4a2329;color:#f5b4bc;background:#10080a;}
.ssl-btn-danger:hover:not(:disabled){background:#1a0c0f;border-color:#6e313b;color:#ffffff;}
.ssl-btn-sm{min-height:30px;padding:6px 10px;font-size:11.5px;border-radius:8px;}
.ssl-tabs{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:16px;padding:3px;background:#080809;border:1px solid #222225;border-radius:11px;width:fit-content;max-width:100%;}
.ssl-tab{appearance:none;border:1px solid transparent;background:transparent;color:#8a8a92;font:inherit;font-size:12.5px;font-weight:500;padding:7px 12px;border-radius:8px;cursor:pointer;white-space:nowrap;transition:background .14s ease,color .14s ease;}
.ssl-tab:hover{color:#f5f5f5;}
.ssl-tab[aria-selected="true"]{background:#18181b;color:#ffffff;border-color:#2e2e33;}
.ssl-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;border:1px solid #242428;background:#080809;color:#b0b0b8;font-size:11.5px;font-weight:500;cursor:pointer;line-height:1.2;transition:border-color .14s ease,color .14s ease,background .14s ease;}
.ssl-chip:hover{border-color:#3a3a40;color:#ffffff;}
.ssl-chip[data-active="true"]{border-color:#f5f5f5;background:#18181b;color:#ffffff;}
.ssl-badge{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;font-size:10.5px;font-weight:600;letter-spacing:.03em;border:1px solid #242428;background:#101012;color:#b0b0b8;line-height:1.3;}
.ssl-badge-good{border-color:#234733;background:#08120c;color:#9de0b8;}
.ssl-badge-warn{border-color:#4b3b1e;background:#110d06;color:#edd08f;}
.ssl-badge-bad{border-color:#52252d;background:#12080a;color:#f5aeb6;}
.ssl-badge-accent{border-color:#34343a;background:#141417;color:#f5f5f5;}
.ssl-mono{font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-variant-ligatures:none;}
.ssl-muted{color:#8a8a92;font-size:12px;line-height:1.5;}
.ssl-error{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #52252d;background:#100709;color:#f5aeb6;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-success{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #234733;background:#07110b;color:#9de0b8;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-warn{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #4b3b1e;background:#110d06;color:#edd08f;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-info{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid #242428;background:#0c0c0e;color:#c8c8d0;font-size:12.5px;line-height:1.45;margin:0;}
.ssl-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;}
.ssl-list-item{padding:11px 12px;border-radius:10px;border:1px solid #1e1e22;background:#050506;min-width:0;transition:border-color .16s ease,background .16s ease;}
.ssl-list-item[data-active="true"]{border-color:#44444c;background:#101013;}
.ssl-click{text-align:left;width:100%;font:inherit;color:inherit;cursor:pointer;appearance:none;}
.ssl-click:hover{border-color:#34343a;background:#0d0d10;}
.ssl-kv{display:grid;grid-template-columns:minmax(0,120px) minmax(0,1fr);gap:6px 12px;font-size:12px;}
.ssl-kv dt{color:#85858c;font-weight:500;}
.ssl-kv dd{margin:0;color:#e8e8ee;min-width:0;overflow-wrap:anywhere;}
.ssl-stat{padding:12px 14px;border-radius:11px;border:1px solid #202024;background:#050506;}
.ssl-stat b{display:block;font-size:21px;font-weight:600;letter-spacing:-0.025em;color:#f5f5f5;line-height:1.1;font-variant-numeric:tabular-nums;}
.ssl-stat span{display:block;margin-top:4px;font-size:11px;color:#85858c;font-weight:500;}
.ssl-pre{margin:0;padding:12px;border-radius:10px;background:#040405;border:1px solid #1f1f23;color:#e4e4e8;font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px;line-height:1.6;overflow:auto;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;}
.ssl-step{padding:10px 12px;border-radius:10px;border:1px solid #1e1e22;background:#050506;}
.ssl-step h4{margin:0 0 4px;font-size:12.5px;font-weight:600;color:#f5f5f5;}
.ssl-step p{margin:0;font-size:12px;color:#a0a0a8;line-height:1.5;}
.ssl-empty{padding:26px 18px;text-align:center;border:1px dashed #242428;border-radius:12px;background:#050506;}
.ssl-empty h3{margin:0 0 6px;font-size:14px;color:#f5f5f5;font-weight:600;}
.ssl-empty p{margin:0 auto;max-width:440px;font-size:12.5px;color:#8a8a92;line-height:1.55;}
.ssl-progress{height:6px;border-radius:999px;background:#18181b;overflow:hidden;border:0;}
.ssl-progress>span{display:block;height:100%;border-radius:999px;background:#f5f5f5;transform-origin:left center;transition:width .35s cubic-bezier(.16,1,.3,1);}
.ssl-divider{height:1px;background:#1e1e22;margin:14px 0;border:0;}
.ssl-modal-backdrop{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.78);backdrop-filter:blur(6px);display:flex;align-items:flex-start;justify-content:center;padding:clamp(14px,4vh,48px) clamp(10px,3vw,24px);overflow:auto;}
.ssl-modal{width:min(100%,760px);background:#080809;border:1px solid #26262a;border-radius:16px;box-shadow:0 30px 80px rgba(0,0,0,.8);padding:20px;color:#f5f5f5;}
.ssl-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px;}
.ssl-modal-head h2{margin:0;font-size:17px;letter-spacing:-0.02em;color:#f5f5f5;font-weight:600;}
.ssl-close{appearance:none;background:#101012;border:1px solid #252529;color:#a4a4ac;border-radius:8px;width:30px;height:30px;cursor:pointer;font-size:14px;line-height:1;}
.ssl-close:hover{color:#ffffff;border-color:#3a3a42;}
.ssl-source-chip{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:9px;border:1px solid #202024;background:#050506;font-size:12px;color:#d0d0d8;}
.ssl-diff-old{color:#f5aeb6;text-decoration:line-through;text-decoration-color:#6f3a42;font-size:12px;line-height:1.5;}
.ssl-diff-new{color:#9de0b8;font-size:12px;line-height:1.5;}
.ssl-svg{width:100%;height:auto;display:block;border-radius:12px;background:#040405;border:1px solid #222225;}
.ssl-scroll-x{overflow-x:auto;max-width:100%;}
.ssl-inline-list{display:flex;flex-wrap:wrap;gap:6px;}
@media(max-width:900px){.ssl-grid-main,.ssl-grid-3{grid-template-columns:minmax(0,1fr);}}
@media(max-width:720px){.ssl-grid-2{grid-template-columns:minmax(0,1fr);}.ssl-head{gap:12px;}}
@media(max-width:520px){.ssl-inner{padding:16px 12px 84px;}.ssl-card{padding:14px;border-radius:12px;}.ssl-title{font-size:24px;}.ssl-btn{padding:8px 11px;}}
@media(prefers-reduced-motion:reduce){.ssl-btn,.ssl-list-item,.ssl-progress>span{transition:none;}}
`;

export type AccentName = 'blue' | 'violet' | 'emerald' | 'amber' | 'cyan' | 'rose';

export const ACCENTS: Record<AccentName, string> = {
  blue: '#f5f5f5',
  violet: '#f5f5f5',
  emerald: '#f5f5f5',
  amber: '#f5f5f5',
  cyan: '#f5f5f5',
  rose: '#f5f5f5',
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
  void kicker;
  const style = { '--ssl-accent': ACCENTS[accent] ?? '#f5f5f5', '--ssl-accent-soft': 'rgba(255,255,255,0.08)' } as CSSProperties;
  return (
    <section className="ssl-page" style={style}>
      <StudioStyles />
      <div className="ssl-inner">
        <header className="ssl-head">
          <div>
            <h1 className="ssl-title">{title}</h1>
            {subtitle && <p className="ssl-sub">{subtitle}</p>}
          </div>
          {actions && <div className="ssl-head-actions">{actions}</div>}
        </header>
        {children}
      </div>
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
