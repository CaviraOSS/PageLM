'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { setup_providers, discover_setup_models } from '../../../modules/llm/setup';
import type { list_models, provider_summaries } from '../../../modules/llm/models';
import type { tts_settings } from '../../../modules/audio/tts_settings';
import type { audio_catalog, audio_provider_summaries } from '../../../modules/audio/catalog';
import type { tasks_overview, task_view } from '../../../modules/llm/task-router';
import { Icon } from './Icon';
import { useWorkspace } from './WorkspaceProvider';
import { Card } from './ui-kit/components/motion/card';
import { Tabs, TabsList, TabsTrigger } from './ui-kit/components/motion/tabs';
import { Input } from './ui-kit/components/wensity/input';
import { Switch } from './ui-kit/components/wensity/switch';
import { Button } from './ui-kit/components/wensity/button';
import { Alert } from './ui-kit/components/wensity/alert';
import { Badge } from './ui-kit/components/wensity/badge';
import { EmptyState } from './ui-kit/components/wensity/empty-state';
import { Spinner } from './ui-kit/components/wensity/spinner';
import { StatusPill } from './ui-kit/components/orbui/status-pill';

type TextProvider = ReturnType<typeof setup_providers>[number];
type SpeechSettings = ReturnType<typeof tts_settings>;
type SpeechProvider = SpeechSettings['providers'][number];
type AudioCatalog = Awaited<ReturnType<typeof audio_catalog>>;
type ModelCatalog = AudioCatalog | Awaited<ReturnType<typeof list_models>>;
type ModelSummary = Omit<ReturnType<typeof provider_summaries>, 'providers'> & {
  providers: (ReturnType<typeof provider_summaries>['providers'][number] | ReturnType<typeof audio_provider_summaries>[number])[];
};
type ProviderMark = Pick<TextProvider, 'id' | 'label' | 'logo' | 'accent'>;
type ProviderOption = ProviderMark & { text?: TextProvider; audio?: SpeechProvider; description: string; configured: boolean };
type SetupResult = { model: string; provider: string; setupRequired: boolean };

const modelsUrl = '/api/v1/models';
const speechUrl = '/api/v1/tts';
const tasksUrl = '/api/v1/tasks';
export const settingsStack = '[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:12px] [&:where(*,#tw-sheet-style)]:[min-width:0]';
export const settingsRow = '[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:8px]';
export const settingsPanel = `${settingsStack} [&:where(*,#tw-sheet-style)]:[border:1px_solid_#252525] [&:where(*,#tw-sheet-style)]:[border-radius:16px] [&:where(*,#tw-sheet-style)]:[padding:clamp(12px,2vw,18px)] [&:where(*,#tw-sheet-style)]:[background:#080808] [&:where(*,#tw-sheet-style)]:[overflow-wrap:anywhere]`;
export const settingsHeading = '[&:where(*,#tw-sheet-style)]:[margin:0] [&:where(*,#tw-sheet-style)]:[font-size:16px] [&:where(*,#tw-sheet-style)]:[color:#f5f5f5]';
export const settingsNote = '[&:where(*,#tw-sheet-style)]:[margin:0] [&:where(*,#tw-sheet-style)]:[color:#a8a8ad] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[line-height:1.45] [&:where(*,#tw-sheet-style)]:[overflow-wrap:anywhere]';
export const settingsInput = '[&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0] [&:where(*,#tw-sheet-style)]:[box-sizing:border-box] [&:where(*,#tw-sheet-style)]:[min-height:42px] [&:where(*,#tw-sheet-style)]:[padding:8px_10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#252525] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#050506] [&:where(*,#tw-sheet-style)]:[color:#f5f5f5] [&:where(*,#tw-sheet-style):focus-visible]:[outline:2px_solid_#d0d0d0]';
export const settingsButton = 'action secondary [&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:center] [&:where(*,#tw-sheet-style)]:[gap:7px] [&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style)]:[padding:7px_12px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#252525] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#0d0d0d] [&:where(*,#tw-sheet-style)]:[color:#f5f5f5] [&:where(*,#tw-sheet-style)[aria-pressed=true]]:[border-color:#3f3f3f] [&:where(*,#tw-sheet-style)[aria-pressed=true]]:[background-color:#1a1a1a] [&:where(*,#tw-sheet-style):hover:not(:disabled)]:[background:#1c1c1c] [&:where(*,#tw-sheet-style):focus-visible]:[outline:2px_solid_#d0d0d0] [&:where(*,#tw-sheet-style):disabled]:[opacity:.55]';
export const settingsPrimary = `${settingsButton} [&:where(*,#tw-sheet-style)]:[border-color:#4a4a4a]! [&:where(*,#tw-sheet-style)]:[background-color:#202020]! [&:where(*,#tw-sheet-style):hover:not(:disabled)]:[background-color:#282828]!`;
const settingsGrid = '[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[min-width:0]';
const fieldGrid = `${settingsGrid} [&:where(*,#tw-sheet-style)]:[align-items:start]`;
const scrollList = '[&:where(*,#tw-sheet-style)]:[max-height:236px] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain] [&:where(*,#tw-sheet-style)]:[padding:3px]';
const settingsField = '[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:6px] [&:where(*,#tw-sheet-style)]:[min-width:0] [&:where(*,#tw-sheet-style)]:[color:#e4e4e4] [&:where(*,#tw-sheet-style)]:[font-size:13px]';
const errorStyle = `${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#e8b4ae]`;

