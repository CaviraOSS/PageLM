'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SettingsError, SettingsLoading, jsonPost, settingsButton, settingsHeading, settingsInput, settingsNote,
  settingsPanel, settingsPrimary, settingsRequest, settingsRow, settingsStack
} from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';

type TaskCategory = 'chat' | 'smartnotes' | 'research' | 'exams' | 'study' | 'embeddings' | 'automation';
type BudgetRule = { cap_usd: number; warn_percent: number; action: 'downgrade' | 'stop' | 'warn'; period: 'daily' | 'monthly' | 'total' };
type Hybrid = { mode: 'auto' | 'local_first' | 'cloud_first' | 'privacy_lock'; local_providers: string[]; cloud_providers: string[]; embeddings_local: boolean; sensitive_tasks_local: boolean };
type Budgets = { enabled: boolean; default_cap_usd: number; warn_percent: number; action: BudgetRule['action']; period: BudgetRule['period']; tasks: Partial<Record<TaskCategory, BudgetRule>> };
type Policy = {
  version: number; fallback_order: Array<{ provider: string; model?: string }>; max_fallbacks: number; cost_aware: boolean;
  hybrid: Hybrid; budgets: Budgets; cache: { enabled: boolean; ttl_seconds: number; max_entries: number }; updated_at: number;
};
type BudgetTaskStatus = BudgetRule & { task: TaskCategory; spent_usd: number; remaining_usd: number; percent: number; state: string; requests: number };
type BudgetStatus = {
  enabled: boolean; total: { spent_usd: number; cap_usd: number; period: string; action: string; warn_percent: number; percent: number; state: string };
  tasks: BudgetTaskStatus[]; recent: Array<{ task: string; provider: string; model: string; cost_usd: number; at: number; source: string }>;
};
type Preview = {
  task: string; policy: Record<string, unknown>;
  candidates: Array<{ provider: string; provider_label: string; model: string; local: boolean; hosted: boolean; score: number; reason: string; cost_per_million_usd: number; circuit: { open: boolean; status: string; score: number; retry_at: number | null }; capabilities: string[]; context_window: number }>;
  filtered: Array<{ provider: string; model: string; reason: string }>;
};
type RoutingResponse = { policy: Policy; preview: Preview | null; preview_error: string | null; budget_status: BudgetStatus };
type ProviderSummary = { id: string; label: string; configured: boolean; defaultModel: string | null };

const TASKS: TaskCategory[] = ['chat', 'smartnotes', 'research', 'exams', 'study', 'embeddings', 'automation'];
const badge = '[&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:3px_7px] [&:where(*,#tw-sheet-style)]:[border-radius:999px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#2d2d33] [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#b7b7c0]';
const toggleLabel = '[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[color:#dedee2] [&:where(*,#tw-sheet-style)]:[font-size:13px]';
const preStyle = `${settingsNote} [&:where(*,#tw-sheet-style)]:[max-height:260px] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[padding:10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#08080a] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[white-space:pre-wrap]`;

const percentColor = (percent: number, state: string) => state === 'exceeded' ? '#ff9b9b' : state === 'warning' || percent >= 80 ? '#ffd28a' : '#8fe3b0';

