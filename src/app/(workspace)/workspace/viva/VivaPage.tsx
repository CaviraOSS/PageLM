'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  VIVA_DIFFICULTIES,
  VIVA_PERSONA_META,
  type VivaDifficulty,
  type VivaPersona,
  type VivaSessionRecord,
  type VivaTurnRubric,
} from '../../../../modules/studios-visual/slides-types.ts';
import {
  Panel,
  ProvenanceStrip,
  VisualGroundingBar,
  VisualStudioShell,
  studioApi,
  studioJson,
  useQueryId,
  type GroundingSmartNote,
} from '../slides/visual-kit';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { AiButton } from '@/components/pagelm/ai-button';
import OrbDither from '@/components/pagelm/orb-dither';
import { GenStatus } from '../_studio/gen-status';

const VIVA_CSS = `
.vv-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.85fr);gap:18px;align-items:start;}
.vv-examiner-box{border:1px solid #252525;border-left:2px solid var(--pl-accent);border-radius:11px;padding:14px 16px;}
.vv-followup-box{border:1px solid #3a3220;border-left:2px solid #e2c28f;border-radius:11px;padding:14px;margin-top:12px;}
.vv-voice-stage{display:flex;align-items:center;gap:14px;padding:10px 14px;border-radius:11px;border:1px solid #252525;}
.vv-voice-meta{display:flex;flex-direction:column;gap:2px;min-width:0;}
.vv-voice-meta strong{font-size:13px;color:#f5f5f5;font-weight:600;}
.vv-voice-meta span{font-size:11.5px;color:#858585;}
.vv-mic-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
.vv-mic-pulse{display:inline-block;width:8px;height:8px;border-radius:50%;background:#fb7185;box-shadow:0 0 0 4px rgba(251,113,133,.22);}
.vv-rubric-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.vv-dim-card{border:1px solid #252525;border-radius:10px;padding:11px 13px;}
.vv-dim-head{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:600;color:#f5f5f5;margin-bottom:6px;}
.vv-bar{height:4px;border-radius:999px;background:#18181b;overflow:hidden;margin-bottom:6px;}
.vv-bar>span{display:block;height:100%;border-radius:999px;background:var(--pl-accent);}
.vv-turn-item{border-top:1px solid #252525;padding:14px 0 0;display:flex;flex-direction:column;gap:10px;}
.vv-bubble{padding:9px 12px;border-left:2px solid #252525;font-size:13px;line-height:1.55;}
.vv-bubble-q{border-left-color:var(--pl-accent);color:#f5f5f5;}
.vv-bubble-a{border-left-color:#34d399;color:#d9f2e6;}
.vv-bubble-f{border-left-color:#e2c28f;color:#f5e6c4;}
.vv-verdict{border:1px solid #252525;border-left:2px solid var(--pl-accent);border-radius:12px;padding:18px;}
@media(max-width:980px){.vv-grid,.vv-rubric-grid{grid-template-columns:minmax(0,1fr);}}
`;

type SpeechRecLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function RubricCards({ rubric }: { rubric: VivaTurnRubric }) {
  const dims: [string, { score: number; max: number; feedback: string }][] = [
    ['Clarity', rubric.clarity],
    ['Conceptual Accuracy', rubric.conceptualAccuracy],
    ['Depth', rubric.depth],
    ['Evidence Use', rubric.evidenceUse],
  ];
  return (
    <div className="vv-rubric-grid">
      {dims.map(([label, dim]) => (
        <div key={label} className="vv-dim-card">
          <div className="vv-dim-head">
            <span>{label}</span>
            <span style={{ color: 'var(--vs-accent)' }}>
              {dim.score} / {dim.max}
            </span>
          </div>
          <div className="vv-bar">
            <span style={{ width: `${Math.round((dim.score / dim.max) * 100)}%` }} />
          </div>
          <p style={{ margin: 0, fontSize: 11.5, color: '#949cb3', lineHeight: 1.45 }}>{dim.feedback}</p>
        </div>
      ))}
    </div>
  );
}

