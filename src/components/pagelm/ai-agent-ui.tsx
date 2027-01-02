'use client';

import { useEffect, useId, useState } from 'react';
import { ChevronDown, Globe, Search, Sparkles, Terminal } from 'lucide-react';

export type AgentTraceStepKind = 'reasoning' | 'search' | 'source' | 'tool' | 'status';

export type AgentTraceSource = {
  id: string;
  title: string;
  subtitle?: string;
  href?: string;
};

export type AgentTraceStep = {
  id: string;
  kind: AgentTraceStepKind;
  label: string;
  detail?: string;
  status?: 'running' | 'done' | 'error';
  durationMs?: number;
  sources?: AgentTraceSource[];
};

export type AiAgentTraceProps = {
  steps: AgentTraceStep[];
  /** True while the turn is actively streaming/working. */
  live?: boolean;
  /** Live phase label when active, e.g. "Thinking", "Searching", "Writing". */
  liveLabel?: string;
  /** Elapsed duration in seconds (measured, never fabricated). */
  durationSec?: number;
  /** Defaults to false (collapsed by default once complete). */
  defaultOpen?: boolean;
  className?: string;
};

function ConstellationIcon({ live }: { live: boolean }) {
  return (
    <svg
      width={15}
      height={15}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={live ? 'pg-agent__constellation is-live' : 'pg-agent__constellation'}
      aria-hidden="true"
    >
      <circle cx="12" cy="5.5" r="1.9" className="pg-agent__star pg-agent__star--1" />
      <circle cx="6.2" cy="16.5" r="1.9" className="pg-agent__star pg-agent__star--2" />
      <circle cx="17.8" cy="16.5" r="1.9" className="pg-agent__star pg-agent__star--3" />
    </svg>
  );
}

/**
 * Collapsible AI Agent / Research Step trace recreated independently for PageLM.
 * Collapsed by default when a turn completes ("Worked for Xs"), expandable on click
 * or keyboard Enter/Space to inspect real reasoning, search, tool and source steps.
 */
export default function AiAgentTrace({
  steps,
  live = false,
  liveLabel,
  durationSec,
  defaultOpen = false,
  className,
}: AiAgentTraceProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();

  useEffect(() => {
    if (!live && !defaultOpen) setOpen(false);
  }, [live, defaultOpen]);

  if (!steps.length && !live) return null;

  const formattedDuration =
    durationSec !== undefined && durationSec > 0
      ? durationSec < 1
        ? `${Math.max(100, Math.round(durationSec * 1000))}ms`
        : `${Math.round(durationSec)}s`
      : null;

  const summaryText = live
    ? `${(liveLabel || 'Working').replace(/…$/, '')}${formattedDuration ? ` ${formattedDuration}` : ''}`
    : formattedDuration
      ? `Worked for ${formattedDuration}`
      : `${steps.length} step${steps.length === 1 ? '' : 's'}`;

  return (
    <div className={`pg-agent${live ? ' is-live' : ''}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}>
      <button
        type="button"
        className="pg-agent__trigger"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(v => !v)}
      >
        {live ? (
          <span className="pg-agent__dots" aria-hidden="true"><i /><i /><i /></span>
        ) : (
          <ConstellationIcon live={false} />
        )}
        <span className={live ? 'pg-agent__label pg-shimmer' : 'pg-agent__label'}>{summaryText}</span>
        <ChevronDown size={13} strokeWidth={1.7} className="pg-agent__chev" aria-hidden="true" />
      </button>

      {open && steps.length > 0 && (
        <div id={bodyId} className="pg-agent__body">
          <ol className="pg-agent__list">
            {steps.map(step => (
              <li key={step.id} className={`pg-agent__step is-${step.kind}`}>
                <div className="pg-agent__step-head">
                  <span className="pg-agent__step-icon" aria-hidden="true">
                    {step.kind === 'search' ? (
                      <Search size={12} strokeWidth={1.7} />
                    ) : step.kind === 'tool' ? (
                      <Terminal size={12} strokeWidth={1.7} />
                    ) : step.kind === 'source' ? (
                      <Globe size={12} strokeWidth={1.7} />
                    ) : (
                      <Sparkles size={12} strokeWidth={1.7} />
                    )}
                  </span>
                  <span className="pg-agent__step-label">{step.label}</span>
                  {step.durationMs !== undefined && step.durationMs > 0 && (
                    <span className="pg-agent__step-time">
                      {step.durationMs >= 1000 ? `${(step.durationMs / 1000).toFixed(1)}s` : `${Math.round(step.durationMs)}ms`}
                    </span>
                  )}
                </div>
                {step.detail && <p className="pg-agent__step-detail">{step.detail}</p>}
                {step.sources && step.sources.length > 0 && (
                  <ul className="pg-agent__sources">
                    {step.sources.map(src => (
                      <li key={src.id}>
                        {src.href ? (
                          <a href={src.href} target="_blank" rel="noopener noreferrer" className="pg-agent__source-row">
                            <span className="pg-agent__source-dot" aria-hidden="true" />
                            <span className="pg-agent__source-title">{src.title}</span>
                            {src.subtitle && <span className="pg-agent__source-host">{src.subtitle}</span>}
                          </a>
                        ) : (
                          <span className="pg-agent__source-row">
                            <span className="pg-agent__source-dot" aria-hidden="true" />
                            <span className="pg-agent__source-title">{src.title}</span>
                            {src.subtitle && <span className="pg-agent__source-host">{src.subtitle}</span>}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