export const jsonPost = (data: object): RequestInit => ({
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
});

export async function settingsRequest<T>(url: string, fallback: string, init?: RequestInit, credentials: string[] = []): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    let message = typeof payload?.message === 'string' ? payload.message : fallback;
    for (const key of credentials) {
      if (key.trim() && (message.includes(key.trim()) || message.includes(encodeURIComponent(key.trim())))) message = fallback;
    }
    throw new Error(message);
  }
  return (payload.data ?? payload) as T;
}

export function useSettingsResource<T>(url: string | null, fallback: string, refreshOnModelChange = false) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ url: string; revision: number; data?: T; error?: string }>();
  const current = result?.url === url ? result : undefined;
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!url || !refreshOnModelChange) return;
    window.addEventListener(modelSettingsChanged, refresh);
    return () => window.removeEventListener(modelSettingsChanged, refresh);
  }, [url, refreshOnModelChange, refresh]);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    void settingsRequest<T>(url, fallback, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ url, revision, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult(previous => ({
        url, revision, error: error.message, data: previous?.url === url ? previous?.data : undefined,
      }));
    });
    return () => controller.abort();
  }, [url, fallback, revision]);
  return {
    data: current?.data,
    error: current?.revision === revision ? current.error : undefined,
    loading: !!url && current?.revision !== revision,
    refresh,
    replace: (data: T) => { if (url) setResult({ url, revision, data }); },
  };
}

export function SettingsLoading({ children }: { children: ReactNode }) {
  const label = typeof children === 'string' ? children : 'Loading';
  return <div className={`inline-loading pixel-loader ${settingsRow}`} role="status">
    <StatusPill size="sm" active label={label} className="pui-settings-loading"
      icon={<Spinner size="sm" variant="ring" tone="neutral" />} />
  </div>;
}

export function SettingsError({ error, retry }: { error?: string; retry?: () => void }) {
  return error ? <Alert variant="error" density="compact" title={<span className={errorStyle}>{error}</span>}
    action={retry ? <Button type="button" variant="outline" size="sm" onClick={retry}>Retry</Button> : undefined} /> : null;
}

function ProviderBadge({ provider }: { provider: ProviderMark }) {
  const [failed, setFailed] = useState(false);
  const logo = /^\/provider-logos\/[a-z0-9.-]+$/i.test(provider.logo) ? provider.logo : null;
  const accent = /^#[0-9a-f]{6}$/i.test(provider.accent) ? provider.accent : '#b2b2b2';
  return <span data-brand={provider.id} aria-hidden="true" className="setup-provider-mark [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[flex:none] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[width:32px] [&:where(*,#tw-sheet-style)]:[height:32px] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#202026]" style={{ color: accent }}>
    {logo && !failed
      ? <img src={logo} alt="" width={19} height={19} onError={() => setFailed(true)} />
      : <span className="setup-provider-fallback">{provider.label.slice(0, 2).toUpperCase()}</span>}
  </span>;
}

function SearchField({ label, value, change, initialFocus }: { label: string; value: string; change: (value: string) => void; initialFocus?: boolean }) {
  return <Input className="setup-provider-search" inputClassName="setup-provider-filter" inputSize="sm" type="search"
    aria-label={label} placeholder={label} autoComplete="off" value={value} onChange={event => change(event.target.value)}
    leftIcon={<Icon name="search" size={15} />} data-initial-focus={initialFocus || undefined} />;
}

