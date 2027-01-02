'use client';

import { useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';

const CSS = `
.clb-page{min-height:100%;width:100%;background:#000000;color:#f5f5f5;font-family:var(--lm-font,'PageLM OPSans',OPSans,Inter,-apple-system,sans-serif);box-sizing:border-box;--clb-accent:#f5f5f5;--clb-accent-soft:rgba(255,255,255,.08);--clb-cyan:#d4d4d8;--clb-green:#9de0b8;--clb-amber:#edd08f;--clb-red:#f5aeb6;}
.clb-inner{width:100%;max-width:1200px;margin:0 auto;padding:clamp(16px,2.8vw,30px) clamp(12px,2.6vw,28px) 96px;}
.clb-page *,.clb-page *::before,.clb-page *::after{box-sizing:border-box;}
.clb-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid #1e1e22;}
.clb-kicker{display:none;}
.clb-title{margin:0;font-size:clamp(22px,2.8vw,28px);line-height:1.15;letter-spacing:-0.025em;font-weight:500;color:#f5f5f5;}
.clb-sub{margin:5px 0 0;max-width:680px;font-size:13px;line-height:1.5;color:#92929a;}
.clb-head-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.clb-userpill{display:inline-flex;align-items:center;gap:8px;padding:5px 10px;border-radius:999px;border:1px solid #242428;background:#080809;font-size:12px;color:#d0d0d6;}
.clb-userpill b{color:#ffffff;font-weight:600;}
.clb-dot{width:7px;height:7px;border-radius:50%;background:#9de0b8;}
.clb-tabs{display:flex;gap:4px;overflow-x:auto;margin-bottom:16px;padding:3px;background:#080809;border:1px solid #222225;border-radius:11px;scrollbar-width:thin;}
.clb-tab{appearance:none;border:1px solid transparent;background:transparent;color:#8a8a92;font:inherit;font-size:12.5px;font-weight:500;padding:7px 12px;border-radius:8px;cursor:pointer;white-space:nowrap;flex:0 0 auto;transition:background .14s ease,color .14s ease,border-color .14s ease;}
.clb-tab:hover{color:#f5f5f5;background:#121215;}
.clb-tab[aria-selected="true"]{background:#1a1a1e;color:#ffffff;border-color:#2e2e34;}
.clb-card{background:#080809;border:1px solid #222225;border-radius:14px;padding:16px;min-width:0;}
.clb-card .clb-card{background:transparent;border:0;border-top:1px solid #1e1e22;border-radius:0;padding:14px 0 0;margin-top:12px;}
.clb-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px;}
.clb-card-title{margin:0;font-size:14px;font-weight:600;letter-spacing:-0.01em;color:#f5f5f5;}
.clb-card-sub{margin:3px 0 0;font-size:12px;color:#8a8a92;line-height:1.5;}
.clb-grid{display:grid;gap:13px;}
.clb-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));}
.clb-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));}
.clb-grid-main{grid-template-columns:minmax(0,.95fr) minmax(0,1.05fr);align-items:start;}
.clb-row{display:flex;gap:9px;align-items:center;flex-wrap:wrap;}
.clb-row-end{justify-content:flex-end;}
.clb-col{display:flex;flex-direction:column;gap:10px;min-width:0;}
.clb-field{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1;}
.clb-label{font-size:11.5px;font-weight:500;color:#b0b0b8;}
.clb-hint,.clb-muted{color:#85858c;font-size:11.5px;line-height:1.5;margin:0;}
.clb-input,.clb-select,.clb-textarea{width:100%;min-width:0;background:#050506;border:1px solid #242428;border-radius:9px;color:#f5f5f5;font:inherit;font-size:12.5px;line-height:1.5;padding:9px 11px;outline:none;transition:border-color .15s ease,background .15s ease;}
.clb-textarea{min-height:88px;resize:vertical;line-height:1.6;}
.clb-input:focus,.clb-select:focus,.clb-textarea:focus{border-color:#52525b;background:#0a0a0c;}
.clb-input:disabled,.clb-select:disabled,.clb-textarea:disabled{opacity:.48;cursor:not-allowed;}
.clb-input::placeholder,.clb-textarea::placeholder{color:#64646c;}
.clb-select{appearance:none;background-image:linear-gradient(45deg,transparent 50%,#8c8c94 50%),linear-gradient(135deg,#8c8c94 50%,transparent 50%);background-position:calc(100% - 15px) 50%,calc(100% - 10px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat;padding-right:30px;}
.clb-check{display:flex;align-items:center;gap:7px;font-size:12px;color:#d0d0d8;cursor:pointer;}
.clb-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:7px 12px;border-radius:9px;border:1px solid #252529;background:#101012;color:#ececf0;font:inherit;font-size:12px;font-weight:500;line-height:1.2;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease,transform .1s ease;white-space:nowrap;}
.clb-btn:hover:not(:disabled){background:#18181c;border-color:#383840;color:#ffffff;}
.clb-btn:active:not(:disabled){transform:scale(.985);}
.clb-btn:disabled{opacity:.42;cursor:not-allowed;}
.clb-btn-primary{background:#f5f5f5;border-color:#f5f5f5;color:#050506;font-weight:600;}
.clb-btn-primary:hover:not(:disabled){background:#ffffff;border-color:#ffffff;color:#000000;}
.clb-btn-accent{background:#18181b;border-color:#3f3f46;color:#ffffff;}
.clb-btn-danger{border-color:#4b232a;color:#f5aeb6;background:#11080a;}
.clb-btn-danger:hover:not(:disabled){background:#1a0c0f;border-color:#6e313b;color:#ffffff;}
.clb-btn-good{border-color:#234733;color:#9de0b8;background:#08120c;}
.clb-btn-sm{min-height:28px;padding:5px 9px;font-size:11px;border-radius:7px;}
.clb-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:600;letter-spacing:.03em;border:1px solid #252529;background:#101012;color:#b4b4bc;line-height:1.35;white-space:nowrap;}
.clb-badge-good{border-color:#234733;background:#08120c;color:#9de0b8;}
.clb-badge-warn{border-color:#4b3b1e;background:#110d06;color:#edd08f;}
.clb-badge-bad{border-color:#52252d;background:#12080a;color:#f5aeb6;}
.clb-badge-accent{border-color:#35353c;background:#16161a;color:#f5f5f5;}
.clb-badge-cyan{border-color:#35353c;background:#141418;color:#e0e0e6;}
.clb-mono{font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-variant-ligatures:none;}
.clb-id{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:2px 6px;border-radius:6px;background:#0c0c0f;border:1px solid #202024;font-size:10.5px;color:#a4a4ac;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle;}
.clb-id button{appearance:none;border:0;background:transparent;color:#8a8a92;font:inherit;font-size:10px;cursor:pointer;padding:0 1px;}
.clb-id button:hover{color:#ffffff;}
.clb-note{display:flex;gap:8px;align-items:flex-start;padding:9px 11px;border-radius:9px;font-size:12px;line-height:1.5;margin:0;border:1px solid #242428;background:#0c0c0e;color:#d0d0d8;}
.clb-note-bad{border-color:#52252d;background:#100709;color:#f5aeb6;}
.clb-note-good{border-color:#234733;background:#07110b;color:#9de0b8;}
.clb-note-warn{border-color:#4b3b1e;background:#110d06;color:#edd08f;}
.clb-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px;max-height:420px;overflow:auto;}
.clb-item{padding:10px 11px;border-radius:10px;border:1px solid #1e1e22;background:#050506;min-width:0;}
.clb-item[data-active="true"]{border-color:#42424a;background:#101013;}
.clb-click{text-align:left;width:100%;font:inherit;color:inherit;cursor:pointer;appearance:none;transition:border-color .14s ease,background .14s ease;}
.clb-click:hover{border-color:#34343a;background:#0e0e11;}
.clb-item-title{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;font-weight:600;color:#f5f5f5;}
.clb-item-meta{margin-top:4px;font-size:11px;color:#8a8a92;line-height:1.45;}
.clb-stat{padding:11px 12px;border-radius:10px;border:1px solid #202024;background:#050506;}
.clb-stat b{display:block;font-size:20px;font-weight:600;color:#f5f5f5;line-height:1.1;font-variant-numeric:tabular-nums;}
.clb-stat span{display:block;margin-top:4px;font-size:11px;color:#85858c;}
.clb-progress{height:6px;border-radius:999px;background:#18181b;overflow:hidden;}
.clb-progress>span{display:block;height:100%;border-radius:999px;background:#f5f5f5;}
.clb-divider{height:1px;background:#1e1e22;margin:12px 0;border:0;}
.clb-empty{padding:24px 16px;text-align:center;border:1px dashed #242428;border-radius:12px;background:#050506;}
.clb-empty h3{margin:0 0 5px;font-size:13.5px;color:#f5f5f5;font-weight:600;}
.clb-empty p{margin:0 auto;max-width:460px;font-size:12px;color:#8a8a92;line-height:1.55;}
.clb-pre{margin:0;padding:10px;border-radius:9px;background:#040405;border:1px solid #202024;color:#e4e4e8;font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:11.5px;line-height:1.55;overflow:auto;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;}
.clb-editor{min-height:330px;font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12.8px;line-height:1.65;}
.clb-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;border:1px solid #242428;background:#080809;color:#b4b4bc;font-size:10.5px;line-height:1.35;}
.clb-avatar{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;font-size:10px;font-weight:700;color:#050506;background:#f5f5f5;flex:0 0 auto;}
.clb-option{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:12px 13px;border-radius:10px;border:1px solid #242428;background:#050506;color:#f5f5f5;font:inherit;font-size:13px;cursor:pointer;transition:border-color .14s ease,background .14s ease;}
.clb-option:hover:not(:disabled){border-color:#44444c;background:#101013;}
.clb-option:disabled{opacity:.55;cursor:not-allowed;}
.clb-option[data-picked="true"]{border-color:#f5f5f5;background:#18181c;}
.clb-option-key{display:inline-grid;place-items:center;width:21px;height:21px;border-radius:6px;background:#18181c;color:#f5f5f5;font-size:10.5px;font-weight:600;flex:0 0 auto;}
.clb-quiz-code{font-size:clamp(30px,6vw,48px);letter-spacing:.18em;font-weight:600;color:#f5f5f5;margin:0;font-variant-numeric:tabular-nums;}
.clb-bars{display:flex;flex-direction:column;gap:8px;}
.clb-bar-row{display:grid;grid-template-columns:minmax(0,150px) minmax(0,1fr) auto;gap:10px;align-items:center;font-size:11.8px;}
.clb-bar-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#d8d8e0;}
.clb-bar-value{font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:11px;color:#9e9ea6;min-width:44px;text-align:right;font-variant-numeric:tabular-nums;}
.clb-timer{font-family:var(--lm-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:clamp(34px,7vw,58px);font-weight:600;letter-spacing:.02em;color:#f5f5f5;line-height:1;font-variant-numeric:tabular-nums;}
.clb-rubric-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1.6fr) 92px auto;gap:8px;align-items:center;}
.clb-panel-subtabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;}
.clb-pill{appearance:none;border:1px solid #222226;background:#080809;color:#9a9aa2;font:inherit;font-size:11.5px;font-weight:500;padding:6px 10px;border-radius:999px;cursor:pointer;}
.clb-pill:hover{color:#f5f5f5;}
.clb-pill[aria-selected="true"]{border-color:#44444c;background:#18181c;color:#ffffff;}
.clb-auth-shell{max-width:520px;margin:18px auto 0;display:flex;flex-direction:column;gap:14px;}
.clb-auth-tabs{display:flex;gap:4px;margin-bottom:14px;padding:3px;background:#050506;border:1px solid #222225;border-radius:10px;width:fit-content;}
.clb-auth-tab{appearance:none;border:0;background:transparent;color:#8a8a92;font:inherit;font-size:12px;font-weight:500;padding:7px 13px;border-radius:8px;cursor:pointer;}
.clb-auth-tab[aria-selected="true"]{background:#1a1a1e;color:#ffffff;}
.clb-scope-strip{display:flex;flex-wrap:wrap;gap:6px 14px;padding-top:12px;border-top:1px solid #1e1e22;font-size:11.5px;color:#8a8a92;line-height:1.5;}
.clb-svg{width:100%;height:auto;display:block;border-radius:12px;background:#040405;border:1px solid #222225;}
.clb-scroll-x{overflow-x:auto;max-width:100%;}
.clb-inline{display:flex;gap:6px;flex-wrap:wrap;align-items:center;}
@media(max-width:900px){.clb-grid-main,.clb-grid-3{grid-template-columns:minmax(0,1fr);}}
@media(max-width:680px){.clb-grid-2{grid-template-columns:minmax(0,1fr);}.clb-rubric-row{grid-template-columns:minmax(0,1fr);}.clb-bar-row{grid-template-columns:minmax(0,110px) minmax(0,1fr) auto;}}
@media(max-width:520px){.clb-inner{padding:14px 10px 84px;}.clb-card{padding:13px;border-radius:12px;}.clb-title{font-size:22px;}.clb-btn{padding:7px 10px;}}
`;

export function CollabStyles() {
  return <style>{CSS}</style>;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;
  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export type ApiOptions = { method?: string; body?: unknown; signal?: AbortSignal };

export const api = async <T,>(path: string, options: ApiOptions = {}): Promise<T> => {
  const headers: Record<string, string> = {};
  const init: RequestInit = {
    method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    signal: options.signal,
  };
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(`/api/v1/collab/${path}`, init);
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const data = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    const message = typeof data.error === 'string' ? data.error : `Request failed (${response.status})`;
    const code = typeof data.code === 'string' ? data.code : 'error';
    throw new ApiError(message, response.status, code, data.details);
  }
  return payload as T;
};

export const error_message = (err: unknown): string => {
  if (err instanceof ApiError) {
    const details = err.details as { flags?: { label?: string }[] } | undefined;
    if (err.code === 'content_rejected' && Array.isArray(details?.flags) && details.flags.length) {
      return `${err.message} (${details.flags.map(flag => flag.label || 'policy').join(', ')})`;
    }
    return err.message;
  }
  return err instanceof Error ? err.message : 'Something went wrong.';
};

export type CollabUser = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  role: 'user' | 'moderator' | 'admin';
  createdAt: number;
  suspendedAt: number | null;
  suspendedUntil: number | null;
  suspendedReason: string | null;
};

