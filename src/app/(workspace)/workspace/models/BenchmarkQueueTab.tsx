'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SettingsError, SettingsLoading, jsonPost, settingsButton, settingsHeading, settingsInput, settingsNote,
  settingsPanel, settingsPrimary, settingsRequest, settingsRow, settingsStack
} from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';

type ModelOption = { provider: string; provider_label: string; model: string; local: boolean };
type BenchmarkResult = { provider: string; provider_label: string; model: string; ok: boolean; content: string | null; error: string | null; latency_ms: number; input_tokens: number; output_tokens: number; total_tokens: number; estimated_cost_usd: number; local: boolean; quality: { score: number; label: string; notes: string[] }; capabilities: string[]; context_window: number };
type BenchmarkRun = { id: string; ran_at: number; task: string; prompt_preview: string; results: BenchmarkResult[]; winner: { provider: string; model: string; score: number; latency_ms: number } | null; summary: { models: number; succeeded: number; failed: number; fastest: { provider: string; model: string; latency_ms: number } | null; cheapest: { provider: string; model: string; estimated_cost_usd: number } | null; best_quality: { provider: string; model: string; score: number } | null } };
type QueueJob = { id: string; task: string; provider: string | null; model: string | null; prompt_preview: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'paused'; progress: number; partial: string; result: { content?: string; provider?: string; model?: string; cached?: boolean; latency_ms?: number; estimated_cost_usd?: number; resumed?: boolean } | null; error: string | null; attempts: number; resumable: boolean; created_at: number; updated_at: number };

const badge = '[&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:3px_7px] [&:where(*,#tw-sheet-style)]:[border-radius:999px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#2d2d33] [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#b7b7c0]';
const preStyle = `${settingsNote} [&:where(*,#tw-sheet-style)]:[max-height:200px] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[padding:10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#08080a] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[white-space:pre-wrap]`;
const TASKS = ['chat', 'smartnotes', 'research', 'exams', 'study', 'automation'] as const;
const statusColor = (status: string) => status === 'completed' ? '#8fe3b0' : status === 'running' ? '#a9c2ff' : status === 'failed' ? '#ff9b9b' : status === 'cancelled' ? '#ffd28a' : '#b7b7c0';