function ProviderChoices({ providers, selected, select, catalogId }: {
  providers: ProviderOption[]; selected: string; select: (id: string) => void; catalogId: string;
}) {
  const name = useId();
  const [search, setSearch] = useState('');
  const unique = [...new Map(providers.map(provider => [provider.id, provider])).values()];
  const visible = unique.filter(provider => `${provider.label} ${provider.id} ${provider.description}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <section id={catalogId} className={`setup-section ${settingsPanel}`} aria-label="Choose a provider">
    <div className={settingsRow}>
      <h3 className={settingsHeading}>Choose a provider</h3>
      <span className={`setup-panel-chip ${settingsNote}`}>{visible.length} of {unique.length}</span>
    </div>
    <SearchField label="Search providers" value={search} change={setSearch} />
    <div className={`setup-provider-grid ${settingsGrid} ${scrollList}`} role="radiogroup" aria-label="Providers">
      {visible.map(provider => <Card key={provider.id} interactive selected={provider.id === selected}
        className="setup-provider-card [&:where(*,#tw-sheet-style)]:[padding:0] [&:where(*,#tw-sheet-style)]:[gap:0]">
        <label className="setup-provider [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[min-width:0] [&:where(*,#tw-sheet-style)]:[padding:8px] [&:where(*,#tw-sheet-style)]:[cursor:pointer]">
          <input type="radio" className="[&:where(*,#tw-sheet-style)]:[position:absolute] [&:where(*,#tw-sheet-style)]:[width:1px] [&:where(*,#tw-sheet-style)]:[height:1px] [&:where(*,#tw-sheet-style)]:[opacity:0]" name={name} checked={provider.id === selected} onChange={() => select(provider.id)} />
          <ProviderBadge provider={provider} />
          <span className="[&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:0]">
            <strong>{provider.label}</strong><br />
            <span className={settingsNote}>{provider.description}</span>
          </span>
          <Badge variant="neutral" size="sm" radius="pill">
            {provider.configured ? 'Ready' : 'Needs setup'}
          </Badge>
          {provider.id === selected && <span className="setup-provider-check"><Icon name="check" size={14} /></span>}
        </label>
      </Card>)}
    </div>
    {!visible.length && <EmptyState title="No providers match your search." description="Try a different provider name or clear the search." className="setup-empty-state" />}
  </section>;
}

export function mergeProviders(text: TextProvider[], audio: SpeechProvider[]): ProviderOption[] {
  const entries = new Map<string, ProviderOption>(text.map(item => [item.id, {
    ...item, text: item, description: 'Chat & models',
  }]));
  for (const item of audio) {
    const id = item.id === 'eleven' ? 'elevenlabs' : item.id;
    const previous = entries.get(id);
    entries.set(id, {
      ...(previous ?? item), id, audio: item,
      configured: !!(previous?.configured || item.configured),
      description: previous?.text ? 'Chat & models · Podcast audio' : 'Podcast audio',
    });
  }
  return [...entries.values()];
}

export const modelSettingsChanged = 'pagelm-model-settings-changed';

function notifyModelSettingsChanged() {
  window.dispatchEvent(new Event(modelSettingsChanged));
}

function SwitchModelList({ provider, onSelect, filter = '', manage = false, enabled = true }: {
  provider: string; onSelect?: () => void; filter?: string; manage?: boolean; enabled?: boolean;
}) {
  const { toast } = useWorkspace();
  const resource = useSettingsResource<ModelCatalog>(enabled ? `${modelsUrl}?provider=${encodeURIComponent(provider)}` : null, 'Could not load models.', true);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const [manual, setManual] = useState('');
  const data = resource.data;
  const audio = !!data && 'capability' in data;
  const rows = data?.models.filter(item => `${item.name ?? ''} ${item.id}`.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];

  async function change(action: 'select' | 'add' | 'remove', model: string) {
    if (pending.current || !model.trim()) return;
    pending.current = true;
    setBusy(true);
    setError('');
    const fallback = action === 'add' ? 'Could not add that model.' : action === 'remove' ? 'Could not remove that model.' : 'Could not select that model.';
    try {
      if (action === 'remove') await settingsRequest(`${modelsUrl}/manual?${new URLSearchParams({ provider, model })}`, fallback, { method: 'DELETE' });
      else await settingsRequest(action === 'add' ? `${modelsUrl}/manual` : modelsUrl, fallback, jsonPost({ provider, model }));
      if (action === 'add') setManual('');
      notifyModelSettingsChanged();
      toast(action === 'add' ? 'Model added.' : action === 'remove' ? 'Manual model removed.' : 'Active model updated.');
      if (action === 'select' && onSelect) onSelect();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <section className={manage ? settingsPanel : settingsStack} aria-label="Available models">
    {manage && <div className={settingsRow}>
      <h3 className={settingsHeading}>Available models</h3>
      <Button type="button" variant="outline" size="sm" disabled={!enabled || busy || resource.loading} onClick={resource.refresh}>Refresh models</Button>
    </div>}
    {resource.loading && <SettingsLoading>Fetching models…</SettingsLoading>}
    <SettingsError error={resource.error} retry={resource.refresh} />
    <SettingsError error={error} />
    {data?.remoteError && <p className={settingsNote} role="status">Live discovery is unavailable. Showing configured models.</p>}
    {!enabled ? <EmptyState title="Connect this provider to see its models." className="setup-empty-state" />
      : !resource.loading && !resource.error && rows.length === 0 ? <EmptyState
        title={filter ? 'No models match your search.' : 'No models available.'}
        description={filter ? 'Try another name or clear the filter.' : 'Refresh the list or add a model ID manually.'}
        className="setup-empty-state" /> : null}
    {rows.length > 0 && <div className={`setup-model-list ${settingsStack} ${scrollList}`}>
      {rows.map(item => {
        const active = audio ? (item.mode === 'tts' ? data.activeTts : data.activeStt) === item.id : data?.activeModel === item.id && data.activeProvider;
        return <div className={`${settingsRow} setup-model-row`} key={item.id}>
          <Button type="button" variant={active ? 'default' : 'outline'} size="sm" disabled={busy} aria-pressed={active}
            className="setup-model-pick [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[overflow-wrap:anywhere]"
            onClick={() => { if (!active) void change('select', item.id); else onSelect?.(); }}>
            <span>{item.name || item.id}{item.name && item.name !== item.id && <small className={settingsNote}> · {item.id}</small>}</span>
            <Badge variant={active ? 'success' : 'neutral'} size="sm" radius="pill">
              {audio ? (item.mode === 'tts' ? 'Podcast' : 'Transcription') : item.source}{active ? ' · Active' : ''}
            </Badge>
          </Button>
          {manage && !audio && item.source === 'manual' && <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${item.id}`} onClick={() => void change('remove', item.id)}>Remove</Button>}
        </div>;
      })}
    </div>}
    {manage && enabled && provider !== 'elevenlabs' && provider !== 'gradium' && <form className={`${settingsRow} setup-manual-model`} onSubmit={event => { event.preventDefault(); void change('add', manual); }}>
      <div className="[&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:0]">
        <Input type="text" name="model" aria-label="Manual model ID" placeholder="Manual model ID" required maxLength={200}
          inputSize="sm" disabled={busy} value={manual} onChange={event => setManual(event.target.value)} />
      </div>
      <Button variant="outline" size="sm" disabled={busy || !manual.trim()} type="submit">Add model</Button>
    </form>}
  </section>;
}

