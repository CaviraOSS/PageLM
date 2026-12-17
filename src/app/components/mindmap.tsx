'use client';

import { useEffect, useRef, useState } from 'react';
import { mindmap_schema, type mindmap } from '../../modules/ai/mindmap.ts';

export default function Mindmap() {
  const [topic, set_topic] = useState(''), [map, set_map] = useState<mindmap | null>(null), [selected, set_selected] = useState(-1);
  const [busy, set_busy] = useState(false), [error, set_error] = useState('');
  const request = useRef<AbortController | null>(null), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current?.abort(); }; }, []);
  const generate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!topic.trim() || busy) return;
    const controller = new AbortController(); request.current = controller; set_busy(true); set_error('');
    try {
      const session = await fetch('/chats', { cache: 'no-store', signal: controller.signal });
      if (!session.ok) throw new Error('Could not start a session.');
      const res = await fetch('/mindmap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: topic.trim() }), signal: controller.signal });
      if (!res.ok) throw new Error(res.status === 429 ? 'Mind map generation is busy. Try again shortly.' : 'Could not create the mind map. Check your model settings.');
      const data = await res.json(), parsed = mindmap_schema.safeParse(data.map);
      if (!parsed.success) throw new Error('Could not read the mind map.');
      if (mounted.current) { set_map(parsed.data); set_selected(-1); }
    } catch (err) { if (mounted.current && !controller.signal.aborted) set_error(err instanceof Error ? err.message : 'Could not create the mind map.'); }
    finally { if (request.current === controller) request.current = null; if (mounted.current) set_busy(false); }
  };
  const active = selected < 0 ? map && { title: map.topic, description: map.summary } : map?.branches[selected];
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Mind map</h1><span>Explore how concepts connect to a topic.</span></div></div>
    <form className="quiz-start" onSubmit={generate}><label htmlFor="map-topic">What would you like to map?</label><div><input id="map-topic" value={topic} onChange={event => set_topic(event.target.value)} maxLength={4000} disabled={busy} placeholder="e.g. chemical bonding" /><button type="submit" disabled={busy || !topic.trim()}>{busy ? 'Generating…' : 'Generate map'}</button></div></form>
    {busy && <p className="working" role="status"><i /> Mapping concepts…</p>}{error && <p className="error" role="alert">{error}</p>}
    {map && <div className="mind-layout"><div className="mind-canvas"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{map.branches.map((branch, i) => { const angle = 2 * Math.PI * i / map.branches.length - Math.PI / 2; return <line key={i} x1="50" y1="50" x2={50 + 34 * Math.cos(angle)} y2={50 + 36 * Math.sin(angle)} />; })}</svg>
      <button type="button" className={`mind-node mind-root ${selected < 0 ? 'active' : ''}`} onClick={() => set_selected(-1)} aria-pressed={selected < 0}>{map.topic}</button>
      {map.branches.map((branch, i) => { const angle = 2 * Math.PI * i / map.branches.length - Math.PI / 2; return <button type="button" key={i} className={`mind-node ${selected === i ? 'active' : ''}`} style={{ left: `${50 + 34 * Math.cos(angle)}%`, top: `${50 + 36 * Math.sin(angle)}%` }} onClick={() => set_selected(i)} aria-pressed={selected === i}>{branch.title}</button>; })}
    </div><aside className="mind-detail"><small>Selected concept</small><h2>{active?.title}</h2><p>{active?.description}</p></aside></div>}
  </div>;
}
