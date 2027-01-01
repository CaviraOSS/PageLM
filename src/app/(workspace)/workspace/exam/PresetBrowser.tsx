'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../_components/Icon';
import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { STYLES as C } from './styles';
import type {
  Exam,
  MarkingScheme,
  PresetDiagnosticSummary,
  PresetListResponse,
  PresetSummary,
} from './types';

function formatTimer(durationSec: number | null) {
  if (!durationSec || durationSec <= 0) return 'Untimed';
  const mins = Math.round(durationSec / 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem ? hrs + 'h ' + rem + 'm' : hrs + 'h';
  }
  return mins > 0 ? mins + ' min' : durationSec + 's';
}

function formatMarking(marking: MarkingScheme | null, kind: PresetSummary['kind']) {
  if (!marking) {
    return kind === 'bank'
      ? 'Practice default (+1 correct, 0 incorrect/blank)'
      : 'Standard scoring';
  }
  const signed = (n: number) => (n > 0 ? '+' + n : String(n));
  return signed(marking.correct) + ' correct · ' + signed(marking.incorrect) + ' incorrect · ' + signed(marking.blank) + ' blank';
}

export default function PresetBrowser({
  onStart,
  onOpenModels,
}: {
  onStart: (exam: Exam) => void;
  onOpenModels: () => void;
}) {
  const { scope, picker } = useSourceScope();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [presets, setPresets] = useState<PresetSummary[]>([]);
  const [categories, setCategories] = useState<{ category: string; count: number }[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [diagnostics, setDiagnostics] = useState<PresetDiagnosticSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedId, setSelectedId] = useState('');
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [startErrorCode, setStartErrorCode] = useState('');
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadPresets = useCallback(async (q: string, cat: string, cursor?: string) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(!cursor);
    setLoadingMore(!!cursor);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (q) params.set('q', q);
      if (cat) params.set('category', cat);
      if (cursor) params.set('cursor', cursor);
      const response = await fetch('/api/v1/exam-presets?' + params.toString(), {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      const data = (await response.json()) as PresetListResponse & { message?: string; error?: string };
      if (!response.ok || !data.ok) {
        throw new Error(data.message || data.error || 'Could not load exam presets.');
      }
      if (controller.signal.aborted) return;
      setPresets(current => cursor ? [...current, ...data.presets] : data.presets);
      setNextCursor(data.nextCursor);
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      if (!cursor) setTotal(Number(data.total) || 0);
      setDiagnostics(data.diagnostics ?? null);
      if (!cursor) setSelectedId(current => {
        if (current && data.presets.some(item => item.id === current)) return current;
        return data.presets[0]?.id ?? '';
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Could not load exam presets.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadPresets(debouncedQuery, category);
    return () => requestRef.current?.abort();
  }, [debouncedQuery, category, loadPresets]);

  const selected = presets.find(item => item.id === selectedId) ?? presets[0] ?? null;
  const isProviderError = ['no_provider', 'provider_auth', 'provider_rate_limit', 'provider_unreachable', 'generation_failed'].includes(startErrorCode);

  const startPreset = async (preset: PresetSummary) => {
    if (starting) return;
    setStarting(true);
    setStartError('');
    setStartErrorCode('');
    try {
      const payload: Record<string, unknown> = { presetId: preset.id };
      if (scope?.notebookId) payload.notebookId = scope.notebookId;
      if (preset.generative && scope?.sourceIds?.length) payload.sourceIds = scope.sourceIds;
      const response = await fetch('/exams/generate', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { ok?: boolean; exam?: Exam; message?: string; error?: string };
      if (!response.ok || !data.ok || !data.exam) {
        setStartErrorCode(typeof data.error === 'string' ? data.error : '');
        throw new Error(data.message || data.error || 'Could not start this preset.');
      }
      onStart(data.exam);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Could not start this preset.');
    } finally {
      setStarting(false);
    }
  };

  const totalAcrossCategories = categories.reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="preset-browser" data-preset-browser="">
      <div className={C.card}>
        <div className="preset-head">
          <div>
            <p className={C.eyebrow}>Preset catalog</p>
            <h2 className={C.heading}>Ready-to-take exams</h2>
            <p className={C.sub}>Fixed-bank exams run offline with zero AI credentials. Local YAML/JSON presets also appear here automatically.</p>
          </div>
          <span className="sp-tag sp-tag-accent" data-preset-count="">
            {total} preset{total === 1 ? '' : 's'} · {categories.length} categor{categories.length === 1 ? 'y' : 'ies'}
          </span>
        </div>

        <div className="preset-search-row">
          <label className="preset-search-field">
            <Icon name="search" size={15} />
            <input
              type="search"
              aria-label="Search exam presets"
              placeholder="Search presets by title, ID, category, or topic…"
              maxLength={120}
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
          </label>
          {(query || category) && (
            <button type="button" className="sp-btn" onClick={() => { setQuery(""); setCategory(""); }}>
              Clear filters
            </button>
          )}
        </div>

        {categories.length > 0 && (
          <div className="preset-categories" role="group" aria-label="Filter presets by category">
            <button
              type="button"
              className={"sp-pill" + (category === "" ? " active" : "")}
              aria-pressed={category === ""}
              onClick={() => setCategory('')}
            >
              All ({totalAcrossCategories})
            </button>
            {categories.map(item => (
              <button
                key={item.category}
                type="button"
                className={"sp-pill" + (category === item.category ? " active" : "")}
                aria-pressed={category === item.category}
                data-preset-category={item.category}
                onClick={() => setCategory(item.category)}
              >
                {item.category} ({item.count})
              </button>
            ))}
          </div>
        )}

        {diagnostics && diagnostics.count > 0 && (
          <div className="preset-diagnostic-notice" role="status" data-preset-diagnostics="">
            <Icon name="info" size={15} />
            <span>
              {diagnostics.count} local preset file{diagnostics.count === 1 ? '' : 's'} skipped ({Object.entries(diagnostics.codes).map(([code, n]) => code + ': ' + n).join(', ')}).
              {diagnostics.truncated ? ' Additional diagnostics were truncated.' : ''}
            </span>
          </div>
        )}

        {error && (
          <div className={C.errorBanner} role="alert">
            <Icon name="info" size={16} />
            <span>{error}</span>
            <button type="button" className="sp-btn" onClick={() => void loadPresets(debouncedQuery, category)}>Retry</button>
          </div>
        )}

        {loading ? (
          <p className="artifact-muted" role="status">Loading preset catalog…</p>
        ) : presets.length === 0 ? (
          <div className="artifact-empty">
            <Icon name="search" size={20} />
            <p>No presets match your current search or category filter.</p>
          </div>
          ) : (
          <div className="preset-split">
            <div className="preset-list" role="listbox" aria-label="Exam presets">
              {presets.map(preset => {
                const active = selected?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={"preset-item" + (active ? " active" : "")}
                    data-preset-id={preset.id}
                    onClick={() => {
                      setSelectedId(preset.id);
                      setStartError('');
                      setStartErrorCode('');
                    }}
                  >
                    <div className="preset-item-top">
                      <span className="sp-tag">{preset.category}</span>
                      <span className={"sp-tag" + (preset.kind === "bank" ? " sp-tag-good" : " sp-tag-accent")}>
                        {preset.kind === 'bank' ? 'Offline bank' : 'Generative'}
                      </span>
                    </div>
                    <strong className="preset-item-title">{preset.title}</strong>
                    <span className="preset-item-meta">
                      {preset.questionCount} question{preset.questionCount === 1 ? '' : 's'} · {formatTimer(preset.durationSec)}
                    </span>
                  </button>
                );
              })}
              {nextCursor && (
                <button type="button" className="sp-btn" disabled={loadingMore} onClick={() => void loadPresets(debouncedQuery, category, nextCursor)}>
                  {loadingMore ? 'Loading…' : 'Load more presets'}
                </button>
              )}
            </div>

            {selected && (
              <aside className="preset-detail" aria-label="Selected preset details" data-preset-detail={selected.id}>
                <div className="preset-item-top">
                  <span className="sp-tag sp-tag-accent">{selected.category}</span>
                  <span className="sp-tag">{selected.kind === "bank" ? "Fixed bank · Offline" : selected.kind === "preset" ? "Structured preset" : "YAML preset"}</span>
                  <span className="sp-tag">{formatTimer(selected.durationSec)}</span>
                </div>
                <h3>{selected.title}</h3>
                {selected.description && <p className="preset-detail-desc">{selected.description}</p>}

                <div className="preset-detail-facts">
                  <div><span>Questions</span><strong>{selected.questionCount}</strong></div>
                  <div><span>Difficulty</span><strong>{selected.difficulty ? selected.difficulty[0].toUpperCase() + selected.difficulty.slice(1) : 'Topics covered'}</strong></div>
                  <div><span>Scoring</span><strong>{formatMarking(selected.marking, selected.kind)}</strong></div>
                </div>

                {selected.topics.length > 0 && (
                  <div className="preset-detail-block">
                    <h4>Topics covered</h4>
                    <div className="preset-topic-chips">
                      {selected.topics.map(topic => (
                        <span key={topic} className="sp-tag">{topic}</span>
                      ))}
                    </div>
                  </div>
                )}

                {!!selected.sections?.length && (
                  <div className="preset-detail-block">
                    <h4>Sections</h4>
                    <ul className="preset-section-list">
                      {selected.sections.map(sec => (
                        <li key={sec.id}>
                          <strong>{sec.title}</strong>
                          <span>{sec.questionCount}q · {sec.types.join(", ")} · {formatTimer(sec.durationSec)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {selected.generative && (
                  <div className="preset-detail-block">
                    <SourcePicker
                      compact
                      {...picker}
                      disabled={starting}
                      label="Ground preset in notebook sources"
                    />
                  </div>
                )}

                {startError && (
                  <div className={C.errorBanner} role="alert">
                    <Icon name="info" size={16} />
                    <div className="preset-error-body">
                      <span>{startError}</span>
                      {selected.generative && isProviderError && (
                        <button type="button" className="sp-btn" onClick={onOpenModels}>Open AI models</button>
                      )}
                    </div>
                  </div>
                )}

                <div className="preset-detail-actions">
                  <button
                    type="button"
                    className={C.btn + " " + C.btnPrimary}
                    disabled={starting}
                    data-start-preset={selected.id}
                    onClick={() => void startPreset(selected)}
                  >
                    <Icon name="play" size={15} />
                    {starting ? (selected.generative ? 'Generating preset…' : 'Starting exam…') : 'Start exam'}
                  </button>
                </div>
              </aside>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
