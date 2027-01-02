'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  INFOGRAPHIC_KIND_META,
  INFOGRAPHIC_THEMES,
  type InfographicCallout,
  type InfographicKind,
  type InfographicNode,
  type InfographicRecord,
  type InfographicStat,
  type InfographicThemeId,
} from '../../../../modules/studios-visual/slides-types.ts';
import {
  Panel,
  ProvenanceStrip,
  VisualGroundingBar,
  VisualStudioShell,
  studioApi,
  studioJson,
  triggerBlobDownload,
  useQueryId,
  type GroundingSmartNote,
} from '../slides/visual-kit';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { AiImageGenerator, type AiImageStatus } from '@/components/pagelm/ai-image-generator';

const INF_CSS = `
.ig-workspace{display:grid;grid-template-columns:minmax(0,1fr) 370px;gap:16px;align-items:start;}
.ig-canvas-wrap{background:#05060a;border:1px solid #1b1f2e;border-radius:16px;padding:16px;overflow:auto;display:flex;justify-content:center;}
.ig-canvas-wrap svg{width:100%;max-width:980px;height:auto;display:block;border-radius:12px;box-shadow:0 22px 58px rgba(0,0,0,.5);}
.ig-clickable{cursor:pointer;transition:filter .14s;}
.ig-clickable:hover{filter:brightness(1.08);}
.ig-swatches{display:flex;gap:7px;flex-wrap:wrap;align-items:center;}
.ig-swatch{appearance:none;width:24px;height:24px;border-radius:50%;border:2px solid #23283a;cursor:pointer;padding:0;}
.ig-swatch[data-active="true"]{border-color:#fff;transform:scale(1.12);}
@media(max-width:1080px){.ig-workspace{grid-template-columns:minmax(0,1fr);}}
`;

const ACCENT_SWATCHES = ['#8ab4ff', '#6ee7b7', '#f5be6b', '#fb7185', '#38bdf8', '#c4b5fd', '#f97316'];