function SpeechConnection({ provider, active, transcription, onSaved }: {
  provider: SpeechProvider; active: string; transcription: string; onSaved: (result: SpeechSettings) => void;
}) {
  const prefix = useId();
  const form = useRef<HTMLFormElement>(null);
  const pending = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<'saving' | 'discovering' | null>(null);
  const [error, setError] = useState('');
  const [catalog, setCatalog] = useState<AudioCatalog>();
  const dual = provider.id === 'gradium' || provider.id === 'eleven';
  const isAdvanced = (key: string) => provider.id === 'gradium' && !['GRADIUM_API_KEY', 'GRADIUM_VOICE_A', 'GRADIUM_VOICE_B'].includes(key);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(discover: boolean) {
    if (!form.current || pending.current) return;
    const formData = new FormData(form.current);
    const values = Object.fromEntries(provider.fields.map(field => [field.key, String(formData.get(field.key) ?? '')]));
    const credentials = provider.fields.filter(field => field.secret).map(field => values[field.key]);
    const body = discover ? { provider: provider.id, values, discover: true } : {
      provider: provider.id, values, activate: formData.has('activate'), transcription: formData.has('transcription'),
    };
    const fallback = discover ? 'Could not fetch models and voices.' : 'Could not save the speech provider.';
    const controller = new AbortController();
    request.current = controller;
    pending.current = true;
    setBusy(discover ? 'discovering' : 'saving');
    setError('');
    try {
      const init = { ...jsonPost(body), signal: controller.signal };
      if (discover) {
        const result = await settingsRequest<AudioCatalog>(speechUrl, fallback, init, credentials);
        if (!controller.signal.aborted) setCatalog(result);
      } else {
        const result = await settingsRequest<SpeechSettings>(speechUrl, fallback, init, credentials);
        if (!controller.signal.aborted) {
          for (const field of provider.fields.filter(field => field.secret)) {
            const input = form.current?.elements.namedItem(field.key);
            if (input instanceof HTMLInputElement) input.value = '';
          }
          onSaved(result);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : fallback);
    } finally {
      if (!controller.signal.aborted) { pending.current = false; setBusy(null); }
    }
  }

  function renderField(field: SpeechProvider['fields'][number]) {
    const options = /VOICE_[AB]$/.test(field.key) ? catalog?.voices : field.key === 'ELEVEN_TTS_MODEL' || field.key === 'ELEVEN_STT_MODEL'
      ? catalog?.models.filter(item => item.mode === (field.key === 'ELEVEN_TTS_MODEL' ? 'tts' : 'stt')) : undefined;
    const list = options?.length ? `${prefix}-${field.key}` : undefined;
    return <div key={field.key} className={settingsField}>
      <Input label={field.label} inputSize="sm" name={field.key} type={field.secret ? 'password' : 'text'} autoComplete={field.secret ? 'new-password' : 'off'} maxLength={field.max ?? 1000} list={list} defaultValue={field.secret ? '' : provider.values[field.key] ?? ''} placeholder={field.secret && provider.values[`${field.key}Set`] ? 'Saved — leave blank to keep' : field.placeholder} hint={field.hint} disabled={!!busy} onChange={field.secret ? () => setCatalog(undefined) : undefined} />
      {list && <datalist id={list}>{options?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</datalist>}
    </div>;
  }

  return <form ref={form} className={settingsPanel} autoComplete="off" onSubmit={event => { event.preventDefault(); void submit(false); }}>
    <div><h3 className={settingsHeading}>{provider.label} audio</h3><p className={settingsNote}>{provider.description}</p></div>
    <fieldset className={`${settingsStack} [&:where(*,#tw-sheet-style)]:[padding:0] [&:where(*,#tw-sheet-style)]:[margin:0] [&:where(*,#tw-sheet-style)]:[border:0]`} disabled={!!busy}>
      <div className={`setup-field-grid ${fieldGrid}`}>{provider.fields.filter(field => !isAdvanced(field.key)).map(renderField)}</div>
      {provider.fields.some(field => isAdvanced(field.key)) && <details>
        <summary>Advanced options</summary>
        <div className={`setup-field-grid ${fieldGrid}`}>{provider.fields.filter(field => isAdvanced(field.key)).map(renderField)}</div>
      </details>}
      <Switch name="activate" switchSize="sm" defaultChecked={active === provider.id} disabled={!!busy} label="Set as podcast provider on save" />
      {dual && <Switch name="transcription" switchSize="sm" disabled={!!busy} defaultChecked={transcription === (provider.id === 'eleven' ? 'elevenlabs' : provider.id)} label="Set as transcription provider on save" />}
      <div className={settingsRow}>
        {dual && <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={() => void submit(true)}>Fetch models and voices</Button>}
        <Button type="submit" variant="default" size="sm" disabled={!!busy}>Save connection</Button>
      </div>
    </fieldset>
    {busy && <SettingsLoading>{busy === 'saving' ? 'Saving connection…' : 'Fetching models and voices…'}</SettingsLoading>}
    {catalog?.remoteError && <p className={settingsNote} role="status">Some live options were unavailable. You can enter the IDs manually.</p>}
    <SettingsError error={error} />
  </form>;
}

type TaskOverview = Awaited<ReturnType<typeof tasks_overview>>;

function TaskModels() {
  const { toast } = useWorkspace();
  const resource = useSettingsResource<TaskOverview>(tasksUrl, 'Could not load task models.', true);
  const [editing, setEditing] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');

  async function choose(task: task_view, preference?: { provider: string; model: string }) {
    if (pending.current || !resource.data) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const data = await settingsRequest<task_view>(tasksUrl, 'Could not save this task model.', jsonPost(preference ? { task: task.id, ...preference } : { task: task.id, auto: true }));
      resource.replace({ ...resource.data, tasks: resource.data.tasks.map(item => item.id === task.id ? data : item) });
      setEditing('');
      toast('Task model updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this task model.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <section className={settingsPanel} aria-label="Task models">
    <div className={settingsRow}>
      <h3 className={settingsHeading}>Task models</h3>
      <Button type="button" variant="outline" size="sm" disabled={resource.loading || busy} onClick={resource.refresh}>Refresh recommendations</Button>
    </div>
    <p className={settingsNote}>Auto chooses a connected model for each study task and falls back if it fails. Chat uses the model selected in the composer.</p>
    {resource.loading && <SettingsLoading>Finding suitable models…</SettingsLoading>}
    <SettingsError error={resource.error} retry={resource.refresh} />
    <SettingsError error={error} />
    {resource.data?.tasks.map(task => {
      const model = task.preferred || task.recommended;
      const open = editing === task.id;
      const query = filter.trim().toLowerCase();
      return <div className={settingsStack} key={task.id}>
        <div className={settingsRow}>
          <div className="[&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:0]">
            <strong>{task.label}</strong>
            <p className={settingsNote}>{task.preference ? 'Preferred' : 'Auto'} · {model ? `${model.providerLabel} / ${model.model}` : 'No compatible model'}</p>
            {model && <p className={settingsNote}>{model.reason}{model.coolingDown ? ' · Cooling down after recent failures' : ''}</p>}
          </div>
          <Button type="button" variant="outline" size="sm" aria-expanded={open} aria-label={`Change ${task.label} model`} disabled={busy || resource.loading} onClick={() => { setEditing(open ? '' : task.id); setFilter(''); }}>Change</Button>
        </div>
        {open && <div className={settingsStack}>
          <SearchField label={`Search ${task.label} models`} value={filter} change={setFilter} />
          <Button type="button" variant={!task.preference ? 'default' : 'outline'} size="sm" disabled={busy || resource.loading} aria-pressed={!task.preference} onClick={() => void choose(task)}>Auto (recommended)</Button>
          <div className={`${settingsStack} ${scrollList}`}>
            {task.choices.flatMap((group, groupIndex) => group.models.filter(item => `${group.label} ${item.model} ${item.reason}`.toLowerCase().includes(query)).map((item, itemIndex) => {
              const picked = task.preference?.provider === item.provider && task.preference?.model === item.model;
              return <Button key={`${group.provider}/${item.model}/${groupIndex}/${itemIndex}`} variant={picked ? 'default' : 'outline'} size="sm" type="button" disabled={busy || resource.loading} aria-pressed={picked} onClick={() => void choose(task, { provider: item.provider, model: item.model })}>
                {group.label} · {item.model}{item.recommended ? ' · Recommended' : ''}
              </Button>;
            }))}
          </div>
        </div>}
      </div>;
    })}
    {resource.data && <p className={settingsNote}>{resource.data.web ? 'Web research is on.' : 'Web research is off on this server.'}</p>}
  </section>;
}

export function ProviderSettings({ initialProvider, onComplete, setup = false, catalogId = 'settingsProviderCatalog' }: {
  initialProvider?: string; onComplete?: () => void; setup?: boolean; catalogId?: string;
}) {
  const { toast } = useWorkspace();
  const providers = useSettingsResource<{ providers: TextProvider[] }>('/api/v1/setup', 'Could not load provider setup.', !setup);
  const speech = useSettingsResource<SpeechSettings>(setup ? null : speechUrl, 'Could not load speech providers.', true);
  const summary = useSettingsResource<ModelSummary>(setup ? null : modelsUrl, 'Could not load the active model.', true);
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState<'audio' | 'text'>('text');
  const options = mergeProviders(providers.data?.providers ?? [], speech.data?.providers ?? []);
  const preferred = initialProvider === 'eleven' ? 'elevenlabs' : initialProvider;
  const entry = options.find(item => item.id === selected)
    ?? options.find(item => item.id === (preferred || summary.data?.activeProvider || 'openai'))
    ?? options[0];
  const showAudio = !!entry?.audio && (mode === 'audio' || !entry.text);
  const isAudioCatalog = entry?.id === 'gradium' || entry?.id === 'elevenlabs';

  function saveConnection() {
    toast(setup ? 'AI provider connected.' : 'Provider connection saved.');
    onComplete?.();
    notifyModelSettingsChanged();
  }

  return <div className={settingsStack}>
    {!setup && <p className={settingsNote}>Active chat model: {summary.data?.activeProvider ? `${summary.data.providers.find(item => item.id === summary.data?.activeProvider)?.label ?? summary.data.activeProvider} · ${summary.data.activeModel ?? 'Default'}` : 'Environment defaults'}</p>}
    {providers.loading && !providers.data && <SettingsLoading>Loading providers…</SettingsLoading>}
    <SettingsError error={providers.error} retry={providers.refresh} />
    <SettingsError error={speech.error} retry={speech.refresh} />
    <SettingsError error={summary.error} retry={summary.refresh} />
    {options.length ? <ProviderChoices catalogId={catalogId} providers={options} selected={entry?.id ?? ''} select={id => { setSelected(id); setMode('text'); }} /> : setup && onComplete ? <div><Button type="button" variant="ghost" size="sm" onClick={onComplete}>Skip for now</Button></div> : null}
    {entry?.audio && entry.text && <div className="settings-provider-modes" role="group" aria-label="Provider capabilities">
      <Tabs value={showAudio ? 'audio' : 'text'} variant="segment" className="react-settings-tabs"
        onValueChange={value => setMode(value === 'audio' ? 'audio' : 'text')}>
        <TabsList>
          <TabsTrigger value="text">Chat &amp; models</TabsTrigger>
          <TabsTrigger value="audio">Podcast audio</TabsTrigger>
        </TabsList>
      </Tabs>
    </div>}
    {showAudio && entry.audio && speech.data ? <>
      <SpeechConnection key={entry.id} provider={entry.audio} active={speech.data.active} transcription={speech.data.transcription} onSaved={data => {
        speech.replace(data); notifyModelSettingsChanged(); toast('Provider settings saved.');
      }} />
      {isAudioCatalog && <SwitchModelList key={entry.id} provider={entry.id} manage enabled={entry.audio.configured} />}
    </> : entry?.text ? <>
      <ConnectionForm key={entry.id} provider={entry.text} activeModel={summary.data?.activeProvider === entry.id ? summary.data.activeModel : null} setup={setup} onSaved={saveConnection} onComplete={setup ? onComplete : undefined} />
      {!setup && <SwitchModelList key={entry.id} provider={entry.id} manage enabled={entry.text.configured} />}
    </> : null}
    {!setup && <TaskModels />}
  </div>;
}

export function ModelPicker({ onSelect, onManage }: { onSelect?: () => void; onManage?: (provider?: string) => void }) {
  const { openDialog, closeDialog } = useWorkspace();
  const resource = useSettingsResource<ModelSummary>(modelsUrl, 'Could not load providers.');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<string>();
  const query = filter.trim().toLowerCase();
  const providers = (resource.data?.providers ?? []).filter(provider => !('capability' in provider));
  const ordered = [...providers].sort((a, b) => Number(b.selected) - Number(a.selected) || Number(b.configured) - Number(a.configured));
  const open = selected ?? resource.data?.activeProvider ?? ordered[0]?.id;
  const visible = ordered.filter(provider => provider.id === open || `${provider.label} ${provider.id}`.toLowerCase().includes(query));
  const manage = (provider?: string) => { if (onManage) onManage(provider); else openDialog('models'); };

  return <div className={settingsStack}>
    <SearchField label="Search providers or models" value={filter} change={setFilter} initialFocus />
    {resource.loading && <SettingsLoading>Loading providers…</SettingsLoading>}
    <SettingsError error={resource.error} retry={resource.refresh} />
    {visible.map(provider => {
      const expanded = open === provider.id;
      const providerMatches = `${provider.label} ${provider.id}`.toLowerCase().includes(query);
      return <section className={settingsStack} key={provider.id}>
        <Button type="button" variant={expanded ? 'default' : 'outline'} size="sm" className="[&:where(*,#tw-sheet-style)]:[justify-content:flex-start] [&:where(*,#tw-sheet-style)]:[min-height:44px]" aria-expanded={expanded} onClick={() => setSelected(expanded ? '' : provider.id)}>
          <ProviderBadge provider={provider} /><strong>{provider.label}</strong>
          <Badge variant={provider.selected ? 'success' : provider.configured ? 'neutral' : 'warning'} size="sm" radius="pill">
            {provider.selected ? `Active · ${resource.data?.activeModel ?? 'Default'}` : provider.configured ? 'Ready' : 'Needs setup'}
          </Badge>
        </Button>
        {expanded && (provider.configured
          ? <SwitchModelList key={provider.id} provider={provider.id} filter={providerMatches ? '' : filter} onSelect={onSelect ?? closeDialog} />
          : <div className={settingsRow}><p className={settingsNote}>Connect this provider to use its models.</p><Button type="button" variant="outline" size="sm" onClick={() => manage(provider.id)}>Connect in Settings</Button></div>)}
      </section>;
    })}
    {!visible.length && !resource.loading && !resource.error && <EmptyState title="No providers match your search." description="Try a different provider name or clear the search." className="setup-empty-state" />}
    <div><Button type="button" variant="outline" size="sm" onClick={() => manage(open)}>Manage providers</Button></div>
  </div>;
}

export default ProviderSettings;

function ConnectionForm({ provider, activeModel, setup, onSaved, onComplete }: {
  provider: TextProvider; activeModel?: string | null; setup: boolean; onSaved: (result: SetupResult) => void; onComplete?: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const secret = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [model, setModel] = useState<string>();
  const selectedModel = model ?? activeModel ?? provider.modelDefault;
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof discover_setup_models>>>();
  const [busy, setBusy] = useState<'saving' | 'discovering' | null>(null);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(discover: boolean) {
    if (!form.current || pending.current) return;
    const values = new FormData(form.current);
    const apiKey = String(values.get('apiKey') ?? '');
    const baseUrl = provider.baseUrlEnv ? String(values.get('baseUrl') ?? '') : '';
    const body = { provider: provider.id, apiKey, baseUrl };
    const controller = new AbortController();
    request.current = controller;
    pending.current = true;
    setBusy(discover ? 'discovering' : 'saving');
    setError('');
    if (discover) setCatalog(undefined);
    try {
      if (discover) {
        const result = await settingsRequest<Awaited<ReturnType<typeof discover_setup_models>>>('/api/v1/setup/discover', 'Could not fetch available models.', {
          ...jsonPost(body), signal: controller.signal,
        }, [apiKey]);
        if (!controller.signal.aborted) setCatalog(result);
      } else {
        const result = await settingsRequest<SetupResult>('/api/v1/setup', 'Could not save provider setup.', {
          ...jsonPost({ ...body, model: selectedModel }), signal: controller.signal,
        }, [apiKey]);
        if (!controller.signal.aborted) {
          if (secret.current) secret.current.value = '';
          onSaved(result);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Provider request failed. Try again.');
    } finally {
      if (!controller.signal.aborted) { pending.current = false; setBusy(null); }
    }
  }

  return <form ref={form} autoComplete="off" className={`setup-panel ${settingsPanel}`} onSubmit={event => { event.preventDefault(); void submit(false); }}>
    <div className={settingsRow}>
      <ProviderBadge provider={provider} />
      <div><h3 className={settingsHeading}>{provider.label} connection</h3><p className={settingsNote}>{provider.configured ? 'Ready to use' : 'Add credentials and choose a model'}</p></div>
    </div>
    <fieldset className={`${settingsStack} [&:where(*,#tw-sheet-style)]:[padding:0] [&:where(*,#tw-sheet-style)]:[margin:0] [&:where(*,#tw-sheet-style)]:[border:0]`} disabled={!!busy}>
      <div className={`setup-field-grid ${fieldGrid}`}>
        {provider.apiKeyEnv && <div className={settingsField}>
          <Input ref={secret} label="API key" inputSize="sm" type="password" name="apiKey" autoComplete="new-password" required={provider.keyRequired && !provider.configured} maxLength={2000} placeholder={provider.configured ? 'Saved — leave blank to keep' : `Enter ${provider.apiKeyEnv}`} disabled={!!busy} onChange={() => setCatalog(undefined)} />
        </div>}
        {provider.baseUrlEnv && <div className={settingsField}>
          <Input label="Base URL" inputSize="sm" name="baseUrl" type="url" defaultValue={provider.baseUrl} placeholder="Use provider default" hint="Leave blank to use the provider’s default endpoint." disabled={!!busy} onChange={() => setCatalog(undefined)} />
        </div>}
      </div>
      <div className={settingsGrid}>
        <div className={settingsField}>
          <Input label="Model ID" inputSize="sm" name="model" required maxLength={200} value={selectedModel} disabled={!!busy} onChange={event => setModel(event.target.value)} placeholder="Enter a model ID" />
        </div>
        <Button type="button" variant="outline" size="sm" disabled={!!busy} className="[&:where(*,#tw-sheet-style)]:[align-self:end] [&:where(*,#tw-sheet-style)]:[justify-self:start]" onClick={() => void submit(true)}>Fetch models</Button>
      </div>
      {catalog?.models.length ? <div className={`setup-model-list ${settingsStack} ${scrollList}`} aria-label="Discovered models">
        {catalog.models.map((item, index) => <Button type="button" key={`${item.id}/${index}`} variant={item.id === selectedModel ? 'default' : 'outline'} size="sm" aria-pressed={item.id === selectedModel} disabled={!!busy}
          className="setup-discovered-model [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[overflow-wrap:anywhere]" onClick={() => setModel(item.id)}>
          <span>{item.name || item.id}</span>
          <Badge variant={item.id === selectedModel ? 'success' : 'neutral'} size="sm" radius="pill">{item.name && item.name !== item.id ? `${item.id} · ` : ''}{item.source}</Badge>
        </Button>)}
      </div> : null}
      {catalog?.remoteError ? <p className={settingsNote} role="status">Could not fetch the live list. You can still enter a model ID manually.</p> : catalog && !catalog.models.length ? <p className={settingsNote} role="status">No models were returned. Enter a model ID manually.</p> : null}
      <div className={settingsRow}>
        <Button type="submit" variant="default" size="sm" disabled={!!busy}>{setup ? 'Save and continue' : 'Save connection'}</Button>
        {onComplete && <Button type="button" variant="ghost" size="sm" onClick={onComplete}>Skip for now</Button>}
      </div>
    </fieldset>
    {busy && <SettingsLoading>{busy === 'saving' ? 'Saving connection…' : 'Fetching models…'}</SettingsLoading>}
    <SettingsError error={error} />
  </form>;
}