export function RoutingTab() {
  const { toast } = useWorkspace();
  const [data, setData] = useState<RoutingResponse | null>(null);
  const [draft, setDraft] = useState<Policy | null>(null);
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewTask, setPreviewTask] = useState<TaskCategory>('chat');
  const [previewLoading, setPreviewLoading] = useState(false);

  const load = useCallback(async (task: TaskCategory = previewTask) => {
    setLoading(true);
    setError('');
    try {
      const result = await settingsRequest<RoutingResponse>(`/api/v1/providers/routing?preview=${task}`, 'Could not load routing policy.');
      setData(result);
      setDraft(JSON.parse(JSON.stringify(result.policy)) as Policy);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load routing policy.');
    } finally {
      setLoading(false);
    }
  }, [previewTask]);

  useEffect(() => {
    void load(previewTask);
    void settingsRequest<{ providers: ProviderSummary[] }>('/api/v1/models', 'Could not load providers.').then(result => setProviders(result.providers || [])).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function refreshPreview(task: TaskCategory) {
    setPreviewTask(task);
    setPreviewLoading(true);
    setError('');
    try {
      const result = await settingsRequest<RoutingResponse>(`/api/v1/providers/routing?preview=${task}`, 'Could not refresh routing preview.');
      setData(result);
      if (!draft) setDraft(JSON.parse(JSON.stringify(result.policy)) as Policy);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh routing preview.');
    } finally {
      setPreviewLoading(false);
    }
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        fallback_order: draft.fallback_order.filter(entry => entry.provider.trim()).map(entry => ({ provider: entry.provider.trim(), ...(entry.model && entry.model.trim() ? { model: entry.model.trim() } : {}) })),
        max_fallbacks: Number(draft.max_fallbacks),
        cost_aware: draft.cost_aware,
        hybrid: draft.hybrid,
        budgets: { ...draft.budgets, tasks: draft.budgets.tasks },
        cache: draft.cache
      };
      const result = await settingsRequest<RoutingResponse>(`/api/v1/providers/routing?preview=${previewTask}`, 'Could not save routing policy.', jsonPost(payload));
      setData(result);
      setDraft(JSON.parse(JSON.stringify(result.policy)) as Policy);
      toast('Routing policy saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save routing policy.');
    } finally {
      setSaving(false);
    }
  }

  const configuredProviders = providers.filter((provider, index, all) => provider.configured && all.findIndex(item => item.id === provider.id) === index);
  const updateHybrid = (patch: Partial<Hybrid>) => setDraft(current => current ? { ...current, hybrid: { ...current.hybrid, ...patch } } : current);
  const updateBudgets = (patch: Partial<Budgets>) => setDraft(current => current ? { ...current, budgets: { ...current.budgets, ...patch } } : current);

  if (loading && !draft) return <div className={settingsPanel}><SettingsLoading>Loading routing policy…</SettingsLoading></div>;
  if (!draft || !data) return <div className={settingsPanel}><SettingsError error={error || 'Routing policy unavailable.'} retry={() => { void load(previewTask); }} /></div>;

  const taskRules: Array<[TaskCategory, BudgetRule]> = TASKS.map(task => {
    const fromStatus = data.budget_status.tasks.find(item => item.task === task);
    const existing = draft.budgets.tasks[task];
    return [task, existing || { cap_usd: fromStatus?.cap_usd ?? draft.budgets.default_cap_usd, warn_percent: fromStatus?.warn_percent ?? draft.budgets.warn_percent, action: fromStatus?.action ?? draft.budgets.action, period: fromStatus?.period ?? draft.budgets.period }];
  });

  const statusFor = (task: TaskCategory) => data.budget_status.tasks.find(item => item.task === task);

  return <div className={settingsStack}>
    {error && <SettingsError error={error} retry={() => { void load(previewTask); }} />}

    <section className={settingsPanel} aria-label="Fallback chain">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Automatic fallback chain</h2>
        <button type="button" className={settingsButton} onClick={() => void refreshPreview(previewTask)} disabled={previewLoading}>Refresh preview</button>
      </div>
      <p className={settingsNote}>Ordered providers tried when the primary model fails, times out, rate-limits, or its circuit breaker opens. Unlisted configured providers are ranked automatically by reliability, cost, and hybrid policy.</p>
      <div className={settingsStack}>
        {draft.fallback_order.map((entry, index) => <div key={`${index}-${entry.provider}`} className={settingsRow}>
          <span className={badge}>#{index + 1}</span>
          <select aria-label={`Fallback ${index + 1} provider`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[max-width:200px]`} value={entry.provider} onChange={event => setDraft(current => current ? { ...current, fallback_order: current.fallback_order.map((item, i) => i === index ? { ...item, provider: event.target.value } : item) } : current)}>
            <option value="">Select provider</option>
            {[...new Set([...configuredProviders.map(provider => provider.id), ...(entry.provider ? [entry.provider] : [])])].map(id => <option key={id} value={id}>{providers.find(provider => provider.id === id)?.label || id}</option>)}
          </select>
          <input aria-label={`Fallback ${index + 1} model`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:180px]`} placeholder="Model id (blank = provider default)" value={entry.model || ''} onChange={event => setDraft(current => current ? { ...current, fallback_order: current.fallback_order.map((item, i) => i === index ? { provider: item.provider, model: event.target.value } : item) } : current)} />
          <button type="button" className={settingsButton} disabled={index === 0} onClick={() => setDraft(current => { if (!current) return current; const next = [...current.fallback_order]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return { ...current, fallback_order: next }; })}>Up</button>
          <button type="button" className={settingsButton} onClick={() => setDraft(current => current ? { ...current, fallback_order: current.fallback_order.filter((_, i) => i !== index) } : current)}>Remove</button>
        </div>)}
        <div className={settingsRow}>
          <button type="button" className={settingsButton} onClick={() => setDraft(current => current ? { ...current, fallback_order: [...current.fallback_order, { provider: configuredProviders[0]?.id || '', model: '' }] } : current)}>Add fallback entry</button>
          <label className={toggleLabel}>Max fallbacks <input type="number" min={0} max={8} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:82px]`} value={draft.max_fallbacks} onChange={event => setDraft(current => current ? { ...current, max_fallbacks: Math.max(0, Math.min(8, Number(event.target.value) || 0)) } : current)} /></label>
          <label className={toggleLabel}><input type="checkbox" checked={draft.cost_aware} onChange={event => setDraft(current => current ? { ...current, cost_aware: event.target.checked } : current)} /> Cost-aware routing</label>
        </div>
      </div>
    </section>

    <section className={settingsPanel} aria-label="Local and cloud hybrid inference">
      <h2 className={settingsHeading}>Local / cloud hybrid inference</h2>
      <p className={settingsNote}>Privacy lock restricts every generation to local endpoints. Sensitive tasks can be forced local while complex synthesis bursts to hosted models when cost-aware ranking prefers them.</p>
      <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:12px]">
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:6px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Hybrid mode
          <select className={settingsInput} value={draft.hybrid.mode} onChange={event => updateHybrid({ mode: event.target.value as Hybrid['mode'] })}>
            <option value="auto">Auto (cost + reliability)</option>
            <option value="local_first">Local first</option>
            <option value="cloud_first">Cloud first</option>
            <option value="privacy_lock">Privacy lock (local only)</option>
          </select>
        </label>
        <div className={settingsStack}>
          <label className={toggleLabel}><input type="checkbox" checked={draft.hybrid.embeddings_local} onChange={event => updateHybrid({ embeddings_local: event.target.checked })} /> Route embeddings to local models first</label>
          <label className={toggleLabel}><input type="checkbox" checked={draft.hybrid.sensitive_tasks_local} onChange={event => updateHybrid({ sensitive_tasks_local: event.target.checked })} /> Force sensitive/high-sensitivity tasks local</label>
        </div>
      </div>
      <div className={settingsStack}>
        <p className={settingsNote}>Treat additional providers as local endpoints (for example a loopback LiteLLM or LM Studio router):</p>
        <div className={settingsRow}>
          {(configuredProviders.length ? configuredProviders : providers.slice(0, 12)).map(provider => {
            const checked = draft.hybrid.local_providers.includes(provider.id);
            return <label key={provider.id} className={toggleLabel}>
              <input type="checkbox" checked={checked} onChange={event => updateHybrid({ local_providers: event.target.checked ? [...new Set([...draft.hybrid.local_providers, provider.id])] : draft.hybrid.local_providers.filter(id => id !== provider.id) })} />
              {provider.label}
            </label>;
          })}
        </div>
      </div>
    </section>

    <section className={settingsPanel} aria-label="Per-task spending budgets">
      <h2 className={settingsHeading}>Per-task spending budgets</h2>
      <p className={settingsNote}>USD caps apply per owner and task category. When a cap is reached, choose warn, automatic downgrade to cheaper/local models, or a hard stop.</p>
      <div className={settingsRow}>
        <label className={toggleLabel}><input type="checkbox" checked={draft.budgets.enabled} onChange={event => updateBudgets({ enabled: event.target.checked })} /> Enable budgets</label>
        <label className={toggleLabel}>Default cap (USD) <input type="number" min={0} step={0.01} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:100px]`} value={draft.budgets.default_cap_usd} onChange={event => updateBudgets({ default_cap_usd: Math.max(0, Number(event.target.value) || 0) })} /></label>
        <label className={toggleLabel}>Warn % <input type="number" min={1} max={100} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:80px]`} value={draft.budgets.warn_percent} onChange={event => updateBudgets({ warn_percent: Math.max(1, Math.min(100, Number(event.target.value) || 1)) })} /></label>
        <label className={toggleLabel}>Action <select className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:auto]`} value={draft.budgets.action} onChange={event => updateBudgets({ action: event.target.value as BudgetRule['action'] })}><option value="warn">Warn</option><option value="downgrade">Downgrade model</option><option value="stop">Hard stop</option></select></label>
        <label className={toggleLabel}>Period <select className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:auto]`} value={draft.budgets.period} onChange={event => updateBudgets({ period: event.target.value as BudgetRule['period'] })}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="total">Total</option></select></label>
      </div>
      <div className={settingsStack}>
        {taskRules.map(([task, rule]) => {
          const status = statusFor(task);
          return <div key={task} className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:minmax(110px,1fr)_repeat(3,minmax(86px,110px))] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[min-width:0]">
            <div>
              <strong className="[&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[text-transform:capitalize]">{task}</strong>
              {status && <div className={settingsNote}>${status.spent_usd.toFixed(4)} spent · {status.percent}% used</div>}
              {status && <div className="[&:where(*,#tw-sheet-style)]:[height:4px] [&:where(*,#tw-sheet-style)]:[margin-top:4px] [&:where(*,#tw-sheet-style)]:[border-radius:99px] [&:where(*,#tw-sheet-style)]:[background:#24242a] [&:where(*,#tw-sheet-style)]:[overflow:hidden]"><div style={{ width: `${Math.min(100, status.percent)}%`, height: '100%', background: percentColor(status.percent, status.state) }} /></div>}
            </div>
            <label className={settingsNote}>Cap $<input aria-label={`${task} cap`} type="number" min={0} step={0.01} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[margin-top:3px]`} value={rule.cap_usd} onChange={event => updateBudgets({ tasks: { ...draft.budgets.tasks, [task]: { ...rule, cap_usd: Math.max(0, Number(event.target.value) || 0) } } })} /></label>
            <label className={settingsNote}>Action<select aria-label={`${task} budget action`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[margin-top:3px]`} value={rule.action} onChange={event => updateBudgets({ tasks: { ...draft.budgets.tasks, [task]: { ...rule, action: event.target.value as BudgetRule['action'] } } })}><option value="warn">Warn</option><option value="downgrade">Downgrade</option><option value="stop">Stop</option></select></label>
            <label className={settingsNote}>Period<select aria-label={`${task} budget period`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[margin-top:3px]`} value={rule.period} onChange={event => updateBudgets({ tasks: { ...draft.budgets.tasks, [task]: { ...rule, period: event.target.value as BudgetRule['period'] } } })}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="total">Total</option></select></label>
          </div>;
        })}
      </div>
    </section>

    <section className={settingsPanel} aria-label="Response cache policy">
      <h2 className={settingsHeading}>Privacy- & revision-aware response cache</h2>
      <p className={settingsNote}>Cache keys include the owner, model, prompt hash, and source IDs with revisions, so edited sources or another owner never reuse stale or leaked output.</p>
      <div className={settingsRow}>
        <label className={toggleLabel}><input type="checkbox" checked={draft.cache.enabled} onChange={event => setDraft(current => current ? { ...current, cache: { ...current.cache, enabled: event.target.checked } } : current)} /> Enable cache</label>
        <label className={toggleLabel}>TTL (seconds) <input type="number" min={0} max={2592000} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:110px]`} value={draft.cache.ttl_seconds} onChange={event => setDraft(current => current ? { ...current, cache: { ...current.cache, ttl_seconds: Math.max(0, Math.min(2592000, Number(event.target.value) || 0)) } } : current)} /></label>
        <label className={toggleLabel}>Max entries <input type="number" min={1} max={100000} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:110px]`} value={draft.cache.max_entries} onChange={event => setDraft(current => current ? { ...current, cache: { ...current.cache, max_entries: Math.max(1, Math.min(100000, Number(event.target.value) || 1)) } } : current)} /></label>
      </div>
    </section>

    <div className={settingsRow}>
      <button type="button" className={settingsPrimary} onClick={() => void save()} disabled={saving}>{saving ? 'Saving policy…' : 'Save routing & budget policy'}</button>
      <button type="button" className={settingsButton} onClick={() => void load(previewTask)} disabled={loading}>Reload</button>
    </div>

    <section className={settingsPanel} aria-label="Routing preview">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Route preview</h2>
        <select aria-label="Preview task" className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[width:auto]`} value={previewTask} onChange={event => void refreshPreview(event.target.value as TaskCategory)}>
          {TASKS.map(task => <option key={task} value={task}>{task}</option>)}
        </select>
      </div>
      {data.preview_error && <p role="status" className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffd28a]`}>{data.preview_error}</p>}
      {data.preview && data.preview.candidates.length > 0 && <div className={settingsStack}>
        {data.preview.candidates.map((candidate, index) => <div key={`${candidate.provider}:${candidate.model}`} className="[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:9px_10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#25252a] [&:where(*,#tw-sheet-style)]:[border-radius:10px] [&:where(*,#tw-sheet-style)]:[background:#0c0c0f]">
          <span className={badge}>#{index + 1}</span>
          <strong className="[&:where(*,#tw-sheet-style)]:[font-size:13px]">{candidate.provider_label} / {candidate.model}</strong>
          <span className={badge}>{candidate.local ? 'local' : 'hosted'}</span>
          <span className={badge}>score {candidate.score}</span>
          <span className={badge}>${candidate.cost_per_million_usd}/M avg</span>
          <span className={badge}>{candidate.circuit.open ? 'circuit open' : candidate.circuit.status}</span>
          <span className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:180px]`}>{candidate.reason}</span>
        </div>)}
        {data.preview.filtered.length > 0 && <p className={settingsNote}>Filtered: {data.preview.filtered.map(item => `${item.provider}/${item.model} (${item.reason})`).join('; ')}</p>}
      </div>}
    </section>

    <section className={settingsPanel} aria-label="Budget status">
      <h2 className={settingsHeading}>Budget status</h2>
      <p className={settingsNote}>Default {data.budget_status.total.period} period: ${data.budget_status.total.spent_usd.toFixed(4)} of ${data.budget_status.total.cap_usd} cap ({data.budget_status.total.state}). {data.budget_status.enabled ? 'Budgets are enforced.' : 'Budgets are currently disabled.'}</p>
      {data.budget_status.recent.length > 0 ? <pre className={preStyle}>{data.budget_status.recent.slice(0, 8).map(item => `${new Date(item.at).toLocaleString()} · ${item.task} · ${item.provider}/${item.model} · $${item.cost_usd.toFixed(5)} · ${item.source}`).join('\n')}</pre> : <p className={settingsNote}>No spend recorded yet for this owner.</p>}
    </section>
  </div>;
}
