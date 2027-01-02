'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SLIDE_LAYOUT_META,
  SLIDE_THEMES,
  type SlideDeckRecord,
  type SlideItem,
  type SlideLayout,
  type SlideThemeId,
  type SlideThemeSpec,
} from '../../../../modules/studios-visual/slides-types.ts';
import {
  Panel,
  ProvenanceStrip,
  SafeMathFormula,
  VisualGroundingBar,
  VisualStudioShell,
  formatShortTime,
  studioApi,
  studioJson,
  useQueryId,
  type GroundingSmartNote,
} from './visual-kit';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { AiImageGenerator, type AiImageStatus } from '@/components/pagelm/ai-image-generator';

const SLIDES_CSS = `
.sl-workspace{display:grid;grid-template-columns:230px minmax(0,1fr) 330px;gap:14px;align-items:start;}
.sl-rail{display:flex;flex-direction:column;gap:8px;max-height:740px;overflow-y:auto;padding-right:3px;}
.sl-thumb{appearance:none;width:100%;text-align:left;background:#07080d;border:1px solid #1e2231;border-radius:11px;padding:10px;color:#dfe3f2;cursor:pointer;transition:border-color .14s,background .14s;}
.sl-thumb:hover{border-color:#343b54;background:#0d0f18;}
.sl-thumb[data-active="true"]{border-color:var(--vs-accent);background:#101526;box-shadow:0 0 0 1px var(--vs-accent);}
.sl-thumb-top{display:flex;justify-content:space-between;align-items:center;font-size:10.5px;color:#8e95ab;margin-bottom:5px;text-transform:uppercase;letter-spacing:.06em;font-weight:700;}
.sl-thumb-title{font-size:12.5px;font-weight:660;line-height:1.32;color:#f3f5fc;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.sl-stage-frame{width:100%;aspect-ratio:16/9;border-radius:16px;border:1px solid var(--sl-border,#252838);background:var(--sl-bg,#060609);color:var(--sl-ink,#f5f6fa);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 22px 60px rgba(0,0,0,.48);position:relative;}
.sl-stage-bar{height:5px;width:100%;background:var(--sl-accent,#9db4ff);flex:none;}
.sl-stage-inner{flex:1;display:flex;flex-direction:column;justify-content:space-between;padding:clamp(16px,2.4vw,34px);min-height:0;overflow:auto;}
.sl-inline-kicker{background:transparent;border:1px dashed transparent;color:var(--sl-accent);font-size:11px;font-weight:750;letter-spacing:.14em;text-transform:uppercase;padding:2px 5px;border-radius:5px;width:100%;}
.sl-inline-title{background:transparent;border:1px dashed transparent;color:var(--sl-ink);font-size:clamp(20px,2.3vw,30px);font-weight:760;letter-spacing:-.03em;line-height:1.14;padding:2px 5px;border-radius:6px;width:100%;}
.sl-inline-sub{background:transparent;border:1px dashed transparent;color:var(--sl-muted);font-size:13.5px;padding:2px 5px;border-radius:5px;width:100%;}
.sl-inline-kicker:focus,.sl-inline-title:focus,.sl-inline-sub:focus,.sl-inline-bullet:focus{outline:none;border-color:var(--sl-accent);background:rgba(128,140,180,.08);}
.sl-inline-bullet{background:transparent;border:1px dashed transparent;color:var(--sl-ink);font:inherit;font-size:13.5px;line-height:1.45;padding:3px 6px;border-radius:5px;width:100%;}
.sl-box{background:var(--sl-surface,#0f1017);border:1px solid var(--sl-border,#252838);border-radius:12px;padding:14px;min-width:0;}
.sl-box-alt{background:var(--sl-surface-alt,#151722);}
.sl-box-spot{background:var(--sl-accent-soft,#192038);border:1px solid var(--sl-accent,#9db4ff);border-radius:12px;padding:16px;}
.sl-cols-2{display:grid;grid-template-columns:1fr 1fr;gap:12px;flex:1;min-height:0;}
.sl-vis-grid{display:grid;grid-template-columns:.78fr 1.22fr;gap:12px;flex:1;min-height:0;}
.sl-ms-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;}
.sl-stage-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:1px solid var(--sl-border);padding-top:8px;margin-top:10px;font-size:11px;color:var(--sl-muted);}
.sl-presenter{position:fixed;inset:0;z-index:260;background:#030306;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px;}
.sl-presenter .sl-stage-frame{width:min(100%,calc((100vh - 120px)*16/9));max-width:1520px;}
.sl-presenter-hud{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#0d0f17;border:1px solid #252a3d;padding:8px 16px;border-radius:999px;font-size:12.5px;color:#e4e7f2;}
.sl-presenter-notes{width:min(100%,1020px);background:#0c0e16;border:1px solid #23283b;border-radius:12px;padding:12px 16px;color:#cfd4e6;font-size:13.5px;line-height:1.52;max-height:150px;overflow:auto;}
@media(max-width:1180px){.sl-workspace{grid-template-columns:200px minmax(0,1fr);}.sl-inspector{grid-column:1 / -1;}}
@media(max-width:780px){.sl-workspace{grid-template-columns:minmax(0,1fr);}.sl-rail{flex-direction:row;overflow-x:auto;max-height:none;}.sl-thumb{min-width:170px;}.sl-cols-2,.sl-vis-grid{grid-template-columns:1fr;}.sl-stage-frame{aspect-ratio:auto;min-height:420px;}}
`;

const newClientId = (prefix: string) => prefix + '_' + Math.random().toString(36).slice(2, 10);

