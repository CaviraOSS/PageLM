'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SettingsError, SettingsLoading, jsonPost, settingsButton, settingsHeading, settingsInput, settingsNote,
  settingsPanel, settingsPrimary, settingsRequest, settingsRow, settingsStack
} from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';

type CredentialKey = { name: string; configured: boolean; source: 'vault' | 'environment' | 'none'; encryptedAtRest: boolean };
type CredentialProvider = { id: string; label: string; keyRequired: boolean; configured: boolean; source: 'vault' | 'environment' | 'none'; encryptedAtRest: boolean; keys: CredentialKey[] };
type CredentialOverview = { generatedAt: number; vault: { algorithm: string; keySource: string; entries: number; migratedPlaintextEntries: boolean }; providers: CredentialProvider[] };
type HealthModel = { model: string; open: boolean; status: string; score: number; error_rate: number; avg_latency_ms: number | null; last_error: string | null; total_successes: number; total_failures: number };
type HealthProvider = { id: string; label: string; configured: boolean; default_model: string | null; open: boolean; status: string; score: number; error_rate: number; avg_latency_ms: number | null; retry_at: number | null; models: HealthModel[]; last_checked_at: number | null; consecutive_failures: number };
type HealthSnapshot = { generated_at: number; active_provider: string | null; active_model: string | null; configured_providers: number; providers: HealthProvider[] };
type CacheStats = { generated_at: number; enabled: boolean; ttl_seconds: number; max_entries: number; entries: number; active_entries: number; expired_entries: number; hits: number; bytes: number; last_hit_at: number | null; last_created_at: number | null; models: Array<{ provider: string; model: string; entries: number; hits: number; bytes: number }> };
type LocalEndpoint = { configured: boolean; url: string; reachable: boolean; latency_ms: number | null; models: string[]; error: string | null; vision_models?: string[] };
type LocalRuntime = {
  checked_at: number;
  config: { ollama_url: string; lmstudio_url: string; stt_url: string; stt_model: string; ocr_engine: 'auto' | 'vision' | 'tesseract'; updated_at: number };
  endpoints: { ollama: LocalEndpoint; lmstudio: LocalEndpoint; stt: LocalEndpoint };
  tesseract: { available: boolean; version: string | null };
  whisper_binaries: Array<{ name: string; path: string }>;
  capabilities: { local_llm: boolean; local_vision_ocr: boolean; local_tesseract_ocr: boolean; local_stt: boolean; local_embeddings: boolean };
  recommended: { ocr: string; stt: string; vision_models: string[] };
  notes: string[];
};

const badge = '[&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:3px_7px] [&:where(*,#tw-sheet-style)]:[border-radius:999px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#2d2d33] [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#b7b7c0]';
const toggleLabel = '[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[color:#dedee2] [&:where(*,#tw-sheet-style)]:[font-size:13px]';
const statusColor = (status: string) => status === 'healthy' ? '#8fe3b0' : status === 'degraded' || status === 'cooling' ? '#ffd28a' : status === 'down' ? '#ff9b9b' : '#a9a9b2';

