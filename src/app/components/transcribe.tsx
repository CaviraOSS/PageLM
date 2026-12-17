'use client';

import { useEffect, useRef, useState } from 'react';

export default function Transcribe() {
  const [file, set_file] = useState<File | null>(null), [text, set_text] = useState('');
  const [busy, set_busy] = useState(false), [error, set_error] = useState(''), [finished, set_finished] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const select = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    if (!selected.size || selected.size > 10 * 1024 * 1024 || !/^(audio|video)\//.test(selected.type)) {
      set_file(null); set_error('Choose a non-empty audio or video file up to 10 MB.'); return;
    }
    set_file(selected); set_error('');
  };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file || busy) return;
    const controller = new AbortController(); request.current = controller;
    set_busy(true); set_error('');
    try {
      const session = await fetch('/chats', { cache: 'no-store', signal: controller.signal });
      if (!session.ok) throw new Error('Could not start a session.');
      const form = new FormData(); form.set('file', file);
      const res = await fetch('/transcriber', { method: 'POST', body: form, signal: controller.signal });
      if (!res.ok) throw new Error(res.status === 429 ? 'Transcription is busy. Try again shortly.' : res.status === 400 ? 'The recording could not be read. Check its format and size.' : 'Could not transcribe this recording. Check the transcription provider and try again.');
      const data: unknown = await res.json();
      if (!data || typeof data !== 'object' || !('transcription' in data) || typeof data.transcription !== 'string') throw new Error('Could not read the transcription response.');
      set_text(data.transcription); set_finished(true);
    } catch (err) {
      if (!controller.signal.aborted) set_error(err instanceof Error ? err.message : 'Could not transcribe this recording.');
    } finally {
      if (!controller.signal.aborted) set_busy(false);
      if (request.current === controller) request.current = null;
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'transcript.txt'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Transcribe</h1><span>Turn a lecture or recording into editable text.</span></div></div>
    <div className="transcribe-layout"><section className="notes-form"><form onSubmit={submit}>
      <label className="audio-select"><span aria-hidden="true">♫</span><b>{file?.name || 'Choose a recording'}</b><small>Audio or video · up to 10 MB</small><input type="file" accept="audio/*,video/*" onChange={select} disabled={busy} /></label>
      <button type="submit" disabled={!file || busy}>{busy ? 'Transcribing…' : 'Transcribe recording'}</button>
      <p className="notes-hint">Your recording is sent to the configured transcription provider. Supported formats depend on that provider.</p>
    </form>{busy && <p className="working" role="status"><i /> Transcribing your recording…</p>}{error && <p className="error" role="alert">{error}</p>}</section>
    <section className="transcript-editor"><div><h2>Transcript</h2><button type="button" onClick={download} disabled={!text}>Export text ↓</button></div><label htmlFor="transcript" className="sr-only">Edit transcript</label><textarea id="transcript" value={text} onChange={event => set_text(event.target.value)} placeholder={finished ? 'No speech was detected.' : 'Your transcript will appear here.'} rows={16} /></section></div>
  </div>;
}
