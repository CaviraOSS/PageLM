'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { CitationList } from '../../_components/CitationLink';
import { apiRequest, jsonInit } from '../../_components/workspace-api';
import LessonView from './LessonView';
import type { ClaimVerificationReport } from '../../../../modules/ai/claim-verifier';
import type { DeepResearchTrace } from '../../../../modules/ai/deep-research';
import type { ChainedToolResult, ChatChainTool } from '../../../../modules/ai/tool-chaining';
import {
  extractPromptVariables,
  interpolatePromptTemplate,
  PROMPT_CATEGORIES,
  TUTOR_PEDAGOGIES,
  TUTOR_TONES,
} from './p2-client-helpers';
import type { PromptCategory, PromptTemplateItem } from '../../../../modules/ai/prompt-library';
import type { CustomTutorPersona, TutorPedagogy, TutorTone } from '../../../../modules/ai/custom-tutors';
import type { ChatModelComparisonView, LiveResearchStep } from './chat-protocol';
import type { ChatCompareModelOption } from './chat-store';

// ---------------------------------------------------------------------------
// 1. Transparent Verified / Unverified / Check Math Indicator + Inspector
// ---------------------------------------------------------------------------

export function VerificationBadge({ report }: { report?: ClaimVerificationReport }) {
  const [open, setOpen] = useState(false);
  if (!report) return null;

  return (
    <div className="chat-verify-wrap">
      <button
        type="button"
        className={`chat-verify-pill is-${report.overallStatus}`}
        aria-expanded={open}
        title={report.summary}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="chat-verify-dot" aria-hidden="true" />
        <span>{report.badgeLabel}</span>
        {(report.stats.mathTotal > 0 || report.stats.claimsTotal > 0) && (
          <span className="chat-verify-counts">
            {report.stats.mathTotal > 0 ? `${report.stats.mathVerified}/${report.stats.mathTotal} math` : ''}
            {report.stats.mathTotal > 0 && report.stats.claimsTotal > 0 ? ' · ' : ''}
            {report.stats.claimsTotal > 0 ? `${report.stats.claimsVerified}/${report.stats.claimsTotal} cites` : ''}
          </span>
        )}
      </button>

      {open && (
        <div className="chat-verify-inspector" role="region" aria-label="Independent claim and calculation verification details">
          <div className="chat-verify-inspector-head">
            <strong>{report.badgeLabel} — Independent Verifier</strong>
            <span>{report.summary}</span>
          </div>

          {report.mathChecks.length > 0 && (
            <div className="chat-verify-section">
              <h4>Deterministic Math & Unit Checks ({report.mathChecks.length})</h4>
              <ul>
                {report.mathChecks.map((m, idx) => (
                  <li key={idx} className={`is-${m.status}`}>
                    <div className="chat-verify-row-top">
                      <code>{m.expression} = {m.claimed}</code>
                      <span className={`chat-verify-tag is-${m.status}`}>
                        {m.status === 'verified' ? 'Verified' : `Expected ${m.expected}`}
                      </span>
                    </div>
                    <p>{m.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.claimChecks.length > 0 && (
            <div className="chat-verify-section">
              <h4>Source-Chunk Grounding & Quote Audit ({report.claimChecks.length})</h4>
              <ul>
                {report.claimChecks.map((c, idx) => (
                  <li key={idx} className={`is-${c.status}`}>
                    <div className="chat-verify-row-top">
                      <span>{c.citationIds.length ? c.citationIds.join(', ') : 'Quoted span'}</span>
                      <span className={`chat-verify-tag is-${c.status}`}>
                        {c.status === 'verified' ? `Grounded (${Math.round(c.groundingScore * 100)}%)` : 'Unverified'}
                      </span>
                    </div>
                    <p>“{c.excerpt}” — {c.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Multi-Step Deep Research Trace Card & Live Progress
// ---------------------------------------------------------------------------

export function LiveResearchStepsCard({ steps }: { steps?: LiveResearchStep[] }) {
  if (!steps || !steps.length) return null;
  const latest = steps.at(-1)!;
  return (
    <div className="chat-research-live" role="status" aria-live="polite">
      <div className="chat-research-live-head">
        <strong>Deep Research Active</strong>
        <span>{latest.label}</span>
      </div>
      <ol className="chat-research-step-list">
        {steps.map((s) => (
          <li key={s.step}>
            <strong>{s.label}</strong>
            {s.detail && <span>{s.detail}</span>}
          </li>
        ))}
      </ol>
      {latest.subQuestions && latest.subQuestions.length > 0 && (
        <div className="chat-research-subqs">
          {latest.subQuestions.map((sq) => (
            <span key={sq.id} className={`chat-research-sq-chip ${sq.status ? `is-${sq.status}` : ''}`}>
              {sq.id}: {sq.question}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function DeepResearchTraceCard({ trace }: { trace?: DeepResearchTrace }) {
  const [expanded, setExpanded] = useState(false);
  if (!trace) return null;

  return (
    <section className="chat-research-trace" aria-label="Deep Research trace">
      <div className="chat-research-trace-bar">
        <div className="chat-research-trace-summary">
          <strong>Deep Research Report</strong>
          <span>
            {trace.subQuestions.length} sub-questions · {trace.notebookChunkCount} notebook excerpts · {trace.webSourceCount} web sources · {(trace.totalDurationMs / 1000).toFixed(1)}s
          </span>
        </div>
        <button
          type="button"
          className="chat-link"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Hide step trace' : 'View research trace'}
        </button>
      </div>

      {expanded && (
        <div className="chat-research-trace-body">
          <p className="chat-research-gap-note">{trace.gapSummary}</p>
          <div className="chat-research-subq-grid">
            {trace.subQuestions.map((sq) => (
              <div key={sq.id} className={`chat-research-subq-card is-${sq.status}`}>
                <div className="chat-research-subq-top">
                  <code>{sq.id}</code>
                  <span className="chat-research-focus">{sq.focus}</span>
                  <span className={`chat-research-status is-${sq.status}`}>{sq.status}</span>
                </div>
                <p>{sq.question}</p>
                <small>
                  Notebook hits: {sq.notebookHits}{sq.evidenceRefs.length ? ` (${sq.evidenceRefs.join(', ')})` : ''} · Web hits: {sq.webHits}
                </small>
              </div>
            ))}
          </div>

          <ol className="chat-research-timeline">
            {trace.steps.map((step, i) => (
              <li key={i}>
                <strong>{step.label}</strong>
                <span>{step.detail} ({step.durationMs}ms)</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 3. Side-by-Side Multi-Model Comparison Grid
// ---------------------------------------------------------------------------

export function ModelComparisonGrid({
  comparison,
  seq,
  selecting,
  onSelectCandidate,
  onOpenInCanvas,
}: {
  comparison: ChatModelComparisonView;
  seq?: number;
  selecting: boolean;
  onSelectCandidate: (candidateId: string) => void;
  onOpenInCanvas: (lessonRaw: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    const selected = comparison.candidates.find((c) => c.candidateId === comparison.selectedCandidateId) ?? comparison.candidates[0];
    return (
      <div className="chat-compare-collapsed-bar">
        <span>
          Continuing thread with <strong>{selected?.providerLabel} · {selected?.model}</strong> (compared {comparison.candidates.length} models)
        </span>
        <button type="button" className="chat-link" onClick={() => setCollapsed(false)}>
          Compare side-by-side
        </button>
      </div>
    );
  }

  return (
    <section className="chat-compare-section" aria-label="Side-by-side multi-model comparison">
      <div className="chat-compare-header">
        <strong>Side-by-Side Model Comparison ({comparison.candidates.length} models)</strong>
        <button type="button" className="chat-link" onClick={() => setCollapsed(true)}>
          Show preferred only
        </button>
      </div>
      <div className={`chat-compare-grid cols-${Math.min(3, Math.max(2, comparison.candidates.length))}`}>
        {comparison.candidates.map((cand) => {
          const isPreferred = cand.candidateId === comparison.selectedCandidateId;
          return (
            <div key={cand.candidateId} className={`chat-compare-col ${isPreferred ? 'is-selected' : ''}`}>
              <header className="chat-compare-col-head">
                <div>
                  <span className="chat-compare-provider">{cand.providerLabel}</span>
                  <strong className="chat-compare-model">{cand.model}</strong>
                </div>
                <div className="chat-compare-col-meta">
                  <span>{(cand.durationMs / 1000).toFixed(1)}s</span>
                  {cand.verification && <VerificationBadge report={cand.verification} />}
                </div>
              </header>

              <div className="chat-compare-col-body">
                {cand.error ? (
                  <p className="chat-data-error">{cand.error}</p>
                ) : (
                  <>
                    <div className="lesson" data-assistant-lesson="true" data-message-seq={seq !== undefined ? String(seq) : undefined}>
                      <LessonView raw={cand.content} />
                    </div>
                    {cand.citations.length > 0 && <CitationList citations={cand.citations} />}
                  </>
                )}
              </div>

              {!cand.error && (
                <footer className="chat-compare-col-foot">
                  <button
                    type="button"
                    className={`chat-pill-toggle ${isPreferred ? 'is-accent' : ''}`}
                    disabled={selecting || isPreferred || seq === undefined}
                    onClick={() => onSelectCandidate(cand.candidateId)}
                  >
                    <Icon name="check" size={14} />
                    <span>{isPreferred ? 'Preferred for thread' : 'Prefer & continue thread'}</span>
                  </button>
                  <button
                    type="button"
                    className="chat-link"
                    onClick={() => onOpenInCanvas(cand.content)}
                  >
                    Open in Canvas
                  </button>
                </footer>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 4. Tool Chaining & Studio Provenance Card
// ---------------------------------------------------------------------------

const TOOL_LABELS: Record<ChatChainTool, { label: string; action: string; icon: string }> = {
  flashcards: { label: 'FSRS Flashcards', action: 'Open Flashcards', icon: 'card' },
  quiz: { label: 'Practice Quiz', action: 'Open Practice Quiz', icon: 'quiz' },
  mindmap: { label: 'Concept Mind Map', action: 'Open Mind Map', icon: 'studio' },
  smartnotes: { label: 'SmartNotes Guide', action: 'Open SmartNotes', icon: 'notes' },
  planner: { label: 'Smart Planner Task', action: 'Open Smart Planner', icon: 'practice' },
};

export function ChainedActionCard({
  chained,
  onOpenRoute,
}: {
  chained?: ChainedToolResult;
  onOpenRoute: (route: string, params?: URLSearchParams) => void;
}) {
  if (!chained) return null;
  const spec = TOOL_LABELS[chained.tool] ?? TOOL_LABELS.smartnotes;

  return (
    <section className="chat-chain-card" aria-label={`Chained Studio output: ${chained.title}`}>
      <div className="chat-chain-card-main">
        <div className="chat-chain-icon">
          <Icon name={spec.icon} size={18} />
        </div>
        <div className="chat-chain-copy">
          <div className="chat-chain-kicker">
            <span>{spec.label}</span>
            <span>·</span>
            <span>{chained.itemLabel}</span>
            {chained.provenance.citationCount > 0 && (
              <>
                <span>·</span>
                <span>{chained.provenance.citationCount} verified citation(s)</span>
              </>
            )}
          </div>
          <strong>{chained.title}</strong>
          <p>{chained.summary}</p>
          {chained.provenance.sources.length > 0 && (
            <div className="chat-chain-sources">
              {chained.provenance.sources.map((src) => (
                <span key={src.id} className="chat-chain-source-chip">
                  {src.filename}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="chat-chain-actions">
        <button
          type="button"
          className="chat-pill-toggle is-accent"
          onClick={() => {
            const qs = new URLSearchParams();
            if (chained.notebookId) qs.set('notebook', chained.notebookId);
            onOpenRoute(chained.route, qs.toString() ? qs : undefined);
          }}
        >
          <span>{spec.action}</span>
          <Icon name="right" size={14} />
        </button>
        {chained.downloadUrl && (
          <a href={chained.downloadUrl} target="_blank" rel="noreferrer" className="chat-link">
            PDF
          </a>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 5. Compare Models Picker Popover (2–3 Configured Models)
// ---------------------------------------------------------------------------

type ProviderSummaryItem = {
  id: string;
  label: string;
  defaultModel?: string;
  configured?: boolean;
  selected?: boolean;
  audio?: boolean;
};

export function CompareModelPicker({
  selected,
  onChange,
  onClose,
}: {
  selected: ChatCompareModelOption[];
  onChange: (next: ChatCompareModelOption[]) => void;
  onClose: () => void;
}) {
  const [providers, setProviders] = useState<ProviderSummaryItem[]>([]);
  const [catalogByProvider, setCatalogByProvider] = useState<Record<string, string[]>>({});
  const [customProvider, setCustomProvider] = useState('');
  const [customModel, setCustomModel] = useState('');

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/v1/models', { cache: 'no-store' })
      .then((r) => r.json())
      .then((res: { success?: boolean; data?: { activeProvider?: string; activeModel?: string; providers?: ProviderSummaryItem[] } }) => {
        if (cancelled || !res.data?.providers) return;
        const textProviders = res.data.providers.filter(
          (p) => p.configured && p.id !== 'gradium' && p.id !== 'elevenlabs',
        );
        setProviders(textProviders);
        if (textProviders[0]) setCustomProvider(textProviders[0].id);

        // Discover model lists for up to 3 configured providers
        for (const prov of textProviders.slice(0, 4)) {
          void fetch(`/api/v1/models?provider=${encodeURIComponent(prov.id)}`, { cache: 'no-store' })
            .then((r) => r.json())
            .then((cat: { data?: { models?: Array<{ id?: string; name?: string } | string> } }) => {
              if (cancelled) return;
              const rawList = cat.data?.models ?? [];
              const names = rawList
                .map((m) => (typeof m === 'string' ? m : m.id || m.name || ''))
                .filter(Boolean)
                .slice(0, 12);
              if (prov.defaultModel && !names.includes(prov.defaultModel)) {
                names.unshift(prov.defaultModel);
              }
              setCatalogByProvider((prev) => ({ ...prev, [prov.id]: names }));
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const candidateOptions = useMemo(() => {
    const out: Array<{ provider: string; providerLabel: string; model: string }> = [];
    const seen = new Set<string>();
    for (const p of providers) {
      const models = catalogByProvider[p.id]?.length
        ? catalogByProvider[p.id]
        : p.defaultModel
          ? [p.defaultModel]
          : [];
      for (const m of models.slice(0, 6)) {
        const key = `${p.id}::${m}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ provider: p.id, providerLabel: p.label, model: m });
        }
      }
    }
    for (const s of selected) {
      const key = `${s.provider}::${s.model}`;
      if (!seen.has(key)) {
        seen.add(key);
        const pLabel = providers.find((p) => p.id === s.provider)?.label || s.provider;
        out.push({ provider: s.provider, providerLabel: pLabel, model: s.model });
      }
    }
    return out;
  }, [providers, catalogByProvider, selected]);

  function toggleModel(provider: string, model: string) {
    const exists = selected.some((s) => s.provider === provider && s.model === model);
    if (exists) {
      onChange(selected.filter((s) => !(s.provider === provider && s.model === model)));
      return;
    }
    if (selected.length >= 3) return;
    onChange([...selected, { provider, model }]);
  }

  function addCustom(e: FormEvent) {
    e.preventDefault();
    const prov = customProvider.trim();
    const mdl = customModel.trim();
    if (!prov || !mdl || selected.length >= 3) return;
    if (!selected.some((s) => s.provider === prov && s.model === mdl)) {
      onChange([...selected, { provider: prov, model: mdl }]);
    }
    setCustomModel('');
  }

  return (
    <div className="chat-p2-drawer" role="dialog" aria-label="Side-by-side model comparison picker">
      <div className="chat-p2-drawer-head">
        <div>
          <strong>Side-by-Side Compare Mode ({selected.length}/3 selected)</strong>
          <span>Pick 2 to 3 configured models to answer the same prompt side-by-side.</span>
        </div>
        <div className="chat-p2-drawer-actions">
          {selected.length > 0 && (
            <button type="button" className="chat-link" onClick={() => onChange([])}>
              Turn off compare
            </button>
          )}
          <button type="button" className="chat-square" aria-label="Close compare picker" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>

      {candidateOptions.length > 0 ? (
        <div className="chat-compare-picker-grid">
          {candidateOptions.map((item) => {
            const checked = selected.some((s) => s.provider === item.provider && s.model === item.model);
            return (
              <button
                key={`${item.provider}::${item.model}`}
                type="button"
                className={`chat-compare-choice ${checked ? 'is-checked' : ''}`}
                aria-pressed={checked}
                disabled={!checked && selected.length >= 3}
                onClick={() => toggleModel(item.provider, item.model)}
              >
                <span className="chat-compare-choice-prov">{item.providerLabel}</span>
                <strong>{item.model}</strong>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="chat-data-note">Add or select models below from your configured providers.</p>
      )}

      <form className="chat-compare-custom-row" onSubmit={addCustom}>
        <select
          className="chat-select"
          aria-label="Provider for comparison model"
          value={customProvider}
          onChange={(e) => setCustomProvider(e.target.value)}
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
          {!providers.length && <option value="ollama">Ollama</option>}
        </select>
        <input
          type="text"
          value={customModel}
          placeholder="Add model ID (e.g. llama3.2, gpt-4o-mini)…"
          aria-label="Model identifier"
          onChange={(e) => setCustomModel(e.target.value)}
        />
        <button type="submit" className="chat-pill-toggle" disabled={!customModel.trim() || selected.length >= 3}>
          Add
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Reusable Prompt Library Drawer (Searchable, Taggable, {{variable}} Forms)
// ---------------------------------------------------------------------------

export function PromptLibraryDrawer({
  currentDraft,
  onInsertPrompt,
  onClose,
}: {
  currentDraft: string;
  onInsertPrompt: (text: string) => void;
  onClose: () => void;
}) {
  const [prompts, setPrompts] = useState<PromptTemplateItem[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [selectedPrompt, setSelectedPrompt] = useState<PromptTemplateItem | null>(null);
  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<PromptCategory>('Custom');
  const [newTags, setNewTags] = useState('');
  const [newTemplate, setNewTemplate] = useState('');

  const loadPrompts = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('q', search.trim());
    if (activeTag) qs.set('tag', activeTag);
    const res = await apiRequest<{ ok: boolean; prompts: PromptTemplateItem[]; tags: string[] }>(
      `/api/v1/prompts${qs.toString() ? `?${qs.toString()}` : ''}`,
    );
    setPrompts(res.prompts);
    setTags(res.tags);
  }, [search, activeTag]);

  useEffect(() => {
    void loadPrompts().catch(() => {});
  }, [loadPrompts]);

  function pickTemplate(item: PromptTemplateItem) {
    setSelectedPrompt(item);
    const defaults: Record<string, string> = {};
    for (const v of item.variables) {
      defaults[v.name] = v.defaultValue ?? '';
    }
    setVarValues(defaults);
  }

  async function handleSaveNew(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newTemplate.trim()) return;
    const tagList = newTags
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const res = await apiRequest<{ ok: boolean; prompt: PromptTemplateItem }>(
      '/api/v1/prompts',
      jsonInit(
        {
          title: newTitle.trim(),
          template: newTemplate.trim(),
          category: newCategory,
          tags: tagList,
        },
        'POST',
      ),
    );
    setCreating(false);
    setNewTitle('');
    setNewTags('');
    setNewTemplate('');
    await loadPrompts();
    pickTemplate(res.prompt);
  }

  async function handleDeleteCustom(id: string) {
    await apiRequest(`/api/v1/prompts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (selectedPrompt?.id === id) setSelectedPrompt(null);
    await loadPrompts();
  }

  const interpolatedPreview = useMemo(
    () => (selectedPrompt ? interpolatePromptTemplate(selectedPrompt.template, varValues) : ''),
    [selectedPrompt, varValues],
  );

  return (
    <div className="chat-p2-drawer" role="dialog" aria-label="Reusable Prompt Library">
      <div className="chat-p2-drawer-head">
        <div>
          <strong>Prompt Library</strong>
          <span>Parameterized study prompts with {'{{topic}}'} variables</span>
        </div>
        <div className="chat-p2-drawer-actions">
          <button
            type="button"
            className="chat-pill-toggle"
            onClick={() => {
              setCreating((v) => !v);
              if (!creating && currentDraft.trim()) setNewTemplate(currentDraft.trim());
            }}
          >
            <Icon name="plus" size={14} />
            <span>{creating ? 'Browse' : 'New Template'}</span>
          </button>
          <button type="button" className="chat-square" aria-label="Close Prompt Library" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>

      {creating ? (
        <form className="chat-p2-form" onSubmit={(e) => void handleSaveNew(e)}>
          <div className="chat-p2-form-row">
            <input
              type="text"
              required
              maxLength={100}
              value={newTitle}
              placeholder="Template title (e.g. Thermodynamics Entropy Audit)"
              aria-label="Template title"
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <select
              className="chat-select"
              value={newCategory}
              aria-label="Prompt category"
              onChange={(e) => setNewCategory(e.target.value as PromptCategory)}
            >
              {PROMPT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <input
            type="text"
            maxLength={160}
            value={newTags}
            placeholder="Tags (comma-separated: exam, physics, derivation)"
            aria-label="Template tags"
            onChange={(e) => setNewTags(e.target.value)}
          />
          <textarea
            rows={4}
            required
            maxLength={4000}
            value={newTemplate}
            placeholder="Write your prompt with {{topic}} or {{difficulty=Advanced}} variables…"
            aria-label="Prompt template body"
            onChange={(e) => setNewTemplate(e.target.value)}
          />
          {extractPromptVariables(newTemplate).length > 0 && (
            <div className="chat-prompt-vars-detected">
              Detected variables: {extractPromptVariables(newTemplate).map((v) => `{{${v.name}}}`).join(', ')}
            </div>
          )}
          <div className="chat-p2-form-foot">
            <button type="submit" className="chat-pill-toggle is-accent">Save to Library</button>
          </div>
        </form>
      ) : (
        <>
          <div className="chat-prompt-filter-bar">
            <input
              type="search"
              value={search}
              placeholder="Search study prompts or tags…"
              aria-label="Search Prompt Library"
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="chat-prompt-tags">
              <button
                type="button"
                className={`chat-tag-pill ${!activeTag ? 'is-active' : ''}`}
                onClick={() => setActiveTag('')}
              >
                All
              </button>
              {tags.slice(0, 10).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`chat-tag-pill ${activeTag === tag ? 'is-active' : ''}`}
                  onClick={() => setActiveTag((curr) => (curr === tag ? '' : tag))}
                >
                  #{tag}
                </button>
              ))}
            </div>
          </div>

          {selectedPrompt ? (
            <div className="chat-prompt-fill-panel">
              <div className="chat-prompt-fill-head">
                <strong>{selectedPrompt.title}</strong>
                <button type="button" className="chat-link" onClick={() => setSelectedPrompt(null)}>
                  Back to list
                </button>
              </div>
              {selectedPrompt.variables.length > 0 && (
                <div className="chat-prompt-var-inputs">
                  {selectedPrompt.variables.map((v) => (
                    <label key={v.name}>
                      <span>{v.label} (<code>{v.name}</code>)</span>
                      <input
                        type="text"
                        value={varValues[v.name] ?? ''}
                        placeholder={v.defaultValue || `Enter ${v.label.toLowerCase()}…`}
                        onChange={(e) => setVarValues((prev) => ({ ...prev, [v.name]: e.target.value }))}
                      />
                    </label>
                  ))}
                </div>
              )}
              <pre className="chat-prompt-preview">{interpolatedPreview}</pre>
              <div className="chat-p2-form-foot">
                <button
                  type="button"
                  className="chat-pill-toggle is-accent"
                  onClick={() => {
                    onInsertPrompt(interpolatedPreview);
                    onClose();
                  }}
                >
                  Insert into Composer
                </button>
              </div>
            </div>
          ) : (
            <div className="chat-prompt-list">
              {prompts.map((item) => (
                <div key={item.id} className="chat-prompt-card">
                  <div className="chat-prompt-card-main" onClick={() => pickTemplate(item)}>
                    <div className="chat-prompt-card-top">
                      <strong>{item.title}</strong>
                      <span className="chat-prompt-cat">{item.category}</span>
                    </div>
                    {item.description && <p>{item.description}</p>}
                    <div className="chat-prompt-card-meta">
                      {item.variables.map((v) => (
                        <code key={v.name}>{v.name}</code>
                      ))}
                      {item.tags.slice(0, 4).map((t) => (
                        <span key={t}>#{t}</span>
                      ))}
                    </div>
                  </div>
                  <div className="chat-prompt-card-actions">
                    <button
                      type="button"
                      className="chat-pill-toggle"
                      onClick={() => (item.variables.length ? pickTemplate(item) : (onInsertPrompt(item.template), onClose()))}
                    >
                      Use
                    </button>
                    {!item.builtin && (
                      <button
                        type="button"
                        className="chat-link"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => void handleDeleteCustom(item.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Subject-Specific Custom Tutors Selector & Persona Builder
// ---------------------------------------------------------------------------

export function CustomTutorDrawer({
  activeTutorId,
  selectedSourceIds,
  onSelectTutor,
  onClose,
}: {
  activeTutorId: string;
  selectedSourceIds: string[];
  onSelectTutor: (tutor: CustomTutorPersona | null) => void;
  onClose: () => void;
}) {
  const [tutors, setTutors] = useState<CustomTutorPersona[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [pedagogy, setPedagogy] = useState<TutorPedagogy>('first-principles');
  const [tone, setTone] = useState<TutorTone>('rigorous');
  const [instructions, setInstructions] = useState('');
  const [bindCurrentSources, setBindCurrentSources] = useState(true);

  const loadTutors = useCallback(async () => {
    const res = await apiRequest<{ ok: boolean; tutors: CustomTutorPersona[] }>('/api/v1/tutors');
    setTutors(res.tutors);
  }, []);

  useEffect(() => {
    void loadTutors().catch(() => {});
  }, [loadTutors]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !subject.trim() || !instructions.trim()) return;
    const res = await apiRequest<{ ok: boolean; tutor: CustomTutorPersona }>(
      '/api/v1/tutors',
      jsonInit(
        {
          name: name.trim(),
          subject: subject.trim(),
          pedagogy,
          tone,
          systemInstructions: instructions.trim(),
          preferredSourceIds: bindCurrentSources ? selectedSourceIds : [],
        },
        'POST',
      ),
    );
    setCreating(false);
    setName('');
    setSubject('');
    setInstructions('');
    await loadTutors();
    onSelectTutor(res.tutor);
  }

  async function handleDelete(id: string) {
    await apiRequest(`/api/v1/tutors/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (activeTutorId === id) onSelectTutor(null);
    await loadTutors();
  }

  return (
    <div className="chat-p2-drawer" role="dialog" aria-label="Subject-Specific Custom Tutors">
      <div className="chat-p2-drawer-head">
        <div>
          <strong>Subject Custom Tutors</strong>
          <span>Select a specialized subject coach or build a custom persona</span>
        </div>
        <div className="chat-p2-drawer-actions">
          {activeTutorId && (
            <button type="button" className="chat-link" onClick={() => onSelectTutor(null)}>
              Reset to Default PageLM
            </button>
          )}
          <button type="button" className="chat-pill-toggle" onClick={() => setCreating((v) => !v)}>
            <Icon name="plus" size={14} />
            <span>{creating ? 'Browse Tutors' : 'Create Tutor'}</span>
          </button>
          <button type="button" className="chat-square" aria-label="Close Custom Tutors" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>

      {creating ? (
        <form className="chat-p2-form" onSubmit={(e) => void handleCreate(e)}>
          <div className="chat-p2-form-row">
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              placeholder="Persona name (e.g. Econometrics Lab Mentor)"
              aria-label="Tutor name"
              onChange={(e) => setName(e.target.value)}
            />
            <input
              type="text"
              required
              maxLength={80}
              value={subject}
              placeholder="Subject (e.g. Econometrics & Statistics)"
              aria-label="Tutor subject"
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="chat-p2-form-row">
            <select
              className="chat-select"
              value={pedagogy}
              aria-label="Pedagogy style"
              onChange={(e) => setPedagogy(e.target.value as TutorPedagogy)}
            >
              {TUTOR_PEDAGOGIES.map((p) => <option key={p} value={p}>Pedagogy: {p}</option>)}
            </select>
            <select
              className="chat-select"
              value={tone}
              aria-label="Tutor tone"
              onChange={(e) => setTone(e.target.value as TutorTone)}
            >
              {TUTOR_TONES.map((t) => <option key={t} value={t}>Tone: {t}</option>)}
            </select>
          </div>
          <textarea
            rows={3}
            required
            maxLength={2000}
            value={instructions}
            placeholder="Custom pedagogy, domain conventions, preferred notation, and coaching rules…"
            aria-label="System instructions"
            onChange={(e) => setInstructions(e.target.value)}
          />
          {selectedSourceIds.length > 0 && (
            <label className="chat-tutor-source-bind">
              <input
                type="checkbox"
                checked={bindCurrentSources}
                onChange={(e) => setBindCurrentSources(e.target.checked)}
              />
              <span>Link currently selected notebook sources ({selectedSourceIds.length}) as preferred sources</span>
            </label>
          )}
          <div className="chat-p2-form-foot">
            <button type="submit" className="chat-pill-toggle is-accent">Save & Activate Tutor</button>
          </div>
        </form>
      ) : (
        <div className="chat-tutor-grid">
          {tutors.map((t) => {
            const active = t.id === activeTutorId;
            return (
              <div key={t.id} className={`chat-tutor-card ${active ? 'is-active' : ''}`}>
                <div className="chat-tutor-card-top">
                  <span className="chat-tutor-monogram">{t.monogram}</span>
                  <div className="chat-tutor-meta">
                    <strong>{t.name}</strong>
                    <span>{t.subject} · {t.pedagogy} · {t.tone}</span>
                  </div>
                </div>
                <p>{t.systemInstructions}</p>
                <div className="chat-tutor-card-foot">
                  <button
                    type="button"
                    className={`chat-pill-toggle ${active ? 'is-accent' : ''}`}
                    onClick={() => {
                      onSelectTutor(active ? null : t);
                      if (!active) onClose();
                    }}
                  >
                    {active ? 'Active' : 'Select Tutor'}
                  </button>
                  {!t.builtin && (
                    <button type="button" className="chat-link" onClick={() => void handleDelete(t.id)}>
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Slash Command Studio Tool Chaining Bar in Composer
// ---------------------------------------------------------------------------

export const SLASH_COMMAND_ITEMS: ReadonlyArray<{ cmd: string; tool: ChatChainTool; desc: string }> = [
  { cmd: '/flashcards', tool: 'flashcards', desc: 'Synthesize FSRS flashcards into your notebook deck' },
  { cmd: '/quiz', tool: 'quiz', desc: 'Generate & save a 5-question practice quiz artifact' },
  { cmd: '/mindmap', tool: 'mindmap', desc: 'Build & save a concept mind map artifact' },
  { cmd: '/smartnotes', tool: 'smartnotes', desc: 'Create an editable SmartNotes block guide & PDF' },
  { cmd: '/planner', tool: 'planner', desc: 'Schedule an actionable Smart Planner study task' },
];

export function SlashCommandBar({
  draft,
  onPickCommand,
}: {
  draft: string;
  onPickCommand: (cmd: string) => void;
}) {
  const trimmed = draft.trimStart();
  if (!trimmed.startsWith('/')) return null;
  const firstToken = trimmed.split(/\s+/)[0].toLowerCase();
  if (trimmed.includes(' ') && SLASH_COMMAND_ITEMS.some((i) => i.cmd === firstToken)) return null;
  const matches = SLASH_COMMAND_ITEMS.filter((item) => item.cmd.startsWith(firstToken));
  if (!matches.length) return null;

  return (
    <div className="chat-slash-menu" role="listbox" aria-label="Studio slash commands">
      {matches.map((item) => (
        <button
          key={item.cmd}
          type="button"
          className="chat-slash-item"
          onClick={() => onPickCommand(`${item.cmd} `)}
        >
          <code>{item.cmd}</code>
          <span>{item.desc}</span>
        </button>
      ))}
    </div>
  );
}