export function CredentialsHealthTab() {
  const { toast } = useWorkspace();
  const [credentials, setCredentials] = useState<CredentialOverview | null>(null);
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [cache, setCache] = useState<CacheStats | null>(null);
  const [runtime, setRuntime] = useState<LocalRuntime | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [provider, setProvider] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [runtimeForm, setRuntimeForm] = useState({ ollama_url: '', lmstudio_url: '', stt_url: '', stt_model: '', ocr_engine: 'auto' as 'auto' | 'vision' | 'tesseract' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    const [creds, healthRes, cacheRes, runtimeRes] = await Promise.allSettled([
      settingsRequest<CredentialOverview>('/api/v1/providers/credentials', 'Could not load credentials.'),
      settingsRequest<HealthSnapshot>('/api/v1/providers/health', 'Could not load provider health.'),
      settingsRequest<CacheStats>('/api/v1/providers/cache', 'Could not load cache statistics.'),
      settingsRequest<LocalRuntime>('/api/v1/providers/local-runtime', 'Could not load local runtime status.')
    ]);
    const failures: string[] = [];
    if (creds.status === 'fulfilled') {
      setCredentials(creds.value);
      setProvider(current => current || creds.value.providers.find(item => !item.configured)?.id || creds.value.providers[0]?.id || 'openai');
    } else failures.push(creds.reason instanceof Error ? creds.reason.message : 'credentials failed');
    if (healthRes.status === 'fulfilled') setHealth(healthRes.value); else failures.push(healthRes.reason instanceof Error ? healthRes.reason.message : 'health failed');
    if (cacheRes.status === 'fulfilled') setCache(cacheRes.value); else failures.push(cacheRes.reason instanceof Error ? cacheRes.reason.message : 'cache failed');
    if (runtimeRes.status === 'fulfilled') {
      setRuntime(runtimeRes.value);
      setRuntimeForm({
        ollama_url: runtimeRes.value.config.ollama_url,
        lmstudio_url: runtimeRes.value.config.lmstudio_url,
        stt_url: runtimeRes.value.config.stt_url,
        stt_model: runtimeRes.value.config.stt_model,
        ocr_engine: runtimeRes.value.config.ocr_engine
      });
    } else failures.push(runtimeRes.reason instanceof Error ? runtimeRes.reason.message : 'local runtime failed');
    setError(failures.join(' · '));
    setLoading(false);
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  async function saveCredential() {
    if (!provider || !apiKey.trim() || busy) return;
    setBusy('credential');
    setError('');
    try {
      const result = await settingsRequest<{ overview: CredentialOverview }>('/api/v1/providers/credentials', 'Could not save credential.', jsonPost({ provider, apiKey }));
      setCredentials(result.overview);
      setApiKey('');
      toast('API key encrypted in the local vault.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save credential.');
    } finally { setBusy(''); }
  }

  async function removeCredential(providerId: string) {
    if (busy) return;
    setBusy(`delete-${providerId}`);
    setError('');
    try {
      const result = await settingsRequest<{ overview: CredentialOverview }>(`/api/v1/providers/credentials?provider=${encodeURIComponent(providerId)}`, 'Could not remove credential.', { method: 'DELETE' });
      setCredentials(result.overview);
      toast('Vault credential removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove credential.');
    } finally { setBusy(''); }
  }

  async function importEnvironment() {
    if (busy) return;
    setBusy('import');
    setError('');
    try {
      const result = await settingsRequest<{ imported: number; overview: CredentialOverview }>('/api/v1/providers/credentials', 'Could not import environment keys.', jsonPost({ action: 'import-environment' }));
      setCredentials(result.overview);
      toast(result.imported ? `Encrypted ${result.imported} environment key${result.imported === 1 ? '' : 's'} into the vault.` : 'Environment keys were already in the vault.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import environment keys.');
    } finally { setBusy(''); }
  }

  async function ping(target?: string) {
    if (busy) return;
    setBusy(target ? `ping-${target}` : 'ping-all');
    setError('');
    try {
      await settingsRequest('/api/v1/providers/health', 'Provider ping failed.', jsonPost(target ? { provider: target } : { all: true }));
      const snapshot = await settingsRequest<HealthSnapshot>('/api/v1/providers/health', 'Could not reload health.');
      setHealth(snapshot);
      toast(target ? 'Provider checked.' : 'All configured providers checked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Provider ping failed.');
    } finally { setBusy(''); }
  }

  async function resetHealth() {
    if (busy) return;
    setBusy('reset-health');
    setError('');
    try {
      await settingsRequest('/api/v1/providers/health', 'Could not reset provider health.', { method: 'DELETE' });
      const snapshot = await settingsRequest<HealthSnapshot>('/api/v1/providers/health', 'Could not reload health.');
      setHealth(snapshot);
      toast('Provider health history reset.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset provider health.');
    } finally { setBusy(''); }
  }

  async function cacheAction(action: 'clear' | 'prune') {
    if (busy) return;
    setBusy(`cache-${action}`);
    setError('');
    try {
      const result = await settingsRequest<{ stats: CacheStats }>('/api/v1/providers/cache', 'Cache update failed.', jsonPost({ action }));
      setCache(result.stats);
      toast(action === 'clear' ? 'Owner response cache cleared.' : 'Expired cache entries pruned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cache update failed.');
    } finally { setBusy(''); }
  }

  async function saveRuntime() {
    if (busy) return;
    setBusy('runtime');
    setError('');
    try {
      const result = await settingsRequest<{ status: LocalRuntime }>('/api/v1/providers/local-runtime', 'Could not save local runtime config.', jsonPost(runtimeForm));
      setRuntime(result.status);
      setRuntimeForm({
        ollama_url: result.status.config.ollama_url,
        lmstudio_url: result.status.config.lmstudio_url,
        stt_url: result.status.config.stt_url,
        stt_model: result.status.config.stt_model,
        ocr_engine: result.status.config.ocr_engine
      });
      toast('Local runtime configuration saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save local runtime config.');
    } finally { setBusy(''); }
  }

  const selected = credentials?.providers.find(item => item.id === provider);

  if (loading && !credentials && !health) return <div className={settingsPanel}><SettingsLoading>Loading credentials, health, cache and local runtimes…</SettingsLoading></div>;

  return <div className={settingsStack}>
    {error && <SettingsError error={error} retry={() => { void loadAll(); }} />}

    <section className={settingsPanel} aria-label="Encrypted provider credentials">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Encrypted credential vault</h2>
        <span className={badge}>AES-256-GCM</span>
        {credentials && <span className={badge}>{credentials.vault.entries} vault entries</span>}
        {credentials && <span className={badge}>key: {credentials.vault.keySource}</span>}
      </div>
      <p className={settingsNote}>Saved provider keys are encrypted at rest with authenticated AES-256-GCM. Vault keys are decrypted only in server memory for provider calls and are never returned to the browser. Existing environment keys are read transparently and can be imported into the encrypted vault.</p>
      {credentials?.vault.migratedPlaintextEntries && <p className={settingsNote}>Legacy plaintext vault entries were transparently migrated to encrypted storage on this read.</p>}
      <div className={settingsRow}>
        <button type="button" className={settingsButton} onClick={() => void importEnvironment()} disabled={busy === 'import'}>{busy === 'import' ? 'Encrypting…' : 'Import environment keys into vault'}</button>
      </div>
      <form className={settingsRow} onSubmit={event => { event.preventDefault(); void saveCredential(); }} autoComplete="off">
        <select aria-label="Credential provider" className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[max-width:220px]`} value={provider} onChange={event => setProvider(event.target.value)}>
          {(credentials?.providers || []).filter(item => item.keys.length > 0).map(item => <option key={item.id} value={item.id}>{item.label}{item.configured ? ' · configured' : ''}</option>)}
        </select>
        <input aria-label="Provider API key" type="password" autoComplete="new-password" className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:200px]`} placeholder={selected?.configured ? 'Enter replacement key (stored encrypted)' : `Enter ${selected?.keys[0]?.name || 'API key'}`} value={apiKey} onChange={event => setApiKey(event.target.value)} />
        <button type="submit" className={settingsPrimary} disabled={!provider || !apiKey.trim() || busy === 'credential'}>{busy === 'credential' ? 'Encrypting…' : 'Save encrypted key'}</button>
      </form>
      <div className={settingsStack}>
        {(credentials?.providers || []).filter(item => item.configured || item.keys.length > 0).slice(0, 32).map(item => <div key={item.id} className="[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:7px_9px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#242429] [&:where(*,#tw-sheet-style)]:[border-radius:9px] [&:where(*,#tw-sheet-style)]:[background:#0c0c0f]">
          <strong className="[&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[min-width:130px]">{item.label}</strong>
          <span className={badge} style={{ color: item.configured ? '#8fe3b0' : '#8a8a94' }}>{item.configured ? `configured · ${item.source}` : item.keyRequired ? 'needs setup' : 'ready (no key)'}</span>
          {item.encryptedAtRest && <span className={badge}>encrypted at rest</span>}
          {item.keys.filter(key => key.configured).map(key => <span key={key.name} className={badge}>{key.name} · {key.source}</span>)}
          {item.source === 'vault' && <button type="button" className={settingsButton} disabled={!!busy} onClick={() => void removeCredential(item.id)}>{busy === `delete-${item.id}` ? 'Removing…' : 'Remove vault key'}</button>}
        </div>)}
      </div>
    </section>

    <section className={settingsPanel} aria-label="Provider health monitoring">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Provider health & circuit breakers</h2>
        {health && <span className={badge}>{health.configured_providers} configured</span>}
        <button type="button" className={settingsButton} onClick={() => void ping()} disabled={!!busy}>{busy === 'ping-all' ? 'Pinging…' : 'Ping all configured'}</button>
        <button type="button" className={settingsButton} onClick={() => void resetHealth()} disabled={!!busy}>{busy === 'reset-health' ? 'Resetting…' : 'Reset health'}</button>
      </div>
      <p className={settingsNote}>Tracks per-model latency and error rate. Three consecutive failures open the circuit with exponential cooldown; routing skips open circuits and falls back automatically.</p>
      <div className={settingsStack}>
        {(health?.providers || []).filter(item => item.configured || item.models.length > 0).map(item => <div key={item.id} className={settingsStack}>
          <div className="[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:9px_10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#25252a] [&:where(*,#tw-sheet-style)]:[border-radius:10px] [&:where(*,#tw-sheet-style)]:[background:#0c0c0f]">
            <strong className="[&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[min-width:150px]">{item.label}</strong>
            <span className={badge} style={{ color: statusColor(item.status) }}>{item.status}{item.open ? ' · circuit open' : ''}</span>
            <span className={badge}>score {item.score}</span>
            {item.avg_latency_ms !== null && <span className={badge}>{item.avg_latency_ms} ms avg</span>}
            <span className={badge}>{Math.round(item.error_rate * 100)}% errors</span>
            {item.default_model && <span className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[flex:1]`}>{item.default_model}</span>}
            <button type="button" className={settingsButton} onClick={() => void ping(item.id)} disabled={!!busy}>{busy === `ping-${item.id}` ? 'Pinging…' : 'Ping'}</button>
          </div>
          {item.models.length > 0 && <div className="[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:6px] [&:where(*,#tw-sheet-style)]:[padding-left:10px]">
            {item.models.map(model => <span key={model.model} className={badge} title={model.last_error || undefined}>{model.model} · {model.status} · {model.score}{model.last_error ? ` · ${model.last_error.slice(0, 48)}` : ''}</span>)}
          </div>}
        </div>)}
        {health && health.providers.filter(item => item.configured || item.models.length > 0).length === 0 && <p className={settingsNote}>No providers configured yet. Add one in the Providers tab.</p>}
      </div>
    </section>

    <section className={settingsPanel} aria-label="Response cache">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Response cache</h2>
        {cache && <span className={badge}>{cache.enabled ? 'enabled' : 'disabled'}</span>}
        {cache && <span className={badge}>TTL {cache.ttl_seconds}s</span>}
        <button type="button" className={settingsButton} onClick={() => void cacheAction('prune')} disabled={!!busy}>Prune expired</button>
        <button type="button" className={settingsButton} onClick={() => void cacheAction('clear')} disabled={!!busy}>{busy === 'cache-clear' ? 'Clearing…' : 'Clear owner cache'}</button>
      </div>
      <p className={settingsNote}>Cache entries are scoped to this owner and keyed by model, prompt hash, and source revisions. Edit cache policy in Routing &amp; Budgets.</p>
      {cache && <div className={settingsRow}>
        <span className={badge}>{cache.active_entries} active / {cache.entries} entries</span>
        <span className={badge}>{cache.hits} hits</span>
        <span className={badge}>{(cache.bytes / 1024).toFixed(1)} KB</span>
        {cache.last_hit_at && <span className={badge}>last hit {new Date(cache.last_hit_at).toLocaleString()}</span>}
      </div>}
      {cache && cache.models.length > 0 && <div className="[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:6px]">
        {cache.models.map(item => <span key={`${item.provider}:${item.model}`} className={badge}>{item.provider}/{item.model} · {item.entries} entries · {item.hits} hits</span>)}
      </div>}
    </section>

    <section className={settingsPanel} aria-label="Local OCR and transcription runtime">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Local OCR & transcription runtime</h2>
        {runtime && <span className={badge}>recommended OCR: {runtime.recommended.ocr}</span>}
        {runtime && <span className={badge}>recommended STT: {runtime.recommended.stt}</span>}
        <button type="button" className={settingsButton} onClick={() => void loadAll()} disabled={loading}>Re-detect</button>
      </div>
      <p className={settingsNote}>Detects local Ollama vision models, LM Studio, Whisper/faster-whisper STT endpoints, and tesseract. Configure endpoints without sending data to a hosted OCR service.</p>
      {runtime && <div className={settingsRow}>
        <span className={badge} style={{ color: runtime.endpoints.ollama.reachable ? '#8fe3b0' : '#8a8a94' }}>Ollama {runtime.endpoints.ollama.reachable ? `online · ${runtime.endpoints.ollama.models.length} models` : 'offline'}</span>
        <span className={badge} style={{ color: runtime.endpoints.lmstudio.reachable ? '#8fe3b0' : '#8a8a94' }}>LM Studio {runtime.endpoints.lmstudio.reachable ? `online · ${runtime.endpoints.lmstudio.models.length} models` : 'offline'}</span>
        <span className={badge} style={{ color: runtime.capabilities.local_vision_ocr ? '#8fe3b0' : '#8a8a94' }}>vision OCR {runtime.capabilities.local_vision_ocr ? 'ready' : 'unavailable'}</span>
        <span className={badge} style={{ color: runtime.capabilities.local_tesseract_ocr ? '#8fe3b0' : '#8a8a94' }}>tesseract {runtime.tesseract.available ? runtime.tesseract.version || 'ready' : 'unavailable'}</span>
        <span className={badge} style={{ color: runtime.capabilities.local_stt ? '#8fe3b0' : '#8a8a94' }}>local STT {runtime.capabilities.local_stt ? 'ready' : 'unavailable'}</span>
      </div>}
      {runtime && runtime.recommended.vision_models.length > 0 && <p className={settingsNote}>Vision models: {runtime.recommended.vision_models.join(', ')}</p>}
      {runtime && runtime.notes.length > 0 && <p className={settingsNote}>{runtime.notes.join(' ')}</p>}
      {runtime && runtime.whisper_binaries.length > 0 && <p className={settingsNote}>Whisper binaries: {runtime.whisper_binaries.map(item => item.name).join(', ')}</p>}
      <form className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]" onSubmit={event => { event.preventDefault(); void saveRuntime(); }} autoComplete="off">
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Ollama URL<input className={settingsInput} type="url" value={runtimeForm.ollama_url} placeholder="http://127.0.0.1:11434" onChange={event => setRuntimeForm(current => ({ ...current, ollama_url: event.target.value }))} /></label>
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">LM Studio URL<input className={settingsInput} type="url" value={runtimeForm.lmstudio_url} placeholder="http://127.0.0.1:1234" onChange={event => setRuntimeForm(current => ({ ...current, lmstudio_url: event.target.value }))} /></label>
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">Local STT URL<input className={settingsInput} type="url" value={runtimeForm.stt_url} placeholder="http://127.0.0.1:9000" onChange={event => setRuntimeForm(current => ({ ...current, stt_url: event.target.value }))} /></label>
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">STT model<input className={settingsInput} value={runtimeForm.stt_model} placeholder="whisper-large-v3-turbo" onChange={event => setRuntimeForm(current => ({ ...current, stt_model: event.target.value }))} /></label>
        <label className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2]">OCR engine<select className={settingsInput} value={runtimeForm.ocr_engine} onChange={event => setRuntimeForm(current => ({ ...current, ocr_engine: event.target.value as typeof current.ocr_engine }))}><option value="auto">Auto</option><option value="vision">Local vision model</option><option value="tesseract">Tesseract</option></select></label>
        <div className="[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:end]"><button type="submit" className={settingsPrimary} disabled={busy === 'runtime'}>{busy === 'runtime' ? 'Saving…' : 'Save local runtime'}</button></div>
      </form>
    </section>
  </div>;
}
