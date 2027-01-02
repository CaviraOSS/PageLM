'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import OrbDither, { type OrbDitherState } from '@/components/pagelm/orb-dither';
import { StreamingText } from './_orbui/components/streaming-text';
import './orbui.css';
import { readStoredChatControls } from './chat-preferences';
import type { CitationItem } from '../../_components/workspace-api';
import type { ClaimVerificationReport } from '../../../../modules/ai/claim-verifier';
import type { ChatTutorBadge } from './chat-protocol';

type SpeechRecognitionInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal?: boolean; 0?: { transcript: string } }> }) => void) | null;
  onspeechstart?: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
};

type VoicePhase = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking';

type VoiceTurnEntry = {
  id: string;
  role: 'user' | 'tutor';
  text: string;
};

export default function VoiceTutorPanel({
  sessionKey,
  establishedChatId,
  notebookId,
  sourceIds,
  temporary,
  activeTutorName,
  onSessionEstablished,
  onClose,
  presentation,
}: {
  sessionKey: string;
  establishedChatId?: string;
  notebookId?: string;
  sourceIds: string[];
  temporary: boolean;
  activeTutorName?: string;
  onSessionEstablished: (chatId: string) => void;
  onClose: () => void;
  presentation?: 'session';
}) {
  const { chat, toast, prefs } = useWorkspace();

  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [handsFree, setHandsFree] = useState(true);
  const [useServerTts, setUseServerTts] = useState(false);
  const [captureMode, setCaptureMode] = useState<'webspeech' | 'transcribe'>('webspeech');
  const [hasWebSpeech, setHasWebSpeech] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [playbackLevel, setPlaybackLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [turns, setTurns] = useState<VoiceTurnEntry[]>([]);

  const phaseRef = useRef<VoicePhase>('idle');
  phaseRef.current = phase;
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const currentChatIdRef = useRef<string | undefined>(establishedChatId);
  useEffect(() => {
    if (establishedChatId) currentChatIdRef.current = establishedChatId;
  }, [establishedChatId]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackRafRef = useRef<number | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);
  const latestDraftTranscript = useRef('');
  const bargeFramesRef = useRef(0);

  useEffect(() => {
    const win = window as typeof window & {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (SR) {
      setHasWebSpeech(true);
      setCaptureMode('webspeech');
    } else {
      setHasWebSpeech(false);
      setCaptureMode('transcribe');
    }
  }, []);

  const stopAudioPlayback = useCallback(() => {
    if (playbackRafRef.current !== null) {
      cancelAnimationFrame(playbackRafRef.current);
      playbackRafRef.current = null;
    }
    if (playbackCtxRef.current) {
      void playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }
    setPlaybackLevel(0);
    if (audioPlayerRef.current) {
      try {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.src = '';
      } catch {}
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  }, []);

  const stopMicMonitor = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) track.stop();
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const cleanupAll = useCallback(() => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    try { recognitionRef.current?.abort(); } catch {}
    recognitionRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
    mediaRecorderRef.current = null;
    inFlightRef.current?.abort();
    inFlightRef.current = null;
    stopAudioPlayback();
    stopMicMonitor();
  }, [stopAudioPlayback, stopMicMonitor]);

  useEffect(() => cleanupAll, [cleanupAll]);

  const startListeningRef = useRef<() => void>(() => {});

  const playTutorSpeech = useCallback(
    (spokenText: string, serverAudio?: { mime: string; base64: string }) => {
      stopAudioPlayback();
      setPhase('speaking');
      bargeFramesRef.current = 0;

      const onFinishedSpeaking = () => {
        if (phaseRef.current !== 'speaking') return;
        if (handsFreeRef.current) {
          startListeningRef.current();
        } else {
          setPhase('idle');
        }
      };

      if (serverAudio?.base64) {
        const audio = new Audio(`data:${serverAudio.mime || 'audio/mpeg'};base64,${serverAudio.base64}`);
        audio.muted = muted;
        audioPlayerRef.current = audio;
        audio.onended = () => {
          if (playbackRafRef.current !== null) { cancelAnimationFrame(playbackRafRef.current); playbackRafRef.current = null; }
          setPlaybackLevel(0);
          onFinishedSpeaking();
        };
        audio.onerror = () => {
          if (playbackRafRef.current !== null) { cancelAnimationFrame(playbackRafRef.current); playbackRafRef.current = null; }
          setPlaybackLevel(0);
          onFinishedSpeaking();
        };
        try {
          const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            playbackCtxRef.current = ctx;
            const src = ctx.createMediaElementSource(audio);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            analyser.connect(ctx.destination);
            const buf = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              if (!audioPlayerRef.current || audioPlayerRef.current.paused) { setPlaybackLevel(0); return; }
              analyser.getByteTimeDomainData(buf);
              let sumSq = 0;
              for (let i = 0; i < buf.length; i++) {
                const norm = (buf[i] - 128) / 128;
                sumSq += norm * norm;
              }
              setPlaybackLevel(Math.min(1, Math.sqrt(sumSq / buf.length) * 4.2));
              playbackRafRef.current = requestAnimationFrame(tick);
            };
            playbackRafRef.current = requestAnimationFrame(tick);
          }
        } catch {}
        void audio.play().catch(() => onFinishedSpeaking());
        return;
      }

      if (typeof window !== 'undefined' && window.speechSynthesis && !muted) {
        const utter = new SpeechSynthesisUtterance(spokenText.slice(0, 4000));
        utter.rate = 1.03;
        utter.onend = onFinishedSpeaking;
        utter.onerror = onFinishedSpeaking;
        window.speechSynthesis.speak(utter);
      } else {
        onFinishedSpeaking();
      }
    },
    [muted, stopAudioPlayback],
  );

  const sendVoiceTurn = useCallback(
    async (spokenPrompt: string) => {
      const cleaned = spokenPrompt.trim();
      if (!cleaned) {
        setPhase('idle');
        return;
      }
      setInterimText('');
      latestDraftTranscript.current = '';
      setTurns((prev) => [...prev.slice(-14), { id: `u-${Date.now()}`, role: 'user', text: cleaned }]);
      setPhase('thinking');

      inFlightRef.current?.abort();
      const controller = new AbortController();
      inFlightRef.current = controller;

      const prefs = readStoredChatControls();
      try {
        const res = await fetch('/chat/voice', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: cleaned,
            ...(currentChatIdRef.current ? { chatId: currentChatIdRef.current } : {}),
            ...(notebookId ? { notebookId } : {}),
            ...(sourceIds.length ? { sourceIds } : {}),
            level: prefs.level,
            socratic: prefs.socratic,
            temporary,
            ...(prefs.tutorId ? { tutorId: prefs.tutorId } : {}),
            speakServerTts: useServerTts,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          chatId?: string;
          notebookId?: string;
          temporary?: boolean;
          userSeq?: number;
          assistantSeq?: number;
          spokenText?: string;
          answer?: string;
          citations?: CitationItem[];
          verification?: ClaimVerificationReport;
          tutor?: ChatTutorBadge;
          audio?: { mime: string; base64: string; duration: number };
          error?: string;
        };
        if (!res.ok || !data.ok || !data.chatId || !data.spokenText || !data.answer) {
          throw new Error(data.error || 'Voice tutor could not respond.');
        }

        const wasNew = !currentChatIdRef.current;
        currentChatIdRef.current = data.chatId;

        chat.appendVoiceTurn(sessionKey, {
          chatId: data.chatId,
          notebookId: data.notebookId,
          temporary: data.temporary,
          userText: cleaned,
          userSeq: data.userSeq ?? Date.now(),
          assistantSeq: data.assistantSeq ?? Date.now() + 1,
          answer: data.answer,
          citations: data.citations,
          verification: data.verification,
          tutor: data.tutor,
        });

        if (wasNew) {
          onSessionEstablished(data.chatId);
        }

        setTurns((prev) => [...prev.slice(-14), { id: `a-${Date.now()}`, role: 'tutor', text: data.spokenText! }]);
        playTutorSpeech(data.spokenText, data.audio);
      } catch (err) {
        if (controller.signal.aborted) return;
        toast(err instanceof Error ? err.message : 'Voice Tutor turn failed.');
        setPhase('idle');
      }
    },
    [chat, notebookId, onSessionEstablished, playTutorSpeech, sessionKey, sourceIds, temporary, toast, useServerTts],
  );

  // Start Web Audio level meter + Barge-in detector
  const ensureMicLevelMonitor = useCallback(async () => {
    if (mediaStreamRef.current || !navigator.mediaDevices?.getUserMedia) return null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      mediaStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          analyser.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i++) {
            const norm = (buf[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          setMicLevel(Math.min(1, rms * 4.2));

          // Barge-in interrupt detection while tutor is speaking
          if (phaseRef.current === 'speaking' && rms > 0.16) {
            bargeFramesRef.current += 1;
            if (bargeFramesRef.current >= 12) {
              bargeFramesRef.current = 0;
              stopAudioPlayback();
              startListeningRef.current();
              return;
            }
          } else {
            bargeFramesRef.current = Math.max(0, bargeFramesRef.current - 1);
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }
      return stream;
    } catch {
      return null;
    }
  }, [stopAudioPlayback]);

  const startWebSpeechCapture = useCallback(() => {
    const win = window as typeof window & {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SR) return;
    try { recognitionRef.current?.abort(); } catch {}
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || 'en-US';
    recognitionRef.current = rec;
    latestDraftTranscript.current = '';
    setInterimText('');
    setPhase('listening');
    void ensureMicLevelMonitor();

    rec.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += (event.results[i]?.[0]?.transcript ?? '') + ' ';
      }
      const trimmed = combined.trim();
      latestDraftTranscript.current = trimmed;
      setInterimText(trimmed);

      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      if (trimmed) {
        silenceTimerRef.current = setTimeout(() => {
          try { rec.stop(); } catch {}
        }, 1450);
      }
    };

    rec.onend = () => {
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      const captured = latestDraftTranscript.current.trim();
      if (captured && phaseRef.current === 'listening') {
        void sendVoiceTurn(captured);
      } else if (phaseRef.current === 'listening') {
        setPhase('idle');
      }
    };

    rec.onerror = () => {
      if (phaseRef.current === 'listening') setPhase('idle');
    };

    try {
      rec.start();
    } catch {
      toast('Could not start speech recognition.');
      setPhase('idle');
    }
  }, [ensureMicLevelMonitor, sendVoiceTurn, toast]);

  const startTranscriberCapture = useCallback(async () => {
    const stream = mediaStreamRef.current ?? (await ensureMicLevelMonitor());
    if (!stream || typeof MediaRecorder === 'undefined') {
      toast('Microphone capture is unavailable in this browser.');
      setPhase('idle');
      return;
    }
    recordedChunksRef.current = [];
    const recorder = new MediaRecorder(stream);
    mediaRecorderRef.current = recorder;
    setInterimText('Recording audio for /transcriber… click Send Audio when finished.');
    setPhase('listening');

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    recorder.onstop = async () => {
      const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
      recordedChunksRef.current = [];
      if (!blob.size) {
        setPhase('idle');
        return;
      }
      setPhase('transcribing');
      setInterimText('Transcribing audio…');
      try {
        const form = new FormData();
        form.append('file', blob, 'voice-turn.webm');
        const res = await fetch('/transcriber', { method: 'POST', body: form });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; transcription?: string; error?: string };
        if (!res.ok || !data.ok || !data.transcription?.trim()) {
          throw new Error(data.error || 'Could not transcribe recorded audio.');
        }
        await sendVoiceTurn(data.transcription.trim());
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Audio transcription failed.');
        setPhase('idle');
        setInterimText('');
      }
    };
    recorder.start();
  }, [ensureMicLevelMonitor, sendVoiceTurn, toast]);

  const startListening = useCallback(() => {
    stopAudioPlayback();
    inFlightRef.current?.abort();
    if (captureMode === 'webspeech' && hasWebSpeech) {
      startWebSpeechCapture();
    } else {
      void startTranscriberCapture();
    }
  }, [captureMode, hasWebSpeech, startTranscriberCapture, startWebSpeechCapture, stopAudioPlayback]);

  startListeningRef.current = startListening;

  function interruptOrStop() {
    if (phase === 'speaking' || phase === 'thinking') {
      stopAudioPlayback();
      inFlightRef.current?.abort();
      startListening();
      return;
    }
    if (phase === 'listening') {
      if (captureMode === 'transcribe' && mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
        return;
      }
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      try { recognitionRef.current?.stop(); } catch {}
      if (!latestDraftTranscript.current.trim()) setPhase('idle');
      return;
    }
    startListening();
  }

  return (
    <section className={`chat-voice-panel pagelm-orbui${presentation ? ' chat-voice-stage' : ''}`} aria-label="Real-time Voice Tutor">
      <div className="chat-voice-header">
        <div className="chat-voice-identity">
          <span className={`lm-rm-voice-orb is-${phase}`}>
            <OrbDither
              state={({
                idle: 'idle',
                listening: 'listening',
                transcribing: 'thinking',
                thinking: 'thinking',
                speaking: 'speaking',
              } as Record<VoicePhase, OrbDitherState>)[phase]}
              level={phase === 'listening' ? (muted ? 0 : micLevel) : phase === 'speaking' ? (muted ? 0 : playbackLevel) : 0}
              size={presentation ? 156 : 72}
              reduced={!prefs.motion}
              lowResource={prefs.performance === 'lite'}
              active
            />
          </span>
          <div>
            <strong>Voice Tutor {activeTutorName ? `· ${activeTutorName}` : ''}</strong>
            <span className="chat-voice-phase-label" role="status" aria-live="polite">
              {phase === 'idle' && 'Ready — press Speak or ask below'}
              {phase === 'listening' && 'Listening… pause to send'}
              {phase === 'transcribing' && 'Transcribing audio via /transcriber…'}
              {phase === 'thinking' && 'Tutor is thinking…'}
              {phase === 'speaking' && 'Tutor speaking — speak or click Interrupt to barge in'}
            </span>
          </div>
        </div>

        <div className="chat-voice-controls">
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={handsFree}
            onClick={() => setHandsFree((v) => !v)}
            title="Automatically resume listening after each tutor reply"
          >
            Hands-free: {handsFree ? 'On' : 'Off'}
          </button>
          {hasWebSpeech && (
            <button
              type="button"
              className="chat-pill-toggle"
              onClick={() => setCaptureMode((m) => (m === 'webspeech' ? 'transcribe' : 'webspeech'))}
              title="Switch between low-latency browser Web Speech and server /transcriber capture"
            >
              STT: {captureMode === 'webspeech' ? 'Web Speech' : 'Server /transcriber'}
            </button>
          )}
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={useServerTts}
            onClick={() => setUseServerTts((v) => !v)}
            title="Use unified server TTS provider when configured, falling back to browser SpeechSynthesis"
          >
            TTS: {useServerTts ? 'Unified Provider' : 'Browser Voice'}
          </button>
          <button
            type="button"
            className={`chat-voice-main-btn is-${phase}`}
            onClick={interruptOrStop}
          >
            <Icon name={phase === 'speaking' ? 'pause' : 'mic'} size={15} />
            <span>
              {phase === 'idle' && 'Start Speaking'}
              {phase === 'listening' && (captureMode === 'transcribe' ? 'Send Audio' : 'Done Speaking')}
              {phase === 'transcribing' && 'Transcribing…'}
              {phase === 'thinking' && 'Cancel & Speak'}
              {phase === 'speaking' && 'Barge-in / Interrupt'}
            </span>
          </button>
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={muted}
            aria-label={muted ? 'Unmute voice' : 'Mute voice'}
            onClick={() => {
              setMuted(prev => {
                const next = !prev;
                if (audioPlayerRef.current) audioPlayerRef.current.muted = next;
                if (mediaStreamRef.current) {
                  for (const track of mediaStreamRef.current.getAudioTracks()) track.enabled = !next;
                }
                if (next && typeof window !== 'undefined' && window.speechSynthesis) {
                  try { window.speechSynthesis.cancel(); } catch {}
                }
                return next;
              });
            }}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
          <button
            type="button"
            className="chat-pill-toggle"
            aria-label="End voice session"
            onClick={() => {
              cleanupAll();
              onClose();
            }}
          >
            End
          </button>
        </div>
      </div>

      {(interimText || turns.length > 0) && (
        <div className="chat-voice-transcript" aria-live="polite">
          {turns.slice(-4).map((t) => (
            <div key={t.id} className={`chat-voice-turn is-${t.role}`}>
              <span className="chat-voice-turn-role">{t.role === 'user' ? 'You' : 'Tutor'}</span>
              <p>{t.text}</p>
            </div>
          ))}
          {interimText && (
            <div className="chat-voice-turn is-interim pagelm-orbui">
              <span className="chat-voice-turn-role">Live</span>
              <p><StreamingText text={interimText} streaming by="word" /></p>
            </div>
          )}
        </div>
      )}

      <form
        className="chat-voice-text-fallback"
        onSubmit={(e) => {
          e.preventDefault();
          if (!manualInput.trim() || phase === 'thinking') return;
          const text = manualInput.trim();
          setManualInput('');
          stopAudioPlayback();
          void sendVoiceTurn(text);
        }}
      >
        <input
          type="text"
          maxLength={1000}
          value={manualInput}
          placeholder={presentation ? 'Type instead of speaking…' : 'Or type a quick spoken turn to test Voice Tutor loop…'}
          aria-label="Type a voice tutor turn"
          onChange={(e) => setManualInput(e.target.value)}
        />
        <button type="submit" disabled={!manualInput.trim() || phase === 'thinking'}>
          Speak Reply
        </button>
      </form>
    </section>
  );
}
