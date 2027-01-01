'use client';

import { useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';

const CSS = `
.clb-page{min-height:100%;width:100%;max-width:1240px;margin:0 auto;padding:clamp(16px,3vw,32px) clamp(12px,2.6vw,28px) 96px;color:#ececf2;font-family:var(--font,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif);box-sizing:border-box;--clb-accent:#9db4ff;--clb-accent-soft:rgba(157,180,255,.12);--clb-cyan:#86dcf0;--clb-green:#7fe0b0;--clb-amber:#f0c77a;--clb-red:#ff9aa5;}
.clb-page *,.clb-page *::before,.clb-page *::after{box-sizing:border-box;}
.clb-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px;padding-bottom:16px;border-bottom:1px solid #17171f;}
.clb-kicker{display:inline-flex;align-items:center;gap:7px;font-size:10.5px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--clb-cyan);margin-bottom:8px;}
.clb-kicker::before{content:"";width:16px;height:1px;background:var(--clb-cyan);opacity:.85;}
.clb-title{margin:0;font-size:clamp(26px,3.6vw,40px);line-height:1.04;letter-spacing:-.045em;font-weight:750;color:#fbfbfd;}
.clb-sub{margin:9px 0 0;max-width:800px;font-size:13px;line-height:1.55;color:#8e8e9a;}
.clb-head-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.clb-userpill{display:inline-flex;align-items:center;gap:8px;padding:6px 10px;border-radius:999px;border:1px solid #23232e;background:#09090d;font-size:12px;color:#c9c9d5;}
.clb-userpill b{color:#fff;font-weight:600;}
.clb-dot{width:7px;height:7px;border-radius:50%;background:#3de08a;box-shadow:0 0 0 3px rgba(61,224,138,.14);}
.clb-tabs{display:flex;gap:4px;overflow-x:auto;margin-bottom:16px;padding:4px;background:#060609;border:1px solid #17171f;border-radius:13px;scrollbar-width:thin;}
.clb-tab{appearance:none;border:1px solid transparent;background:transparent;color:#898996;font:inherit;font-size:12.5px;font-weight:600;padding:8px 12px;border-radius:9px;cursor:pointer;white-space:nowrap;flex:0 0 auto;transition:background .14s ease,color .14s ease,border-color .14s ease;}
.clb-tab:hover{color:#e6e6ee;background:#0c0c12;}
.clb-tab[aria-selected="true"]{background:#121624;color:#f6f8ff;border-color:#2e3b58;}
.clb-card{background:#07070a;border:1px solid #191922;border-radius:15px;padding:16px;box-shadow:inset 0 1px 0 rgba(255,255,255,.03);min-width:0;}
.clb-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px;}
.clb-card-title{margin:0;font-size:14px;font-weight:650;letter-spacing:-.01em;color:#f3f3f8;}
.clb-card-sub{margin:4px 0 0;font-size:11.8px;color:#838390;line-height:1.5;}
.clb-grid{display:grid;gap:13px;}
.clb-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));}
.clb-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));}
.clb-grid-main{grid-template-columns:minmax(0,.95fr) minmax(0,1.05fr);align-items:start;}
.clb-row{display:flex;gap:9px;align-items:center;flex-wrap:wrap;}
.clb-row-end{justify-content:flex-end;}
.clb-col{display:flex;flex-direction:column;gap:10px;min-width:0;}
.clb-field{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1;}
.clb-label{font-size:10.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#9a9aa7;}
.clb-hint,.clb-muted{color:#7f7f8c;font-size:11.5px;line-height:1.5;margin:0;}
.clb-input,.clb-select,.clb-textarea{width:100%;min-width:0;background:#030305;border:1px solid #20202a;border-radius:9px;color:#f2f2f6;font:inherit;font-size:12.5px;line-height:1.5;padding:9px 11px;outline:none;transition:border-color .15s ease,box-shadow .15s ease;}
.clb-textarea{min-height:88px;resize:vertical;line-height:1.6;}
.clb-input:focus,.clb-select:focus,.clb-textarea:focus{border-color:var(--clb-accent);box-shadow:0 0 0 3px var(--clb-accent-soft);}
.clb-input:disabled,.clb-select:disabled,.clb-textarea:disabled{opacity:.48;cursor:not-allowed;}
.clb-input::placeholder,.clb-textarea::placeholder{color:#5c5c68;}
.clb-select{appearance:none;background-image:linear-gradient(45deg,transparent 50%,#878795 50%),linear-gradient(135deg,#878795 50%,transparent 50%);background-position:calc(100% - 15px) 50%,calc(100% - 10px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat;padding-right:30px;}
.clb-check{display:flex;align-items:center;gap:7px;font-size:12px;color:#c3c3cf;cursor:pointer;}
.clb-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:7px 12px;border-radius:9px;border:1px solid #262632;background:#101017;color:#e9e9f1;font:inherit;font-size:12px;font-weight:600;line-height:1.2;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease,transform .1s ease;white-space:nowrap;}
.clb-btn:hover:not(:disabled){background:#171720;border-color:#383845;color:#fff;}
.clb-btn:active:not(:disabled){transform:scale(.985);}
.clb-btn:disabled{opacity:.42;cursor:not-allowed;}
.clb-btn-primary{background:linear-gradient(180deg,#1f2639,#141824);border-color:#364364;color:#f4f7ff;}
.clb-btn-primary:hover:not(:disabled){background:linear-gradient(180deg,#28324b,#1a2030);border-color:#526799;}
.clb-btn-accent{background:rgba(134,220,240,.12);border-color:rgba(134,220,240,.55);color:#dff8ff;}
.clb-btn-danger{border-color:#452028;color:#ffacb5;background:#160a0c;}
.clb-btn-danger:hover:not(:disabled){background:#201014;border-color:#70313b;color:#fff;}
.clb-btn-good{border-color:#214c37;color:#a0e9bf;background:#09170f;}
.clb-btn-sm{min-height:28px;padding:5px 9px;font-size:11px;border-radius:7px;}
.clb-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;font-size:9.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;border:1px solid #252531;background:#0d0d13;color:#b0b0bd;line-height:1.35;white-space:nowrap;}
.clb-badge-good{border-color:#214c37;background:#08150e;color:#8ce6b5;}
.clb-badge-warn{border-color:#524121;background:#171207;color:#f2cf88;}
.clb-badge-bad{border-color:#572832;background:#190b0e;color:#ffa8b1;}
.clb-badge-accent{border-color:#2f426d;background:#0e1524;color:#b9ccff;}
.clb-badge-cyan{border-color:#234f5e;background:#07161c;color:#9be5f6;}
.clb-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-ligatures:none;}
.clb-id{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:2px 6px;border-radius:6px;background:#0b0b11;border:1px solid #1c1c25;font-size:10.5px;color:#9ea1b5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle;}
.clb-id button{appearance:none;border:0;background:transparent;color:#7983a3;font:inherit;font-size:10px;cursor:pointer;padding:0 1px;}
.clb-id button:hover{color:#fff;}
.clb-note{display:flex;gap:8px;align-items:flex-start;padding:9px 11px;border-radius:9px;font-size:11.8px;line-height:1.5;margin:0;border:1px solid #222b42;background:#080c15;color:#a9b8e6;}
.clb-note-bad{border-color:#53232c;background:#170a0c;color:#ffb0b8;}
.clb-note-good{border-color:#214c37;background:#08150e;color:#98e8bc;}
.clb-note-warn{border-color:#524121;background:#171207;color:#f0cf8b;}
.clb-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px;max-height:420px;overflow:auto;}
.clb-item{padding:10px 11px;border-radius:11px;border:1px solid #191922;background:#050508;min-width:0;}
.clb-item[data-active="true"]{border-color:#3a4a6d;background:#0a0e18;}
.clb-click{text-align:left;width:100%;font:inherit;color:inherit;cursor:pointer;appearance:none;transition:border-color .14s ease,background .14s ease;}
.clb-click:hover{border-color:#30303e;background:#0b0b11;}
.clb-item-title{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;font-weight:600;color:#f1f1f6;}
.clb-item-meta{margin-top:4px;font-size:11px;color:#858592;line-height:1.45;}
.clb-stat{padding:11px 12px;border-radius:11px;border:1px solid #191922;background:#050508;}
.clb-stat b{display:block;font-size:21px;font-weight:700;letter-spacing:-.03em;color:#f8f8fc;line-height:1.1;}
.clb-stat span{display:block;margin-top:4px;font-size:10px;color:#81818e;text-transform:uppercase;letter-spacing:.08em;font-weight:700;}
.clb-progress{height:6px;border-radius:999px;background:#12121a;overflow:hidden;border:1px solid #1c1c25;}
.clb-progress>span{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,var(--clb-accent),var(--clb-cyan));transition:width .25s ease;}
.clb-progress-warn>span{background:linear-gradient(90deg,#f0c77a,#ff9aa5);}
.clb-progress-good>span{background:linear-gradient(90deg,#7fe0b0,#86dcf0);}
.clb-divider{height:1px;background:#17171f;margin:12px 0;border:0;}
.clb-empty{padding:24px 16px;text-align:center;border:1px dashed #23232e;border-radius:13px;background:#050508;}
.clb-empty h3{margin:0 0 5px;font-size:13.5px;color:#e9e9f1;}
.clb-empty p{margin:0 auto;max-width:460px;font-size:12px;color:#878794;line-height:1.55;}
.clb-pre{margin:0;padding:10px;border-radius:9px;background:#030305;border:1px solid #191922;color:#dce0f0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.55;overflow:auto;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;}
.clb-editor{min-height:330px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.8px;line-height:1.65;}
.clb-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;border:1px solid #20202a;background:#08080d;color:#a4a4b2;font-size:10.5px;line-height:1.35;}
.clb-avatar{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;font-size:10px;font-weight:700;color:#0a0b10;background:linear-gradient(135deg,#9db4ff,#86dcf0);flex:0 0 auto;}
.clb-option{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:12px 13px;border-radius:11px;border:1px solid #20202b;background:#07070b;color:#eaeaef;font:inherit;font-size:13px;cursor:pointer;transition:border-color .14s ease,background .14s ease;}
.clb-option:hover:not(:disabled){border-color:#4b5e8e;background:#0d1220;}
.clb-option:disabled{opacity:.55;cursor:not-allowed;}
.clb-option[data-picked="true"]{border-color:var(--clb-accent);background:#10182a;}
.clb-option-key{display:inline-grid;place-items:center;width:21px;height:21px;border-radius:6px;background:#12121b;color:#9db4ff;font-size:10.5px;font-weight:700;flex:0 0 auto;}
.clb-quiz-code{font-size:clamp(30px,6vw,48px);letter-spacing:.18em;font-weight:750;color:#f6f8ff;margin:0;}
.clb-bars{display:flex;flex-direction:column;gap:8px;}
.clb-bar-row{display:grid;grid-template-columns:minmax(0,150px) minmax(0,1fr) auto;gap:10px;align-items:center;font-size:11.8px;}
.clb-bar-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#d8d8e2;}
.clb-bar-value{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;color:#9ea0b2;min-width:44px;text-align:right;}
.clb-timer{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:clamp(34px,7vw,58px);font-weight:700;letter-spacing:.02em;color:#f8f9ff;line-height:1;}
.clb-rubric-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1.6fr) 92px auto;gap:8px;align-items:center;}
.clb-panel-subtabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;}
.clb-pill{appearance:none;border:1px solid #1e1e28;background:#08080c;color:#9a9aa6;font:inherit;font-size:11.5px;font-weight:600;padding:6px 10px;border-radius:999px;cursor:pointer;}
.clb-pill:hover{color:#eeeef4;}
.clb-pill[aria-selected="true"]{border-color:#35456a;background:#101726;color:#f5f8ff;}
.clb-auth-wrap{display:grid;gap:14px;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);align-items:start;}
.clb-auth-card{padding:20px;}
.clb-auth-tabs{display:flex;gap:4px;margin-bottom:14px;padding:3px;background:#050508;border:1px solid #191922;border-radius:10px;width:fit-content;}
.clb-auth-tab{appearance:none;border:0;background:transparent;color:#8f8f9c;font:inherit;font-size:12px;font-weight:600;padding:7px 13px;border-radius:8px;cursor:pointer;}
.clb-auth-tab[aria-selected="true"]{background:#121624;color:#f4f7ff;}
.clb-feature-list{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr));margin:0;padding:0;list-style:none;}
.clb-feature{padding:10px 11px;border-radius:10px;border:1px solid #191922;background:#050508;font-size:11.5px;color:#a7a7b5;line-height:1.45;}
.clb-feature b{display:block;color:#f0f0f6;font-size:12px;margin-bottom:2px;font-weight:600;}
.clb-svg{width:100%;height:auto;display:block;border-radius:12px;background:radial-gradient(circle at 28% 18%,#0b111d,#030305 68%);border:1px solid #191922;}
.clb-scroll-x{overflow-x:auto;max-width:100%;}
.clb-inline{display:flex;gap:6px;flex-wrap:wrap;align-items:center;}
@media(max-width:900px){.clb-grid-main,.clb-grid-3{grid-template-columns:minmax(0,1fr);}.clb-auth-wrap{grid-template-columns:minmax(0,1fr);}}
@media(max-width:680px){.clb-grid-2{grid-template-columns:minmax(0,1fr);}.clb-rubric-row{grid-template-columns:minmax(0,1fr);}.clb-bar-row{grid-template-columns:minmax(0,110px) minmax(0,1fr) auto;}}
@media(max-width:520px){.clb-page{padding:14px 10px 84px;}.clb-card{padding:13px;border-radius:13px;}.clb-title{font-size:28px;}.clb-feature-list{grid-template-columns:minmax(0,1fr);}.clb-btn{padding:7px 10px;}}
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