function adaptClientLayout(slide: SlideItem, layout: SlideLayout): SlideItem {
  const bullets = slide.bullets.filter(Boolean);
  const next: SlideItem = { ...slide, layout };
  if ((layout === 'two-column' || layout === 'comparison') && !next.leftBullets.length && !next.rightBullets.length) {
    const mid = Math.max(1, Math.ceil(bullets.length / 2));
    next.leftTitle = next.leftTitle || (layout === 'comparison' ? 'Approach A' : 'Key Foundations');
    next.rightTitle = next.rightTitle || (layout === 'comparison' ? 'Approach B' : 'Applied Impact');
    next.leftBullets = bullets.slice(0, mid);
    next.rightBullets = bullets.slice(mid).length ? bullets.slice(mid) : ['Comparative behavior & constraints'];
    if (layout === 'comparison' && !next.verdict) next.verdict = next.takeaway || 'Compare scope & assumptions carefully.';
  }
  if (layout === 'visual-bullets') {
    next.visualMetric = next.visualMetric || 'KEY';
    next.visualCaption = next.visualCaption || next.takeaway || next.title;
    if (!next.visualItems.length) next.visualItems = bullets.slice(0, 2);
  }
  if (layout === 'timeline' && !next.milestones.length) {
    const seed = bullets.length ? bullets.slice(0, 4) : ['Phase 1 setup', 'Phase 2 mechanism', 'Phase 3 equilibrium'];
    next.milestones = seed.map((b, i) => ({
      id: newClientId('ms'),
      label: 'Step ' + (i + 1),
      title: 'Phase ' + (i + 1),
      detail: b,
    }));
  }
  if (layout === 'quote-formula' && !next.formulaLatex && !next.quote) {
    next.formulaLatex = '\Delta G = \Delta H - T\Delta S';
    next.attribution = next.attribution || 'Governing Relation';
  }
  if (layout === 'diagram' && !next.nodes.length) {
    const seed = (bullets.length ? bullets : ['Input', 'Mechanism', 'Output']).slice(0, 4);
    next.nodes = seed.map((b, i) => ({
      id: 'n' + (i + 1),
      label: 'Stage ' + (i + 1),
      detail: b.slice(0, 80),
    }));
    next.edges = next.nodes.slice(0, -1).map((n, i) => ({ from: n.id, to: next.nodes[i + 1].id, label: 'leads to' }));
  }
  return next;
}

