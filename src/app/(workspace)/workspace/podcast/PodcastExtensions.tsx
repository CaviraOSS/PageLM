'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { Icon } from '../../_components/Icon';
import OrbDither, { type OrbDitherState } from '../../../../components/pagelm/orb-dither';
import {
  podcast_expression_catalog,
  podcast_languages,
  podcast_persona_presets,
} from '../../../../modules/audio/podcast-presets.ts';
import { podcast_expression_support, podcast_tag_dialect_for } from '../../../../modules/audio/podcast_tags.ts';
import { formatTime, podcastWords } from '../../../../modules/audio/podcast-study.ts';
import type { HostConfig, PodcastModel, PodcastNote } from './podcast-types';

type Spk = 'A' | 'B';

function hostDialect(model: PodcastModel, spk: Spk) {
  const host = model.hosts[spk];
  const catalog = model.voices;
  const active = catalog?.providers.find(provider => provider.active) ?? catalog?.providers[0];
  const providerEntry = catalog?.providers.find(provider => provider.id === (host.provider || active?.id));
  const providerId = host.provider || providerEntry?.id || active?.id || 'edge';
  const modelName = host.model || providerEntry?.model || '';
  return podcast_tag_dialect_for(providerId, modelName);
}

export function HostConfigPanel({ model }: { model: PodcastModel }) {
  const [open, setOpen] = useState(false);
  const disabled = model.busy || !!model.opening;
  const catalog = model.voices;
  const activeProvider = catalog?.providers.find(provider => provider.active) ?? catalog?.providers[0];
  const activeLang = podcast_languages.find(item => item.code === model.language)?.label || model.language.toUpperCase();
  const supportedCues = useMemo(() => {
    const set = new Set<string>();
    for (const spk of ['A', 'B'] as const) {
      for (const cue of podcast_expression_support(hostDialect(model, spk)).cues) set.add(cue);
    }
    return set;
  }, [model]);
  const expressionLabel = (cue: string) => podcast_expression_catalog.find(item => item.id === cue)?.label || cue;

  const renderHost = (spk: Spk) => {
    const host: HostConfig = model.hosts[spk];
    const providerEntry = catalog?.providers.find(provider => provider.id === host.provider) ?? activeProvider;
    const providerOptions = (catalog?.providers || []).filter(provider => provider.configured || provider.active || provider.id === host.provider);
    const dialect = hostDialect(model, spk);
    const support = podcast_expression_support(dialect);
    const voicePlaceholder = spk === 'A' ? providerEntry?.voiceA : providerEntry?.voiceB;
    const models = providerEntry?.models || [];
    const voices = providerEntry?.voices || [];
    const modelListId = `pod-host-models-${spk}`;
    const voiceListId = `pod-host-voices-${spk}`;
    return (
      <div className="pod-host-card" key={spk}>
        <div className="pod-host-head">
          <span className={'pod-host-badge spk-' + spk.toLowerCase()}>Host {spk}</span>
          <input
            className="pod-ext-input pod-host-name"
            aria-label={`Host ${spk} name`}
            placeholder="Host name"
            maxLength={60}
            value={host.name}
            disabled={disabled}
            onChange={event => model.changeHost(spk, 'name', event.target.value)}
          />
        </div>
        <div className="pod-ext-field-row">
          <label className="pod-ext-field">
            <span>Role</span>
            <input
              className="pod-ext-input"
              aria-label={`Host ${spk} role`}
              placeholder="Role"
              maxLength={120}
              value={host.role}
              disabled={disabled}
              onChange={event => model.changeHost(spk, 'role', event.target.value)}
            />
          </label>
          <label className="pod-ext-field">
            <span>Personality preset</span>
            <select
              className="pod-ext-input"
              aria-label={`Host ${spk} personality preset`}
              value={podcast_persona_presets.some(item => item.id === host.preset) ? host.preset : ''}
              disabled={disabled}
              onChange={event => model.changeHost(spk, 'preset', event.target.value)}
            >
              <option value="">Custom</option>
              {podcast_persona_presets.map(preset => (
                <option key={preset.id} value={preset.id}>{preset.label}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="pod-ext-field">
          <span>Persona &amp; voice traits</span>
          <textarea
            className="pod-ext-input"
            aria-label={`Host ${spk} persona`}
            rows={2}
            maxLength={600}
            placeholder="Describe how this host thinks and speaks."
            value={host.persona}
            disabled={disabled}
            onChange={event => model.changeHost(spk, 'persona', event.target.value)}
          />
        </label>
        <div className="pod-ext-field-row">
          <label className="pod-ext-field">
            <span>Speech provider</span>
            <select
              className="pod-ext-input"
              aria-label={`Host ${spk} speech provider`}
              value={host.provider}
              disabled={disabled}
              onChange={event => model.changeHost(spk, 'provider', event.target.value)}
            >
              <option value="">Active provider{activeProvider ? ` · ${activeProvider.label}` : ''}</option>
              {providerOptions.map(provider => (
                <option key={provider.id} value={provider.id}>
                  {provider.label}{provider.active ? ' · Active' : ''}{provider.configured ? '' : ' · Needs setup'}
                </option>
              ))}
            </select>
          </label>
          <label className="pod-ext-field">
            <span>Voice</span>
            <input
              className="pod-ext-input"
              aria-label={`Host ${spk} voice`}
              list={voiceListId}
              placeholder={voicePlaceholder || (voices[0]?.id ?? 'Default voice')}
              maxLength={100}
              value={host.voice}
              disabled={disabled}
              onChange={event => model.changeHost(spk, 'voice', event.target.value)}
            />
            <datalist id={voiceListId}>
              {voices.map(voice => <option key={voice.id} value={voice.id} />)}
            </datalist>
          </label>
        </div>
        <div className="pod-ext-field-row">
          <label className="pod-ext-field pod-ext-field-wide">
            <span>Model</span>
            <input
              className="pod-ext-input"
              aria-label={`Host ${spk} speech model`}
              list={modelListId}
              placeholder={providerEntry?.model || models[0]?.id || 'Provider default'}
              maxLength={120}
              value={host.model}
              disabled={disabled}
              onChange={event => model.changeHost(spk, 'model', event.target.value)}
            />
            <datalist id={modelListId}>
              {models.map(item => <option key={item.id} value={item.id} />)}
            </datalist>
          </label>
        </div>
        <p className="pod-ext-note">
          {providerEntry ? providerEntry.label : 'Active provider'} ·{' '}
          {support.cues.length ? 'Expression cues: ' + support.cues.map(expressionLabel).join(', ') : 'Plain spoken voice (cues are stripped)'}
        </p>
      </div>
    );
  };

  return (
    <section className={'pod-ext-config' + (open ? ' is-open' : '')} aria-label="Hosts, language and voice">
      <button
        type="button"
        className="pod-ext-disclosure"
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        <div>
          <strong>Hosts, language &amp; voices</strong>
          <p>
            {activeLang} · {model.hosts.A.name || 'Host A'} &amp; {model.hosts.B.name || 'Host B'}
            {activeProvider ? ' · ' + activeProvider.label : ''}
            {model.expressionTags ? ' · Expressive cues' : ''}
          </p>
        </div>
        <span className="pod-ext-disclosure-chev" aria-hidden="true">
          <Icon name={open ? 'up' : 'down'} size={15} />
        </span>
      </button>
      {open && (
        <div className="pod-ext-config-body">
      <div className="pod-line pod-ext-language-row">
        <div>
          <strong>Episode language</strong>
          <p>Applies to the script prompt and multilingual speech voices.</p>
        </div>
        <label className="pod-ext-field pod-ext-inline">
          <span className="pod-sr-only">Episode language</span>
          <select
            className="pod-ext-input"
            aria-label="Episode language"
            value={model.language}
            disabled={disabled}
            onChange={event => model.change('language', event.target.value)}
          >
            {podcast_languages.map(language => (
              <option key={language.code} value={language.code}>{language.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="pod-ext-expression-row">
        <div>
          <strong>Expressive delivery cues</strong>
          <p>Curious, laugh, pause, emphasis and more, converted to provider-native tags only when the model supports them.</p>
        </div>
        <button
          type="button"
          className={'pod-toggle-pill' + (model.expressionTags ? ' is-on' : '')}
          aria-pressed={model.expressionTags}
          disabled={disabled}
          onClick={() => model.change('expressionTags', !model.expressionTags)}
        >
          {model.expressionTags ? 'On' : 'Off'}
        </button>
      </div>
      {model.expressionTags && (
        <div className="pod-chip-row" aria-label="Expression cues available for the selected voices">
          {podcast_expression_catalog.map(cue => {
            const supported = supportedCues.has(cue.id);
            return (
              <span
                key={cue.id}
                className={'pod-cue-chip' + (supported ? ' is-supported' : '')}
                title={supported ? 'Maps to a native tag for at least one host model' : 'Degrades to plain spoken prose for the selected models'}
              >
                [{cue.id}] {cue.label}
              </span>
            );
          })}
        </div>
      )}

      <div className="pod-ext-host-head">
        <div>
          <strong>Hosts &amp; voices</strong>
          <p>Choose each host&apos;s personality, provider, model and voice from your unified speech settings.</p>
        </div>
        <button
          type="button"
          className="pod-study-pill"
          disabled={model.voicesBusy || disabled}
          title="Refresh speech providers and voices from settings"
          onClick={() => model.loadVoices(true)}
        >
          <Icon name="history" size={14} />
          <span>{model.voicesBusy ? 'Refreshing…' : 'Refresh voices'}</span>
        </button>
      </div>
      {model.voicesError && <p className="pod-error" role="alert">{model.voicesError}</p>}
      <div className="pod-host-grid">
        {renderHost('A')}
        {renderHost('B')}
      </div>
        </div>
      )}
    </section>
  );
}

export function LecturePanel({ model }: { model: PodcastModel }) {
  const disabled = model.busy || !!model.opening;
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState('');

  const handleFile = async (file: File | undefined) => {
    setFileError('');
    if (!file) return;
    if (/^text\//.test(file.type) || /\.(txt|md|srt|vtt)$/i.test(file.name)) {
      if (file.size > 512 * 1024) { setFileError('Transcript files must be 512 KB or smaller.'); return; }
      const text = await file.text().catch(() => '');
      if (!text.trim()) { setFileError('That transcript file is empty.'); return; }
      model.change('lectureTranscript', text.slice(0, 60000));
      return;
    }
    if (!/^(audio|video)\//.test(file.type) && !/\.(mp3|wav|m4a|webm|ogg|mp4)$/i.test(file.name)) {
      setFileError('Upload an audio recording or a .txt/.md transcript.');
      return;
    }
    model.transcribeLecture(file);
  };

  return (
    <div className="pod-lecture-panel">
      <div className="pod-ext-field-row">
        <label className="pod-ext-field pod-ext-field-wide">
          <span>Lecture title (optional)</span>
          <input
            className="pod-ext-input"
            aria-label="Lecture title"
            placeholder="e.g. Mitochondrial respiration"
            maxLength={500}
            value={model.lectureTitle}
            disabled={disabled || model.lectureBusy}
            onChange={event => model.change('lectureTitle', event.target.value)}
          />
        </label>
      </div>
      <div className="pod-lecture-upload">
        <input
          ref={inputRef}
          type="file"
          className="pod-sr-only"
          accept="audio/*,video/mp4,text/plain,.txt,.md"
          aria-label="Upload lecture recording or transcript"
          disabled={disabled || model.lectureBusy}
          onChange={event => { void handleFile(event.target.files?.[0]); event.currentTarget.value = ''; }}
        />
        <button
          type="button"
          className="pod-study-pill"
          disabled={disabled || model.lectureBusy}
          onClick={() => inputRef.current?.click()}
        >
          <Icon name="file" size={14} />
          <span>{model.lectureBusy ? 'Transcribing recording…' : 'Upload recording or transcript'}</span>
        </button>
        <span className="pod-ext-note">Audio up to 10 MB is transcribed with your configured transcription provider. Text files load instantly.</span>
      </div>
      {(fileError || model.lectureError) && (
        <p className="pod-error" role="alert">{fileError || model.lectureError}</p>
      )}
      <label className="pod-ext-field">
        <span>Lecture transcript</span>
        <textarea
          className="pod-ext-input pod-lecture-transcript"
          aria-label="Lecture transcript"
          rows={7}
          maxLength={60000}
          placeholder="Paste the lecture transcript here, or upload a recording above. The hosts will restructure it into a multi-host study episode."
          value={model.lectureTranscript}
          disabled={disabled || model.lectureBusy}
          onChange={event => model.change('lectureTranscript', event.target.value)}
        />
      </label>
    </div>
  );
}

export function ScriptEditorPanel({ model }: { model: PodcastModel }) {
  const { scope, picker } = useSourceScope();
  const draft = model.draft;
  const disabled = model.busy;
  if (!draft) return null;
  const speechSupportA = podcast_expression_support(hostDialect(model, 'A')).cues;
  const speechSupportB = podcast_expression_support(hostDialect(model, 'B')).cues;
  const emotionOptions = podcast_expression_catalog.filter(item => {
    const hostCues: string[] = model.expressionTags ? [...speechSupportA, ...speechSupportB] : [];
    return item.id === 'pause' || item.id === 'emphasis' || hostCues.includes(item.id);
  });
  const invalid = !draft.title.trim() || draft.segments.some(segment => !segment.md.trim());

  return (
    <section className="pod-editor" aria-label="Script editor">
      <div className="pod-editor-head">
        <div>
          <h2>Edit your script</h2>
          <p>Adjust speakers, wording and expression cues before recording. Every turn is synthesized with the host voice you selected, and unsupported cues are stripped automatically.</p>
        </div>
        <button type="button" className="pod-study-pill" disabled={disabled} onClick={() => model.cancelDraft()}>
          <Icon name="left" size={14} />
          <span>Back to creator</span>
        </button>
      </div>
      <SourcePicker compact {...picker} disabled={disabled} />
      <div className="pod-ext-field-row pod-editor-meta">
        <label className="pod-ext-field pod-ext-field-wide">
          <span>Episode title</span>
          <input
            className="pod-ext-input"
            aria-label="Episode title"
            maxLength={500}
            value={draft.title}
            disabled={disabled}
            onChange={event => model.updateDraftMeta({ title: event.target.value })}
          />
        </label>
        <label className="pod-ext-field pod-ext-field-wide">
          <span>Summary</span>
          <textarea
            className="pod-ext-input"
            aria-label="Episode summary"
            rows={2}
            maxLength={4000}
            value={draft.summary}
            disabled={disabled}
            onChange={event => model.updateDraftMeta({ summary: event.target.value })}
          />
        </label>
      </div>

      <div className="pod-editor-turns">
        {draft.segments.map((segment, index) => (
          <article className={'pod-script-turn spk-' + segment.spk.toLowerCase()} key={index}>
            <div className="pod-script-turn-top">
              <span className="pod-script-index">Turn {index + 1}</span>
              <label className="pod-ext-inline">
                <span>Speaker</span>
                <select
                  className="pod-ext-input pod-ext-compact"
                  aria-label={`Turn ${index + 1} speaker`}
                  value={segment.spk}
                  disabled={disabled}
                  onChange={event => model.updateDraftSegment(index, { spk: event.target.value === 'B' ? 'B' : 'A' })}
                >
                  <option value="A">A · {model.hosts.A.name}</option>
                  <option value="B">B · {model.hosts.B.name}</option>
                </select>
              </label>
              <label className="pod-ext-inline">
                <span>Emotion</span>
                <select
                  className="pod-ext-input pod-ext-compact"
                  aria-label={`Turn ${index + 1} emotion`}
                  value={segment.emotion || ''}
                  disabled={disabled || !model.expressionTags}
                  onChange={event => model.updateDraftSegment(index, { emotion: event.target.value || undefined })}
                >
                  <option value="">None</option>
                  {emotionOptions.map(option => (
                    <option key={option.id} value={option.id}>{option.label} [{option.id}]</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="pod-icon-action pod-delete"
                aria-label={`Remove turn ${index + 1}`}
                title="Remove turn"
                disabled={disabled || draft.segments.length <= 1}
                onClick={() => model.removeDraftSegment(index)}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
            <textarea
              className="pod-ext-input"
              aria-label={`Turn ${index + 1} text`}
              rows={2}
              maxLength={1600}
              value={segment.md}
              disabled={disabled}
              placeholder="What does this host say?"
              onChange={event => model.updateDraftSegment(index, { md: event.target.value })}
            />
          </article>
        ))}
      </div>

      <div className="pod-editor-actions">
        <button type="button" className="pod-study-pill" disabled={disabled || draft.segments.length >= 40} onClick={() => model.addDraftSegment()}>
          <Icon name="plus" size={14} />
          <span>Add turn</span>
        </button>
        <div className="pod-editor-actions-right">
          <span className="pod-ext-note">{draft.segments.length} turns · {model.hosts.A.name} &amp; {model.hosts.B.name}</span>
          <button
            type="button"
            className="pod-generate"
            disabled={disabled || invalid}
            onClick={() => model.synthesizeDraft(scope)}
          >
            {disabled ? 'Synthesizing…' : 'Synthesize audio'}
          </button>
        </div>
      </div>
      {model.error && <p className="pod-error" role="alert">{model.error}</p>}
    </section>
  );
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const speech_engine = (): (new () => SpeechRecognitionLike) | null => {
  if (typeof window === 'undefined') return null;
  const candidate = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  return candidate.SpeechRecognition || candidate.webkitSpeechRecognition || null;
};

export function AskHostsPanel({
  model,
  turn,
  currentTime,
  contextText,
  onResume,
  onClose,
}: {
  model: PodcastModel;
  turn: number;
  currentTime: number;
  contextText: string;
  onResume: () => void;
  onClose: () => void;
}) {
  const workspace = useWorkspace();
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<{ answer: string; speaker: 'A' | 'B'; host: { name: string; role: string }; audio?: { mime: string; base64: string; duration: number } } | null>(null);
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [answerPlaying, setAnswerPlaying] = useState(false);
  const [autoResume, setAutoResume] = useState(true);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const ttsRafRef = useRef<number>(0);
  const autoResumeRef = useRef(autoResume);
  const onResumeRef = useRef(onResume);
  autoResumeRef.current = autoResume;
  onResumeRef.current = onResume;

  const reducedMotion = !workspace.prefs.motion || workspace.lite;

  const stopTtsMeter = () => {
    if (ttsRafRef.current) {
      cancelAnimationFrame(ttsRafRef.current);
      ttsRafRef.current = 0;
    }
    if (ttsCtxRef.current) {
      void ttsCtxRef.current.close().catch(() => {});
      ttsCtxRef.current = null;
    }
    setVoiceLevel(0);
  };

  useEffect(() => {
    setSpeechSupported(!!speech_engine());
    return () => {
      try { recognitionRef.current?.stop(); } catch {}
      audioRef.current?.pause();
      stopTtsMeter();
    };
  }, []);

  // Real microphone RMS metering ONLY while voice listening is active (0 if unavailable).
  useEffect(() => {
    if (!listening) return;
    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as typeof window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      setVoiceLevel(0);
      return;
    }
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;

    void navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then(mediaStream => {
        if (cancelled) {
          mediaStream.getTracks().forEach(track => track.stop());
          return;
        }
        stream = mediaStream;
        ctx = new Ctor();
        const source = ctx.createMediaStreamSource(mediaStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const bins = new Uint8Array(analyser.fftSize);
        const tick = () => {
          if (cancelled) return;
          analyser.getByteTimeDomainData(bins);
          let sum = 0;
          for (let i = 0; i < bins.length; i++) {
            const v = (bins[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / bins.length);
          setVoiceLevel(Math.min(1, rms * 3.2));
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => {
        if (!cancelled) setVoiceLevel(0);
      });

    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      stream?.getTracks().forEach(track => track.stop());
      if (ctx) void ctx.close().catch(() => {});
      setVoiceLevel(0);
    };
  }, [listening]);

  const stopAnswerAudio = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    stopTtsMeter();
    setAnswerPlaying(false);
  };

  const resume = () => {
    stopAnswerAudio();
    setAnswer(null);
    setQuestion('');
    setError('');
    onResumeRef.current();
  };

  const playAnswer = (result: NonNullable<typeof answer>) => {
    if (!result.audio) return;
    stopAnswerAudio();
    const audio = new Audio(`data:${result.audio.mime};base64,${result.audio.base64}`);
    audioRef.current = audio;
    setAnswerPlaying(true);

    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as typeof window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;
    if (Ctor && !reducedMotion) {
      try {
        const ctx = new Ctor();
        ttsCtxRef.current = ctx;
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        const bins = new Uint8Array(analyser.fftSize);
        const tick = () => {
          if (audioRef.current !== audio || audio.paused) return;
          analyser.getByteTimeDomainData(bins);
          let sum = 0;
          for (let i = 0; i < bins.length; i++) {
            const v = (bins[i] - 128) / 128;
            sum += v * v;
          }
          setVoiceLevel(Math.min(1, Math.sqrt(sum / bins.length) * 3.4));
          ttsRafRef.current = requestAnimationFrame(tick);
        };
        ttsRafRef.current = requestAnimationFrame(tick);
      } catch {
        setVoiceLevel(0);
      }
    }

    audio.onended = () => {
      stopTtsMeter();
      setAnswerPlaying(false);
      if (autoResumeRef.current) {
        onResumeRef.current();
      }
    };
    audio.onerror = () => {
      stopTtsMeter();
      setAnswerPlaying(false);
    };
    void audio.play().catch(() => {
      stopTtsMeter();
      setAnswerPlaying(false);
    });
  };

  const submit = async () => {
    const text = question.trim();
    if (!text || asking) return;
    setAsking(true);
    setError('');
    setAnswer(null);
    stopAnswerAudio();
    try {
      const result = await model.askHosts(text, Math.max(0, turn));
      setAnswer(result);
      if (result.audio) playAnswer(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not answer right now.');
    } finally {
      setAsking(false);
    }
  };

  const toggleMic = () => {
    const Ctor = speech_engine();
    if (!Ctor) return;
    if (listening) {
      try { recognitionRef.current?.stop(); } catch {}
      setListening(false);
      return;
    }
    try {
      const recognition = new Ctor();
      recognition.lang = model.language || 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.onresult = event => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          const alternative = event.results[i]?.[0];
          if (alternative?.transcript) transcript += alternative.transcript;
        }
        if (transcript.trim()) setQuestion(transcript.trim().slice(0, 1000));
      };
      recognition.onerror = () => { setListening(false); setError('Voice input was not available. You can type your question instead.'); };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  const speaker = answer?.speaker ?? (turn % 2 === 0 ? 'A' : 'B');
  const hostName = answer?.host.name || model.hosts[speaker].name;
  const voiceQaActive = listening || asking || answerPlaying;
  const orbState: OrbDitherState = listening
    ? 'listening'
    : asking
      ? 'thinking'
      : answerPlaying
        ? 'speaking'
        : 'idle';

  return (
    <section className="pod-ask-panel" aria-label="Ask the hosts">
      <div className="pod-ask-head">
        <div className="pod-ask-head-main">
          {voiceQaActive && (
            <div className="pod-ask-orb" data-voice-qa-orb="">
              <OrbDither
                active={voiceQaActive}
                state={orbState}
                level={voiceLevel}
                size={56}
                reduced={reducedMotion}
                lowResource={workspace.lite}
                label={`Voice Q&A: ${orbState}`}
              />
            </div>
          )}
          <div>
            <span className="pod-ask-kicker">Raised hand · paused at {formatTime(currentTime)} · Turn {turn + 1}</span>
            <h3>Ask {hostName} a question</h3>
          </div>
        </div>
        <button type="button" className="pod-icon-action" aria-label="Close and resume" onClick={() => { stopAnswerAudio(); onClose(); }}>
          <Icon name="close" size={16} />
        </button>
      </div>
      {contextText && (
        <blockquote className="pod-ask-context">
          <span>Speaker {model.episode?.segments[turn]?.spk || 'A'}</span>
          <p>{contextText}</p>
        </blockquote>
      )}
      <form
        className="pod-ask-form"
        onSubmit={event => { event.preventDefault(); void submit(); }}
      >
        <label className="pod-ext-field pod-ext-field-wide">
          <span>Your question</span>
          <textarea
            className="pod-ext-input"
            aria-label="Question for the hosts"
            rows={2}
            maxLength={1000}
            placeholder="e.g. Wait, how does that connect to what we covered earlier?"
            value={question}
            disabled={asking}
            onChange={event => setQuestion(event.target.value)}
          />
        </label>
        <div className="pod-ask-actions">
          {speechSupported && (
            <button
              type="button"
              className={'pod-study-pill' + (listening ? ' is-active' : '')}
              aria-pressed={listening}
              disabled={asking}
              title="Ask by voice"
              onClick={toggleMic}
            >
              <Icon name="mic" size={14} />
              <span>{listening ? 'Listening…' : 'Speak'}</span>
            </button>
          )}
          <button type="submit" className="pod-generate" disabled={asking || !question.trim()}>
            {asking ? 'Asking…' : 'Ask hosts'}
          </button>
        </div>
      </form>
      {error && <p className="pod-error" role="alert">{error}</p>}
      {answer && (
        <div className="pod-ask-answer" aria-live="polite">
          <div className="pod-ask-answer-head">
            <strong>{answer.host.name}</strong>
            {answer.host.role && <span>{answer.host.role}</span>}
            {answer.audio && (
              <button type="button" className="pod-study-pill" onClick={() => {
                if (answerPlaying) { stopAnswerAudio(); } else { playAnswer(answer); }
              }}>
                <Icon name={answerPlaying ? 'pause' : 'audio'} size={14} />
                <span>{answerPlaying ? 'Pause answer' : 'Play answer'}</span>
              </button>
            )}
          </div>
          <p>{answer.answer}</p>
        </div>
      )}
      <div className="pod-ask-foot">
        <label className="pod-ask-auto">
          <input type="checkbox" checked={autoResume} onChange={event => setAutoResume(event.target.checked)} />
          <span>Resume episode when the answer finishes</span>
        </label>
        <button type="button" className="pod-generate" onClick={resume}>
          Resume episode
        </button>
      </div>
    </section>
  );
}

export function ChapterQuizPanel({
  model,
  chapterIndex,
  turn,
  onContinue,
  onSkip,
}: {
  model: PodcastModel;
  chapterIndex: number;
  turn: number;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const [quiz, setQuiz] = useState<{ chapter: { index: number; turn: number; title: string; start: number }; items: { question: string; options: string[]; correct: number; explanation: string }[] } | null>(null);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchQuiz = model.fetchChapterQuiz;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setQuiz(null);
    setAnswers({});
    setChecked(false);
    fetchQuiz({ chapterIndex, turn })
      .then(result => { if (!cancelled) { setQuiz(result); setLoading(false); } })
      .catch(err => { if (!cancelled) { setError(err instanceof Error ? err.message : 'Could not build a quiz.'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [fetchQuiz, chapterIndex, turn, revision]);

  const allAnswered = !!quiz && quiz.items.length > 0 && quiz.items.every((_, index) => answers[index] !== undefined);

  return (
    <section className="pod-quiz-panel" aria-label="Chapter comprehension check">
      <div className="pod-quiz-head">
        <div>
          <span className="pod-ask-kicker">Chapter checkpoint</span>
          <h3>{quiz ? quiz.chapter.title : `Chapter ${chapterIndex + 1}`}</h3>
        </div>
        <button type="button" className="pod-icon-action" aria-label="Skip quiz and resume" onClick={onSkip}>
          <Icon name="close" size={16} />
        </button>
      </div>
      {loading && <p className="pod-ext-note">Building a quick comprehension check…</p>}
      {error && (
        <div className="pod-ext-note" role="alert">
          {error}{' '}
          <button type="button" className="pod-text-action" onClick={() => setRevision(value => value + 1)}>Retry</button>
        </div>
      )}
      {quiz && (
        <div className="pod-quiz-list">
          {quiz.items.map((item, questionIndex) => (
            <article className="pod-quiz-question" key={questionIndex}>
              <h4>{questionIndex + 1}. {item.question}</h4>
              <div className="pod-quiz-options" role="radiogroup" aria-label={`Question ${questionIndex + 1} options`}>
                {item.options.map((option, optionIndex) => {
                  const selected = answers[questionIndex] === optionIndex;
                  const correct = checked && optionIndex === item.correct;
                  const wrong = checked && selected && optionIndex !== item.correct;
                  return (
                    <button
                      key={optionIndex}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={'pod-quiz-option' + (selected ? ' is-selected' : '') + (correct ? ' is-correct' : '') + (wrong ? ' is-wrong' : '')}
                      disabled={checked}
                      onClick={() => setAnswers(prev => ({ ...prev, [questionIndex]: optionIndex }))}
                    >
                      <span>{String.fromCharCode(65 + optionIndex)}</span>
                      {option}
                    </button>
                  );
                })}
              </div>
              {checked && (
                <p className={'pod-quiz-feedback' + (answers[questionIndex] === item.correct ? ' is-correct' : ' is-wrong')}>
                  {answers[questionIndex] === item.correct ? 'Correct. ' : 'Not quite. '}
                  {item.explanation}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
      <div className="pod-quiz-actions">
        {!checked ? (
          <button type="button" className="pod-generate" disabled={!allAnswered} onClick={() => setChecked(true)}>
            Check answers
          </button>
        ) : (
          <button type="button" className="pod-generate" onClick={onContinue}>
            Continue episode
          </button>
        )}
        <button type="button" className="pod-study-pill" onClick={onSkip}>Skip</button>
      </div>
    </section>
  );
}

export function PlaylistSection({ model }: { model: PodcastModel }) {
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  const submitCreate = async () => {
    if (!name.trim() || creating) return;
    setCreating(true);
    const ok = await model.createPlaylist(name);
    if (ok) setName('');
    setCreating(false);
  };

  return (
    <section className="pod-playlists" aria-label="Podcast playlists">
      <div className="pod-playlists-head">
        <h3>Playlists</h3>
        <form className="pod-playlist-create" onSubmit={event => { event.preventDefault(); void submitCreate(); }}>
          <input
            className="pod-ext-input"
            aria-label="New playlist name"
            placeholder="New playlist"
            maxLength={80}
            value={name}
            onChange={event => setName(event.target.value)}
          />
          <button type="submit" className="pod-study-pill" disabled={creating || !name.trim()}>
            <Icon name="plus" size={14} />
            <span>Create</span>
          </button>
        </form>
      </div>
      {model.playlistsError && <p className="pod-error" role="alert">{model.playlistsError}</p>}
      {!model.playlists.length && !model.playlistsBusy && (
        <p className="pod-ext-note">Create a playlist to queue episodes and auto-advance between them.</p>
      )}
      <div className="pod-playlist-list">
        {model.playlists.map(playlist => {
          const ids = playlist.items.map(item => item.podcastId);
          const isActive = model.activePlaylistId === playlist.id;
          const hasCurrent = !!model.episodeId && ids.includes(model.episodeId);
          return (
            <article className={'pod-playlist-card' + (isActive ? ' is-active' : '')} key={playlist.id}>
              <div className="pod-playlist-top">
                <div>
                  <strong>{playlist.name}</strong>
                  <small>{playlist.items.length} {playlist.items.length === 1 ? 'episode' : 'episodes'}{isActive ? ' · Queue active' : ''}</small>
                </div>
                <div className="pod-playlist-actions">
                  <button
                    type="button"
                    className="pod-icon-action"
                    aria-label={'Play playlist ' + playlist.name}
                    title="Play playlist"
                    disabled={!playlist.items.some(item => item.available)}
                    onClick={() => model.playPlaylist(playlist.id)}
                  >
                    <Icon name="play" size={14} />
                  </button>
                  <button
                    type="button"
                    className="pod-icon-action pod-delete"
                    aria-label={'Delete playlist ' + playlist.name}
                    title="Delete playlist"
                    onClick={() => { if (window.confirm(`Delete playlist "${playlist.name}"?`)) void model.deletePlaylist(playlist.id); }}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
              {playlist.items.length > 0 && (
                <ol className="pod-playlist-items">
                  {playlist.items.map((item, index) => (
                    <li key={item.podcastId} className={model.file === `/podcast/download/${item.podcastId}/podcast.mp3` ? 'is-current' : ''}>
                      <button
                        type="button"
                        className="pod-playlist-item-title"
                        title={'Play ' + item.title}
                        onClick={() => model.playNow(item.podcastId)}
                      >
                        <span className="pod-playlist-pos">{index + 1}</span>
                        <span>{item.title}</span>
                      </button>
                      <div className="pod-playlist-item-actions">
                        <button
                          type="button"
                          className="pod-icon-action"
                          aria-label="Move episode up"
                          title="Move up"
                          disabled={index === 0}
                          onClick={() => {
                            const next = [...ids];
                            [next[index - 1], next[index]] = [next[index], next[index - 1]];
                            void model.reorderPlaylist(playlist.id, next);
                          }}
                        >
                          <Icon name="up" size={13} />
                        </button>
                        <button
                          type="button"
                          className="pod-icon-action"
                          aria-label="Move episode down"
                          title="Move down"
                          disabled={index === playlist.items.length - 1}
                          onClick={() => {
                            const next = [...ids];
                            [next[index + 1], next[index]] = [next[index], next[index + 1]];
                            void model.reorderPlaylist(playlist.id, next);
                          }}
                        >
                          <Icon name="down" size={13} />
                        </button>
                        <button
                          type="button"
                          className="pod-icon-action pod-delete"
                          aria-label={'Remove ' + item.title + ' from playlist'}
                          title="Remove from playlist"
                          onClick={() => void model.removeFromPlaylist(playlist.id, item.podcastId)}
                        >
                          <Icon name="close" size={13} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              <button
                type="button"
                className="pod-study-pill pod-playlist-add-current"
                disabled={!model.episodeId || hasCurrent}
                onClick={() => { if (model.episodeId) void model.addToPlaylist(playlist.id, model.episodeId); }}
              >
                <Icon name="plus" size={13} />
                <span>{hasCurrent ? 'Current episode in playlist' : 'Add current episode'}</span>
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function NoteComposer({ model, currentTime, turn, onToast }: {
  model: PodcastModel;
  currentTime: number;
  turn: number;
  onToast: (message: string) => void;
}) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    const clean = text.trim();
    if (!clean || saving) return;
    setSaving(true);
    const ok = await model.createNote({ text: clean, time: currentTime, turn: Math.max(0, turn), kind: 'note' });
    setSaving(false);
    if (ok) {
      setText('');
      onToast('Note saved at ' + formatTime(currentTime) + '.');
    } else {
      onToast(model.notesError || 'Could not save that note.');
    }
  };
  return (
    <form className="pod-note-composer" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <label className="pod-ext-field pod-ext-field-wide">
        <span>Add a personal note at {formatTime(currentTime)} (turn {Math.max(0, turn) + 1})</span>
        <textarea
          className="pod-ext-input"
          aria-label="Personal note"
          rows={2}
          maxLength={2000}
          placeholder="Write down a question, connection or reminder for this moment."
          value={text}
          onChange={event => setText(event.target.value)}
        />
      </label>
      <button type="submit" className="pod-study-pill" disabled={saving || !text.trim()}>
        <Icon name="notes" size={14} />
        <span>{saving ? 'Saving…' : 'Save note'}</span>
      </button>
    </form>
  );
}

export function noteToBookmark(note: PodcastNote) {
  return { id: note.id, turn: note.turn, time: note.time, label: note.text, kind: note.kind };
}

export function segmentPreview(md: string, limit = 110) {
  const text = podcastWords(md);
  return text.length > limit ? text.slice(0, limit - 1).trimEnd() + '…' : text;
}