export function BenchmarkQueueTab() {
  const { toast } = useWorkspace();
  const [options, setOptions] = useState<ModelOption[]>([]);
  const [prompt, setPrompt] = useState('Explain photosynthesis in 3 concise study points with one exam-style example.');
  const [topic, setTopic] = useState('Photosynthesis');
  const [task, setTask] = useState<typeof TASKS[number]>('study');
  const [rows, setRows] = useState<Array<{ provider: string; model: string }>>([{ provider: '', model: '' }, { provider: '', model: '' }]);
  const [run, setRun] = useState<BenchmarkRun | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; ran_at: number; task: string; prompt_preview: string; winner: { model?: string; model_id?: string } | null }>>([]);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [benchmarkError, setBenchmarkError] = useState('');

  const [jobs, setJobs] = useState<QueueJob[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState('');
  const [queueBusy, setQueueBusy] = useState('');
  const [queuePrompt, setQueuePrompt] = useState('Summarize the key ideas of cell respiration for a quick revision.');
  const [queueTopic, setQueueTopic] = useState('Cell respiration');
  const [queueTask, setQueueTask] = useState<typeof TASKS[number]>('study');

  useEffect(() => {
    void settingsRequest<{ providers: Array<{ id: string; label: string; configured: boolean; defaultModel: string | null; models?: Array<{ id: string }> }> }>('/api/v1/models', 'Could not load models.')
      .then(async summary => {
        const discovered: ModelOption[] = [];
        const parsed = await settingsRequest<{ models: Array<{ provider: string; provider_label: string; model: string; local: boolean }> }>('/api/v1/providers/capabilities', 'Could not load capabilities.').catch(() => null);
        if (parsed?.models?.length) {
          for (const model of parsed.models.slice(0, 60)) discovered.push({ provider: model.provider, provider_label: model.provider_label, model: model.model, local: model.local });
        } else {
          for (const provider of (summary.providers || []).filter(item => item.configured)) {
            if (provider.defaultModel) discovered.push({ provider: provider.id, provider_label: provider.label, model: provider.defaultModel, local: provider.id === 'ollama' || provider.id === 'rapidmlx' });
          }
        }
        const unique = discovered.filter((item, index) => discovered.findIndex(other => other.provider === item.provider && other.model === item.model) === index);
        setOptions(unique);
        if (unique.length >= 2) setRows([{ provider: unique[0].provider, model: unique[0].model }, { provider: unique[1].provider, model: unique[1].model }]);
        else if (unique.length === 1) setRows([{ provider: unique[0].provider, model: unique[0].model }, { provider: '', model: '' }]);
      })
      .catch(() => {});
    void settingsRequest<{ runs: Array<{ id: string; ran_at: number; task: string; prompt_preview: string; winner: { provider?: string; model?: string } | null }> }>('/api/v1/providers/benchmark', 'Could not load benchmark history.')
      .then(result => setHistory(result.runs || []))
      .catch(() => {});
  }, []);

  const loadQueue = useCallback(async () => {
    try {
      const result = await settingsRequest<{ jobs: QueueJob[]; counts: Record<string, number> }>('/api/v1/queue', 'Could not load generation queue.');
      setJobs(result.jobs || []);
      setCounts(result.counts || {});
      setQueueError('');
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Could not load generation queue.');
    } finally { setQueueLoading(false); }
  }, []);

  useEffect(() => { void loadQueue(); }, [loadQueue]);
  const active = jobs.some(job => job.status === 'queued' || job.status === 'running');
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => { void loadQueue(); }, 1800);
    return () => clearInterval(timer);
  }, [active, loadQueue]);

  async function runBenchmark() {
    if (benchmarkBusy) return;
    setBenchmarkBusy(true);
    setBenchmarkError('');
    try {
      const models = rows.filter(row => row.provider && row.model).map(row => ({ provider: row.provider, model: row.model }));
      if (models.length < 2) throw new Error('Select at least two models to compare.');
      if (!prompt.trim()) throw new Error('Enter a study prompt.');
      const result = await settingsRequest<BenchmarkRun>('/api/v1/providers/benchmark', 'Benchmark failed.', jsonPost({ prompt, topic: topic.trim() || prompt, task, models }));
      setRun(result);
      setHistory(current => [{ id: result.id, ran_at: result.ran_at, task: result.task, prompt_preview: result.prompt_preview, winner: result.winner }, ...current].slice(0, 8));
      toast('Benchmark completed.');
    } catch (err) {
      setBenchmarkError(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally { setBenchmarkBusy(false); }
  }

  async function enqueue() {
    if (queueBusy) return;
    setQueueBusy('enqueue');
    setQueueError('');
    try {
      if (!queuePrompt.trim()) throw new Error('Enter a prompt to queue.');
      await settingsRequest<QueueJob>('/api/v1/queue', 'Could not enqueue generation.', jsonPost({ prompt: queuePrompt, topic: queueTopic, task: queueTask }));
      await loadQueue();
      toast('Generation queued.');
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Could not enqueue generation.');
    } finally { setQueueBusy(''); }
  }

  async function jobAction(id: string, action: 'cancel' | 'retry' | 'resume' | 'delete') {
    if (queueBusy) return;
    setQueueBusy(`${action}-${id}`);
    setQueueError('');
    try {
      if (action === 'delete') await settingsRequest(`/api/v1/queue/${encodeURIComponent(id)}`, 'Could not delete job.', { method: 'DELETE' });
      else await settingsRequest<QueueJob>(`/api/v1/queue/${encodeURIComponent(id)}`, `Could not ${action} job.`, jsonPost({ action }));
      await loadQueue();
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Queue action failed.');
    } finally { setQueueBusy(''); }
  }

  async function processNow() {
    if (queueBusy) return;
    setQueueBusy('process');
    setQueueError('');
    try {
      await settingsRequest('/api/v1/queue/process', 'Queue processing failed.', jsonPost({ limit: 4 }));
      await loadQueue();
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Queue processing failed.');
    } finally { setQueueBusy(''); }
  }

  return <div className={settingsStack}>
    <section className={settingsPanel} aria-label="Model benchmarking playground">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Model benchmarking playground</h2>
        <span className={badge}>2–4 models</span>
      </div>
      <p className={settingsNote}>Run the same study prompt side-by-side and compare latency, tokens, estimated cost, and a deterministic output-quality rubric.</p>
      <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Study prompt<textarea className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[min-height:84px] [&:where(*,#tw-sheet-style)]:[resize:vertical]`} value={prompt} onChange={event => setPrompt(event.target.value)} /></label>
      <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Topic / user message<input className={settingsInput} value={topic} onChange={event => setTopic(event.target.value)} /></label>
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Task category<select className={settingsInput} value={task} onChange={event => setTask(event.target.value as typeof task)}>{TASKS.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
      </div>
      <div className={settingsStack}>
        {rows.map((row, index) => {
          const value = `${row.provider}::${row.model}`;
          return <div key={index} className={settingsRow}>
            <span className={badge}>Model {index + 1}</span>
            <select aria-label={`Benchmark model ${index + 1}`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:220px]`} value={value} onChange={event => {
              const [provider, model] = event.target.value.split('::');
              setRows(current => current.map((item, i) => i === index ? { provider: provider || '', model: model || '' } : item));
            }}>
              <option value="::">Select a configured model</option>
              {options.map(option => <option key={`${option.provider}::${option.model}`} value={`${option.provider}::${option.model}`}>{option.provider_label} / {option.model}{option.local ? ' · local' : ''}</option>)}
            </select>
            {rows.length > 2 && <button type="button" className={settingsButton} onClick={() => setRows(current => current.filter((_, i) => i !== index))}>Remove</button>}
          </div>;
        })}
        <div className={settingsRow}>
          <button type="button" className={settingsButton} disabled={rows.length >= 4} onClick={() => setRows(current => [...current, { provider: '', model: '' }])}>Add model (max 4)</button>
          <button type="button" className={settingsPrimary} disabled={benchmarkBusy} onClick={() => void runBenchmark()}>{benchmarkBusy ? 'Running benchmark…' : 'Run benchmark'}</button>
        </div>
        {options.length === 0 && !benchmarkBusy && <p className={settingsNote}>No configured models discovered yet. Configure a provider in the Providers tab first.</p>}
        <SettingsError error={benchmarkError} />
      </div>
      {run && <div className={settingsStack}>
        <div className={settingsRow}>
          {run.winner && <span className={badge} style={{ color: '#8fe3b0' }}>Winner: {run.winner.provider}/{run.winner.model} · quality {run.winner.score}</span>}
          <span className={badge}>{run.summary.succeeded}/{run.summary.models} succeeded</span>
          {run.summary.fastest && <span className={badge}>Fastest: {run.summary.fastest.model} ({run.summary.fastest.latency_ms} ms)</span>}
          {run.summary.cheapest && <span className={badge}>Cheapest: ${run.summary.cheapest.estimated_cost_usd.toFixed(5)}</span>}
        </div>
        <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
          {run.results.map(result => <article key={`${result.provider}:${result.model}`} className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:6px] [&:where(*,#tw-sheet-style)]:[padding:10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:10px] [&:where(*,#tw-sheet-style)]:[background:#0c0c0f] [&:where(*,#tw-sheet-style)]:[min-width:0]">
            <div className={settingsRow}>
              <strong className="[&:where(*,#tw-sheet-style)]:[font-size:13px]">{result.provider_label} / {result.model}</strong>
              <span className={badge}>{result.local ? 'local' : 'hosted'}</span>
            </div>
            {result.ok ? <div className={settingsRow}>
              <span className={badge} style={{ color: result.quality.score >= 70 ? '#8fe3b0' : result.quality.score >= 45 ? '#ffd28a' : '#ff9b9b' }}>{result.quality.label} · {result.quality.score}/100</span>
              <span className={badge}>{result.latency_ms} ms</span>
              <span className={badge}>{result.total_tokens} tok</span>
              <span className={badge}>${result.estimated_cost_usd.toFixed(5)}</span>
            </div> : <p className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="alert">{result.error}</p>}
            {result.ok && result.content && <pre className={preStyle}>{result.content.slice(0, 3000)}</pre>}
            {result.quality.notes.length > 0 && <p className={settingsNote}>{result.quality.notes.join(' · ')}</p>}
          </article>)}
        </div>
      </div>}
      {history.length > 0 && <div className={settingsStack}>
        <h3 className={settingsNote}>Recent benchmark runs</h3>
        {history.slice(0, 5).map(item => <div key={item.id} className={settingsRow}>
          <span className={badge}>{new Date(item.ran_at).toLocaleString()}</span>
          <span className={badge}>{item.task}</span>
          {item.winner && <span className={badge}>winner: {(item.winner as { provider?: string; model?: string }).provider}/{(item.winner as { model?: string }).model}</span>}
          <span className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:160px]`}>{item.prompt_preview}</span>
        </div>)}
      </div>}
    </section>

    <section className={settingsPanel} aria-label="Generation queue">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Generation queue</h2>
        <span className={badge}>{counts.queued || 0} queued</span>
        <span className={badge}>{counts.running || 0} running</span>
        <span className={badge}>{counts.completed || 0} completed</span>
        <button type="button" className={settingsButton} onClick={() => void processNow()} disabled={!!queueBusy}>{queueBusy === 'process' ? 'Processing…' : 'Process queued jobs'}</button>
        <button type="button" className={settingsButton} onClick={() => void loadQueue()} disabled={queueLoading}>Refresh</button>
      </div>
      <p className={settingsNote}>Persistent SQLite-backed jobs survive restarts. Cancel aborts an active generation while keeping partial output; Resume continues from the saved partial; Retry starts a fresh attempt.</p>
      <div className={settingsStack}>
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Queue prompt (system / instruction)<textarea className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[min-height:72px] [&:where(*,#tw-sheet-style)]:[resize:vertical]`} value={queuePrompt} onChange={event => setQueuePrompt(event.target.value)} /></label>
        <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
          <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Topic / user message<input className={settingsInput} value={queueTopic} onChange={event => setQueueTopic(event.target.value)} /></label>
          <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Task<select className={settingsInput} value={queueTask} onChange={event => setQueueTask(event.target.value as typeof queueTask)}>{TASKS.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
        </div>
        <div className={settingsRow}>
          <button type="button" className={settingsPrimary} onClick={() => void enqueue()} disabled={!!queueBusy || !queuePrompt.trim()}>{queueBusy === 'enqueue' ? 'Enqueuing…' : 'Enqueue generation'}</button>
        </div>
        <SettingsError error={queueError} retry={() => { void loadQueue(); }} />
        {queueLoading && !jobs.length && <SettingsLoading>Loading queue…</SettingsLoading>}
        {!queueLoading && !jobs.length && <p className={settingsNote}>No generation jobs yet.</p>}
        {jobs.map(job => <article key={job.id} className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[padding:11px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:11px] [&:where(*,#tw-sheet-style)]:[background:#0c0c0f]">
          <div className={settingsRow}>
            <span className={badge} style={{ color: statusColor(job.status) }}>{job.status}</span>
            <span className={badge}>{job.task}</span>
            <span className={badge}>attempts {job.attempts}</span>
            <span className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:200px]`}>{job.prompt_preview}</span>
            {(job.status === 'queued' || job.status === 'running') && <button type="button" className={settingsButton} disabled={!!queueBusy} onClick={() => void jobAction(job.id, 'cancel')}>Cancel</button>}
            {(job.status === 'cancelled' || job.status === 'failed' || job.status === 'paused') && <button type="button" className={settingsButton} disabled={!!queueBusy} onClick={() => void jobAction(job.id, 'resume')}>Resume</button>}
            {(job.status === 'failed' || job.status === 'cancelled' || job.status === 'completed') && <button type="button" className={settingsButton} disabled={!!queueBusy} onClick={() => void jobAction(job.id, 'retry')}>Retry</button>}
            {job.status !== 'running' && <button type="button" className={settingsButton} disabled={!!queueBusy} onClick={() => void jobAction(job.id, 'delete')}>Delete</button>}
          </div>
          {(job.status === 'running' || job.status === 'queued') && <div className="[&:where(*,#tw-sheet-style)]:[height:4px] [&:where(*,#tw-sheet-style)]:[border-radius:99px] [&:where(*,#tw-sheet-style)]:[background:#24242a] [&:where(*,#tw-sheet-style)]:[overflow:hidden]"><div style={{ width: `${Math.max(4, Math.min(100, job.progress * 100))}%`, height: '100%', background: '#7c8fc4' }} /></div>}
          {job.status !== 'completed' && job.partial && <pre className={preStyle}>{job.partial.slice(-2000)}</pre>}
          {job.result?.content && <div className={settingsStack}>
            <div className={settingsRow}>
              {job.result.provider && <span className={badge}>{job.result.provider}/{job.result.model}</span>}
              {job.result.cached && <span className={badge}>cached</span>}
              {job.result.resumed && <span className={badge}>resumed</span>}
              {typeof job.result.latency_ms === 'number' && <span className={badge}>{job.result.latency_ms} ms</span>}
              {typeof job.result.estimated_cost_usd === 'number' && <span className={badge}>${job.result.estimated_cost_usd.toFixed(5)}</span>}
            </div>
            <pre className={preStyle}>{job.result.content.slice(0, 4000)}</pre>
          </div>}
          {job.error && <p className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="status">{job.error}</p>}
        </article>)}
      </div>
    </section>
  </div>;
}
