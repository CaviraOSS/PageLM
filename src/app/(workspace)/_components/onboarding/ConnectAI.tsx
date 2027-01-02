'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Search } from 'lucide-react';
import type { setup_providers, discover_setup_models } from '../../../../modules/llm/setup';
import type { tts_settings } from '../../../../modules/audio/tts_settings';
import { Icon } from '../Icon';
import { modelSettingsChanged } from '../ProviderSettings';

type SetupProvider = ReturnType<typeof setup_providers>[number];
type DiscoveredModels = Awaited<ReturnType<typeof discover_setup_models>>;
type SpeechSettings = ReturnType<typeof tts_settings>;
type SpeechProvider = SpeechSettings['providers'][number];

const popular = ['openai', 'claude', 'gemini', 'openrouter', 'groq', 'ollama'];

const providerBlurb: Record<string, string> = {
  openai: 'GPT models',
  claude: 'Anthropic Claude',
  gemini: 'Google Gemini',
  openrouter: 'Multi-model gateway',
  groq: 'Fast open models',
  ollama: 'Local models, no key',
};

const providerOrder = (provider: SetupProvider, index: number) => {
  const rank = popular.indexOf(provider.id);
  return (rank === -1 ? popular.length : rank) * 100 + index;
};

const jsonPost = (data: object): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
});

async function requestJson<T>(url: string, fallback: string, init?: RequestInit, secrets: string[] = []): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    let message = typeof payload?.message === 'string' ? payload.message : fallback;
    for (const secret of secrets) {
      const trimmed = secret.trim();
      if (trimmed && (message.includes(trimmed) || message.includes(encodeURIComponent(trimmed)))) message = fallback;
    }
    throw new Error(message);
  }
  return (payload.data ?? payload) as T;
}

function ProviderMark({ provider, failed, onFailed }: { provider: Pick<SetupProvider, 'id' | 'label' | 'logo' | 'accent'>; failed?: boolean; onFailed?: () => void }) {
  const logo = /^\/provider-logos\/[a-z0-9.-]+$/i.test(provider.logo) ? provider.logo : null;
  const accent = /^#[0-9a-f]{6}$/i.test(provider.accent) ? provider.accent : '#b2b2b2';
  return (
    <span className="ob-connect-mark" style={{ color: accent }} aria-hidden="true">
      {logo && !failed
        ? <img src={logo} alt="" width={18} height={18} onError={onFailed} />
        : <span>{provider.label.slice(0, 2).toUpperCase()}</span>}
    </span>
  );
}