function wrapLines(raw: string, maxChars: number, maxLines: number): string[] {
  const words = String(raw ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (next.length <= maxChars || !cur) {
      cur = next.slice(0, maxChars + 6);
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur.length > maxChars ? cur.slice(0, maxChars - 1) + '…' : cur);
  return lines;
}

type SelectionTarget =
  | { type: 'node'; id: string }
  | { type: 'stat'; id: string }
  | { type: 'callout'; id: string }
  | { type: 'matrix'; id: string };

function InteractiveInfographicSvg({
  inf,
  selected,
  onSelect,
  svgRef,
}: {
  inf: InfographicRecord;
  selected: SelectionTarget | null;
  onSelect: (target: SelectionTarget) => void;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const palette = INFOGRAPHIC_THEMES[inf.theme] ?? INFOGRAPHIC_THEMES['obsidian-blue'];
  const accent = inf.accentOverride || palette.accent;
  const rx = inf.geometry.cornerRadius;
  const pad = inf.geometry.density === 'compact' ? 32 : inf.geometry.density === 'spacious' ? 52 : 42;
  const gap = inf.geometry.density === 'compact' ? 14 : inf.geometry.density === 'spacious' ? 24 : 18;
  const W = inf.geometry.aspect === 'widescreen' ? 1240 : 960;
  const innerW = W - pad * 2;

  let y = pad;

  const titleLines = wrapLines(inf.title, W > 1000 ? 52 : 38, 2);
  const subLines = wrapLines(inf.subtitle || inf.topic, W > 1000 ? 90 : 68, 2);
  const headerY = y;
  const headerH = 66 + titleLines.length * 38 + subLines.length * 20;
  y += headerH + gap;

  const statY = y;
  const statCount = Math.min(4, inf.stats.length);
  const statW = statCount ? (innerW - gap * (statCount - 1)) / statCount : innerW;
  const statH = 104;
  if (statCount) y += statH + gap;

  const bodyY = y;
  let bodyH = 0;
  if (inf.kind === 'chronological-timeline') {
    bodyH = inf.nodes.length * 146;
  } else if (inf.kind === 'process-blueprint') {
    const cols = inf.geometry.aspect === 'widescreen' ? 3 : 2;
    bodyH = Math.ceil(inf.nodes.length / cols) * (166 + gap + 8);
  } else if (inf.kind === 'comparison-matrix') {
    bodyH = 56 + inf.matrix.rows.length * 90 + (inf.matrix.verdict ? 96 : 0);
  } else {
    const cols = inf.kind === 'study-poster' ? 3 : inf.geometry.columns;
    const ch = inf.kind === 'study-poster' ? 186 : 168;
    bodyH = Math.ceil(inf.nodes.length / cols) * (ch + gap);
  }
  y += bodyH;

  const calloutY = y;
  const calCols = inf.callouts.length >= 2 ? 2 : 1;
  const calW = (innerW - gap * (calCols - 1)) / calCols;
  const calH = 112;
  if (inf.callouts.length) {
    y += Math.ceil(inf.callouts.length / calCols) * (calH + gap);
  }

  const footerY = y + 18;
  const totalH = y + pad + 14;

  const isSel = (type: SelectionTarget['type'], id: string) => selected?.type === type && selected.id === id;

  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${totalH}`} width={W} height={totalH} role="img" aria-label={inf.title}>
      <defs>
        {inf.geometry.showGrid ? (
          <pattern id="live-ig-grid" width={28} height={28} patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke={palette.grid} strokeWidth={1} />
          </pattern>
        ) : null}
        <marker id="live-ig-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill={accent} />
        </marker>
      </defs>

      <rect width={W} height={totalH} fill={palette.bg} />
      {inf.geometry.showGrid ? <rect width={W} height={totalH} fill="url(#live-ig-grid)" /> : null}

      {/* Header */}
      <g>
        <rect x={pad} y={headerY} width={innerW} height={headerH} rx={rx} fill={palette.panel} stroke={palette.border} strokeWidth={1.5} />
        <rect x={pad} y={headerY} width={6} height={headerH} rx={3} fill={accent} />
        <text x={pad + 26} y={headerY + 30} fill={accent} fontSize={11.5} fontWeight={700} letterSpacing={2}>
          {(INFOGRAPHIC_KIND_META.find(k => k.id === inf.kind)?.label || inf.kind).toUpperCase()} · {inf.subject.toUpperCase()}
        </text>
        <text x={pad + 26} y={headerY + 66} fill={palette.ink} fontSize={30} fontWeight={800}>
          {titleLines.map((line, i) => (
            <tspan key={i} x={pad + 26} dy={i === 0 ? 0 : 38}>
              {line}
            </tspan>
          ))}
        </text>
        {subLines.length ? (
          <text x={pad + 26} y={headerY + 60 + titleLines.length * 38} fill={palette.muted} fontSize={14}>
            {subLines.map((line, i) => (
              <tspan key={i} x={pad + 26} dy={i === 0 ? 0 : 20}>
                {line}
              </tspan>
            ))}
          </text>
        ) : null}
      </g>

      {/* Stats */}
      {inf.stats.slice(0, statCount).map((stat, idx) => {
        const sx = pad + idx * (statW + gap);
        const active = isSel('stat', stat.id);
        return (
          <g key={stat.id} className="ig-clickable" onClick={() => onSelect({ type: 'stat', id: stat.id })}>
            <rect
              x={sx}
              y={statY}
              width={statW}
              height={statH}
              rx={Math.max(8, rx - 2)}
              fill={palette.panelAlt}
              stroke={active ? '#ffffff' : palette.border}
              strokeWidth={active ? 2.4 : 1.2}
            />
            <text x={sx + 18} y={statY + 38} fill={accent} fontSize={26} fontWeight={800}>
              {stat.value}
              {stat.unit ? (
                <tspan fontSize={13} fontWeight={600} fill={palette.muted}>
                  {' '}
                  {stat.unit}
                </tspan>
              ) : null}
            </text>
            <text x={sx + 18} y={statY + 62} fill={palette.ink} fontSize={13} fontWeight={700}>
              {stat.label.slice(0, 28)}
            </text>
            <text x={sx + 18} y={statY + 83} fill={palette.muted} fontSize={11.5}>
              {stat.note.slice(0, 34)}
            </text>
          </g>
        );
      })}

      {/* Body */}
      {inf.kind === 'chronological-timeline' && (() => {
        const spineX = pad + innerW / 2;
        const cardW = innerW / 2 - 36;
        const cardH = 132;
        const stride = 146;
        return (
          <g>
            <line
              x1={spineX}
              y1={bodyY + 20}
              x2={spineX}
              y2={bodyY + Math.max(1, inf.nodes.length - 1) * stride + 40}
              stroke={accent}
              strokeWidth={3}
              strokeDasharray="6 4"
            />
            {inf.nodes.map((node, idx) => {
              const left = idx % 2 === 0;
              const cx = left ? pad : spineX + 36;
              const cy = bodyY + idx * stride;
              const nodeAcc = node.accent || accent;
              const active = isSel('node', node.id);
              const dLines = wrapLines(node.detail, Math.floor(cardW / 7.3), 3);
              return (
                <g key={node.id} className="ig-clickable" onClick={() => onSelect({ type: 'node', id: node.id })}>
                  <line x1={spineX} y1={cy + 34} x2={left ? cx + cardW : cx} y2={cy + 34} stroke={nodeAcc} strokeWidth={2} />
                  <circle cx={spineX} cy={cy + 34} r={8} fill={nodeAcc} stroke={palette.bg} strokeWidth={3} />
                  <rect
                    x={cx}
                    y={cy}
                    width={cardW}
                    height={cardH}
                    rx={rx}
                    fill={palette.panel}
                    stroke={active ? '#ffffff' : nodeAcc}
                    strokeWidth={active ? 2.5 : 1.3}
                  />
                  <rect x={cx + 16} y={cy + 14} width={76} height={22} rx={11} fill={nodeAcc} />
                  <text x={cx + 54} y={cy + 29} textAnchor="middle" fill={palette.dark ? '#05060a' : '#fff'} fontSize={11} fontWeight={800}>
                    {node.badge.slice(0, 10)}
                  </text>
                  <text x={cx + 102} y={cy + 30} fill={palette.muted} fontSize={11.5} fontWeight={600}>
                    {(node.tag || node.subtitle).slice(0, 26)}
                  </text>
                  <text x={cx + 16} y={cy + 58} fill={palette.ink} fontSize={16} fontWeight={750}>
                    {node.title.slice(0, 42)}
                  </text>
                  <text x={cx + 16} y={cy + 80} fill={palette.muted} fontSize={12.5}>
                    {dLines.map((l, i) => (
                      <tspan key={i} x={cx + 16} dy={i === 0 ? 0 : 17}>
                        {l}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })()}

      {inf.kind === 'process-blueprint' && (() => {
        const cols = inf.geometry.aspect === 'widescreen' ? 3 : 2;
        const cardW = (innerW - gap * (cols - 1)) / cols;
        const cardH = 166;
        return (
          <g>
            {inf.nodes.map((node, idx) => {
              const r = Math.floor(idx / cols);
              const c = idx % cols;
              const cx = pad + c * (cardW + gap);
              const cy = bodyY + r * (cardH + gap + 8);
              const nodeAcc = node.accent || (idx === inf.nodes.length - 1 ? palette.accentSecondary : accent);
              const active = isSel('node', node.id);
              const dLines = wrapLines(node.detail, Math.floor(cardW / 7.2), 4);
              return (
                <g key={node.id} className="ig-clickable" onClick={() => onSelect({ type: 'node', id: node.id })}>
                  {c < cols - 1 && idx < inf.nodes.length - 1 ? (
                    <line
                      x1={cx + cardW + 2}
                      y1={cy + cardH / 2}
                      x2={cx + cardW + gap - 4}
                      y2={cy + cardH / 2}
                      stroke={accent}
                      strokeWidth={2.2}
                      markerEnd="url(#live-ig-arrow)"
                    />
                  ) : null}
                  <rect
                    x={cx}
                    y={cy}
                    width={cardW}
                    height={cardH}
                    rx={rx}
                    fill={palette.panel}
                    stroke={active ? '#ffffff' : nodeAcc}
                    strokeWidth={active ? 2.5 : 1.5}
                  />
                  <text x={cx + 18} y={cy + 28} fill={nodeAcc} fontSize={11} fontWeight={800} letterSpacing={1.4}>
                    {node.badge} · {(node.tag || 'STAGE').toUpperCase()}
                  </text>
                  <text x={cx + 18} y={cy + 54} fill={palette.ink} fontSize={16.5} fontWeight={750}>
                    {node.title.slice(0, 36)}
                  </text>
                  <text x={cx + 18} y={cy + 80} fill={palette.muted} fontSize={12.5}>
                    {dLines.map((l, i) => (
                      <tspan key={i} x={cx + 18} dy={i === 0 ? 0 : 18}>
                        {l}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })()}

      {inf.kind === 'comparison-matrix' && (() => {
        const subjects = inf.matrix.subjects.slice(0, 4);
        const colW = innerW / (subjects.length + 1);
        const rowH = 82;
        const verdictY = bodyY + 56 + inf.matrix.rows.length * 90;
        const vLines = wrapLines(inf.matrix.verdict, W > 1000 ? 110 : 82, 2);
        return (
          <g>
            <rect x={pad} y={bodyY} width={innerW} height={48} rx={10} fill={palette.panelAlt} stroke={palette.border} />
            <text x={pad + 16} y={bodyY + 30} fill={accent} fontSize={12.5} fontWeight={800}>
              CRITERION
            </text>
            {subjects.map((subj, sIdx) => (
              <text key={sIdx} x={pad + (sIdx + 1) * colW + 14} y={bodyY + 30} fill={palette.ink} fontSize={13.5} fontWeight={800}>
                {subj.slice(0, 24)}
              </text>
            ))}
            {inf.matrix.rows.map((row, rIdx) => {
              const ry = bodyY + 56 + rIdx * 90;
              const active = isSel('matrix', row.id);
              return (
                <g key={row.id} className="ig-clickable" onClick={() => onSelect({ type: 'matrix', id: row.id })}>
                  <rect
                    x={pad}
                    y={ry}
                    width={innerW}
                    height={rowH}
                    rx={10}
                    fill={rIdx % 2 === 0 ? palette.panel : palette.panelAlt}
                    stroke={active ? '#ffffff' : palette.border}
                    strokeWidth={active ? 2.4 : 1}
                  />
                  <text x={pad + 16} y={ry + 34} fill={accent} fontSize={13} fontWeight={750}>
                    {row.criterion.slice(0, 24)}
                  </text>
                  {subjects.map((_s, cIdx) => {
                    const cLines = wrapLines(row.values[cIdx] || '—', Math.floor((colW - 24) / 7), 3);
                    return (
                      <text key={cIdx} x={pad + (cIdx + 1) * colW + 14} y={ry + 28} fill={palette.ink} fontSize={12}>
                        {cLines.map((l, i) => (
                          <tspan key={i} x={pad + (cIdx + 1) * colW + 14} dy={i === 0 ? 0 : 17}>
                            {l}
                          </tspan>
                        ))}
                      </text>
                    );
                  })}
                </g>
              );
            })}
            {inf.matrix.verdict ? (
              <g>
                <rect x={pad} y={verdictY} width={innerW} height={82} rx={rx} fill={palette.panelAlt} stroke={accent} strokeWidth={1.5} />
                <text x={pad + 20} y={verdictY + 24} fill={accent} fontSize={11} fontWeight={800} letterSpacing={1.4}>
                  SYNTHESIS VERDICT
                </text>
                <text x={pad + 20} y={verdictY + 46} fill={palette.ink} fontSize={13.5}>
                  {vLines.map((l, i) => (
                    <tspan key={i} x={pad + 20} dy={i === 0 ? 0 : 18}>
                      {l}
                    </tspan>
                  ))}
                </text>
              </g>
            ) : null}
          </g>
        );
      })()}

      {(inf.kind === 'educational-overview' || inf.kind === 'study-poster') && (() => {
        const cols = inf.kind === 'study-poster' ? 3 : inf.geometry.columns;
        const cardW = (innerW - gap * (cols - 1)) / cols;
        const cardH = inf.kind === 'study-poster' ? 186 : 168;
        return (
          <g>
            {inf.nodes.map((node, idx) => {
              const r = Math.floor(idx / cols);
              const c = idx % cols;
              const cx = pad + c * (cardW + gap);
              const cy = bodyY + r * (cardH + gap);
              const nodeAcc = node.accent || accent;
              const active = isSel('node', node.id);
              const dLines = wrapLines(node.detail, Math.floor((cardW - 36) / 7), 4);
              return (
                <g key={node.id} className="ig-clickable" onClick={() => onSelect({ type: 'node', id: node.id })}>
                  <rect
                    x={cx}
                    y={cy}
                    width={cardW}
                    height={cardH}
                    rx={rx}
                    fill={palette.panel}
                    stroke={active ? '#ffffff' : palette.border}
                    strokeWidth={active ? 2.4 : 1.3}
                  />
                  <rect x={cx} y={cy} width={cardW} height={4} rx={2} fill={nodeAcc} />
                  <text x={cx + 18} y={cy + 30} fill={nodeAcc} fontSize={11.5} fontWeight={800} letterSpacing={1.2}>
                    {node.badge}
                    {node.subtitle ? ` · ${node.subtitle.toUpperCase().slice(0, 22)}` : ''}
                  </text>
                  <text x={cx + 18} y={cy + 56} fill={palette.ink} fontSize={16.5} fontWeight={750}>
                    {node.title.slice(0, Math.floor((cardW - 36) / 8.8))}
                  </text>
                  <text x={cx + 18} y={cy + 82} fill={palette.muted} fontSize={12.5}>
                    {dLines.map((l, i) => (
                      <tspan key={i} x={cx + 18} dy={i === 0 ? 0 : 18}>
                        {l}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })()}

      {/* Callouts */}
      {inf.callouts.map((cal, idx) => {
        const r = Math.floor(idx / calCols);
        const c = idx % calCols;
        const cx = pad + c * (calW + gap);
        const cy = calloutY + r * (calH + gap);
        const calAcc = cal.tone === 'warning' ? '#f59e0b' : cal.tone === 'formula' ? palette.accentSecondary : accent;
        const active = isSel('callout', cal.id);
        const bLines = wrapLines(cal.body, Math.floor((calW - 36) / 7), 3);
        return (
          <g key={cal.id} className="ig-clickable" onClick={() => onSelect({ type: 'callout', id: cal.id })}>
            <rect
              x={cx}
              y={cy}
              width={calW}
              height={calH}
              rx={rx}
              fill={palette.panelAlt}
              stroke={active ? '#ffffff' : calAcc}
              strokeWidth={active ? 2.4 : 1.4}
            />
            <text x={cx + 18} y={cy + 26} fill={calAcc} fontSize={11} fontWeight={800} letterSpacing={1.4}>
              {cal.tone.toUpperCase()} · {cal.title.slice(0, 44)}
            </text>
            <text x={cx + 18} y={cy + 50} fill={palette.ink} fontSize={12.5}>
              {bLines.map((l, i) => (
                <tspan key={i} x={cx + 18} dy={i === 0 ? 0 : 18}>
                  {l}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}

      {/* Provenance footer */}
      <text x={pad} y={footerY} fill={palette.muted} fontSize={11.5}>
        PageLM Infographic Studio ·{' '}
        {inf.provenance.sources.length
          ? `Sources: ${inf.provenance.sources.map(s => `${s.filename} (r${s.revision})`).join(' · ').slice(0, 96)}`
          : inf.topic.slice(0, 96)}
      </text>
    </svg>
  );
}

export default function InfographicsPage() {
  const { prefs, lite } = useWorkspace();
  const reducedMotion = !prefs.motion || prefs.performance === 'lite';
  const queryId = useQueryId('id');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [items, setItems] = useState<InfographicRecord[]>([]);
  const [smartNotes, setSmartNotes] = useState<GroundingSmartNote[]>([]);
  const [active, setActive] = useState<InfographicRecord | null>(null);
  const [selected, setSelected] = useState<SelectionTarget | null>(null);
  const [dirty, setDirty] = useState(false);

  // Generation state
  const [topic, setTopic] = useState('');
  const [notebookId, setNotebookId] = useState('');
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [smartNoteId, setSmartNoteId] = useState('');
  const [genKind, setGenKind] = useState<InfographicKind>('educational-overview');
  const [genTheme, setGenTheme] = useState<InfographicThemeId>('obsidian-blue');
  const [useAi, setUseAi] = useState(true);

  const [busy, setBusy] = useState(false);
  const [genStatus, setGenStatus] = useState<AiImageStatus>('idle');
  const [genPreviewUrl, setGenPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const setSafePreviewUrl = useCallback((nextUrl: string | null) => {
    if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setGenPreviewUrl(nextUrl);
  }, []);

  useEffect(() => {
    return () => {
      genAbortRef.current?.abort();
      if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const data = await studioApi<{ infographics: InfographicRecord[]; smartNotes: GroundingSmartNote[] }>('/api/v1/studios/infographics');
      const list = data.infographics ?? [];
      setItems(list);
      setSmartNotes(data.smartNotes ?? []);
      const first = (queryId && list.find(i => i.id === queryId)) || list[0] || null;
      if (first) {
        setActive(first);
        if (first.nodes[0]) setSelected({ type: 'node', id: first.nodes[0].id });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Infographic Studio');
    }
  }, [queryId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const mutate = useCallback((fn: (inf: InfographicRecord) => InfographicRecord) => {
    setActive(prev => {
      if (!prev) return prev;
      setDirty(true);
      return fn(prev);
    });
  }, []);

  const cancelGeneration = useCallback(() => {
    genAbortRef.current?.abort();
    genAbortRef.current = null;
    setBusy(false);
    setGenStatus('cancelled');
  }, []);

  const generate = async () => {
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    setBusy(true);
    setGenStatus('generating');
    setSafePreviewUrl(null);
    setError('');
    setNotice('');
    try {
      const res = await studioApi<{ infographic: InfographicRecord; svg?: string }>(
        '/api/v1/studios/infographics',
        {
          ...studioJson({
            topic,
            notebookId: notebookId || undefined,
            sourceIds: sourceIds.length ? sourceIds : undefined,
            smartNoteId: smartNoteId || undefined,
            kind: genKind,
            theme: genTheme,
            useAi,
          }),
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) return;
      setActive(res.infographic);
      setItems(prev => [res.infographic, ...prev.filter(i => i.id !== res.infographic.id)]);
      setSelected(
        res.infographic.kind === 'comparison-matrix' && res.infographic.matrix.rows[0]
          ? { type: 'matrix', id: res.infographic.matrix.rows[0].id }
          : res.infographic.nodes[0]
            ? { type: 'node', id: res.infographic.nodes[0].id }
            : null,
      );
      setDirty(false);
      if (typeof res.svg === 'string' && res.svg.trim()) {
        const blobUrl = URL.createObjectURL(new Blob([res.svg], { type: 'image/svg+xml;charset=utf-8' }));
        setSafePreviewUrl(blobUrl);
        setGenStatus('revealing');
      } else {
        setGenStatus('idle');
      }
      setNotice('Infographic generated. Click any block, milestone, or stat on the canvas to inspect and customize it.');
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        setGenStatus('cancelled');
      } else {
        setGenStatus('error');
        setError(err instanceof Error ? err.message : 'Could not generate infographic');
      }
    } finally {
      if (genAbortRef.current === controller) genAbortRef.current = null;
      setBusy(false);
    }
  };

  const replayReveal = useCallback(() => {
    if (!active || !svgRef.current) return;
    try {
      const xml = new XMLSerializer().serializeToString(svgRef.current);
      const blobUrl = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
      setSafePreviewUrl(blobUrl);
      setGenStatus('revealing');
    } catch {}
  }, [active, setSafePreviewUrl]);

  const save = async () => {
    if (!active) return;
    setSaving(true);
    setError('');
    try {
      const res = await studioApi<{ infographic: InfographicRecord }>(
        '/api/v1/studios/infographics',
        studioJson(
          {
            id: active.id,
            title: active.title,
            subtitle: active.subtitle,
            kind: active.kind,
            theme: active.theme,
            accentOverride: active.accentOverride,
            geometry: active.geometry,
            stats: active.stats,
            nodes: active.nodes,
            callouts: active.callouts,
            matrix: active.matrix,
          },
          'PATCH',
        ),
      );
      setActive(res.infographic);
      setItems(prev => [res.infographic, ...prev.filter(i => i.id !== res.infographic.id)]);
      setDirty(false);
      setNotice('Saved infographic edits.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save infographic');
    } finally {
      setSaving(false);
    }
  };

  const removeInfographic = async (id: string) => {
    try {
      await studioApi('/api/v1/studios/infographics?id=' + encodeURIComponent(id), { method: 'DELETE' });
      const rem = items.filter(i => i.id !== id);
      setItems(rem);
      if (active?.id === id) {
        setActive(rem[0] ?? null);
        setDirty(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete infographic');
    }
  };

  const exportFile = async (fmt: 'svg' | 'html') => {
    if (!active) return;
    if (dirty) await save();
    window.location.assign(`/api/v1/studios/infographics/export?id=${encodeURIComponent(active.id)}&format=${fmt}`);
  };

  const exportPng = async () => {
    if (!active || !svgRef.current) return;
    try {
      const serializer = new XMLSerializer();
      const svgXml = serializer.serializeToString(svgRef.current);
      const vb = svgRef.current.viewBox.baseVal;
      const w = (vb?.width || 960) * 2;
      const h = (vb?.height || 1280) * 2;
      const svgBlob = new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG rasterization failed'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => {
        if (blob) {
          const slug = active.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'infographic';
          triggerBlobDownload(blob, slug + '.png');
        }
      }, 'image/png');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PNG export failed');
    }
  };

  const selectedNode: InfographicNode | null =
    active && selected?.type === 'node' ? active.nodes.find(n => n.id === selected.id) ?? null : null;
  const selectedStat: InfographicStat | null =
    active && selected?.type === 'stat' ? active.stats.find(s => s.id === selected.id) ?? null : null;
  const selectedCallout: InfographicCallout | null =
    active && selected?.type === 'callout' ? active.callouts.find(c => c.id === selected.id) ?? null : null;
  const selectedMatrixRow =
    active && selected?.type === 'matrix' ? active.matrix.rows.find(r => r.id === selected.id) ?? null : null;

  return (
    <VisualStudioShell
      tab="infographics"
      kicker="Visual Studio · Information Design"
      title="Infographic Studio"
      subtitle="Synthesize and edit vector educational infographics, chronological timelines, process flow blueprints, comparison matrices, and visual study posters — with live node inspection and SVG, Printable HTML, and High-DPI PNG exports."
      actions={
        active ? (
          <>
            <button type="button" className="vs-btn" onClick={() => void exportFile('svg')}>
              Export .svg
            </button>
            <button type="button" className="vs-btn" onClick={() => void exportPng()}>
              Export .png (2×)
            </button>
            <button type="button" className="vs-btn" onClick={() => void exportFile('html')}>
              Printable HTML
            </button>
            <button type="button" className="vs-btn vs-btn-primary" disabled={saving || !dirty} onClick={() => void save()}>
              {saving ? 'Saving…' : dirty ? 'Save Changes' : 'Saved'}
            </button>
          </>
        ) : null
      }
    >
      <style>{INF_CSS}</style>

      <div className="vs-col" style={{ gap: 16 }}>
        <Panel
          title="Generate Visual Blueprint"
          subtitle="Ground in selected notebook sources, an existing SmartNote, or any study topic."
          actions={
            items.length > 0 ? (
              <div className="vs-row">
                <select
                  className="vs-select"
                  style={{ width: 250 }}
                  value={active?.id ?? ''}
                  onChange={e => {
                    const hit = items.find(i => i.id === e.target.value);
                    if (hit) {
                      setActive(hit);
                      setSelected(hit.nodes[0] ? { type: 'node', id: hit.nodes[0].id } : null);
                      setDirty(false);
                    }
                  }}
                >
                  {items.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.title} · {item.kind}
                    </option>
                  ))}
                </select>
                {active ? (
                  <button type="button" className="vs-btn vs-btn-sm vs-btn-danger" onClick={() => void removeInfographic(active.id)}>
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
              <label className="vs-field">
                <span className="vs-label">Infographic Blueprint</span>
                <select className="vs-select" value={genKind} disabled={busy} onChange={e => setGenKind(e.target.value as InfographicKind)}>
                  {INFOGRAPHIC_KIND_META.map(k => (
                    <option key={k.id} value={k.id}>
                      {k.label} — {k.summary.slice(0, 42)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="vs-field">
                <span className="vs-label">Palette Theme</span>
                <select className="vs-select" value={genTheme} disabled={busy} onChange={e => setGenTheme(e.target.value as InfographicThemeId)}>
                  {Object.values(INFOGRAPHIC_THEMES).map(t => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: '#a5acc2', paddingBottom: 10, cursor: 'pointer' }}>
                <input type="checkbox" checked={useAi} disabled={busy} onChange={e => setUseAi(e.target.checked)} />
                AI synthesis when configured
              </label>
              <button type="button" className="vs-btn vs-btn-primary" disabled={busy} onClick={() => void generate()}>
                {busy ? 'Designing Poster…' : 'Generate Infographic'}
              </button>
              {busy && (
                <button type="button" className="vs-btn" onClick={cancelGeneration}>
                  Cancel
                </button>
              )}
              {!busy && active && genStatus === 'idle' && (
                <button type="button" className="vs-btn" onClick={replayReveal}>
                  Replay reveal
                </button>
              )}
            </div>
          </div>
        </Panel>

        {error ? <p className="vs-error" role="alert">{error}</p> : null}
        {notice ? <p className="vs-notice" role="status">{notice}</p> : null}

        {genStatus !== 'idle' && (
          <div style={{ maxWidth: 980, width: '100%', margin: '0 auto 14px' }}>
            <AiImageGenerator
              status={genStatus}
              imageSrc={genPreviewUrl}
              imageAlt={active?.title || 'Generated infographic poster'}
              aspectRatio={active?.geometry.aspect === 'widescreen' ? 16 / 9 : active?.geometry.aspect === 'tall' ? 0.72 : 16 / 10}
              fit="contain"
              label={genStatus === 'revealing' ? 'Materializing infographic' : 'Creating infographic'}
              readyLabel="Infographic ready"
              errorMessage={error}
              reducedMotion={reducedMotion}
              onCancel={busy ? cancelGeneration : undefined}
              onDismiss={() => setGenStatus('idle')}
              dismissLabel="Edit on canvas"
              onRevealComplete={() => setGenStatus('ready')}
            />
          </div>
        )}

        {active ? (
          <>
            <ProvenanceStrip provenance={active.provenance} />

            <div className="ig-workspace">
              {/* Interactive Vector Canvas */}
              <div className="ig-canvas-wrap">
                <InteractiveInfographicSvg inf={active} selected={selected} onSelect={setSelected} svgRef={svgRef} />
              </div>

              {/* Interactive Block, Node & Geometry Inspector */}
              <div className="vs-col">
                <Panel title="Poster Geometry & Color Accents">
                  <div className="vs-col">
                    <label className="vs-field">
                      <span className="vs-label">Poster Title</span>
                      <input
                        className="vs-input"
                        value={active.title}
                        onChange={e => mutate(inf => ({ ...inf, title: e.target.value }))}
                      />
                    </label>
                    <label className="vs-field">
                      <span className="vs-label">Subtitle</span>
                      <input
                        className="vs-input"
                        value={active.subtitle}
                        onChange={e => mutate(inf => ({ ...inf, subtitle: e.target.value }))}
                      />
                    </label>
                    <div className="vs-row">
                      <label className="vs-field">
                        <span className="vs-label">Blueprint Kind</span>
                        <select
                          className="vs-select"
                          value={active.kind}
                          onChange={e => mutate(inf => ({ ...inf, kind: e.target.value as InfographicKind }))}
                        >
                          {INFOGRAPHIC_KIND_META.map(k => (
                            <option key={k.id} value={k.id}>
                              {k.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="vs-field">
                        <span className="vs-label">Theme</span>
                        <select
                          className="vs-select"
                          value={active.theme}
                          onChange={e => mutate(inf => ({ ...inf, theme: e.target.value as InfographicThemeId }))}
                        >
                          {Object.values(INFOGRAPHIC_THEMES).map(t => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div>
                      <span className="vs-label">Accent Color Override</span>
                      <div className="ig-swatches" style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className="vs-chip vs-btn-sm"
                          data-active={!active.accentOverride}
                          onClick={() => mutate(inf => ({ ...inf, accentOverride: '' }))}
                        >
                          Theme Default
                        </button>
                        {ACCENT_SWATCHES.map(hex => (
                          <button
                            key={hex}
                            type="button"
                            className="ig-swatch"
                            style={{ background: hex }}
                            data-active={active.accentOverride === hex}
                            aria-label={`Accent ${hex}`}
                            onClick={() => mutate(inf => ({ ...inf, accentOverride: hex }))}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="vs-row">
                      <label className="vs-field">
                        <span className="vs-label">Aspect Geometry</span>
                        <select
                          className="vs-select"
                          value={active.geometry.aspect}
                          onChange={e =>
                            mutate(inf => ({ ...inf, geometry: { ...inf.geometry, aspect: e.target.value as 'poster' | 'widescreen' | 'tall' } }))
                          }
                        >
                          <option value="poster">Portrait Poster (960px)</option>
                          <option value="widescreen">Widescreen Blueprint (1240px)</option>
                          <option value="tall">Tall Timeline (960px)</option>
                        </select>
                      </label>
                      <label className="vs-field">
                        <span className="vs-label">Density</span>
                        <select
                          className="vs-select"
                          value={active.geometry.density}
                          onChange={e =>
                            mutate(inf => ({ ...inf, geometry: { ...inf.geometry, density: e.target.value as 'compact' | 'balanced' | 'spacious' } }))
                          }
                        >
                          <option value="compact">Compact</option>
                          <option value="balanced">Balanced</option>
                          <option value="spacious">Spacious</option>
                        </select>
                      </label>
                    </div>

                    <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                      <label className="vs-field">
                        <span className="vs-label">Corner Radius ({active.geometry.cornerRadius}px)</span>
                        <input
                          type="range"
                          min={4}
                          max={26}
                          value={active.geometry.cornerRadius}
                          onChange={e =>
                            mutate(inf => ({ ...inf, geometry: { ...inf.geometry, cornerRadius: Number(e.target.value) } }))
                          }
                        />
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#a5acc2', cursor: 'pointer', paddingTop: 14 }}>
                        <input
                          type="checkbox"
                          checked={active.geometry.showGrid}
                          onChange={e =>
                            mutate(inf => ({ ...inf, geometry: { ...inf.geometry, showGrid: e.target.checked } }))
                          }
                        />
                        Blueprint Grid
                      </label>
                    </div>
                  </div>
                </Panel>

                <Panel
                  title="Interactive Block & Node Inspector"
                  subtitle="Click any milestone, stat, matrix row, or callout on the canvas to edit."
                  actions={
                    <div className="vs-row">
                      <button
                        type="button"
                        className="vs-btn vs-btn-sm"
                        onClick={() => {
                          const id = 'nd_' + Math.random().toString(36).slice(2, 9);
                          mutate(inf => ({
                            ...inf,
                            nodes: [
                              ...inf.nodes,
                              {
                                id,
                                badge: '0' + (inf.nodes.length + 1),
                                title: 'New Milestone / Node',
                                subtitle: inf.subject,
                                detail: 'Describe the mechanism, evidence, or transition.',
                                tag: 'Stage',
                                accent: '',
                              },
                            ],
                          }));
                          setSelected({ type: 'node', id });
                        }}
                      >
                        + Node
                      </button>
                      <button
                        type="button"
                        className="vs-btn vs-btn-sm"
                        onClick={() => {
                          const id = 'st_' + Math.random().toString(36).slice(2, 9);
                          mutate(inf => ({
                            ...inf,
                            stats: [...inf.stats, { id, value: '100%', unit: '', label: 'New Metric', note: 'Supporting benchmark' }],
                          }));
                          setSelected({ type: 'stat', id });
                        }}
                      >
                        + Stat
                      </button>
                    </div>
                  }
                >
                  {selectedNode ? (
                    <div className="vs-col">
                      <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                        <span className="vs-badge vs-badge-accent">Milestone / Block Node</span>
                        <button
                          type="button"
                          className="vs-btn vs-btn-sm vs-btn-danger"
                          disabled={active.nodes.length <= 1}
                          onClick={() => {
                            mutate(inf => ({ ...inf, nodes: inf.nodes.filter(n => n.id !== selectedNode.id) }));
                            setSelected(null);
                          }}
                        >
                          Remove Node
                        </button>
                      </div>
                      <div className="vs-row">
                        <label className="vs-field">
                          <span className="vs-label">Badge / Date</span>
                          <input
                            className="vs-input"
                            value={selectedNode.badge}
                            onChange={e =>
                              mutate(inf => ({
                                ...inf,
                                nodes: inf.nodes.map(n => (n.id === selectedNode.id ? { ...n, badge: e.target.value } : n)),
                              }))
                            }
                          />
                        </label>
                        <label className="vs-field">
                          <span className="vs-label">Tag / Role</span>
                          <input
                            className="vs-input"
                            value={selectedNode.tag}
                            onChange={e =>
                              mutate(inf => ({
                                ...inf,
                                nodes: inf.nodes.map(n => (n.id === selectedNode.id ? { ...n, tag: e.target.value } : n)),
                              }))
                            }
                          />
                        </label>
                      </div>
                      <label className="vs-field">
                        <span className="vs-label">Node Title</span>
                        <input
                          className="vs-input"
                          value={selectedNode.title}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              nodes: inf.nodes.map(n => (n.id === selectedNode.id ? { ...n, title: e.target.value } : n)),
                            }))
                          }
                        />
                      </label>
                      <label className="vs-field">
                        <span className="vs-label">Detail Body</span>
                        <textarea
                          className="vs-textarea"
                          value={selectedNode.detail}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              nodes: inf.nodes.map(n => (n.id === selectedNode.id ? { ...n, detail: e.target.value } : n)),
                            }))
                          }
                        />
                      </label>
                      <div>
                        <span className="vs-label">Node Color Accent</span>
                        <div className="ig-swatches" style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className="vs-chip vs-btn-sm"
                            data-active={!selectedNode.accent}
                            onClick={() =>
                              mutate(inf => ({
                                ...inf,
                                nodes: inf.nodes.map(n => (n.id === selectedNode.id ? { ...n, accent: '' } : n)),
                              }))
                            }
                          >
                            Inherit
                          </button>
                          {ACCENT_SWATCHES.map(hex => (
                            <button
                              key={hex}
                              type="button"
                              className="ig-swatch"
                              style={{ background: hex }}
                              data-active={selectedNode.accent === hex}
                              onClick={() =>
                                mutate(inf => ({
                                  ...inf,
                                  nodes: inf.nodes.map(n => (n.id === selectedNode.id ? { ...n, accent: hex } : n)),
                                }))
                              }
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : selectedStat ? (
                    <div className="vs-col">
                      <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                        <span className="vs-badge vs-badge-accent">KPI Stat Card</span>
                        <button
                          type="button"
                          className="vs-btn vs-btn-sm vs-btn-danger"
                          onClick={() => {
                            mutate(inf => ({ ...inf, stats: inf.stats.filter(s => s.id !== selectedStat.id) }));
                            setSelected(null);
                          }}
                        >
                          Remove Stat
                        </button>
                      </div>
                      <div className="vs-row">
                        <label className="vs-field">
                          <span className="vs-label">Value</span>
                          <input
                            className="vs-input"
                            value={selectedStat.value}
                            onChange={e =>
                              mutate(inf => ({
                                ...inf,
                                stats: inf.stats.map(s => (s.id === selectedStat.id ? { ...s, value: e.target.value } : s)),
                              }))
                            }
                          />
                        </label>
                        <label className="vs-field">
                          <span className="vs-label">Unit</span>
                          <input
                            className="vs-input"
                            value={selectedStat.unit}
                            onChange={e =>
                              mutate(inf => ({
                                ...inf,
                                stats: inf.stats.map(s => (s.id === selectedStat.id ? { ...s, unit: e.target.value } : s)),
                              }))
                            }
                          />
                        </label>
                      </div>
                      <label className="vs-field">
                        <span className="vs-label">Label</span>
                        <input
                          className="vs-input"
                          value={selectedStat.label}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              stats: inf.stats.map(s => (s.id === selectedStat.id ? { ...s, label: e.target.value } : s)),
                            }))
                          }
                        />
                      </label>
                      <label className="vs-field">
                        <span className="vs-label">Caption Note</span>
                        <input
                          className="vs-input"
                          value={selectedStat.note}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              stats: inf.stats.map(s => (s.id === selectedStat.id ? { ...s, note: e.target.value } : s)),
                            }))
                          }
                        />
                      </label>
                    </div>
                  ) : selectedCallout ? (
                    <div className="vs-col">
                      <span className="vs-badge vs-badge-accent">Callout Banner</span>
                      <label className="vs-field">
                        <span className="vs-label">Tone</span>
                        <select
                          className="vs-select"
                          value={selectedCallout.tone}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              callouts: inf.callouts.map(c =>
                                c.id === selectedCallout.id ? { ...c, tone: e.target.value as InfographicCallout['tone'] } : c,
                              ),
                            }))
                          }
                        >
                          <option value="insight">Insight</option>
                          <option value="formula">Formula / Law</option>
                          <option value="warning">Warning / Pitfall</option>
                          <option value="takeaway">Key Takeaway</option>
                        </select>
                      </label>
                      <label className="vs-field">
                        <span className="vs-label">Callout Heading</span>
                        <input
                          className="vs-input"
                          value={selectedCallout.title}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              callouts: inf.callouts.map(c => (c.id === selectedCallout.id ? { ...c, title: e.target.value } : c)),
                            }))
                          }
                        />
                      </label>
                      <label className="vs-field">
                        <span className="vs-label">Callout Body</span>
                        <textarea
                          className="vs-textarea"
                          value={selectedCallout.body}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              callouts: inf.callouts.map(c => (c.id === selectedCallout.id ? { ...c, body: e.target.value } : c)),
                            }))
                          }
                        />
                      </label>
                    </div>
                  ) : selectedMatrixRow ? (
                    <div className="vs-col">
                      <span className="vs-badge vs-badge-accent">Comparison Matrix Row</span>
                      <label className="vs-field">
                        <span className="vs-label">Criterion</span>
                        <input
                          className="vs-input"
                          value={selectedMatrixRow.criterion}
                          onChange={e =>
                            mutate(inf => ({
                              ...inf,
                              matrix: {
                                ...inf.matrix,
                                rows: inf.matrix.rows.map(r => (r.id === selectedMatrixRow.id ? { ...r, criterion: e.target.value } : r)),
                              },
                            }))
                          }
                        />
                      </label>
                      {active.matrix.subjects.map((subj, cIdx) => (
                        <label key={cIdx} className="vs-field">
                          <span className="vs-label">{subj}</span>
                          <input
                            className="vs-input"
                            value={selectedMatrixRow.values[cIdx] ?? ''}
                            onChange={e =>
                              mutate(inf => ({
                                ...inf,
                                matrix: {
                                  ...inf.matrix,
                                  rows: inf.matrix.rows.map(r => {
                                    if (r.id !== selectedMatrixRow.id) return r;
                                    const vals = [...r.values];
                                    vals[cIdx] = e.target.value;
                                    return { ...r, values: vals };
                                  }),
                                },
                              }))
                            }
                          />
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: 12.5, color: '#8f96ab' }}>
                      Click any block, milestone, stat card, matrix row, or callout banner on the vector canvas to edit its text and color accent.
                    </p>
                  )}
                </Panel>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </VisualStudioShell>
  );
}