function SlideDiagramSvg({ slide, accent, surface, border, ink, muted }: { slide: SlideItem; accent: string; surface: string; border: string; ink: string; muted: string }) {
  const nodes = (slide.nodes.length
    ? slide.nodes
    : [
        { id: 'n1', label: 'Input', detail: 'Initial state' },
        { id: 'n2', label: 'Mechanism', detail: 'Transformation' },
        { id: 'n3', label: 'Outcome', detail: 'Result' },
      ]
  ).slice(0, 5);
  const w = 780;
  const h = 220;
  const count = Math.max(1, nodes.length);
  const gap = 30;
  const boxW = Math.min(186, (w - 40 - gap * (count - 1)) / count);
  const startX = (w - (count * boxW + (count - 1) * gap)) / 2;

  const pos = nodes.map((n, idx) => ({
    ...n,
    x: slide.diagramKind === 'hierarchy' && idx === 0 ? (w - boxW) / 2 : startX + idx * (boxW + gap),
    y: slide.diagramKind === 'hierarchy' ? (idx === 0 ? 14 : 124) : slide.diagramKind === 'cycle' && idx % 2 === 1 ? 96 : 52,
    w: boxW,
    h: 82,
  }));
  const byId = new Map(pos.map(p => [p.id, p]));
  const edges = slide.edges.length ? slide.edges : nodes.slice(0, -1).map((n, idx) => ({ from: n.id, to: nodes[idx + 1].id, label: '' }));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', maxHeight: 200, display: 'block' }} role="img" aria-label={slide.title}>
      <defs>
        <marker id="react-sld-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill={accent} />
        </marker>
      </defs>
      {edges.map((edge, idx) => {
        const a = byId.get(edge.from);
        const b = byId.get(edge.to);
        if (!a || !b || a.id === b.id) return null;
        const x1 = slide.diagramKind === 'hierarchy' ? a.x + a.w / 2 : a.x + a.w;
        const y1 = slide.diagramKind === 'hierarchy' ? a.y + a.h : a.y + a.h / 2;
        const x2 = slide.diagramKind === 'hierarchy' ? b.x + b.w / 2 : b.x;
        const y2 = slide.diagramKind === 'hierarchy' ? b.y : b.y + b.h / 2;
        return (
          <g key={idx}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={accent} strokeWidth={2} markerEnd="url(#react-sld-arrow)" />
            {edge.label ? (
              <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} textAnchor="middle" fill={muted} fontSize={10.5}>
                {edge.label}
              </text>
            ) : null}
          </g>
        );
      })}
      {pos.map((node, idx) => (
        <g key={node.id} transform={`translate(${node.x},${node.y})`}>
          <rect width={node.w} height={node.h} rx={10} fill={surface} stroke={idx === 0 ? accent : border} strokeWidth={idx === 0 ? 1.8 : 1.1} />
          <text x={node.w / 2} y={26} textAnchor="middle" fill={accent} fontSize={12.5} fontWeight={700}>
            {node.label.slice(0, 22)}
          </text>
          <text x={node.w / 2} y={48} textAnchor="middle" fill={ink} fontSize={10.8}>
            {node.detail.slice(0, 26)}
          </text>
          {node.detail.length > 26 ? (
            <text x={node.w / 2} y={64} textAnchor="middle" fill={muted} fontSize={10.5}>
              {node.detail.slice(26, 52)}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}

function escapeSvgXml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSlidePreviewSvg(slide: SlideItem, deckTitle: string, theme: SlideThemeSpec): string {
  const kicker = escapeSvgXml((slide.kicker || deckTitle || 'SLIDE').slice(0, 48).toUpperCase());
  const title = escapeSvgXml((slide.title || deckTitle || 'Generated Slide').slice(0, 64));
  const subtitle = escapeSvgXml((slide.subtitle || slide.takeaway || '').slice(0, 96));
  const bullets = (slide.bullets?.length ? slide.bullets : slide.leftBullets || []).slice(0, 4);
  const metric = escapeSvgXml((slide.visualMetric || '01').slice(0, 14));
  const caption = escapeSvgXml((slide.visualCaption || slide.takeaway || '').slice(0, 56));
  const bulletRows = bullets
    .map((line, i) => {
      const y = 250 + i * 50;
      const safe = escapeSvgXml(line.slice(0, 64));
      return `<circle cx="76" cy="${y - 5}" r="4.5" fill="${theme.accent}" /><text x="94" y="${y}" fill="${theme.ink}" font-family="Inter,system-ui,sans-serif" font-size="20" font-weight="500">${safe}</text>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
    <defs>
      <radialGradient id="slGlow" cx="78%" cy="22%" r="62%">
        <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.28" />
        <stop offset="100%" stop-color="${theme.bg}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="960" height="540" fill="${theme.bg}" />
    <rect width="960" height="540" fill="url(#slGlow)" />
    <rect x="28" y="28" width="904" height="484" rx="18" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.5" />
    <rect x="64" y="64" width="160" height="28" rx="14" fill="${theme.accentSoft}" stroke="${theme.accent}" stroke-opacity="0.45" />
    <text x="80" y="83" fill="${theme.accent}" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="700" letter-spacing="1.4">${kicker}</text>
    <text x="64" y="140" fill="${theme.ink}" font-family="Inter,system-ui,sans-serif" font-size="30" font-weight="700">${title}</text>
    <text x="64" y="176" fill="${theme.muted}" font-family="Inter,system-ui,sans-serif" font-size="16">${subtitle}</text>
    <line x1="64" y1="202" x2="896" y2="202" stroke="${theme.border}" stroke-width="1.2" />
    ${bulletRows}
    <rect x="648" y="224" width="248" height="248" rx="14" fill="${theme.surfaceAlt}" stroke="${theme.border}" stroke-width="1.4" />
    <rect x="676" y="246" width="192" height="96" rx="10" fill="${theme.accentSoft}" />
    <text x="772" y="310" text-anchor="middle" fill="${theme.accent}" font-family="Inter,system-ui,sans-serif" font-size="40" font-weight="800">${metric}</text>
    <text x="676" y="374" fill="${theme.ink}" font-family="Inter,system-ui,sans-serif" font-size="13.5" font-weight="600">${caption.slice(0, 26)}</text>
    <rect x="676" y="396" width="192" height="8" rx="4" fill="${theme.border}" />
    <rect x="676" y="396" width="136" height="8" rx="4" fill="${theme.accent}" />
    <rect x="676" y="418" width="192" height="8" rx="4" fill="${theme.border}" />
    <rect x="676" y="418" width="102" height="8" rx="4" fill="${theme.accent}" fill-opacity="0.72" />
    <rect x="676" y="440" width="192" height="8" rx="4" fill="${theme.border}" />
    <rect x="676" y="440" width="160" height="8" rx="4" fill="${theme.accent}" fill-opacity="0.48" />
  </svg>`;
}

export default function SlidesPage() {
  const { prefs, lite } = useWorkspace();
  const reducedMotion = !prefs.motion || prefs.performance === 'lite';
  const queryId = useQueryId('id');
  const presenterRef = useRef<HTMLDivElement | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [decks, setDecks] = useState<SlideDeckRecord[]>([]);
  const [smartNotes, setSmartNotes] = useState<GroundingSmartNote[]>([]);
  const [activeDeck, setActiveDeck] = useState<SlideDeckRecord | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [dirty, setDirty] = useState(false);

  // Generation controls
  const [topic, setTopic] = useState('');
  const [notebookId, setNotebookId] = useState('');
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [smartNoteId, setSmartNoteId] = useState('');
  const [slideCount, setSlideCount] = useState('7');
  const [audience, setAudience] = useState<'lecture' | 'seminar' | 'exam-review' | 'briefing'>('lecture');
  const [genTheme, setGenTheme] = useState<SlideThemeId>('amoled-noir');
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

  // Presenter mode
  const [presenting, setPresenting] = useState(false);
  const [showPresenterNotes, setShowPresenterNotes] = useState(true);

  const loadOverview = useCallback(async () => {
    try {
      const data = await studioApi<{ decks: SlideDeckRecord[]; smartNotes: GroundingSmartNote[] }>('/api/v1/studios/slides');
      const list = data.decks ?? [];
      setDecks(list);
      setSmartNotes(data.smartNotes ?? []);
      setActiveDeck(prev => {
        if (queryId) {
          const hit = list.find(d => d.id === queryId);
          if (hit) return hit;
        }
        return prev ? list.find(d => d.id === prev.id) ?? prev : list[0] ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Slide Studio');
    }
  }, [queryId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const currentSlide = activeDeck?.slides[Math.min(selectedIdx, Math.max(0, (activeDeck?.slides.length ?? 1) - 1))] ?? null;
  const activeTheme = SLIDE_THEMES[activeDeck?.theme ?? 'amoled-noir'] ?? SLIDE_THEMES['amoled-noir'];

  const updateDeckDraft = useCallback((mutator: (deck: SlideDeckRecord) => SlideDeckRecord) => {
    setActiveDeck(prev => {
      if (!prev) return prev;
      const next = mutator(prev);
      setDirty(true);
      return next;
    });
  }, []);

  const updateSlide = useCallback(
    (patch: Partial<SlideItem> | ((slide: SlideItem) => SlideItem)) => {
      updateDeckDraft(deck => {
        const idx = Math.min(selectedIdx, deck.slides.length - 1);
        const slides = deck.slides.map((s, i) => {
          if (i !== idx) return s;
          return typeof patch === 'function' ? patch(s) : { ...s, ...patch };
        });
        return { ...deck, slides };
      });
    },
    [selectedIdx, updateDeckDraft],
  );

  const saveDeck = useCallback(async () => {
    if (!activeDeck) return;
    setSaving(true);
    setError('');
    try {
      const res = await studioApi<{ deck: SlideDeckRecord }>(
        '/api/v1/studios/slides',
        studioJson(
          {
            id: activeDeck.id,
            title: activeDeck.title,
            subtitle: activeDeck.subtitle,
            theme: activeDeck.theme,
            slides: activeDeck.slides,
          },
          'PATCH',
        ),
      );
      setActiveDeck(res.deck);
      setDecks(prev => [res.deck, ...prev.filter(d => d.id !== res.deck.id)]);
      setDirty(false);
      setNotice('Saved deck changes.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save deck');
    } finally {
      setSaving(false);
    }
  }, [activeDeck]);

  // Keyboard shortcuts: Ctrl/Cmd+S save, Presenter ArrowLeft/ArrowRight/Escape/N
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (activeDeck) {
          e.preventDefault();
          void saveDeck();
        }
        return;
      }
      if (!presenting || !activeDeck) return;
      if (e.key === 'Escape') {
        setPresenting(false);
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setSelectedIdx(i => Math.min(activeDeck.slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setSelectedIdx(i => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === 'n') {
        setShowPresenterNotes(v => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDeck, presenting, saveDeck]);

  const cancelGeneration = useCallback(() => {
    genAbortRef.current?.abort();
    genAbortRef.current = null;
    setBusy(false);
    setGenStatus('cancelled');
  }, []);

  const generateDeck = async () => {
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;
    setBusy(true);
    setGenStatus('generating');
    setSafePreviewUrl(null);
    setError('');
    setNotice('');
    try {
      const res = await studioApi<{ deck: SlideDeckRecord }>(
        '/api/v1/studios/slides',
        {
          ...studioJson({
            topic,
            notebookId: notebookId || undefined,
            sourceIds: sourceIds.length ? sourceIds : undefined,
            smartNoteId: smartNoteId || undefined,
            slideCount: Number(slideCount) || 7,
            audience,
            theme: genTheme,
            useAi,
          }),
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) return;
      setActiveDeck(res.deck);
      setDecks(prev => [res.deck, ...prev.filter(d => d.id !== res.deck.id)]);
      setSelectedIdx(0);
      setDirty(false);
      const firstSlide = res.deck.slides[0];
      if (firstSlide) {
        const themeSpec = SLIDE_THEMES[res.deck.theme] ?? SLIDE_THEMES['amoled-noir'];
        const svg = buildSlidePreviewSvg(firstSlide, res.deck.title, themeSpec);
        const blobUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
        setSafePreviewUrl(blobUrl);
        setGenStatus('revealing');
      } else {
        setGenStatus('idle');
      }
      setNotice(`Generated ${res.deck.slides.length}-slide deck.`);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        setGenStatus('cancelled');
      } else {
        setGenStatus('error');
        setError(err instanceof Error ? err.message : 'Could not generate slide deck');
      }
    } finally {
      if (genAbortRef.current === controller) genAbortRef.current = null;
      setBusy(false);
    }
  };

  const replaySlideReveal = useCallback(() => {
    if (!activeDeck || !currentSlide) return;
    const themeSpec = SLIDE_THEMES[activeDeck.theme] ?? SLIDE_THEMES['amoled-noir'];
    const svg = buildSlidePreviewSvg(currentSlide, activeDeck.title, themeSpec);
    const blobUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    setSafePreviewUrl(blobUrl);
    setGenStatus('revealing');
  }, [activeDeck, currentSlide, setSafePreviewUrl]);

  const addSlide = (layout: SlideLayout = 'visual-bullets') => {
    if (!activeDeck) return;
    const nextNum = activeDeck.slides.length + 1;
    const blank: SlideItem = adaptClientLayout(
      {
        id: newClientId('sld'),
        layout,
        kicker: 'Slide ' + nextNum,
        title: 'New Concept Slide ' + nextNum,
        subtitle: 'Click any heading or bullet on the stage to edit directly',
        takeaway: 'Core takeaway statement',
        bullets: ['Key mechanism and definition', 'Supporting empirical example', 'Boundary constraint to verify'],
        leftTitle: 'Principle',
        leftBullets: ['Foundational premise'],
        rightTitle: 'Application',
        rightBullets: ['Observed outcome'],
        visualMetric: '0' + nextNum,
        visualCaption: 'Anchor takeaway',
        visualItems: ['Driver A', 'Constraint B'],
        verdict: 'Compare assumptions before applying.',
        milestones: [],
        formulaLatex: '',
        quote: '',
        attribution: '',
        diagramKind: 'flow',
        nodes: [],
        edges: [],
        speakerNotes: 'Add presenter talking points here.',
        sourceRefs: [],
      },
      layout,
    );
    const insertAt = Math.min(activeDeck.slides.length, selectedIdx + 1);
    updateDeckDraft(d => {
      const copy = [...d.slides];
      copy.splice(insertAt, 0, blank);
      return { ...d, slides: copy };
    });
    setSelectedIdx(insertAt);
  };

  const duplicateSlide = () => {
    if (!activeDeck || !currentSlide) return;
    const clone: SlideItem = {
      ...structuredClone(currentSlide),
      id: newClientId('sld'),
      title: currentSlide.title + ' (Copy)',
    };
    const insertAt = selectedIdx + 1;
    updateDeckDraft(d => {
      const copy = [...d.slides];
      copy.splice(insertAt, 0, clone);
      return { ...d, slides: copy };
    });
    setSelectedIdx(insertAt);
  };

  const moveSlide = (delta: -1 | 1) => {
    if (!activeDeck) return;
    const target = selectedIdx + delta;
    if (target < 0 || target >= activeDeck.slides.length) return;
    updateDeckDraft(d => {
      const copy = [...d.slides];
      const [picked] = copy.splice(selectedIdx, 1);
      copy.splice(target, 0, picked);
      return { ...d, slides: copy };
    });
    setSelectedIdx(target);
  };

  const removeSlide = () => {
    if (!activeDeck || activeDeck.slides.length <= 1) return;
    updateDeckDraft(d => ({
      ...d,
      slides: d.slides.filter((_, idx) => idx !== selectedIdx),
    }));
    setSelectedIdx(i => Math.max(0, i - 1));
  };

  const deleteDeck = async (id: string) => {
    try {
      await studioApi('/api/v1/studios/slides?id=' + encodeURIComponent(id), { method: 'DELETE' });
      const remaining = decks.filter(d => d.id !== id);
      setDecks(remaining);
      if (activeDeck?.id === id) {
        setActiveDeck(remaining[0] ?? null);
        setSelectedIdx(0);
        setDirty(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete deck');
    }
  };

  const exportUrl = (fmt: 'pptx' | 'html' | 'md') =>
    activeDeck ? `/api/v1/studios/slides/export?id=${encodeURIComponent(activeDeck.id)}&format=${fmt}` : '#';

  const handleExport = async (fmt: 'pptx' | 'html' | 'md') => {
    if (!activeDeck) return;
    if (dirty) await saveDeck();
    window.location.assign(exportUrl(fmt));
  };

  const stageCssVars = {
    '--sl-bg': activeTheme.bg,
    '--sl-surface': activeTheme.surface,
    '--sl-surface-alt': activeTheme.surfaceAlt,
    '--sl-border': activeTheme.border,
    '--sl-ink': activeTheme.ink,
    '--sl-muted': activeTheme.muted,
    '--sl-accent': activeTheme.accent,
    '--sl-accent-soft': activeTheme.accentSoft,
  } as React.CSSProperties;

  const renderStageContent = (slide: SlideItem, readOnly = false) => (
    <div className="sl-stage-frame" style={stageCssVars}>
      <div className="sl-stage-bar" />
      <div className="sl-stage-inner">
        {slide.layout === 'title' ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', borderLeft: `4px solid ${activeTheme.accent}`, paddingLeft: 22 }}>
            <input
              className="sl-inline-kicker"
              value={slide.kicker}
              readOnly={readOnly}
              onChange={e => updateSlide({ kicker: e.target.value })}
              aria-label="Slide kicker"
            />
            <input
              className="sl-inline-title"
              style={{ fontSize: 'clamp(26px,3.4vw,44px)', margin: '6px 0 8px' }}
              value={slide.title}
              readOnly={readOnly}
              onChange={e => updateSlide({ title: e.target.value })}
              aria-label="Slide title"
            />
            <input
              className="sl-inline-sub"
              style={{ fontSize: 'clamp(14px,1.5vw,19px)', marginBottom: 18 }}
              value={slide.subtitle}
              readOnly={readOnly}
              onChange={e => updateSlide({ subtitle: e.target.value })}
              aria-label="Slide subtitle"
            />
            <div className="sl-box">
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.12em', color: activeTheme.accent, marginBottom: 4 }}>
                CORE THESIS
              </div>
              <input
                className="sl-inline-bullet"
                value={slide.takeaway}
                readOnly={readOnly}
                placeholder="Core thesis or takeaway…"
                onChange={e => updateSlide({ takeaway: e.target.value })}
              />
            </div>
          </div>
        ) : (
          <>
            <div style={{ marginBottom: 10 }}>
              <input
                className="sl-inline-kicker"
                value={slide.kicker}
                readOnly={readOnly}
                onChange={e => updateSlide({ kicker: e.target.value })}
              />
              <input
                className="sl-inline-title"
                value={slide.title}
                readOnly={readOnly}
                onChange={e => updateSlide({ title: e.target.value })}
              />
              <input
                className="sl-inline-sub"
                value={slide.subtitle}
                readOnly={readOnly}
                placeholder="Optional subtitle…"
                onChange={e => updateSlide({ subtitle: e.target.value })}
              />
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10, minHeight: 0 }}>
              {(slide.layout === 'two-column' || slide.layout === 'comparison') && (
                <>
                  <div className="sl-cols-2">
                    <div className="sl-box">
                      <input
                        className="sl-inline-bullet"
                        style={{ color: activeTheme.accent, fontWeight: 700, marginBottom: 6 }}
                        value={slide.leftTitle}
                        readOnly={readOnly}
                        onChange={e => updateSlide({ leftTitle: e.target.value })}
                      />
                      {slide.leftBullets.map((b, bIdx) => (
                        <div key={bIdx} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ color: activeTheme.accent }}>•</span>
                          <input
                            className="sl-inline-bullet"
                            value={b}
                            readOnly={readOnly}
                            onChange={e => {
                              const copy = [...slide.leftBullets];
                              copy[bIdx] = e.target.value;
                              updateSlide({ leftBullets: copy });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                    <div className="sl-box sl-box-alt">
                      <input
                        className="sl-inline-bullet"
                        style={{ color: activeTheme.accent, fontWeight: 700, marginBottom: 6 }}
                        value={slide.rightTitle}
                        readOnly={readOnly}
                        onChange={e => updateSlide({ rightTitle: e.target.value })}
                      />
                      {slide.rightBullets.map((b, bIdx) => (
                        <div key={bIdx} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ color: activeTheme.accent }}>•</span>
                          <input
                            className="sl-inline-bullet"
                            value={b}
                            readOnly={readOnly}
                            onChange={e => {
                              const copy = [...slide.rightBullets];
                              copy[bIdx] = e.target.value;
                              updateSlide({ rightBullets: copy });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  {slide.layout === 'comparison' ? (
                    <div className="sl-box-spot" style={{ padding: '8px 12px' }}>
                      <input
                        className="sl-inline-bullet"
                        value={slide.verdict}
                        readOnly={readOnly}
                        placeholder="Synthesis verdict…"
                        onChange={e => updateSlide({ verdict: e.target.value })}
                      />
                    </div>
                  ) : null}
                </>
              )}

              {slide.layout === 'visual-bullets' && (
                <div className="sl-vis-grid">
                  <div className="sl-box-spot" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
                    <input
                      className="sl-inline-title"
                      style={{ color: activeTheme.accent, fontSize: 28 }}
                      value={slide.visualMetric}
                      readOnly={readOnly}
                      onChange={e => updateSlide({ visualMetric: e.target.value })}
                    />
                    <input
                      className="sl-inline-bullet"
                      style={{ fontWeight: 650 }}
                      value={slide.visualCaption}
                      readOnly={readOnly}
                      onChange={e => updateSlide({ visualCaption: e.target.value })}
                    />
                    {slide.visualItems.map((vi, idx) => (
                      <div key={idx} style={{ fontSize: 12, color: activeTheme.muted }}>
                        ▸ {vi}
                      </div>
                    ))}
                  </div>
                  <div className="sl-box">
                    {slide.bullets.map((b, bIdx) => (
                      <div key={bIdx} style={{ display: 'flex', gap: 7, alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ color: activeTheme.accent, fontWeight: 700 }}>•</span>
                        <input
                          className="sl-inline-bullet"
                          value={b}
                          readOnly={readOnly}
                          onChange={e => {
                            const copy = [...slide.bullets];
                            copy[bIdx] = e.target.value;
                            updateSlide({ bullets: copy });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {slide.layout === 'timeline' && (
                <div className="sl-ms-grid">
                  {slide.milestones.map((ms, mIdx) => (
                    <div key={ms.id} className="sl-box">
                      <span
                        style={{
                          display: 'inline-block',
                          background: activeTheme.accent,
                          color: activeTheme.dark ? '#06070b' : '#fff',
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: 999,
                          marginBottom: 6,
                        }}
                      >
                        {ms.label}
                      </span>
                      <input
                        className="sl-inline-bullet"
                        style={{ fontWeight: 700, marginBottom: 4 }}
                        value={ms.title}
                        readOnly={readOnly}
                        onChange={e => {
                          const copy = slide.milestones.map((item, i) => (i === mIdx ? { ...item, title: e.target.value } : item));
                          updateSlide({ milestones: copy });
                        }}
                      />
                      <textarea
                        className="sl-inline-bullet"
                        style={{ fontSize: 12, color: activeTheme.muted, resize: 'none', minHeight: 54 }}
                        value={ms.detail}
                        readOnly={readOnly}
                        onChange={e => {
                          const copy = slide.milestones.map((item, i) => (i === mIdx ? { ...item, detail: e.target.value } : item));
                          updateSlide({ milestones: copy });
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {slide.layout === 'quote-formula' && (
                <div className="vs-col">
                  <div className="sl-box-spot" style={{ textAlign: 'center', padding: '18px 20px' }}>
                    {slide.formulaLatex ? (
                      <div style={{ fontSize: 'clamp(20px,2.3vw,30px)', marginBottom: 6 }}>
                        <SafeMathFormula latex={slide.formulaLatex} />
                      </div>
                    ) : (
                      <div style={{ fontSize: 'clamp(16px,1.9vw,23px)', fontStyle: 'italic', marginBottom: 6 }}>
                        “{slide.quote || slide.takeaway}”
                      </div>
                    )}
                    {slide.attribution ? (
                      <div style={{ fontSize: 12.5, color: activeTheme.accent, fontWeight: 650 }}>— {slide.attribution}</div>
                    ) : null}
                  </div>
                  <div className="sl-box">
                    {slide.bullets.slice(0, 3).map((b, bIdx) => (
                      <div key={bIdx} style={{ display: 'flex', gap: 7, alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ color: activeTheme.accent }}>•</span>
                        <input
                          className="sl-inline-bullet"
                          value={b}
                          readOnly={readOnly}
                          onChange={e => {
                            const copy = [...slide.bullets];
                            copy[bIdx] = e.target.value;
                            updateSlide({ bullets: copy });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {slide.layout === 'diagram' && (
                <div className="vs-col">
                  <div className="sl-box">
                    <SlideDiagramSvg
                      slide={slide}
                      accent={activeTheme.accent}
                      surface={activeTheme.surfaceAlt}
                      border={activeTheme.border}
                      ink={activeTheme.ink}
                      muted={activeTheme.muted}
                    />
                  </div>
                  {slide.bullets.length ? (
                    <div className="sl-box" style={{ padding: '8px 12px', fontSize: 12.5 }}>
                      • {slide.bullets[0]}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </>
        )}

        <div className="sl-stage-foot">
          <span>
            {Math.min(selectedIdx + 1, activeDeck?.slides.length ?? 1)} / {activeDeck?.slides.length ?? 1} · {slide.layout}
          </span>
          <span>
            {slide.sourceRefs.length
              ? slide.sourceRefs.map(r => `${r.filename}${r.page ? ` p.${r.page}` : ''}`).join(' · ')
              : activeDeck?.title}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <VisualStudioShell
      tab="slides"
      kicker="Visual Studio · Presentations"
      title="Slide Studio"
      subtitle="Generate and edit structured academic slide decks from topics, selected notebook sources, or SmartNotes — with live WYSIWYG layout templates, presenter mode, and valid OpenXML PowerPoint (.pptx), HTML, and Markdown exports."
      actions={
        activeDeck ? (
          <>
            <button
              type="button"
              className="vs-btn vs-btn-accent"
              onClick={() => {
                setPresenting(true);
                setTimeout(() => presenterRef.current?.requestFullscreen?.().catch(() => {}), 40);
              }}
            >
              ▶ Present Fullscreen
            </button>
            <button type="button" className="vs-btn" onClick={() => void handleExport('pptx')}>
              Export .pptx
            </button>
            <button type="button" className="vs-btn" onClick={() => void handleExport('html')}>
              Export HTML
            </button>
            <button type="button" className="vs-btn" onClick={() => void handleExport('md')}>
              Export .md
            </button>
            <button type="button" className="vs-btn vs-btn-primary" disabled={saving || !dirty} onClick={() => void saveDeck()}>
              {saving ? 'Saving…' : dirty ? 'Save Changes' : 'Saved'}
            </button>
          </>
        ) : null
      }
    >
      <style>{SLIDES_CSS}</style>

      <div className="vs-col" style={{ gap: 16 }}>
        <Panel
          title="Generate Grounded Slide Deck"
          subtitle="Select notebook sources for slide-level provenance, convert an existing SmartNote, or enter any study topic."
          actions={
            decks.length > 0 ? (
              <div className="vs-row">
                <select
                  className="vs-select"
                  style={{ width: 230 }}
                  value={activeDeck?.id ?? ''}
                  onChange={e => {
                    const hit = decks.find(d => d.id === e.target.value);
                    if (hit) {
                      setActiveDeck(hit);
                      setSelectedIdx(0);
                      setDirty(false);
                    }
                  }}
                >
                  {decks.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.slides.length} slides)
                    </option>
                  ))}
                </select>
                {activeDeck ? (
                  <button type="button" className="vs-btn vs-btn-danger vs-btn-sm" onClick={() => void deleteDeck(activeDeck.id)}>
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
                <span className="vs-label">Slides</span>
                <input
                  className="vs-input"
                  type="number"
                  min={4}
                  max={18}
                  value={slideCount}
                  disabled={busy}
                  onChange={e => setSlideCount(e.target.value)}
                />
              </label>
              <label className="vs-field">
                <span className="vs-label">Audience Format</span>
                <select className="vs-select" value={audience} disabled={busy} onChange={e => setAudience(e.target.value as typeof audience)}>
                  <option value="lecture">University Lecture</option>
                  <option value="seminar">Research Seminar</option>
                  <option value="exam-review">High-Yield Exam Review</option>
                  <option value="briefing">Executive Study Briefing</option>
                </select>
              </label>
              <label className="vs-field">
                <span className="vs-label">Theme Preset</span>
                <select className="vs-select" value={genTheme} disabled={busy} onChange={e => setGenTheme(e.target.value as SlideThemeId)}>
                  {Object.values(SLIDE_THEMES).map(t => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: '#a5acc2', paddingBottom: 10, cursor: 'pointer' }}>
                <input type="checkbox" checked={useAi} disabled={busy} onChange={e => setUseAi(e.target.checked)} />
                AI structuring when configured
              </label>
              <button type="button" className="vs-btn vs-btn-primary" disabled={busy} onClick={() => void generateDeck()}>
                {busy ? 'Synthesizing Deck…' : 'Generate Slide Deck'}
              </button>
              {busy && (
                <button type="button" className="vs-btn" onClick={cancelGeneration}>
                  Cancel
                </button>
              )}
              {!busy && activeDeck && currentSlide && genStatus === 'idle' && (
                <button type="button" className="vs-btn" onClick={replaySlideReveal}>
                  Replay reveal
                </button>
              )}
            </div>
          </div>
        </Panel>

        {error ? <p className="vs-error" role="alert">{error}</p> : null}
        {notice ? <p className="vs-notice" role="status">{notice}</p> : null}

        {genStatus !== 'idle' && (
          <div style={{ maxWidth: 920, width: '100%', margin: '0 auto 14px' }}>
            <AiImageGenerator
              status={genStatus}
              imageSrc={genPreviewUrl}
              imageAlt={activeDeck?.title || 'Generated slide deck visual'}
              aspectRatio={16 / 9}
              fit="contain"
              label={genStatus === 'revealing' ? 'Materializing slide deck' : 'Creating slide deck'}
              readyLabel="Slide deck ready"
              errorMessage={error}
              reducedMotion={reducedMotion}
              onCancel={busy ? cancelGeneration : undefined}
              onDismiss={() => setGenStatus('idle')}
              dismissLabel="Edit slides"
              onRevealComplete={() => setGenStatus('ready')}
            />
          </div>
        )}

        {activeDeck && currentSlide ? (
          <>
            <ProvenanceStrip provenance={activeDeck.provenance} />

            <div className="sl-workspace">
              {/* 1. Slide Sorter Rail */}
              <Panel
                title={`Slides (${activeDeck.slides.length})`}
                actions={
                  <button type="button" className="vs-btn vs-btn-sm vs-btn-accent" onClick={() => addSlide('visual-bullets')}>
                    + Add
                  </button>
                }
              >
                <div className="sl-rail">
                  {activeDeck.slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      className="sl-thumb"
                      data-active={idx === selectedIdx}
                      onClick={() => setSelectedIdx(idx)}
                    >
                      <div className="sl-thumb-top">
                        <span>#{idx + 1}</span>
                        <span>{s.layout}</span>
                      </div>
                      <div className="sl-thumb-title">{s.title || 'Untitled Slide'}</div>
                    </button>
                  ))}
                </div>
                <div className="vs-row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                  <button type="button" className="vs-btn vs-btn-sm" disabled={selectedIdx === 0} onClick={() => moveSlide(-1)} title="Move slide up">
                    ↑
                  </button>
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm"
                    disabled={selectedIdx >= activeDeck.slides.length - 1}
                    onClick={() => moveSlide(1)}
                    title="Move slide down"
                  >
                    ↓
                  </button>
                  <button type="button" className="vs-btn vs-btn-sm" onClick={duplicateSlide}>
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm vs-btn-danger"
                    disabled={activeDeck.slides.length <= 1}
                    onClick={removeSlide}
                  >
                    Delete
                  </button>
                </div>
              </Panel>

              {/* 2. Live 16:9 WYSIWYG Stage */}
              <div className="vs-col">
                <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                  <input
                    className="vs-input"
                    style={{ maxWidth: 420, fontWeight: 700 }}
                    value={activeDeck.title}
                    onChange={e => updateDeckDraft(d => ({ ...d, title: e.target.value }))}
                    aria-label="Deck title"
                  />
                  <div className="vs-row">
                    <span className="vs-label">Theme:</span>
                    {Object.values(SLIDE_THEMES).map(t => (
                      <button
                        key={t.id}
                        type="button"
                        className="vs-chip"
                        data-active={activeDeck.theme === t.id}
                        onClick={() => updateDeckDraft(d => ({ ...d, theme: t.id }))}
                      >
                        <span
                          style={{
                            display: 'inline-block',
                            width: 9,
                            height: 9,
                            borderRadius: '50%',
                            background: t.accent,
                            marginRight: 6,
                          }}
                        />
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {renderStageContent(currentSlide, false)}

                <Panel title="Speaker Notes" subtitle="Included in Presenter Mode HUD, Standalone HTML (press N), and PowerPoint .pptx Notes View.">
                  <textarea
                    className="vs-textarea"
                    value={currentSlide.speakerNotes}
                    placeholder="Write presenter cues, derivations to emphasize, or verbal transitions…"
                    onChange={e => updateSlide({ speakerNotes: e.target.value })}
                  />
                </Panel>
              </div>

              {/* 3. Layout & Block Inspector */}
              <div className="sl-inspector vs-col">
                <Panel title="Layout & Block Inspector" subtitle={`Updated ${formatShortTime(activeDeck.updated)}`}>
                  <div className="vs-col">
                    <label className="vs-field">
                      <span className="vs-label">Slide Layout Template</span>
                      <select
                        className="vs-select"
                        value={currentSlide.layout}
                        onChange={e => updateSlide(s => adaptClientLayout(s, e.target.value as SlideLayout))}
                      >
                        {SLIDE_LAYOUT_META.map(meta => (
                          <option key={meta.id} value={meta.id}>
                            {meta.label} — {meta.summary.slice(0, 38)}
                          </option>
                        ))}
                      </select>
                    </label>

                    {(currentSlide.layout === 'visual-bullets' || currentSlide.layout === 'quote-formula' || currentSlide.layout === 'diagram') && (
                      <div className="vs-col">
                        <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                          <span className="vs-label">Bullets ({currentSlide.bullets.length})</span>
                          <button
                            type="button"
                            className="vs-btn vs-btn-sm"
                            onClick={() => updateSlide({ bullets: [...currentSlide.bullets, 'New teaching point'] })}
                          >
                            + Bullet
                          </button>
                        </div>
                        {currentSlide.bullets.map((b, idx) => (
                          <div key={idx} className="vs-row">
                            <input
                              className="vs-input"
                              style={{ flex: 1 }}
                              value={b}
                              onChange={e => {
                                const copy = [...currentSlide.bullets];
                                copy[idx] = e.target.value;
                                updateSlide({ bullets: copy });
                              }}
                            />
                            <button
                              type="button"
                              className="vs-btn vs-btn-sm vs-btn-danger"
                              onClick={() => updateSlide({ bullets: currentSlide.bullets.filter((_, i) => i !== idx) })}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {(currentSlide.layout === 'two-column' || currentSlide.layout === 'comparison') && (
                      <div className="vs-col">
                        <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                          <span className="vs-label">Column Bullets</span>
                          <div className="vs-row">
                            <button
                              type="button"
                              className="vs-btn vs-btn-sm"
                              onClick={() => updateSlide({ leftBullets: [...currentSlide.leftBullets, 'Left column point'] })}
                            >
                              + Left
                            </button>
                            <button
                              type="button"
                              className="vs-btn vs-btn-sm"
                              onClick={() => updateSlide({ rightBullets: [...currentSlide.rightBullets, 'Right column point'] })}
                            >
                              + Right
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {currentSlide.layout === 'quote-formula' && (
                      <div className="vs-col">
                        <label className="vs-field">
                          <span className="vs-label">LaTeX Formula (leave empty for Quote)</span>
                          <input
                            className="vs-input"
                            value={currentSlide.formulaLatex}
                            placeholder="e.g. \frac{\partial u}{\partial t} = \alpha \nabla^2 u"
                            onChange={e => updateSlide({ formulaLatex: e.target.value })}
                          />
                        </label>
                        <label className="vs-field">
                          <span className="vs-label">Quote Text</span>
                          <textarea
                            className="vs-textarea"
                            style={{ minHeight: 60 }}
                            value={currentSlide.quote}
                            onChange={e => updateSlide({ quote: e.target.value })}
                          />
                        </label>
                        <label className="vs-field">
                          <span className="vs-label">Attribution / Law Name</span>
                          <input
                            className="vs-input"
                            value={currentSlide.attribution}
                            onChange={e => updateSlide({ attribution: e.target.value })}
                          />
                        </label>
                      </div>
                    )}

                    {currentSlide.layout === 'timeline' && (
                      <div className="vs-col">
                        <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                          <span className="vs-label">Milestones ({currentSlide.milestones.length})</span>
                          <button
                            type="button"
                            className="vs-btn vs-btn-sm"
                            onClick={() =>
                              updateSlide({
                                milestones: [
                                  ...currentSlide.milestones,
                                  {
                                    id: newClientId('ms'),
                                    label: 'Step ' + (currentSlide.milestones.length + 1),
                                    title: 'New Milestone',
                                    detail: 'Key transition detail',
                                  },
                                ],
                              })
                            }
                          >
                            + Milestone
                          </button>
                        </div>
                        {currentSlide.milestones.map((ms, idx) => (
                          <div key={ms.id} className="vs-row">
                            <input
                              className="vs-input"
                              style={{ width: 78, flex: 'none' }}
                              value={ms.label}
                              onChange={e => {
                                const copy = currentSlide.milestones.map((m, i) => (i === idx ? { ...m, label: e.target.value } : m));
                                updateSlide({ milestones: copy });
                              }}
                            />
                            <span style={{ flex: 1, fontSize: 12, color: '#c4c9dc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {ms.title}
                            </span>
                            <button
                              type="button"
                              className="vs-btn vs-btn-sm vs-btn-danger"
                              disabled={currentSlide.milestones.length <= 1}
                              onClick={() =>
                                updateSlide({ milestones: currentSlide.milestones.filter((_, i) => i !== idx) })
                              }
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {currentSlide.layout === 'diagram' && (
                      <div className="vs-col">
                        <label className="vs-field">
                          <span className="vs-label">Diagram Topology</span>
                          <select
                            className="vs-select"
                            value={currentSlide.diagramKind}
                            onChange={e => updateSlide({ diagramKind: e.target.value as SlideItem['diagramKind'] })}
                          >
                            <option value="flow">Linear Process Flow</option>
                            <option value="cycle">Alternating Feedback Cycle</option>
                            <option value="hierarchy">Top-Down Hierarchy</option>
                          </select>
                        </label>
                        <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                          <span className="vs-label">Nodes ({currentSlide.nodes.length})</span>
                          <button
                            type="button"
                            className="vs-btn vs-btn-sm"
                            disabled={currentSlide.nodes.length >= 6}
                            onClick={() => {
                              const nextId = 'n' + (currentSlide.nodes.length + 1);
                              const prevId = currentSlide.nodes.at(-1)?.id;
                              updateSlide({
                                nodes: [...currentSlide.nodes, { id: nextId, label: 'Node ' + (currentSlide.nodes.length + 1), detail: 'Mechanism detail' }],
                                edges: prevId ? [...currentSlide.edges, { from: prevId, to: nextId, label: '' }] : currentSlide.edges,
                              });
                            }}
                          >
                            + Node
                          </button>
                        </div>
                        {currentSlide.nodes.map((nd, idx) => (
                          <div key={nd.id} className="vs-col" style={{ padding: 8, background: '#06070c', borderRadius: 8, border: '1px solid #1c2030' }}>
                            <div className="vs-row">
                              <input
                                className="vs-input"
                                value={nd.label}
                                placeholder="Node label"
                                onChange={e => {
                                  const nodes = currentSlide.nodes.map((n, i) => (i === idx ? { ...n, label: e.target.value } : n));
                                  updateSlide({ nodes });
                                }}
                              />
                              <button
                                type="button"
                                className="vs-btn vs-btn-sm vs-btn-danger"
                                disabled={currentSlide.nodes.length <= 2}
                                onClick={() => {
                                  const nodes = currentSlide.nodes.filter((_, i) => i !== idx);
                                  const edges = nodes.slice(0, -1).map((n, i) => ({ from: n.id, to: nodes[i + 1].id, label: '' }));
                                  updateSlide({ nodes, edges });
                                }}
                              >
                                ×
                              </button>
                            </div>
                            <input
                              className="vs-input"
                              value={nd.detail}
                              placeholder="Node detail"
                              onChange={e => {
                                const nodes = currentSlide.nodes.map((n, i) => (i === idx ? { ...n, detail: e.target.value } : n));
                                updateSlide({ nodes });
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Panel>
              </div>
            </div>
          </>
        ) : null}
      </div>

      {/* Presenter Fullscreen Stage */}
      {presenting && activeDeck && currentSlide ? (
        <div className="sl-presenter" ref={presenterRef} role="dialog" aria-modal="true" aria-label="Presenter Fullscreen Mode">
          {renderStageContent(currentSlide, true)}
          <div className="sl-presenter-hud">
            <button
              type="button"
              className="vs-btn vs-btn-sm"
              disabled={selectedIdx === 0}
              onClick={() => setSelectedIdx(i => Math.max(0, i - 1))}
            >
              ← Prev
            </button>
            <span>
              Slide <strong>{selectedIdx + 1}</strong> of <strong>{activeDeck.slides.length}</strong>
            </span>
            <button
              type="button"
              className="vs-btn vs-btn-sm"
              disabled={selectedIdx >= activeDeck.slides.length - 1}
              onClick={() => setSelectedIdx(i => Math.min(activeDeck.slides.length - 1, i + 1))}
            >
              Next →
            </button>
            <button type="button" className="vs-btn vs-btn-sm" onClick={() => setShowPresenterNotes(v => !v)}>
              {showPresenterNotes ? 'Hide Notes (N)' : 'Show Notes (N)'}
            </button>
            <button
              type="button"
              className="vs-btn vs-btn-sm vs-btn-danger"
              onClick={() => {
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                setPresenting(false);
              }}
            >
              Exit Presenter (Esc)
            </button>
          </div>
          {showPresenterNotes ? (
            <div className="sl-presenter-notes">
              <strong style={{ color: activeTheme.accent }}>Speaker Notes:</strong>{' '}
              {currentSlide.speakerNotes || 'No speaker notes entered for this slide.'}
            </div>
          ) : null}
        </div>
      ) : null}
    </VisualStudioShell>
  );
}