export const usePoll = (callback: () => void | Promise<void>, delayMs: number, enabled = true) => {
  const ref = useRef(callback);
  ref.current = callback;
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      void ref.current();
    }, delayMs);
    return () => clearInterval(timer);
  }, [delayMs, enabled]);
};

export const fmt_date = (ms: number | null | undefined): string => {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

export const fmt_datetime = (ms: number | null | undefined): string => {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const fmt_duration = (ms: number): string => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
};

export const short_id = (value: string): string => (value.length > 12 ? `${value.slice(0, 8)}…` : value);

export const initials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
};

export const clone_json_example = (kind: string): string => {
  if (kind === 'deck') {
    return JSON.stringify({
      cards: [
        { question: 'What is the derivative of x^2?', answer: '2x', tag: 'Derivatives' },
        { question: 'What is the limit of 1/x as x approaches infinity?', answer: '0', tag: 'Limits' },
      ],
    }, null, 2);
  }
  if (kind === 'template') {
    return JSON.stringify({ content: '# Weekly Study Plan\n\n- Review notes\n- Practice problems\n- Reflect on mistakes' }, null, 2);
  }
  if (kind === 'course') {
    return JSON.stringify({ modules: [{ title: 'Foundations', minutes: 30 }, { title: 'Applied practice', minutes: 45 }] }, null, 2);
  }
  return JSON.stringify({ outline: ['Overview', 'Key concepts', 'Practice'] }, null, 2);
};

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent' | 'cyan' }) {
  return <span className={`clb-badge ${tone === 'neutral' ? '' : `clb-badge-${tone}`}`}>{children}</span>;
}

