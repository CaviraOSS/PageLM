'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Badge, Btn, Card, ErrorNote, Field, InfoNote, StatsRow, StudioShell, apiFetch, pct, useDebouncedValue, useSearchParam,
} from '../math-lab/studio-kit';
import ConnectedLoopPanel from './ConnectedLoopPanel';

type AtlasSource = { sourceId: string; filename: string; notebookId: string | null; notebookTitle: string; revision: number; page: number | null; excerpt: string };
type AtlasArtifact = { kind: string; id: string; title: string; route: string };
type AtlasNode = {
  id: string; label: string; subject: string; subjects: string[]; mastery: number; assessed: boolean; confidence: number;
  attempts: number; correct: number; total: number; sourceCount: number; artifactCount: number;
  sources: AtlasSource[]; artifacts: AtlasArtifact[]; keywords: string[]; weak: boolean; score: number;
  layer: number; x: number; y: number;
};
type AtlasEdge = { from: string; to: string; kind: 'prerequisite' | 'related' | 'sequence'; weight: number };
type Atlas = {
  updatedAt: number;
  stats: { concepts: number; edges: number; assessed: number; weak: number; sources: number; artifacts: number; notebooks: number; averageMastery: number };
  subjects: { name: string; concepts: number; mastery: number }[];
  nodes: AtlasNode[];
  edges: AtlasEdge[];
};

const WIDTH = 1000;
const HEIGHT = 650;
const DRAWER_CSS = `
.ssl-atlas-wrap{position:relative;}
.ssl-drawer-backdrop{position:fixed;inset:0;z-index:140;background:rgba(0,0,0,.6);}
.ssl-drawer{position:fixed;top:0;right:0;bottom:0;z-index:150;width:min(420px,100vw);background:#080809;border-left:1px solid #242428;box-shadow:-24px 0 60px rgba(0,0,0,.78);padding:20px 18px 40px;overflow-y:auto;color:#f5f5f5;}
.ssl-drawer h2{margin:0;font-size:19px;letter-spacing:-.02em;color:#f5f5f5;overflow-wrap:anywhere;}
.ssl-drawer-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #202024;}
.ssl-node-label{font-size:10.5px;fill:#d4d4d8;pointer-events:none;user-select:none;paint-order:stroke;stroke:#000000;stroke-width:3px;stroke-linejoin:round;}
.ssl-node-label-selected{fill:#ffffff;font-weight:700;}
.ssl-edge{stroke-linecap:round;vector-effect:non-scaling-stroke;}
.ssl-legend-dot{width:9px;height:9px;border-radius:50%;display:inline-block;margin-right:5px;}
@media(max-width:640px){.ssl-drawer{width:100vw;border-left:0;}}
`;

const status_of = (node: AtlasNode): 'weak' | 'learning' | 'mastered' | 'unassessed' => {
  if (!node.assessed && !node.weak) return 'unassessed';
  if (node.weak || node.mastery < 0.6) return 'weak';
  if (node.mastery < 0.85) return 'learning';
  return 'mastered';
};

const status_color = (node: AtlasNode): string => {
  const status = status_of(node);
  if (status === 'weak') return '#ff8f9c';
  if (status === 'learning') return '#f0c77a';
  if (status === 'mastered') return '#7fe0b0';
  return '#66719f';
};

const status_label: Record<string, string> = { weak: 'Needs work', learning: 'Developing', mastered: 'Mastered', unassessed: 'Unassessed' };

const norm = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