function SecretInput({
  id, label, value, change, placeholder, hint, autoComplete = 'new-password', required,
}: {
  id: string; label: string; value: string; change: (value: string) => void;
  placeholder?: string; hint?: string; autoComplete?: string; required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="ob-connect-field">
      <label className="ob-connect-label" htmlFor={id}>{label}</label>
      <div className="ob-connect-secret">
        <input
          id={id}
          className="ob-connect-input"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={event => change(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoCapitalize="off"
          spellCheck={false}
          maxLength={2000}
          required={required}
        />
        <button
          type="button"
          className="ob-connect-eye"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(current => !current)}
        >
          {visible ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
      {hint && <p className="ob-connect-note">{hint}</p>}
    </div>
  );
}

function SpeechSection() {
  const [settings, setSettings] = useState<SpeechSettings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [providerId, setProviderId] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    let live = true;
    void requestJson<SpeechSettings>('/api/v1/tts', 'Could not load speech providers.')
      .then(data => {
        if (!live) return;
        setSettings(data);
        const preferred = data.providers.find(item => item.id === 'openai') ?? data.providers[0];
        if (preferred) setProviderId(preferred.id);
      })
      .catch(error => { if (live) setLoadError(error instanceof Error ? error.message : 'Could not load speech providers.'); });
    return () => { live = false; };
  }, []);

  const provider: SpeechProvider | undefined = settings?.providers.find(item => item.id === providerId);
  const requiredFields = useMemo(() => provider?.fields.filter(field => provider.needs.includes(field.key)) ?? [], [provider]);

  const save = useCallback(async () => {
    if (!provider || pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus(null);
    try {
      await requestJson<SpeechSettings>('/api/v1/tts', 'Could not save the speech provider.', jsonPost({
        provider: provider.id,
        values,
        activate: true,
      }), Object.values(values));
      setValues(current => {
        const next = { ...current };
        for (const field of provider.fields) if (field.secret) delete next[field.key];
        return next;
      });
      setStatus({ tone: 'ok', text: `${provider.label} is ready for podcasts and speech.` });
    } catch (error) {
      setStatus({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save the speech provider.' });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [provider, values]);

  return (
    <details className="ob-connect-tts">
      <summary>
        <span className="ob-connect-tts-mark" aria-hidden="true"><Icon name="audio" size={14} /></span>
        Podcast &amp; speech voice <em>optional</em>
      </summary>
      <div className="ob-connect-tts-body">
        {loadError && <p className="ob-connect-status" data-tone="error" role="alert">{loadError}</p>}
        {!settings && !loadError && <p className="ob-connect-note">Loading speech providers…</p>}
        {settings && (
          <>
            <div className="ob-connect-field">
              <label className="ob-connect-label" htmlFor="ob-connect-tts-provider">TTS provider</label>
              <select
                id="ob-connect-tts-provider"
                className="ob-connect-input"
                value={providerId}
                onChange={event => { setProviderId(event.target.value); setValues({}); setStatus(null); }}
              >
                {settings.providers.map(item => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
              {provider?.description && <p className="ob-connect-note">{provider.description}</p>}
            </div>
            {requiredFields.length === 0 && (
              <p className="ob-connect-note">{provider?.label} needs no key. Save it to make it the active podcast voice.</p>
            )}
            {requiredFields.map(field => field.secret ? (
              <SecretInput
                key={`${provider?.id}-${field.key}`}
                id={`ob-connect-tts-${field.key}`}
                label={field.label}
                value={values[field.key] ?? ''}
                change={next => setValues(current => ({ ...current, [field.key]: next }))}
                placeholder={field.placeholder}
                hint={field.hint}
              />
            ) : (
              <div className="ob-connect-field" key={`${provider?.id}-${field.key}`}>
                <label className="ob-connect-label" htmlFor={`ob-connect-tts-${field.key}`}>{field.label}</label>
                <input
                  id={`ob-connect-tts-${field.key}`}
                  className="ob-connect-input"
                  value={values[field.key] ?? ''}
                  onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))}
                  placeholder={field.placeholder}
                  autoComplete="off"
                />
                {field.hint && <p className="ob-connect-note">{field.hint}</p>}
              </div>
            ))}
            <div className="ob-connect-actions">
              <button type="button" className="ob-connect-btn" onClick={() => void save()} disabled={busy || !provider}>
                {busy ? 'Saving…' : 'Save voice'}
              </button>
            </div>
            {status && <p className="ob-connect-status" data-tone={status.tone} role="status">{status.text}</p>}
          </>
        )}
      </div>
    </details>
  );
}

export default function ConnectAI({ onSkip, registerCommit }: { onSkip: () => void; registerCommit?: (commit: (() => Promise<boolean>) | null) => void }) {
  const [providers, setProviders] = useState<SetupProvider[]>([]);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [catalog, setCatalog] = useState<DiscoveredModels | null>(null);
  const [busy, setBusy] = useState<'testing' | 'saving' | null>(null);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const pending = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [logoFailed, setLogoFailed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let live = true;
    void fetch('/api/v1/setup', { cache: 'no-store' })
      .then(async response => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.success) throw new Error(payload?.message || 'Could not load AI providers.');
        return payload as { providers: SetupProvider[] };
      })
      .then(payload => {
        if (!live) return;
        const list = Array.isArray(payload.providers) ? payload.providers : [];
        setProviders(list);
        setSavedIds(list.filter(item => item.configured).map(item => item.id));
        const preferred = list.find(item => item.id === 'openai' && item.configured)
          ?? list.find(item => popular.includes(item.id) && item.configured)
          ?? list.find(item => item.id === 'openai')
          ?? list.find(item => popular.includes(item.id))
          ?? list[0];
        if (preferred) setSelected(preferred.id);
      })
      .catch(error => { if (live) setLoadError(error instanceof Error ? error.message : 'Could not load AI providers.'); });
    return () => { live = false; };
  }, []);

  useEffect(() => () => request.current?.abort(), []);

  const ordered = useMemo(() => providers
    .map((provider, index) => ({ provider, rank: providerOrder(provider, index) }))
    .sort((a, b) => a.rank - b.rank)
    .map(entry => entry.provider), [providers]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return ordered;
    return ordered.filter(provider => `${provider.label} ${provider.id} ${providerBlurb[provider.id] ?? ''}`.toLowerCase().includes(query));
  }, [ordered, search]);

  const entry = ordered.find(provider => provider.id === selected);

  useEffect(() => {
    if (!entry) return;
    setApiKey('');
    setBaseUrl('');
    setModel(entry.modelDefault || '');
    setCatalog(null);
    setStatus(null);
  }, [entry?.id]);

  const selectProvider = (id: string) => {
    if (busy) return;
    setSelected(id);
    setSearch('');
  };

  const testConnection = async () => {
    if (!entry || pending.current) return;
    if (entry.keyRequired && !entry.configured && !apiKey.trim()) {
      setStatus({ tone: 'error', text: `Enter your ${entry.label} API key first.` });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    pending.current = true;
    setBusy('testing');
    setStatus(null);
    try {
      const result = await requestJson<DiscoveredModels>('/api/v1/setup/discover', 'Could not reach that provider.', {
        ...jsonPost({ provider: entry.id, apiKey: apiKey.trim(), baseUrl: baseUrl.trim() }),
        signal: controller.signal,
      }, [apiKey]);
      if (controller.signal.aborted) return;
      setCatalog(result);
      const count = result.models.length;
      if (result.remoteError) {
        setStatus({ tone: 'ok', text: `Connected to ${entry.label}. The live model list was unavailable, so pick a model ID manually.` });
      } else {
        setStatus({ tone: 'ok', text: `Connected to ${entry.label}. ${count} model${count === 1 ? '' : 's'} available.` });
      }
      if (!model && result.models[0]) setModel(result.models[0].id);
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus({ tone: 'error', text: error instanceof Error ? error.message : 'Could not reach that provider.' });
      }
    } finally {
      if (!controller.signal.aborted) { pending.current = false; setBusy(null); }
    }
  };

  const saveConnection = async (): Promise<boolean> => {
    if (!entry || pending.current) return false;
    const trimmedKey = apiKey.trim();
    if (entry.keyRequired && !trimmedKey && !entry.configured && !savedIds.includes(entry.id)) {
      setStatus({ tone: 'error', text: `Enter your ${entry.label} API key to connect.` });
      return false;
    }
    if (!model.trim()) {
      setStatus({ tone: 'error', text: 'Choose a model ID, or test the connection to fetch available models.' });
      return false;
    }
    pending.current = true;
    setBusy('saving');
    setStatus(null);
    try {
      await requestJson<{ provider: string; model: string }>('/api/v1/setup', 'Could not save the provider connection.', jsonPost({
        provider: entry.id,
        apiKey: trimmedKey,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
      }), [trimmedKey]);
      setApiKey('');
      setSavedIds(current => current.includes(entry.id) ? current : [...current, entry.id]);
      setProviders(current => current.map(provider => provider.id === entry.id ? { ...provider, configured: true } : provider));
      window.dispatchEvent(new Event(modelSettingsChanged));
      setStatus({ tone: 'ok', text: `${entry.label} connected. ${model.trim()} is now the default chat model.` });
      return true;
    } catch (error) {
      setStatus({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save the provider connection.' });
      return false;
    } finally {
      pending.current = false;
      setBusy(null);
    }
  };

  useEffect(() => {
    if (!registerCommit) return;
    registerCommit(async () => {
      if (!entry || !model.trim()) return true;
      const already = entry.configured || savedIds.includes(entry.id);
      if (!already && !apiKey.trim()) return true;
      return saveConnection();
    });
    return () => registerCommit(null);
  }, [entry, model, apiKey, baseUrl, savedIds, registerCommit]);

  const connected = ordered.filter(provider => savedIds.includes(provider.id));

  return (
    <section className="ob-connect" aria-label="Connect AI">
      <header className="ob-connect-head">
        <div className="ob-connect-head__copy">
          <p className="ob-kicker">Connect AI</p>
          <h1 className="ob-title">Pick the model that powers PageLM.</h1>
          <p className="ob-lede">Choose a provider and paste your key, or run a local Ollama model with no account. Keys are saved on your PageLM server and are never kept in this browser.</p>
        </div>
        <button type="button" className="ob-connect-btn ob-connect-btn--ghost ob-connect-skip" onClick={onSkip} disabled={!!busy}>
          Skip for now
        </button>
      </header>

      {loadError && <p className="ob-connect-status" data-tone="error" role="alert">{loadError}</p>}

      <div className="ob-connect-grid">
        <div className="ob-connect-panel">
          <div className="ob-connect-panel__head">
            <strong>Providers</strong>
            <span>{providers.length ? `${providers.length} supported` : 'Loading…'}</span>
          </div>
          <div className="ob-connect-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              className="ob-connect-input"
              aria-label="Search providers"
              placeholder="Search providers"
              value={search}
              onChange={event => setSearch(event.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="ob-connect-providers" role="radiogroup" aria-label="AI providers">
            {visible.map(provider => {
              const isSelected = provider.id === selected;
              const ready = savedIds.includes(provider.id);
              return (
                <button
                  key={provider.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className="ob-connect-provider"
                  data-selected={isSelected || undefined}
                  onClick={() => selectProvider(provider.id)}
                  disabled={!!busy}
                >
                  <ProviderMark
                    provider={provider}
                    failed={logoFailed[provider.id]}
                    onFailed={() => setLogoFailed(current => ({ ...current, [provider.id]: true }))}
                  />
                  <span className="ob-connect-provider__copy">
                    <strong>{provider.label}</strong>
                    <small>{providerBlurb[provider.id] ?? provider.id}</small>
                  </span>
                  {ready && <i className="ob-connect-ready" title="Connected" aria-label="Connected" />}
                </button>
              );
            })}
            {!visible.length && !loadError && <p className="ob-connect-note">No providers match that search.</p>}
          </div>
          {connected.length > 0 && (
            <p className="ob-connect-connected" aria-live="polite">
              Connected: {connected.map(provider => provider.label).join(' · ')}
            </p>
          )}
        </div>

        {entry && (
          <form
            className="ob-connect-form"
            autoComplete="off"
            onSubmit={event => { event.preventDefault(); void saveConnection(); }}
          >
            <div className="ob-connect-form__head">
              <ProviderMark provider={entry} failed={logoFailed[entry.id]} onFailed={() => setLogoFailed(current => ({ ...current, [entry.id]: true }))} />
              <div>
                <strong>{entry.label}</strong>
                <p className="ob-connect-note">
                  {entry.configured || savedIds.includes(entry.id) ? 'Connected — update it or add another provider.' : 'Enter credentials to connect this provider.'}
                </p>
              </div>
            </div>

            <fieldset className="ob-connect-fields" disabled={!!busy}>
              {entry.apiKeyEnv && (
                <SecretInput
                  id="ob-connect-api-key"
                  label="API key"
                  value={apiKey}
                  change={setApiKey}
                  placeholder={entry.configured || savedIds.includes(entry.id) ? 'Saved — leave blank to keep' : `Paste your ${entry.apiKeyEnv}`}
                  hint={entry.keyRequired ? undefined : 'Optional for local or self-hosted endpoints.'}
                  required={entry.keyRequired && !entry.configured && !savedIds.includes(entry.id)}
                />
              )}
              {entry.baseUrlEnv && (
                <div className="ob-connect-field">
                  <label className="ob-connect-label" htmlFor="ob-connect-base-url">Base URL</label>
                  <input
                    id="ob-connect-base-url"
                    className="ob-connect-input"
                    type="url"
                    value={baseUrl}
                    onChange={event => { setBaseUrl(event.target.value); setCatalog(null); }}
                    placeholder={entry.baseUrl || 'Use provider default'}
                    autoComplete="off"
                  />
                  <p className="ob-connect-note">
                    {entry.id === 'ollama' ? 'Point to your Ollama server, e.g. http://127.0.0.1:11434/v1' : 'Leave blank to use the provider’s default endpoint.'}
                  </p>
                </div>
              )}
              <div className="ob-connect-field">
                <label className="ob-connect-label" htmlFor="ob-connect-model">Default model</label>
                <div className="ob-connect-row">
                  <input
                    id="ob-connect-model"
                    className="ob-connect-input"
                    value={model}
                    onChange={event => setModel(event.target.value)}
                    placeholder="Model ID"
                    autoComplete="off"
                    list="ob-connect-models-list"
                  />
                  <button
                    type="button"
                    className="ob-connect-btn"
                    onClick={() => void testConnection()}
                    disabled={!!busy}
                  >
                    {busy === 'testing' ? 'Testing…' : 'Test connection'}
                  </button>
                </div>
                <datalist id="ob-connect-models-list">
                  {(catalog?.models ?? []).map(item => <option key={item.id} value={item.id} />)}
                </datalist>
                {catalog?.models.length ? (
                  <div className="ob-connect-models" aria-label="Available models">
                    {catalog.models.slice(0, 24).map(item => (
                      <button
                        key={item.id}
                        type="button"
                        className="ob-connect-model"
                        data-selected={item.id === model || undefined}
                        aria-pressed={item.id === model}
                        onClick={() => setModel(item.id)}
                      >
                        {item.id}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </fieldset>

            <div className="ob-connect-actions">
              <button type="submit" className="ob-connect-btn ob-connect-btn--primary" disabled={!!busy}>
                {busy === 'saving' ? 'Saving…' : 'Save connection'}
              </button>
              <span className="ob-connect-note">Stored in PageLM’s server config, never in the browser.</span>
            </div>
            {status && (
              <p className="ob-connect-status" data-tone={status.tone} role={status.tone === 'error' ? 'alert' : 'status'}>
                {status.text}
              </p>
            )}
          </form>
        )}
      </div>

      <SpeechSection />
    </section>
  );
}
