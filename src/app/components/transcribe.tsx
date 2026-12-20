'use client';

import { useEffect, useRef, useState } from 'react';
import { study_schema, type study } from '../../modules/audio/study_schema.ts';

export default function Transcribe() {
  const [file, set_file] = useState<File | null>(null), [text, set_text] = useState('');
  const [busy, set_busy] = useState(false), [error, set_error] = useState(''), [finished, set_finished] = useState(false);
  const [materials, set_materials] = useState<study | null>(null), [notice, set_notice] = useState('');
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
      if (!res.ok) {
        const data = res.status === 400 ? await res.json().catch(() => ({})) : {};
        throw new Error(data.error === 'google audio exceeds 60 seconds' ? 'Google transcription supports recordings up to 60 seconds.' : res.status === 429 ? 'Transcription is busy. Try again shortly.' : res.status === 400 ? 'The recording could not be read. Check its format and size.' : 'Could not transcribe this recording. Check the transcription provider and try again.');
      }
      const data: unknown = await res.json();
      if (!data || typeof data !== 'object' || !('transcription' in data) || typeof data.transcription !== 'string') throw new Error('Could not read the transcription response.');
      set_text(data.transcription); set_finished(true);
      const parsed = 'studyMaterials' in data ? study_schema.safeParse(data.studyMaterials) : null;
      set_materials(parsed?.success ? parsed.data : null);
      set_notice(('studyMaterialsError' in data && data.studyMaterialsError) || (parsed && !parsed.success) ? 'Study materials could not be generated; your transcript is available.' : 'studyMaterialsTruncated' in data && data.studyMaterialsTruncated ? 'Study materials use the first 50,000 characters of the transcript.' : '');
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
      <p className="notes-hint">Your recording is sent to the transcription provider. For longer transcripts, the first 50,000 characters are also sent to the configured model for study materials. Supported recording formats depend on the transcription provider.</p>
    </form>{busy && <p className="working" role="status"><i /> Transcribing your recording…</p>}{error && <p className="error" role="alert">{error}</p>}</section>
    <section className="transcript-editor"><div><h2>Transcript</h2><button type="button" onClick={download} disabled={!text}>Export text ↓</button></div><label htmlFor="transcript" className="sr-only">Edit transcript</label><textarea id="transcript" value={text} onChange={event => set_text(event.target.value)} placeholder={finished ? 'No speech was detected.' : 'Your transcript will appear here.'} rows={16} disabled={busy} />{notice && <p role="status">{notice}</p>}{materials && <article><h2>Study materials</h2><p>{materials.summary}</p>{([['Key points', materials.keyPoints], ['Topics', materials.topics], ['Categories', materials.categories], ['Search keywords', materials.searchableKeywords], ['Main concepts', materials.studyGuide.mainConcepts], ['Questions', materials.studyGuide.questions], ['Takeaways', materials.studyGuide.takeaways]] as const).map(([title, items]) => items.length > 0 && <section key={title}><h3>{title}</h3><ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul></section>)}{materials.studyGuide.importantTerms.length > 0 && <section><h3>Important terms</h3><dl>{materials.studyGuide.importantTerms.map((item, i) => <div key={i}><dt>{item.term}</dt><dd>{item.definition}</dd></div>)}</dl></section>}</article>}</section></div>
  </div>;
}
