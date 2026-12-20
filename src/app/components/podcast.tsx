'use client';

import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

const script_schema = z.object({ title: z.string(), summary: z.string(), segments: z.array(z.object({ spk: z.enum(['A', 'B']), md: z.string() })).max(16) });
type script = z.infer<typeof script_schema>;

export default function Podcast() {
  const [topic, set_topic] = useState(''), [data, set_data] = useState<script | null>(null), [file, set_file] = useState('');
  const [status, set_status] = useState(''), [busy, set_busy] = useState(false), [error, set_error] = useState('');
  const socket = useRef<WebSocket | null>(null), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; socket.current?.close(); }; }, []);
  const generate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (busy || !topic.trim()) return;
    set_busy(true); set_error(''); set_data(null); set_file(''); set_status('Preparing your script…');
    try {
      const session = await fetch('/chats', { cache: 'no-store' });
      if (!session.ok) throw new Error('Could not start a session.');
      const res = await fetch('/podcast', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic }) });
      if (!res.ok) throw new Error(res.status === 409 ? 'Generated-file storage is full. Delete saved files in the workspace or contact the administrator.' : 'Could not start the podcast. Try again.');
      const job = await res.json();
      if (!mounted.current) return;
      const url = new URL(job.stream, window.location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url); socket.current = ws;
      let received = false, failed = false;
      ws.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'script') { const parsed = script_schema.safeParse(value.data); if (!parsed.success) throw new Error('invalid script'); set_data(parsed.data); set_status('Recording audio…'); }
          if (value.type === 'audio_progress' && Number.isInteger(value.i) && Number.isInteger(value.len) && value.len > 0) set_status(`Recording part ${value.i + 1} of ${value.len}…`);
          if (value.type === 'audio') {
            if (typeof value.file !== 'string' || value.file !== `/podcast/download/${job.pid}/podcast.mp3`) throw new Error('invalid audio path');
            received = true; set_file(value.file); set_status('Ready to listen.');
          }
          if (value.type === 'error') { failed = true; set_error(value.error === 'storage full' ? 'Generated-file storage is full. Delete saved files in the workspace or contact the administrator.' : 'Could not generate the podcast. Check your model and speech settings.'); set_status(''); }
        } catch { failed = true; set_error('Could not read the podcast response.'); set_status(''); }
      };
      ws.onerror = () => { failed = true; if (mounted.current) { set_error('The connection was interrupted. Try again.'); set_status(''); } };
      ws.onclose = () => { if (!mounted.current) return; if (!received && !failed) { set_error('The connection closed before the podcast was ready.'); set_status(''); } set_busy(false); socket.current = null; };
    } catch (err) { if (mounted.current) { set_busy(false); set_status(''); set_error(err instanceof Error ? err.message : 'Could not start the podcast.'); } }
  };
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Podcast</h1><span>Turn a topic into a conversation you can listen to.</span></div></div>
    <form className="quiz-start" onSubmit={generate}><label htmlFor="podcast-topic">What would you like to explore?</label><div><input id="podcast-topic" value={topic} onChange={event => set_topic(event.target.value)} placeholder="e.g. how ecosystems recover" maxLength={4000} disabled={busy} /><button type="submit" disabled={busy || !topic.trim()}>{busy ? 'Generating…' : file ? 'New podcast' : 'Generate podcast'}</button></div></form>
    {status && <p className="working" role="status"><i /> {status}</p>}{error && <p className="error" role="alert">{error}</p>}
    {data && <><section className="podcast-hero"><div className="podcast-art" aria-hidden="true"><span>✦</span><div>{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ height: `${20 + (i * 17 % 55)}%` }} />)}</div></div><div className="podcast-info"><p>Study audio</p><h2>{data.title}</h2><span>{data.summary}</span>{file && <><audio controls preload="metadata" src={file}>Your browser does not support audio playback.</audio><a href={file} download>Download audio ↓</a></>}</div></section><section className="podcast-transcript"><h2>Transcript</h2>{data.segments.map((segment, i) => <div key={i}><span>{segment.spk === 'A' ? 'Speaker A' : 'Speaker B'}</span><p>{segment.md}</p></div>)}</section></>}
  </div>;
}