export function Btn({
  children,
  variant = 'default',
  size,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'accent' | 'danger' | 'good'; size?: 'sm' }) {
  const classes = ['clb-btn', variant !== 'default' ? `clb-btn-${variant}` : '', size === 'sm' ? 'clb-btn-sm' : '', className].filter(Boolean).join(' ');
  return <button type="button" className={classes} {...rest}>{children}</button>;
}

export function Card({ title, subtitle, actions, children, style }: { title?: string; subtitle?: string; actions?: ReactNode; children: ReactNode; style?: CSSProperties }) {
  return (
    <section className="clb-card" style={style}>
      {(title || actions) && (
        <div className="clb-card-head">
          <div>
            {title && <h2 className="clb-card-title">{title}</h2>}
            {subtitle && <p className="clb-card-sub">{subtitle}</p>}
          </div>
          {actions && <div className="clb-row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="clb-field">
      <span className="clb-label">{label}</span>
      {children}
      {hint && <span className="clb-hint">{hint}</span>}
    </label>
  );
}

export function Note({ tone = 'info', children }: { tone?: 'info' | 'bad' | 'good' | 'warn'; children: ReactNode }) {
  return <p className={`clb-note ${tone !== 'info' ? `clb-note-${tone}` : ''}`}>{children}</p>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="clb-empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Progress({ value, tone = 'info' }: { value: number; tone?: 'info' | 'good' | 'warn' }) {
  const width = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div className={`clb-progress ${tone === 'good' ? 'clb-progress-good' : tone === 'warn' ? 'clb-progress-warn' : ''}`}>
      <span style={{ width: `${width}%` }} />
    </div>
  );
}

export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="clb-stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  return <span className="clb-avatar" aria-hidden="true">{initials(name)}</span>;
}

export function CopyId({ value }: { value: string }) {
  return (
    <span className="clb-id clb-mono" title={value}>
      {short_id(value)}
      <button
        type="button"
        onClick={() => {
          if (typeof navigator !== 'undefined' && navigator.clipboard) void navigator.clipboard.writeText(value);
        }}
      >
        copy
      </button>
    </span>
  );
}

export function SubTabs<T extends string>({ tabs, active, onChange }: { tabs: readonly { id: T; label: string }[]; active: T; onChange: (id: T) => void }) {
  return (
    <div className="clb-panel-subtabs">
      {tabs.map(tab => (
        <button key={tab.id} type="button" className="clb-pill" aria-selected={active === tab.id} onClick={() => onChange(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export type GroupOption = { id: string; name: string; role: string };