export default function ConceptAtlasPage() {
  const focusParam = useSearchParam('focus');
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [subject, setSubject] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 160);
  const [layout, setLayout] = useState<'layered' | 'force'>('layered');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [showLabels, setShowLabels] = useState(true);

  const load_atlas = useCallback(async (mode: 'initial' | 'rebuild' = 'initial') => {
    if (mode === 'rebuild') setRebuilding(true); else setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ atlas: Atlas }>('/api/v1/studios/concept-atlas', mode === 'rebuild' ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' } : undefined);
      setAtlas(data.atlas);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the Concept Atlas');
    } finally {
      setLoading(false);
      setRebuilding(false);
    }
  }, []);

  useEffect(() => { void load_atlas(); }, [load_atlas]);

  useEffect(() => {
    if (!atlas || !focusParam) return;
    const wanted = norm(focusParam);
    const match = atlas.nodes.find(node => node.id === wanted || norm(node.label) === wanted || node.keywords.some(keyword => keyword === wanted) || norm(node.label).includes(wanted));
    if (match) setSelectedId(match.id);
  }, [atlas, focusParam]);

  useEffect(() => {
    if (!selectedId) return;
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedId(null); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedId]);

  const subjects = useMemo(() => atlas?.subjects ?? [], [atlas]);

  const visibleNodes = useMemo(() => {
    if (!atlas) return [];
    const query = norm(debouncedSearch);
    return atlas.nodes.filter(node => {
      if (subject !== 'all' && node.subject !== subject && !node.subjects.includes(subject)) return false;
      const status = status_of(node);
      if (statusFilter === 'weak' && status !== 'weak') return false;
      if (statusFilter === 'learning' && status !== 'learning') return false;
      if (statusFilter === 'mastered' && status !== 'mastered') return false;
      if (statusFilter === 'unassessed' && status !== 'unassessed') return false;
      if (query) {
        const haystack = `${node.label} ${node.subject} ${node.keywords.join(' ')}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [atlas, subject, statusFilter, debouncedSearch]);

  const visibleIds = useMemo(() => new Set(visibleNodes.map(node => node.id)), [visibleNodes]);

  const visibleEdges = useMemo(() => {
    if (!atlas) return [];
    return atlas.edges.filter(edge => visibleIds.has(edge.from) && visibleIds.has(edge.to));
  }, [atlas, visibleIds]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    if (!visibleNodes.length) return map;
    if (layout === 'layered' || visibleNodes.length > 240) {
      for (const node of visibleNodes) {
        map.set(node.id, { x: 64 + node.x * (WIDTH - 128), y: 58 + (1 - node.y) * (HEIGHT - 116) });
      }
      return map;
    }
    const indexById = new Map(visibleNodes.map((node, index) => [node.id, index]));
    const pos = visibleNodes.map(node => ({
      x: 70 + node.x * (WIDTH - 140) + (Math.sin((indexById.get(node.id) ?? 0) * 1.7) * 18),
      y: 60 + (1 - node.y) * (HEIGHT - 120) + (Math.cos((indexById.get(node.id) ?? 0) * 2.3) * 14),
    }));
    const edgePairs = visibleEdges.map(edge => [indexById.get(edge.from) ?? -1, indexById.get(edge.to) ?? -1, edge.kind] as const).filter(pair => pair[0] >= 0 && pair[1] >= 0);
    const iterations = visibleNodes.length > 120 ? 70 : 140;
    const repulsion = 5200;
    const spring = 0.012;
    const ideal = 128;
    const centerX = WIDTH / 2, centerY = HEIGHT / 2;
    for (let step = 0; step < iterations; step++) {
      const fx = new Float64Array(pos.length);
      const fy = new Float64Array(pos.length);
      for (let i = 0; i < pos.length; i++) {
        for (let j = i + 1; j < pos.length; j++) {
          let dx = pos[i].x - pos[j].x, dy = pos[i].y - pos[j].y;
          let dist2 = dx * dx + dy * dy;
          if (dist2 < 4) { dx = (i - j) * 0.5; dy = 0.7; dist2 = 4; }
          const force = repulsion / dist2;
          const dist = Math.sqrt(dist2);
          const nx = dx / dist, ny = dy / dist;
          fx[i] += nx * force; fy[i] += ny * force;
          fx[j] -= nx * force; fy[j] -= ny * force;
        }
      }
      for (const [a, b, kind] of edgePairs) {
        const dx = pos[a].x - pos[b].x, dy = pos[a].y - pos[b].y;
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const target = kind === 'prerequisite' ? ideal * 0.9 : ideal;
        const force = (dist - target) * spring;
        const nx = dx / dist, ny = dy / dist;
        fx[a] -= nx * force; fy[a] -= ny * force;
        fx[b] += nx * force; fy[b] += ny * force;
      }
      for (let i = 0; i < pos.length; i++) {
        fx[i] += (centerX - pos[i].x) * 0.0025;
        fy[i] += (centerY - pos[i].y) * 0.0025;
        const speed = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]);
        const cap = Math.min(1, speed > 10 ? 10 / speed : 1);
        pos[i].x = Math.max(56, Math.min(WIDTH - 56, pos[i].x + fx[i] * cap));
        pos[i].y = Math.max(48, Math.min(HEIGHT - 48, pos[i].y + fy[i] * cap));
      }
    }
    visibleNodes.forEach((node, index) => {
      map.set(node.id, { x: Math.round(pos[index].x * 10) / 10, y: Math.round(pos[index].y * 10) / 10 });
    });
    return map;
  }, [visibleNodes, visibleEdges, layout]);

  const selected = useMemo(() => atlas?.nodes.find(node => node.id === selectedId) ?? null, [atlas, selectedId]);
  const nodeById = useMemo(() => new Map((atlas?.nodes ?? []).map(node => [node.id, node])), [atlas]);

  const neighbors = useMemo(() => {
    if (!atlas || !selectedId) return [];
    return atlas.edges
      .filter(edge => edge.from === selectedId || edge.to === selectedId)
      .map(edge => ({ edge, other: nodeById.get(edge.from === selectedId ? edge.to : edge.from) }))
      .filter((item): item is { edge: AtlasEdge; other: AtlasNode } => !!item.other)
      .sort((a, b) => b.edge.weight - a.edge.weight)
      .slice(0, 24);
  }, [atlas, selectedId, nodeById]);

  const radius_of = (node: AtlasNode): number => Math.max(5.5, Math.min(17, 5 + Math.sqrt(node.sourceCount + node.artifactCount * 1.5 + node.attempts * 0.8 + node.score * 0.25)));
  const highlightIds = useMemo(() => {
    const active = hoveredId ?? selectedId;
    if (!active) return null;
    const set = new Set<string>([active]);
    for (const edge of visibleEdges) {
      if (edge.from === active) set.add(edge.to);
      if (edge.to === active) set.add(edge.from);
    }
    return set;
  }, [hoveredId, selectedId, visibleEdges]);
  const showAllLabels = showLabels && visibleNodes.length <= 70;

  return (
    <StudioShell
      kicker="New Studio Suite · Knowledge Graph"
      title="Concept Atlas"
      subtitle="Your evolving cross-subject knowledge graph: concepts extracted from notebook sources, learning history, courses, assignments, code and math activity — with prerequisites, mastery states, provenance and jump-to-practice links."
      accent="violet"
      actions={<><Btn onClick={() => setShowLabels(value => !value)}>{showLabels ? 'Labels on' : 'Labels off'}</Btn><Btn variant="primary" onClick={() => void load_atlas('rebuild')} disabled={rebuilding}>{rebuilding ? 'Rebuilding…' : 'Rebuild atlas'}</Btn></>}
    >
      <style>{DRAWER_CSS}</style>
      <ErrorNote message={error} />

      {atlas && (
        <div className="ssl-col" style={{ marginBottom: 14 }}>
          <StatsRow items={[
            { label: 'Concepts', value: atlas.stats.concepts },
            { label: 'Connections', value: atlas.stats.edges },
            { label: 'Assessed', value: atlas.stats.assessed },
            { label: 'Needs work', value: atlas.stats.weak },
            { label: 'Sources', value: atlas.stats.sources },
            { label: 'Artifacts', value: atlas.stats.artifacts },
            { label: 'Avg mastery', value: atlas.stats.assessed ? pct(atlas.stats.averageMastery) : '—' },
          ]} />
        </div>
      )}

      <Card
        title="Interactive atlas"
        subtitle={`${visibleNodes.length} of ${atlas?.stats.concepts ?? 0} concepts shown · ${visibleEdges.length} connections · click a node for sources, mastery and practice links`}
        actions={
          <div className="ssl-tabs" role="tablist" aria-label="Layout mode" style={{ marginBottom: 0 }}>
            <button type="button" role="tab" className="ssl-tab" aria-selected={layout === 'layered'} onClick={() => setLayout('layered')}>Layered</button>
            <button type="button" role="tab" className="ssl-tab" aria-selected={layout === 'force'} onClick={() => setLayout('force')}>Force</button>
          </div>
        }
      >
        <div className="ssl-col">
          <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
            <Field label="Search concepts">
              <input className="ssl-input" value={search} placeholder="Filter by concept, keyword or subject…" onChange={event => setSearch(event.target.value)} />
            </Field>
            <Field label="Subject">
              <select className="ssl-select" value={subject} onChange={event => setSubject(event.target.value)}>
                <option value="all">All subjects ({atlas?.stats.concepts ?? 0})</option>
                {subjects.map(item => <option key={item.name} value={item.name}>{item.name} ({item.concepts})</option>)}
              </select>
            </Field>
            <Field label="Mastery">
              <select className="ssl-select" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
                <option value="all">All states</option>
                <option value="weak">Needs work</option>
                <option value="learning">Developing</option>
                <option value="mastered">Mastered</option>
                <option value="unassessed">Unassessed</option>
              </select>
            </Field>
          </div>

          {loading ? (
            <div className="ssl-empty"><h3>Building your knowledge graph…</h3><p>Reading notebook sources, mastery evidence and Studio artifacts.</p></div>
          ) : !atlas || atlas.nodes.length === 0 ? (
            <div className="ssl-empty">
              <h3>Your atlas is waiting for evidence</h3>
              <p>Add study sources to a notebook, generate SmartNotes, take a quiz or build a course — concepts, prerequisites and mastery states will appear here automatically.</p>
              <div className="ssl-row" style={{ marginTop: 14, justifyContent: 'center' }}>
                <Link href="/workspace/sources" className="ssl-btn ssl-btn-primary" style={{ textDecoration: 'none' }}>Add sources</Link>
                <Link href="/workspace/smartnotes" className="ssl-btn" style={{ textDecoration: 'none' }}>Open SmartNotes</Link>
                <Link href="/workspace/quiz" className="ssl-btn" style={{ textDecoration: 'none' }}>Take a quiz</Link>
              </div>
            </div>
          ) : visibleNodes.length === 0 ? (
            <div className="ssl-empty">
              <h3>No concepts match these filters</h3>
              <p>Clear the search or switch the subject/mastery filters to see the rest of the atlas.</p>
              <div style={{ marginTop: 12 }}><Btn onClick={() => { setSearch(''); setSubject('all'); setStatusFilter('all'); }}>Clear filters</Btn></div>
            </div>
          ) : (
            <div className="ssl-scroll-x">
              <svg className="ssl-svg" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Concept Atlas graph" style={{ minWidth: 620 }}>
                <defs>
                  <radialGradient id="atlas-bg" cx="50%" cy="40%" r="75%">
                    <stop offset="0%" stopColor="#0e131f" />
                    <stop offset="100%" stopColor="#050508" />
                  </radialGradient>
                </defs>
                <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill="url(#atlas-bg)" />
                {visibleEdges.map((edge, index) => {
                  const a = positions.get(edge.from), b = positions.get(edge.to);
                  if (!a || !b) return null;
                  const active = highlightIds ? (highlightIds.has(edge.from) && highlightIds.has(edge.to) && (hoveredId === edge.from || hoveredId === edge.to || selectedId === edge.from || selectedId === edge.to)) : false;
                  const dimmed = highlightIds && !active && !(highlightIds.has(edge.from) && highlightIds.has(edge.to));
                  const stroke = edge.kind === 'prerequisite' ? '#f0c77a' : edge.kind === 'sequence' ? '#8fa0d8' : '#4d587c';
                  const baseOpacity = edge.kind === 'prerequisite' ? 0.55 : edge.kind === 'sequence' ? 0.3 : 0.16;
                  return (
                    <line
                      key={`${edge.kind}-${edge.from}-${edge.to}-${index}`}
                      className="ssl-edge"
                      x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      stroke={stroke}
                      strokeWidth={active ? 2 : edge.kind === 'prerequisite' ? 1.35 : 1}
                      strokeDasharray={edge.kind === 'related' ? '3 5' : edge.kind === 'sequence' ? '6 4' : undefined}
                      opacity={active ? 0.95 : dimmed ? baseOpacity * 0.25 : baseOpacity}
                    />
                  );
                })}
                {visibleNodes.map(node => {
                  const pos = positions.get(node.id);
                  if (!pos) return null;
                  const radius = radius_of(node);
                  const selectedNode = selectedId === node.id;
                  const dimmed = highlightIds ? !highlightIds.has(node.id) : false;
                  const labelVisible = showAllLabels || selectedNode || hoveredId === node.id || node.score >= 8;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      tabIndex={0}
                      role="button"
                      aria-label={`${node.label} · ${node.subject} · ${status_label[status_of(node)]}`}
                      style={{ cursor: 'pointer', outline: 'none' }}
                      opacity={dimmed ? 0.26 : 1}
                      onClick={() => setSelectedId(node.id)}
                      onMouseEnter={() => setHoveredId(node.id)}
                      onMouseLeave={() => setHoveredId(current => current === node.id ? null : current)}
                      onFocus={() => setHoveredId(node.id)}
                      onBlur={() => setHoveredId(current => current === node.id ? null : current)}
                      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(node.id); } }}
                    >
                      <title>{`${node.label} — ${node.subject} — ${status_label[status_of(node)]}${node.assessed ? ` (${pct(node.mastery)})` : ''}`}</title>
                      {selectedNode && <circle r={radius + 5} fill="none" stroke="#ffffff" strokeOpacity={0.55} strokeWidth={1.5} />}
                      <circle r={radius} fill={status_color(node)} stroke="#050508" strokeWidth={2} />
                      {node.assessed && <circle r={Math.max(1.6, radius * 0.28)} fill="#050508" opacity={0.55} />}
                      {labelVisible && (
                        <text className={`ssl-node-label${selectedNode ? ' ssl-node-label-selected' : ''}`} y={radius + 13} textAnchor="middle">
                          {node.label.length > 26 ? node.label.slice(0, 25) + '…' : node.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
            <div className="ssl-row" style={{ gap: 14 }}>
              {([['mastered', '#7fe0b0'], ['learning', '#f0c77a'], ['weak', '#ff8f9c'], ['unassessed', '#66719f']] as const).map(([label, color]) => (
                <span key={label} className="ssl-muted" style={{ display: 'inline-flex', alignItems: 'center' }}><i className="ssl-legend-dot" style={{ background: color }} />{status_label[label]}</span>
              ))}
            </div>
            <div className="ssl-row" style={{ gap: 14 }}>
              <span className="ssl-muted"><i className="ssl-legend-dot" style={{ background: '#f0c77a' }} />prerequisite</span>
              <span className="ssl-muted"><i className="ssl-legend-dot" style={{ background: '#8fa0d8' }} />sequence</span>
              <span className="ssl-muted"><i className="ssl-legend-dot" style={{ background: '#4d587c' }} />related</span>
            </div>
          </div>
        </div>
      </Card>

      {atlas && subjects.length > 0 && (
        <div className="ssl-grid ssl-grid-3" style={{ marginTop: 14 }}>
          {subjects.map(item => (
            <Card key={item.name} style={{ padding: 14 }}>
              <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <strong style={{ fontSize: 13, color: '#f1f1f8' }}>{item.name}</strong>
                <Badge tone="accent">{item.concepts} concepts</Badge>
              </div>
              <div className="ssl-progress"><span style={{ width: `${Math.round(item.mastery * 100)}%` }} /></div>
              <p className="ssl-hint" style={{ marginTop: 6 }}>{item.mastery > 0 ? `Average assessed mastery ${pct(item.mastery)}` : 'No assessed mastery yet'}</p>
            </Card>
          ))}
        </div>
      )}

      {atlas && atlas.nodes.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <InfoNote>
            <span>Atlas last built {new Date(atlas.updatedAt).toLocaleString()}. Prerequisite links come from your syllabus, course modules and chapter order; mastery comes from scored practice, reviewer evidence and answer grading.</span>
          </InfoNote>
        </div>
      )}

      <ConnectedLoopPanel />

      {selected && (
        <>
          <div className="ssl-drawer-backdrop" onClick={() => setSelectedId(null)} />
          <aside className="ssl-drawer" aria-label="Concept details">
            <div className="ssl-drawer-head">
              <div>
                <span className="ssl-kicker" style={{ color: '#b9a2ff' }}>Concept detail</span>
                <h2>{selected.label}</h2>
                <div className="ssl-row" style={{ gap: 6, marginTop: 8 }}>
                  <Badge tone={status_of(selected) === 'mastered' ? 'good' : status_of(selected) === 'weak' ? 'bad' : status_of(selected) === 'learning' ? 'warn' : 'default'}>{status_label[status_of(selected)]}</Badge>
                  {selected.subjects.map(item => <Badge key={item}>{item}</Badge>)}
                </div>
              </div>
              <button type="button" className="ssl-close" aria-label="Close concept details" onClick={() => setSelectedId(null)}>×</button>
            </div>
            <div className="ssl-col">
              <div className="ssl-row">
                <div className="ssl-stat" style={{ flex: 1 }}>
                  <b>{selected.assessed ? pct(selected.mastery) : '—'}</b>
                  <span>Mastery</span>
                </div>
                <div className="ssl-stat" style={{ flex: 1 }}>
                  <b>{pct(selected.confidence)}</b>
                  <span>Confidence</span>
                </div>
                <div className="ssl-stat" style={{ flex: 1 }}>
                  <b>{selected.attempts}</b>
                  <span>Attempts</span>
                </div>
              </div>
              {selected.assessed && selected.total > 0 && (
                <p className="ssl-muted" style={{ margin: 0 }}>Scored evidence: {selected.correct}/{selected.total} correct across {selected.attempts} attempt{selected.attempts === 1 ? '' : 's'}.</p>
              )}

              <div>
                <span className="ssl-label">Jump to practice</span>
                <div className="ssl-row" style={{ marginTop: 7 }}>
                  <Link className="ssl-btn ssl-btn-sm ssl-btn-primary" href={`/workspace/quiz?topic=${encodeURIComponent(selected.label)}`}>Practice quiz</Link>
                  <Link className="ssl-btn ssl-btn-sm" href={`/workspace/smartnotes?topic=${encodeURIComponent(selected.label)}`}>SmartNotes</Link>
                  <Link className="ssl-btn ssl-btn-sm" href={`/workspace/flashcards?topic=${encodeURIComponent(selected.label)}`}>Flashcards</Link>
                  {selected.subject === 'Mathematics' && <Link className="ssl-btn ssl-btn-sm" href={`/workspace/math-lab?q=${encodeURIComponent(selected.label)}`}>Math Lab</Link>}
                  {selected.subject === 'Computer Science' && <Link className="ssl-btn ssl-btn-sm" href={`/workspace/code-lab?topic=${encodeURIComponent(selected.label)}`}>Code Lab</Link>}
                </div>
              </div>

              {selected.sources.length > 0 && (
                <div>
                  <span className="ssl-label">Sources ({selected.sourceCount})</span>
                  <ul className="ssl-list" style={{ marginTop: 7 }}>
                    {selected.sources.map(source => (
                      <li key={source.sourceId} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <strong style={{ fontSize: 12, color: '#f0f0f8' }}>{source.filename}</strong>
                          <Badge>r{source.revision}{source.page ? ` · p.${source.page}` : ''}</Badge>
                        </div>
                        {source.excerpt && <p className="ssl-muted" style={{ margin: '0 0 6px' }}>{source.excerpt}</p>}
                        <div className="ssl-row">
                          <Link className="ssl-btn ssl-btn-sm" href={`/workspace/sources/${encodeURIComponent(source.sourceId)}`}>Open source</Link>
                          {source.notebookId && <Link className="ssl-btn ssl-btn-sm" href={`/workspace/notebooks/${encodeURIComponent(source.notebookId)}`}>{source.notebookTitle || 'Notebook'}</Link>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.artifacts.length > 0 && (
                <div>
                  <span className="ssl-label">Artifacts ({selected.artifactCount})</span>
                  <ul className="ssl-list" style={{ marginTop: 7 }}>
                    {selected.artifacts.map(artifact => (
                      <li key={`${artifact.kind}-${artifact.id}`} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', gap: 8 }}>
                          <div>
                            <Badge>{artifact.kind}</Badge>
                            <div style={{ fontSize: 12, color: '#e8e8f1', marginTop: 4 }}>{artifact.title}</div>
                          </div>
                          <Link className="ssl-btn ssl-btn-sm" href={artifact.route}>Open</Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {neighbors.length > 0 && (
                <div>
                  <span className="ssl-label">Connections ({neighbors.length})</span>
                  <ul className="ssl-list" style={{ marginTop: 7 }}>
                    {neighbors.map(({ edge, other }) => (
                      <li key={`${edge.kind}-${other.id}`} className="ssl-list-item">
                        <button type="button" className="ssl-click" style={{ background: 'transparent', border: 0, padding: 0 }} onClick={() => setSelectedId(other.id)}>
                          <div className="ssl-row" style={{ justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontSize: 12.5, color: '#e9e9f4' }}>
                              {edge.kind === 'prerequisite' ? (edge.to === selected.id ? `${other.label} → prerequisite` : `Unlocks ${other.label}`) : other.label}
                            </span>
                            <Badge tone={edge.kind === 'prerequisite' ? 'warn' : 'default'}>{edge.kind}</Badge>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.keywords.length > 0 && (
                <div>
                  <span className="ssl-label">Keywords</span>
                  <div className="ssl-inline-list" style={{ marginTop: 7 }}>
                    {selected.keywords.map(keyword => <Badge key={keyword}>{keyword}</Badge>)}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </>
      )}
    </StudioShell>
  );
}