export default function VivaPage() {
  const { prefs, lite } = useWorkspace();
  const queryId = useQueryId('id');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<SpeechRecLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [sessions, setSessions] = useState<VivaSessionRecord[]>([]);
  const [smartNotes, setSmartNotes] = useState<GroundingSmartNote[]>([]);
  const [session, setSession] = useState<VivaSessionRecord | null>(null);

  // Setup state
  const [topic, setTopic] = useState('');
  const [notebookId, setNotebookId] = useState('');
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [smartNoteId, setSmartNoteId] = useState('');
  const [persona, setPersona] = useState<VivaPersona>('rigorous');
  const [difficulty, setDifficulty] = useState<VivaDifficulty>('intermediate');
  const [questionCount, setQuestionCount] = useState('4');
  const [useAi, setUseAi] = useState(true);

  // Turn loop state
  const [answer, setAnswer] = useState('');
  const [inputMode, setInputMode] = useState<'voice' | 'typed'>('typed');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [listeningWebStt, setListeningWebStt] = useState(false);
  const [recordingClip, setRecordingClip] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const stopSpeech = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  const speakUtterance = useCallback(
    async (text: string, vivaPersona: VivaPersona) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      stopSpeech();
      setSpeaking(true);

      // 1. Attempt unified PageLM Speech TTS endpoint first
      try {
        const res = await fetch('/api/v1/studios/viva/speech', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: cleaned, persona: vivaPersona }),
        });
        if (res.ok && res.headers.get('content-type')?.includes('audio/wav')) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audioRef.current = audio;
          audio.onended = () => {
            URL.revokeObjectURL(url);
            setSpeaking(false);
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            setSpeaking(false);
          };
          await audio.play();
          return;
        }
      } catch {
        // Fall through to Web Speech Synthesis
      }

      // 2. Fallback to Browser SpeechSynthesis
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(cleaned);
        utter.rate = vivaPersona === 'rigorous' ? 0.98 : 1.02;
        utter.pitch = vivaPersona === 'rigorous' ? 0.92 : 1.03;
        utter.onend = () => setSpeaking(false);
        utter.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeaking(false);
      }
    },
    [stopSpeech],
  );

  useEffect(() => {
    return () => {
      stopSpeech();
      recognitionRef.current?.stop();
    };
  }, [stopSpeech]);

  const loadOverview = useCallback(async () => {
    try {
      const data = await studioApi<{ sessions: VivaSessionRecord[]; smartNotes: GroundingSmartNote[] }>('/api/v1/studios/viva');
      const list = data.sessions ?? [];
      setSessions(list);
      setSmartNotes(data.smartNotes ?? []);
      const hit = (queryId && list.find(s => s.id === queryId)) || list[0] || null;
      if (hit) setSession(hit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Viva Studio');
    }
  }, [queryId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const startViva = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    stopSpeech();
    try {
      const res = await studioApi<{ session: VivaSessionRecord; spokenText: string }>(
        '/api/v1/studios/viva',
        studioJson({
          topic,
          notebookId: notebookId || undefined,
          sourceIds: sourceIds.length ? sourceIds : undefined,
          smartNoteId: smartNoteId || undefined,
          persona,
          difficulty,
          questionCount: Number(questionCount) || 4,
          useAi,
        }),
      );
      setSession(res.session);
      setSessions(prev => [res.session, ...prev.filter(s => s.id !== res.session.id)]);
      setAnswer('');
      setInputMode('typed');
      if (autoSpeak && res.spokenText) {
        void speakUtterance(res.spokenText, res.session.persona);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start oral viva');
    } finally {
      setBusy(false);
    }
  };

  const submitAnswer = async (skipFollowUp = false) => {
    if (!session) return;
    setBusy(true);
    setError('');
    setNotice('');
    if (listeningWebStt) {
      recognitionRef.current?.stop();
      setListeningWebStt(false);
    }
    try {
      const res = await studioApi<{
        action: 'follow_up' | 'next_question' | 'completed';
        spokenText: string;
        session: VivaSessionRecord;
      }>(
        '/api/v1/studios/viva',
        studioJson({
          action: 'turn',
          sessionId: session.id,
          answer,
          inputMode,
          skipFollowUp,
          useAi,
        }),
      );
      setSession(res.session);
      setSessions(prev => [res.session, ...prev.filter(s => s.id !== res.session.id)]);
      setAnswer('');
      setInputMode('typed');

      if (res.action === 'follow_up') {
        setNotice('Examiner posed a probing defence follow-up question.');
      } else if (res.action === 'completed') {
        setNotice('Viva completed — competency scores logged to your Mastery Profile.');
      }
      if (autoSpeak && res.spokenText) {
        void speakUtterance(res.spokenText, res.session.persona);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit viva response');
    } finally {
      setBusy(false);
    }
  };

  // Live Browser SpeechRecognition STT
  const toggleWebSpeechStt = () => {
    if (listeningWebStt) {
      recognitionRef.current?.stop();
      setListeningWebStt(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setError('Live Web Speech dictation is unavailable in this browser; use "Record Clip (/transcriber)" or type your response.');
      return;
    }
    stopSpeech();
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = event => {
      let chunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          chunk += event.results[i][0].transcript + ' ';
        }
      }
      if (chunk.trim()) {
        setInputMode('voice');
        setAnswer(prev => (prev ? prev.trimEnd() + ' ' + chunk.trim() : chunk.trim()));
      }
    };
    rec.onerror = () => setListeningWebStt(false);
    rec.onend = () => setListeningWebStt(false);
    recognitionRef.current = rec;
    rec.start();
    setListeningWebStt(true);
  };

  // Server STT via MediaRecorder -> /transcriber
  const toggleClipRecorder = async () => {
    if (recordingClip) {
      mediaRecorderRef.current?.stop();
      setRecordingClip(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is unavailable in this browser context.');
      return;
    }
    try {
      stopSpeech();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = e => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (!blob.size) return;
        setTranscribing(true);
        setError('');
        try {
          const form = new FormData();
          form.append('audio', blob, 'viva-response.webm');
          const res = await fetch('/transcriber', { method: 'POST', credentials: 'same-origin', body: form });
          const data = (await res.json()) as { ok?: boolean; transcription?: string; error?: string };
          if (!res.ok || !data.ok || !data.transcription) {
            throw new Error(data.error || 'Server transcription unavailable; use Live Mic Dictation or typed answer.');
          }
          setInputMode('voice');
          setAnswer(prev => (prev ? prev.trimEnd() + ' ' + data.transcription!.trim() : data.transcription!.trim()));
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not transcribe audio clip');
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingClip(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone permission denied');
    }
  };

  const removeSession = async (id: string) => {
    try {
      await studioApi('/api/v1/studios/viva?id=' + encodeURIComponent(id), { method: 'DELETE' });
      const rem = sessions.filter(s => s.id !== id);
      setSessions(rem);
      if (session?.id === id) setSession(rem[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete viva session');
    }
  };

  const activeItem =
    session && session.status === 'active'
      ? session.items[Math.min(session.currentQuestionIndex, session.items.length - 1)] ?? null
      : null;
  const personaMeta = session ? VIVA_PERSONA_META.find(p => p.id === session.persona) : null;

  return (
    <VisualStudioShell
      tab="viva"
      kicker="Spoken Studio · Oral Examination"
      title="Viva Studio"
      subtitle="Spoken oral defence simulator grounded in your notebook sources or study topics — featuring supportive or rigorous committee personas, unified TTS & microphone STT, dynamic probing follow-up defence questions, explicit 4-dimension rubric grading, mastery logging, and downloadable examiner reports."
      actions={
        session ? (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#b5b5b5', cursor: 'pointer' }}>
              <input type="checkbox" checked={autoSpeak} onChange={e => setAutoSpeak(e.target.checked)} />
              Auto-Speak Examiner
            </label>
            {speaking ? (
              <button type="button" className="vs-btn vs-btn-sm" onClick={stopSpeech}>
                ⏹ Stop Voice
              </button>
            ) : null}
            <a
              className="vs-btn"
              href={`/api/v1/studios/viva/export?id=${encodeURIComponent(session.id)}&format=md`}
            >
              Download Transcript (.md)
            </a>
            <a
              className="vs-btn vs-btn-accent"
              href={`/api/v1/studios/viva/export?id=${encodeURIComponent(session.id)}&format=html`}
            >
              Examiner Report (.html)
            </a>
          </>
        ) : null
      }
    >
      <style>{VIVA_CSS}</style>

      <div className="vs-col" style={{ gap: 16 }}>
        {/* Viva Configuration Panel */}
        <Panel
          title="Configure Oral Viva Examination"
          subtitle="Choose your examiner committee persona, difficulty level, and grounded notebook sources."
          actions={
            sessions.length > 0 ? (
              <div className="vs-row">
                <select
                  className="vs-select"
                  style={{ width: 250 }}
                  value={session?.id ?? ''}
                  onChange={e => {
                    const hit = sessions.find(s => s.id === e.target.value);
                    if (hit) {
                      stopSpeech();
                      setSession(hit);
                      setAnswer('');
                    }
                  }}
                >
                  {sessions.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.title} · {s.status === 'completed' ? `${s.summary?.overallPercent ?? 0}%` : 'In Progress'}
                    </option>
                  ))}
                </select>
                {session ? (
                  <button type="button" className="vs-btn vs-btn-sm vs-btn-danger" onClick={() => void removeSession(session.id)}>
                    Delete
                  </button>
                ) : null}
              </div>
            ) : null
          }
        >
          <div className="vs-col">
            <VisualGroundingBar
              topic={topic}
              onTopicChange={setTopic}
              notebookId={notebookId}
              onNotebookChange={setNotebookId}
              selectedSourceIds={sourceIds}
              onSourcesChange={setSourceIds}
              smartNotes={smartNotes}
              smartNoteId={smartNoteId}
              onSmartNoteChange={setSmartNoteId}
              disabled={busy}
            />
            <div className="vs-row" style={{ alignItems: 'flex-end' }}>
              <label className="vs-field" style={{ flex: 2 }}>
                <span className="vs-label">Examiner Persona</span>
                <select className="vs-select" value={persona} disabled={busy} onChange={e => setPersona(e.target.value as VivaPersona)}>
                  {VIVA_PERSONA_META.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="vs-field">
                <span className="vs-label">Difficulty</span>
                <select className="vs-select" value={difficulty} disabled={busy} onChange={e => setDifficulty(e.target.value as VivaDifficulty)}>
                  {VIVA_DIFFICULTIES.map(d => (
                    <option key={d} value={d}>
                      {d.charAt(0).toUpperCase() + d.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="vs-field" style={{ maxWidth: 120 }}>
                <span className="vs-label">Questions</span>
                <input
                  className="vs-input"
                  type="number"
                  min={2}
                  max={10}
                  value={questionCount}
                  disabled={busy}
                  onChange={e => setQuestionCount(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: '#b5b5b5', paddingBottom: 10, cursor: 'pointer' }}>
                <input type="checkbox" checked={useAi} disabled={busy} onChange={e => setUseAi(e.target.checked)} />
                AI Examiner when configured
              </label>
              <AiButton
                variant="solid"
                loadingLabel={['Convening examiner', 'Preparing questions']}
                doneLabel="Viva ready"
                disabled={busy}
                onClick={() => startViva()}
              >
                Begin Spoken Viva
              </AiButton>
              {busy && <GenStatus label="Convening viva" />}
            </div>
          </div>
        </Panel>

        {error ? <p className="vs-error" role="alert">{error}</p> : null}
        {notice ? <p className="vs-notice" role="status">{notice}</p> : null}

        {session ? (
          <>
            <ProvenanceStrip provenance={session.provenance} />

            {/* Committee Verdict Banner when Completed */}
            {session.status === 'completed' && session.summary ? (
              <div className="vv-verdict">
                <div className="vs-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <span className="vs-badge vs-badge-good">COMMITTEE VERDICT · MASTERY LOGGED</span>
                    <h2 style={{ margin: '8px 0 4px', fontSize: 26, color: '#f5f5f5', letterSpacing: '-.03em' }}>
                      {session.summary.verdict} — {session.summary.overallPercent}%
                    </h2>
                    <p style={{ margin: 0, fontSize: 13.5, color: '#b5b5b5', maxWidth: 740, lineHeight: 1.55 }}>
                      {session.summary.committeeClosingStatement}
                    </p>
                  </div>
                  <div className="vs-row">
                    <span className="vs-badge">Clarity {session.summary.averages.clarity}/5</span>
                    <span className="vs-badge">Accuracy {session.summary.averages.conceptualAccuracy}/5</span>
                    <span className="vs-badge">Depth {session.summary.averages.depth}/5</span>
                    <span className="vs-badge">Evidence {session.summary.averages.evidenceUse}/5</span>
                  </div>
                </div>
                {session.summary.priorityRevisionConcepts.length > 0 ? (
                  <div style={{ marginTop: 12, fontSize: 12.5, color: '#e2c28f' }}>
                    <strong>Priority Revision Concepts:</strong> {session.summary.priorityRevisionConcepts.join(' · ')}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="vv-grid">
              {/* Left: Live Spoken Turn Stage */}
              <div className="vs-col">
                {activeItem ? (
                  <Panel
                    title={`Question ${activeItem.number} of ${session.items.length} · ${activeItem.concept}`}
                    subtitle={personaMeta ? `${personaMeta.title} (${session.difficulty})` : undefined}
                    actions={
                      <button
                        type="button"
                        className="vs-btn vs-btn-sm"
                        onClick={() =>
                          void speakUtterance(
                            session.awaitingFollowUp && activeItem.followUpQuestion
                              ? activeItem.followUpQuestion
                              : activeItem.question,
                            session.persona,
                          )
                        }
                      >
                        🔊 Speak Question
                      </button>
                    }
                  >
                    <div className="vs-col" style={{ gap: 14 }}>
                      <div className="vv-examiner-box">
                        <div style={{ fontSize: 11, fontWeight: 750, letterSpacing: '.12em', color: 'var(--vs-accent)', marginBottom: 6 }}>
                          PRIMARY ORAL QUESTION
                        </div>
                        <div style={{ fontSize: 15.5, lineHeight: 1.55, color: '#f5f5f5', fontWeight: 560 }}>
                          {activeItem.question}
                        </div>
                        {activeItem.sourceRefs.length > 0 ? (
                          <div style={{ marginTop: 10, fontSize: 11.5, color: '#858585' }}>
                            Grounded in: {activeItem.sourceRefs.map(r => `${r.filename}${r.page ? ` p.${r.page}` : ''}`).join(' · ')}
                          </div>
                        ) : null}
                      </div>

                      {activeItem.primaryAnswer ? (
                        <div className="vv-bubble vv-bubble-a">
                          <strong>Your Initial Answer ({activeItem.primaryAnswer.inputMode}):</strong> {activeItem.primaryAnswer.text}
                        </div>
                      ) : null}

                      {session.awaitingFollowUp && activeItem.followUpQuestion ? (
                        <div className="vv-followup-box">
                          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.12em', color: '#e2c28f', marginBottom: 6 }}>
                            ⚡ PROBING DEFENCE FOLLOW-UP · {(activeItem.followUpReason || 'CLARIFICATION').toUpperCase()}
                          </div>
                          <div style={{ fontSize: 14.5, lineHeight: 1.52, color: '#f5e6c4' }}>{activeItem.followUpQuestion}</div>
                        </div>
                      ) : null}

                      {/* Voice Mode Orb — mounted ONLY when oral defense voice mode is active */}
                      {(listeningWebStt || recordingClip || speaking) ? (
                        <div className="vv-voice-stage" role="status" aria-live="polite">
                          <OrbDither
                            active={listeningWebStt || recordingClip || speaking}
                            state={listeningWebStt || recordingClip ? 'listening' : speaking ? 'speaking' : 'thinking'}
                            size={52}
                            colors={['#050506', '#9a9aa2', '#d4d4d8', '#ffffff']}
                            reduced={!prefs.motion}
                            lowResource={lite}
                          />
                          <div className="vv-voice-meta">
                            <strong>
                              {listeningWebStt
                                ? 'Listening to your oral response'
                                : recordingClip
                                  ? 'Recording defense audio clip'
                                  : 'Examiner speaking question'}
                            </strong>
                            <span>
                              {speaking ? 'Use Stop Audio to interrupt.' : 'Speak clearly; transcript updates below.'}
                            </span>
                          </div>
                        </div>
                      ) : null}

                      {/* Spoken Mic + Typed Fallback Composer */}
                      <div className="vs-col">
                        <div className="vv-mic-bar">
                          <button
                            type="button"
                            className={`vs-btn ${listeningWebStt ? 'vs-btn-danger' : 'vs-btn-accent'}`}
                            disabled={busy || transcribing}
                            onClick={toggleWebSpeechStt}
                          >
                            {listeningWebStt ? (
                              <>
                                <span className="vv-mic-pulse" /> Stop Live Dictation
                              </>
                            ) : (
                              '🎙 Speak Answer (Live STT)'
                            )}
                          </button>

                          <button
                            type="button"
                            className={`vs-btn ${recordingClip ? 'vs-btn-danger' : ''}`}
                            disabled={busy || transcribing}
                            onClick={() => void toggleClipRecorder()}
                          >
                            {recordingClip
                              ? '⏹ Stop & Transcribe Clip'
                              : transcribing
                                ? 'Transcribing via /transcriber…'
                                : '⏺ Record Clip (/transcriber)'}
                          </button>

                          <span className="vs-badge">Mode: {inputMode === 'voice' ? 'Spoken Voice' : 'Typed Fallback'}</span>
                        </div>

                        <textarea
                          className="vs-textarea"
                          style={{ minHeight: 120, fontSize: 13.5 }}
                          value={answer}
                          disabled={busy}
                          placeholder={
                            session.awaitingFollowUp
                              ? 'Defend your reasoning with specific causal mechanisms and concrete evidence…'
                              : 'Speak via microphone or type your oral explanation here (state the principle, explain the mechanism, and cite an example)…'
                          }
                          onChange={e => setAnswer(e.target.value)}
                        />

                        <div className="vs-row" style={{ justifyContent: 'flex-end' }}>
                          {session.awaitingFollowUp ? (
                            <button
                              type="button"
                              className="vs-btn"
                              disabled={busy}
                              onClick={() => void submitAnswer(true)}
                            >
                              Skip Follow-up & Grade Now
                            </button>
                          ) : null}
                          <AiButton
                            variant="solid"
                            loadingLabel={['Evaluating defense', 'Scoring rubric']}
                            doneLabel="Graded"
                            disabled={busy || !answer.trim()}
                            onClick={() => submitAnswer(false)}
                          >
                            {session.awaitingFollowUp
                              ? 'Submit Defence & Grade Competency'
                              : 'Submit Oral Response'}
                          </AiButton>
                        </div>
                      </div>
                    </div>
                  </Panel>
                ) : null}

                {/* Graded Transcript History */}
                <Panel
                  title="Oral Defence Transcript & Competency Grades"
                  subtitle="Explicit rubric scores across Clarity, Conceptual Accuracy, Depth, and Evidence Use."
                >
                  <div className="vs-col" style={{ gap: 12 }}>
                    {session.items.filter(it => it.rubric !== null).length === 0 ? (
                      <p style={{ margin: 0, fontSize: 12.5, color: '#858585' }}>
                        Complete your first oral response above to see the examiner’s 4-dimension competency rubric breakdown and reference answer.
                      </p>
                    ) : null}
                    {session.items
                      .filter(it => it.rubric !== null)
                      .map(item => (
                        <div key={item.id} className="vv-turn-item">
                          <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                            <strong style={{ fontSize: 14, color: '#f5f5f5' }}>
                              Q{item.number}: {item.concept}
                            </strong>
                            <span className={`vs-badge ${item.rubric!.percent >= 70 ? 'vs-badge-good' : 'vs-badge-warn'}`}>
                              {item.rubric!.total} / 20 ({item.rubric!.percent}%)
                            </span>
                          </div>
                          <div className="vv-bubble vv-bubble-q">
                            <strong>Examiner:</strong> {item.question}
                          </div>
                          {item.primaryAnswer ? (
                            <div className="vv-bubble vv-bubble-a">
                              <strong>Candidate ({item.primaryAnswer.inputMode}):</strong> {item.primaryAnswer.text}
                            </div>
                          ) : null}
                          {item.followUpQuestion ? (
                            <>
                              <div className="vv-bubble vv-bubble-f">
                                <strong>Probing Defence Follow-up:</strong> {item.followUpQuestion}
                              </div>
                              {item.followUpAnswer ? (
                                <div className="vv-bubble vv-bubble-a">
                                  <strong>Candidate Defence ({item.followUpAnswer.inputMode}):</strong> {item.followUpAnswer.text}
                                </div>
                              ) : null}
                            </>
                          ) : null}
                          <RubricCards rubric={item.rubric!} />
                          <div style={{ fontSize: 12.5, color: '#c4c4cc' }}>
                            <strong style={{ color: 'var(--vs-accent)' }}>Examiner Commentary:</strong> {item.rubric!.examinerFeedback}
                          </div>
                          <details style={{ fontSize: 12.5, color: '#858585' }}>
                            <summary style={{ cursor: 'pointer', fontWeight: 650, color: '#b5b5b5' }}>View Reference Model Answer</summary>
                            <p style={{ margin: '6px 0 0', lineHeight: 1.5 }}>{item.modelAnswer}</p>
                          </details>
                        </div>
                      ))}
                  </div>
                </Panel>
              </div>

              {/* Right: Viva Progress & Rubric Guide */}
              <div className="vs-col">
                <Panel title="Competency Schedule" subtitle={`${session.items.filter(i => i.rubric !== null).length} of ${session.items.length} competencies graded`}>
                  <div className="vs-col" style={{ gap: 8 }}>
                    {session.items.map((it, idx) => {
                      const isCurrent = session.status === 'active' && idx === session.currentQuestionIndex;
                      return (
                        <div
                          key={it.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            background: isCurrent ? 'color-mix(in srgb, var(--pl-accent) 12%, transparent)' : 'transparent',
                            border: `1px solid ${isCurrent ? 'color-mix(in srgb, var(--pl-accent) 55%, #252525)' : '#252525'}`,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11, color: '#858585', fontWeight: 700 }}>
                              QUESTION {it.number} {it.followUpQuestion ? '· DEFENCE PROBED' : ''}
                            </div>
                            <div style={{ fontSize: 13, fontWeight: 650, color: '#f5f5f5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {it.concept}
                            </div>
                          </div>
                          {it.rubric ? (
                            <span className={`vs-badge ${it.rubric.percent >= 70 ? 'vs-badge-good' : 'vs-badge-warn'}`}>
                              {it.rubric.percent}%
                            </span>
                          ) : isCurrent ? (
                            <span className="vs-badge vs-badge-accent">{session.awaitingFollowUp ? 'Follow-up' : 'Active'}</span>
                          ) : (
                            <span className="vs-badge">Pending</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Panel>

                <Panel title="4-Dimension Oral Rubric" subtitle="How each competency is evaluated (20 pts max)">
                  <div className="vs-col" style={{ gap: 8, fontSize: 12.5, color: '#858585', lineHeight: 1.5 }}>
                    <div>
                      <strong style={{ color: '#f5f5f5' }}>1. Clarity (0–5):</strong> Direct, well-structured spoken progression without vague hedging.
                    </div>
                    <div>
                      <strong style={{ color: '#f5f5f5' }}>2. Conceptual Accuracy (0–5):</strong> Precision of domain principles, laws, and definitions.
                    </div>
                    <div>
                      <strong style={{ color: '#f5f5f5' }}>3. Depth (0–5):</strong> Causal mechanisms, boundary conditions, and resilience under defence follow-up probes.
                    </div>
                    <div>
                      <strong style={{ color: '#f5f5f5' }}>4. Evidence Use (0–5):</strong> Concrete examples, quantitative relations, or grounded source facts.
                    </div>
                  </div>
                </Panel>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </VisualStudioShell>
  );
}
