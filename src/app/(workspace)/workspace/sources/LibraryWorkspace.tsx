'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../_components/Icon';
import { apiRequest, formatBytes, formatShortDate } from '../../_components/workspace-api';
import { AgentStateOrb } from '../chat/_orbui/components/agent-state-orb';
import { StatusPill } from '../chat/_orbui/components/status-pill';
import { ThinkingSphere } from '../chat/_orbui/components/thinking-sphere';
import { LiftedArchiveFolder, type LiftedFolderItem } from '@/components/pagelm/lifted-archive-folder';
import UploadDropzone from './UploadDropzone';
import '../chat/orbui.css';

type LibrarySource = {
  id: string;
  filename: string;
  mime: string | null;
  state: 'pending' | 'ready' | 'unavailable' | 'deleted';
  origin: string;
  revision: number;
  pageCount: number | null;
  hasOriginal: boolean;
  bytes?: number;
  createdAt?: number;
  updatedAt?: number;
};

type Notebook = { id: string; title: string; subject: string; isDefault: boolean };

type CredibilitySignalItem = {
  id: string;
  label: string;
  detail: string;
  state: 'supporting' | 'neutral' | 'missing';
  weight: number;
};

type SourceInsight = {
  sourceId: string;
  filename: string;
  contentSha256: string | null;
  simhash: string | null;
  ocr: { status: string; engine: string | null; lowTextPages: number[]; ocrPages: number[]; detail: string };
  meta: Record<string, unknown>;
  credibility: { heuristic: true; disclaimer: string; level: 'limited' | 'moderate' | 'stronger'; score: number; signals: CredibilitySignalItem[] };
  tags: { tag: string; kind: 'auto' | 'user' }[];
  duplicateWarnings: { sourceId: string; filename: string; kind: 'exact' | 'near'; similarity: number }[];
  annotations: number;
  versions: number;
  revision: number;
};

type OcrCapabilities = {
  local: { available: boolean; binary: string; version: string | null };
  pdfRaster: { available: boolean; binary: string; version: string | null };
  vision: { configured: boolean; model: string | null };
};

type IntelligenceResponse = {
  ok: true;
  items: SourceInsight[];
  tags: { tag: string; count: number }[];
  ocrCapabilities: OcrCapabilities;
};

type SearchHit = {
  chunkId: string;
  sourceId: string;
  filename: string;
  notebooks: { id: string; title: string }[];
  segment: number;
  page: number | null;
  label: string | null;
  startChar: number;
  endChar: number;
  anchor: { kind: 'page'; page: number; label?: string } | { kind: 'text'; segment: number; start: number; end: number };
  score: number;
  method: 'hybrid' | 'semantic' | 'lexical';
  snippet: string;
  highlights: { start: number; end: number }[];
  href: string;
};

type SearchResponse = {
  ok: true;
  query: string;
  method: 'hybrid' | 'semantic' | 'lexical';
  searchedSources: number;
  totalChunks: number;
  items: SearchHit[];
};

type CompareAnchor = {
  sourceId: string;
  filename: string;
  segment: number;
  page: number | null;
  label: string | null;
  start: number;
  end: number;
  excerpt: string;
};

type CompareResponse = {
  ok: true;
  comparison: {
    method: string;
    heuristicNote: string;
    sources: { id: string; filename: string; pageCount: number | null; segmentCount: number; wordCount: number; topTerms: string[] }[];
    matrix: { aId: string; bId: string; sharedTerms: number; tokenJaccard: number; sentenceOverlap: number }[];
    sharedTerms: string[];
    agreements: { sharedTerms: string[]; similarity: number; a: CompareAnchor; b: CompareAnchor }[];
    contradictions: { sharedTerms: string[]; contrast: string; similarity: number; a: CompareAnchor; b: CompareAnchor }[];
    coverageGaps: { term: string; presentIn: { sourceId: string; filename: string }[]; missingIn: { sourceId: string; filename: string }[] }[];
    uniqueClaims: { sourceId: string; filename: string; uniqueTerms: string[]; claims: CompareAnchor[] }[];
    summary: { sharedTerms: number; agreements: number; potentialContradictions: number; coverageGaps: number; uniqueClaimCount: number };
    aiSynthesis: { available: boolean; text: string | null; note: string | null } | null;
  };
};

type ZoteroStatus = {
  connected: boolean;
  libraryType: 'user' | 'group' | null;
  libraryId: string | null;
  hasKey: boolean;
  updatedAt: number | null;
};

type ClipDraft = { title: string; url: string; text: string };

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: 'All types' },
  { id: 'pdf', label: 'PDF' },
  { id: 'textbook', label: 'Textbooks' },
  { id: 'slides', label: 'Slides' },
  { id: 'spreadsheet', label: 'Spreadsheets' },
  { id: 'web', label: 'Web' },
  { id: 'video', label: 'Video transcripts' },
  { id: 'citations', label: 'Citations' },
  { id: 'other', label: 'Other' },
];

const category_of = (source: LibrarySource, insight?: SourceInsight): string => {
  const type = typeof insight?.meta.sourceType === 'string' ? insight.meta.sourceType : '';
  const ext = source.filename.toLowerCase().split('.').pop() || '';
  if (type === 'pdf' || ext === 'pdf' || source.mime === 'application/pdf') return 'pdf';
  if (type === 'epub' || ext === 'epub') return 'textbook';
  if (type === 'pptx' || ext === 'pptx') return 'slides';
  if (type === 'xlsx' || type === 'csv' || ext === 'xlsx' || ext === 'csv') return 'spreadsheet';
  if (type === 'youtube' || type === 'video') return 'video';
  if (type === 'bibliography' || ext === 'bib' || ext === 'ris') return 'citations';
  if (type === 'web-article' || type === 'web-clip' || type === 'url') return 'web';
  if (type === 'image' || source.mime?.startsWith('image/')) return 'other';
  if (type === 'docx' || ['md', 'markdown', 'txt'].includes(ext)) return 'other';
  return 'other';
};

const type_badge = (source: LibrarySource, insight?: SourceInsight): string => {
  const type = typeof insight?.meta.sourceType === 'string' ? insight.meta.sourceType : '';
  if (type === 'youtube') return 'YouTube transcript';
  if (type === 'web-article') return 'Web article';
  if (type === 'web-clip') return 'Web clip';
  if (type === 'bibliography') return 'Bibliography';
  if (type === 'epub') return 'EPUB textbook';
  if (type === 'pptx') return 'Slides';
  if (type === 'xlsx') return 'Spreadsheet';
  if (type === 'csv') return 'CSV';
  if (type === 'image') return 'Image OCR';
  if (type === 'pdf') return 'PDF';
  if (type === 'docx') return 'DOCX';
  if (type === 'notes') return 'Notes';
  const ext = source.filename.toLowerCase().split('.').pop() || '';
  return ext ? ext.toUpperCase().slice(0, 8) : 'File';
};

const anchor_href = (anchor: CompareAnchor): string => {
  if (anchor.page !== null) return `/workspace/sources/${encodeURIComponent(anchor.sourceId)}?page=${anchor.page}`;
  return `/workspace/sources/${encodeURIComponent(anchor.sourceId)}?segment=${anchor.segment}`;
};

const anchor_label = (anchor: CompareAnchor): string => {
  if (anchor.page !== null) return `p.${anchor.page}${anchor.label ? ` (${anchor.label})` : ''}`;
  if (anchor.label) return `${anchor.label} · segment ${anchor.segment}`;
  return `segment ${anchor.segment}`;
};

function HighlightedSnippet({ snippet, highlights }: { snippet: string; highlights: { start: number; end: number }[] }) {
  if (!highlights.length) return <>{snippet}</>;
  const parts: ReactNode[] = [];
  let cursor = 0;
  highlights.forEach((range, index) => {
    const start = Math.max(cursor, Math.min(snippet.length, range.start));
    const end = Math.max(start, Math.min(snippet.length, range.end));
    if (start > cursor) parts.push(snippet.slice(cursor, start));
    if (end > start) parts.push(<mark key={index} className="libws-mark">{snippet.slice(start, end)}</mark>);
    cursor = end;
  });
  if (cursor < snippet.length) parts.push(snippet.slice(cursor));
  return <>{parts}</>;
}

const LIBRARY_CSS = `
.libws { display: grid; gap: 14px; min-width: 0; }
.libws-mode { display: inline-flex; gap: 4px; padding: 3px; border: 1px solid #252525; border-radius: 10px; background: #050506; width: fit-content; max-width: 100%; }
.libws-mode button { border: 1px solid transparent; border-radius: 7px; background: transparent; color: #b8b8c3; padding: 7px 12px; font-size: 13px; }
.libws-mode button[aria-selected="true"] { background: #171717; border-color: #363636; color: #f5f5f5; }
.libws-panel { border: 1px solid rgba(255,255,255,0.09); background: #050506; border-radius: 14px; padding: clamp(12px, 2vw, 18px); display: grid; gap: 12px; min-width: 0; }
.libws-folder-strip { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px 24px; padding: 16px 18px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.09); background: #050506; }
.libws-folder-copy { flex: 1 1 240px; display: grid; gap: 5px; }
.libws-folder-copy strong { font-size: 14.5px; color: #f4f4f6; }
.libws-folder-copy p { margin: 0; font-size: 12.5px; line-height: 1.5; color: #90909c; max-width: 50ch; }
.libws-panel-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
.libws-panel-head strong { display: block; font-size: 14px; color: #f5f5f5; }
.libws-panel-head small, .libws-muted { display: block; margin-top: 3px; color: #858585; font-size: 12px; line-height: 1.45; }
.libws-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.libws-tab { border: 1px solid #29292f; background: #0b0b0e; color: #d8d8df; border-radius: 999px; padding: 6px 11px; font-size: 12px; }
.libws-tab[aria-selected="true"] { background: #f4f4f6; border-color: #f4f4f6; color: #000000; font-weight: 600; }
.libws-form { display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) auto; align-items: end; }
.libws-form.wrap { grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); }
.libws-field { display: grid; gap: 5px; min-width: 0; font-size: 12px; color: #b5b5c0; }
.libws-field input, .libws-field select, .libws-field textarea { width: 100%; box-sizing: border-box; border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; background: #08080a; color: #f2f2f5; font: inherit; padding: 8px 9px; min-width: 0; }
.libws-field textarea { min-height: 78px; resize: vertical; }
.libws-field input:focus-visible, .libws-field select:focus-visible, .libws-field textarea:focus-visible, .libws button:focus-visible, .libws a:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
.libws-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.libws-btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; background: #08080a; color: #e8e8eb; font-size: 13px; padding: 8px 11px; text-decoration: none; cursor: pointer; }
.libws-btn:hover:not(:disabled) { background: #141418; border-color: rgba(255,255,255,0.28); }
.libws-btn:disabled { opacity: .55; cursor: not-allowed; }
.libws-btn.primary { background: #ffffff; border-color: #ffffff; color: #000000; font-weight: 600; }
.libws-btn.primary:hover:not(:disabled) { background: #e8e8ee; border-color: #ffffff; color: #000000; }
.libws-btn.danger { color: #f9aaae; }
.libws-btn.small { padding: 5px 8px; font-size: 12px; }
.libws-notice { border: 1px solid #29292f; border-radius: 9px; background: #0e0e12; padding: 9px 11px; font-size: 12px; line-height: 1.5; color: #c3c3cc; }
.libws-notice.warn { border-color: #54452f; background: #16120c; color: #f0c593; }
.libws-notice.error { border-color: #5a2c2f; background: #180d0f; color: #f9aaae; }
.libws-notice.good { border-color: #2f4a3d; background: #0c1511; color: #a5d5bb; }
.libws-toolbar { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr) repeat(auto-fit, minmax(140px, 170px)); align-items: end; }
.libws-chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
.libws-chip { border: 1px solid #29292f; background: #0c0c10; color: #c9c9d2; border-radius: 999px; padding: 4px 9px; font-size: 12px; display: inline-flex; align-items: center; gap: 5px; }
.libws-chip[aria-pressed="true"] { background: #171717; border-color: #363636; color: #f5f5f5; }
.libws-chip button { border: 0; background: none; color: #9a9aa5; padding: 0 1px; font-size: 12px; line-height: 1; }
.libws-chip button:hover { color: #f9aaae; }
.libws-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
.libws-card { border: 1px solid #26262d; background: #0a0a0d; border-radius: 11px; padding: 12px; display: grid; gap: 9px; min-width: 0; }
.libws-card.selected { border-color: #4a587e; background: #0d111b; }
.libws-card-top { display: flex; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
.libws-card-main { flex: 1 1 210px; min-width: 0; display: grid; gap: 4px; }
.libws-card-title { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; min-width: 0; }
.libws-card-title a { color: #f5f5f5; text-decoration: none; font-weight: 600; font-size: 14px; overflow-wrap: anywhere; }
.libws-card-title a:hover { text-decoration: underline; }
.libws-badge { display: inline-flex; align-items: center; gap: 4px; border: 1px solid #30303a; border-radius: 999px; padding: 2px 7px; font-size: 11px; color: #b8b8c3; white-space: nowrap; }
.libws-badge.accent { border-color: #363636; background: #141b2a; color: #f5f5f5; }
.libws-badge.good { border-color: #2f4a3d; background: #0e1814; color: #a5d5bb; }
.libws-badge.warn { border-color: #54452f; background: #1a150e; color: #f0c593; }
.libws-badge.danger { border-color: #5a2c2f; background: #180d0f; color: #f9aaae; }
.libws-check { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #a5a5ae; padding-top: 2px; }
.libws-check input { width: 15px; height: 15px; accent-color: #839ad7; }
.libws-meta { display: flex; flex-wrap: wrap; gap: 6px 10px; color: #9c9ca6; font-size: 12px; }
.libws-tags { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.libws-tag { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; border: 1px solid #2a2a33; background: #101015; padding: 2px 7px; font-size: 11px; color: #c5c5cf; }
.libws-tag.auto { border-style: dashed; color: #a9b2cb; }
.libws-tag button { border: 0; background: none; color: #8f8f9a; padding: 0; line-height: 1; font-size: 12px; }
.libws-tag button:hover { color: #f9aaae; }
.libws-details { border-top: 1px solid #202027; padding-top: 8px; }
.libws-details summary { cursor: pointer; color: #f5f5f5; font-size: 12px; min-height: 30px; display: flex; align-items: center; }
.libws-signal { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; padding: 6px 0; border-bottom: 1px solid #1c1c22; font-size: 12px; }
.libws-signal:last-child { border-bottom: 0; }
.libws-signal strong { font-weight: 600; color: #e2e2e8; }
.libws-signal p { margin: 2px 0 0; color: #a5a5ae; line-height: 1.45; }
.libws-signal-state { font-size: 11px; color: #a5a5ae; white-space: nowrap; }
.libws-signal-state.supporting { color: #a5d5bb; }
.libws-signal-state.neutral { color: #f5f5f5; }
.libws-signal-state.missing { color: #a5a5ae; }
.libws-result { border: 1px solid #26262d; background: #0a0a0d; border-radius: 10px; padding: 11px; display: grid; gap: 6px; }
.libws-result p { margin: 0; font-size: 13px; line-height: 1.55; color: #d8d8df; overflow-wrap: anywhere; }
.libws-mark { background: #24304c; color: #f5f5f5; border-radius: 2px; padding: 0 1px; }
.libws-compare-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); }
.libws-compare-box { border: 1px solid #26262d; background: #0c0c10; border-radius: 10px; padding: 11px; display: grid; gap: 7px; min-width: 0; }
.libws-compare-box h4 { margin: 0; font-size: 13px; color: #ececf1; }
.libws-quote { margin: 0; padding: 7px 9px; border-left: 2px solid #4a587e; background: #0a0d15; border-radius: 0 7px 7px 0; font-size: 12px; line-height: 1.5; color: #d0d0d9; }
.libws-quote a { color: #f5f5f5; }
.libws-quote small { display: block; margin-top: 4px; color: #9494a0; }
.libws-clip-preview { display: grid; gap: 8px; }
.libws-clip-links { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; }
.libws-clip-links a { color: #f5f5f5; }
@media (max-width: 720px) {
  .libws-toolbar { grid-template-columns: minmax(0, 1fr); }
  .libws-form { grid-template-columns: minmax(0, 1fr); }
}
`;

export default function LibraryWorkspace({ toast, clip, onClipConsumed }: {
  toast: (message: string) => void;
  clip?: ClipDraft | null;
  onClipConsumed?: () => void;
}) {
  const [sources, setSources] = useState<LibrarySource[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [intel, setIntel] = useState<IntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [importTab, setImportTab] = useState<'files' | 'youtube' | 'url' | 'zotero' | 'clip'>('files');
  const [targetNotebookId, setTargetNotebookId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [importBusy, setImportBusy] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [articleUrl, setArticleUrl] = useState('');
  const [clipDraft, setClipDraft] = useState<ClipDraft | null>(clip ?? null);
  const [zoteroStatus, setZoteroStatus] = useState<ZoteroStatus | null>(null);
  const [zoteroForm, setZoteroForm] = useState({ libraryType: 'user', libraryId: '', collectionKey: '', apiKey: '' });
  const [zoteroBusy, setZoteroBusy] = useState(false);
  const [lastWarnings, setLastWarnings] = useState<{ filename: string; warnings: { filename: string; kind: string; similarity: number }[] } | null>(null);

  const [filterText, setFilterText] = useState('');
  const [category, setCategory] = useState('all');
  const [tagFilter, setTagFilter] = useState('');
  const [compareSelection, setCompareSelection] = useState<string[]>([]);
  const [synthesize, setSynthesize] = useState(false);
  const [comparison, setComparison] = useState<CompareResponse['comparison'] | null>(null);
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareError, setCompareError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchNotebookId, setSearchNotebookId] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [searchError, setSearchError] = useState('');

  const fileInput = useRef<HTMLInputElement>(null);
  const zoteroFileInput = useRef<HTMLInputElement>(null);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});

  const insightById = useMemo(() => {
    const map = new Map<string, SourceInsight>();
    for (const item of intel?.items ?? []) map.set(item.sourceId, item);
    return map;
  }, [intel]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sourceData, notebookData, intelData] = await Promise.all([
        apiRequest<{ ok: true; items: LibrarySource[] }>('/api/v1/sources?limit=100'),
        apiRequest<{ ok: true; items: Notebook[] }>('/api/v1/notebooks?limit=100').catch(() => ({ ok: true as const, items: [] })),
        apiRequest<IntelligenceResponse>('/api/v1/sources/intelligence'),
      ]);
      setSources(Array.isArray(sourceData.items) ? sourceData.items : []);
      setNotebooks(Array.isArray(notebookData.items) ? notebookData.items : []);
      setIntel(intelData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshTick]);

  useEffect(() => {
    let active = true;
    void apiRequest<{ ok: true; integration: ZoteroStatus }>('/api/v1/sources/import/zotero')
      .then(data => { if (active) setZoteroStatus(data.integration); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!clip) return;
    setClipDraft(clip);
    setImportTab('clip');
  }, [clip]);

  const refresh = useCallback(async () => {
    setRefreshTick(value => value + 1);
  }, []);

  const visible = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    return sources.filter(source => {
      const insight = insightById.get(source.id);
      if (category !== 'all' && category_of(source, insight) !== category) return false;
      if (tagFilter && !(insight?.tags ?? []).some(tag => tag.tag === tagFilter)) return false;
      if (needle && !`${source.filename} ${typeof insight?.meta.title === 'string' ? insight.meta.title : ''}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [sources, insightById, category, tagFilter, filterText]);

  const summary = useMemo(() => {
    const ready = sources.filter(source => source.state === 'ready').length;
    const duplicates = sources.filter(source => (insightById.get(source.id)?.duplicateWarnings.length ?? 0) > 0).length;
    const annotations = (intel?.items ?? []).reduce((sum, item) => sum + item.annotations, 0);
    return { ready, duplicates, annotations };
  }, [sources, insightById, intel]);

  const toggleCompare = (sourceId: string, checked: boolean) => {
    setCompareSelection(current => {
      if (!checked) return current.filter(id => id !== sourceId);
      if (current.includes(sourceId)) return current;
      if (current.length >= 4) { toast('Compare supports up to 4 sources. Deselect one first.'); return current; }
      return [...current, sourceId];
    });
  };

  const uploadFiles = async (files: File[]) => {
    if (!files.length) { toast('Choose at least one file.'); return; }
    if (files.length > 4) { toast('Choose up to 4 files at a time.'); return; }
    setUploading(true);
    setError('');
    setLastWarnings(null);
    try {
      let uploaded = 0;
      const allWarnings: { filename: string; warnings: { filename: string; kind: string; similarity: number }[] }[] = [];
      for (const file of files) {
        if (file.size > 1048576) throw new Error(`"${file.name}" is larger than 1 MB.`);
        const form = new FormData();
        form.append('file', file);
        if (targetNotebookId) form.append('notebookId', targetNotebookId);
        const data = await apiRequest<{ ok: true; source: LibrarySource & { ingestWarnings?: { filename: string; kind: string; similarity: number }[] }; warnings?: { filename: string; kind: string; similarity: number }[] }>('/api/v1/sources', { method: 'POST', body: form });
        uploaded++;
        const warnings = data.warnings ?? data.source.ingestWarnings ?? [];
        if (warnings.length) allWarnings.push({ filename: file.name, warnings });
      }
      if (allWarnings.length) {
        setLastWarnings(allWarnings[0]);
        toast(`Imported ${uploaded} file${uploaded === 1 ? '' : 's'} with a duplicate warning.`);
      } else {
        toast(`Imported ${uploaded} file${uploaded === 1 ? '' : 's'}.`);
      }
      setNotice(`Imported ${uploaded} file${uploaded === 1 ? '' : 's'}.`);
      if (fileInput.current) fileInput.current.value = '';
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const importYoutube = async () => {
    if (!youtubeUrl.trim()) { toast('Paste a YouTube URL or video ID.'); return; }
    setImportBusy('youtube');
    setError('');
    setLastWarnings(null);
    try {
      const data = await apiRequest<{ ok: true; source: LibrarySource; warnings?: { filename: string; kind: string; similarity: number }[] }>('/api/v1/sources/import/youtube', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: youtubeUrl.trim(), ...(targetNotebookId ? { notebookId: targetNotebookId } : {}) }),
      });
      if (data.warnings?.length) setLastWarnings({ filename: data.source.filename, warnings: data.warnings });
      setYoutubeUrl('');
      setNotice(`Imported transcript "${data.source.filename}" with timestamps.`);
      toast('YouTube transcript imported.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'YouTube import failed.');
    } finally {
      setImportBusy('');
    }
  };

  const importArticle = async () => {
    if (!articleUrl.trim()) { toast('Paste an article URL.'); return; }
    setImportBusy('url');
    setError('');
    setLastWarnings(null);
    try {
      const data = await apiRequest<{ ok: true; source: LibrarySource; warnings?: { filename: string; kind: string; similarity: number }[] }>('/api/v1/sources/import/web', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'url', url: articleUrl.trim(), ...(targetNotebookId ? { notebookId: targetNotebookId } : {}) }),
      });
      if (data.warnings?.length) setLastWarnings({ filename: data.source.filename, warnings: data.warnings });
      setArticleUrl('');
      setNotice(`Imported article "${data.source.filename}" (${data.source.pageCount ? `${data.source.pageCount} pages` : 'readable text'}).`);
      toast('Article imported.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Article import failed.');
    } finally {
      setImportBusy('');
    }
  };

  const saveClip = async () => {
    if (!clipDraft || !clipDraft.text.trim()) { toast('Clip text is empty.'); return; }
    setImportBusy('clip');
    setError('');
    setLastWarnings(null);
    try {
      const data = await apiRequest<{ ok: true; source: LibrarySource; warnings?: { filename: string; kind: string; similarity: number }[] }>('/api/v1/sources/import/web', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'clip',
          title: clipDraft.title,
          url: clipDraft.url,
          text: clipDraft.text,
          ...(targetNotebookId ? { notebookId: targetNotebookId } : {}),
        }),
      });
      if (data.warnings?.length) setLastWarnings({ filename: data.source.filename, warnings: data.warnings });
      setClipDraft(null);
      onClipConsumed?.();
      setNotice(`Saved clip "${data.source.filename}".`);
      toast('Web clip saved to Sources.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the clip.');
    } finally {
      setImportBusy('');
    }
  };

  const importZoteroFile = async (file: File) => {
    setZoteroBusy(true);
    setError('');
    try {
      if (file.size > 1048576) throw new Error('Bibliography files must be 1 MB or smaller.');
      const form = new FormData();
      form.append('file', file);
      if (targetNotebookId) form.append('notebookId', targetNotebookId);
      const data = await apiRequest<{ ok: true; source: LibrarySource; warnings?: { filename: string; kind: string; similarity: number }[] }>('/api/v1/sources/import/zotero', { method: 'POST', body: form });
      if (data.warnings?.length) setLastWarnings({ filename: data.source.filename, warnings: data.warnings });
      setNotice(`Imported bibliography "${data.source.filename}".`);
      toast('Zotero bibliography imported.');
      if (zoteroFileInput.current) zoteroFileInput.current.value = '';
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Zotero file import failed.');
    } finally {
      setZoteroBusy(false);
    }
  };

  const connectZotero = async (mode: 'connect' | 'import') => {
    setZoteroBusy(true);
    setError('');
    try {
      const payload = {
        ...(mode === 'connect' ? { mode: 'connect' } : {}),
        libraryType: zoteroForm.libraryType,
        libraryId: zoteroForm.libraryId.trim(),
        collectionKey: zoteroForm.collectionKey.trim() || undefined,
        ...(zoteroForm.apiKey.trim() ? { apiKey: zoteroForm.apiKey.trim() } : {}),
        ...(targetNotebookId ? { notebookId: targetNotebookId } : {}),
      };
      if (mode === 'connect') {
        const data = await apiRequest<{ ok: true; integration: ZoteroStatus }>('/api/v1/sources/import/zotero', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        setZoteroStatus(data.integration);
        setZoteroForm(current => ({ ...current, apiKey: '' }));
        setNotice('Zotero connection saved for this library. The key stays owner-scoped and is never shown again.');
        toast('Zotero connection saved.');
      } else {
        const data = await apiRequest<{ ok: true; source: LibrarySource; warnings?: { filename: string; kind: string; similarity: number }[] }>('/api/v1/sources/import/zotero', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (data.warnings?.length) setLastWarnings({ filename: data.source.filename, warnings: data.warnings });
        setZoteroForm(current => ({ ...current, apiKey: '' }));
        setZoteroStatus(current => current ?? { connected: true, libraryType: zoteroForm.libraryType as 'user' | 'group', libraryId: zoteroForm.libraryId.trim(), hasKey: Boolean(zoteroForm.apiKey.trim()), updatedAt: Date.now() });
        setNotice(`Imported Zotero collection as "${data.source.filename}".`);
        toast('Zotero collection imported.');
        await refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Zotero request failed.');
    } finally {
      setZoteroBusy(false);
    }
  };

  const disconnectZotero = async () => {
    setZoteroBusy(true);
    try {
      await apiRequest('/api/v1/sources/import/zotero', { method: 'DELETE' });
      setZoteroStatus({ connected: false, libraryType: null, libraryId: null, hasKey: false, updatedAt: null });
      setNotice('Zotero connection cleared.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear the Zotero connection.');
    } finally {
      setZoteroBusy(false);
    }
  };

  const addTag = async (sourceId: string) => {
    const draft = (tagDrafts[sourceId] ?? '').trim();
    if (!draft) return;
    try {
      await apiRequest(`/api/v1/sources/${encodeURIComponent(sourceId)}/tags`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tag: draft }),
      });
      setTagDrafts(current => ({ ...current, [sourceId]: '' }));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add tag.');
    }
  };

  const removeTag = async (sourceId: string, tag: string) => {
    try {
      await apiRequest(`/api/v1/sources/${encodeURIComponent(sourceId)}/tags?tag=${encodeURIComponent(tag)}`, { method: 'DELETE' });
      if (tagFilter === tag) setTagFilter('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove tag.');
    }
  };

  const runSearch = async () => {
    if (!searchQuery.trim()) { toast('Enter a search query.'); return; }
    setSearchBusy(true);
    setSearchError('');
    try {
      const params = new URLSearchParams({ q: searchQuery.trim(), limit: '20' });
      if (searchNotebookId) params.set('notebookId', searchNotebookId);
      const data = await apiRequest<SearchResponse>(`/api/v1/sources/search?${params.toString()}`);
      setSearchResult(data);
    } catch (err) {
      setSearchResult(null);
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearchBusy(false);
    }
  };

  const runComparison = async () => {
    if (compareSelection.length < 2) { toast('Select at least 2 sources to compare.'); return; }
    setCompareBusy(true);
    setCompareError('');
    setComparison(null);
    try {
      const data = await apiRequest<CompareResponse>('/api/v1/sources/compare', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sourceIds: compareSelection, synthesize }),
      });
      setComparison(data.comparison);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setCompareBusy(false);
    }
  };

  const copyBookmarklet = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    try {
      const response = await fetch('/web-clipper/bookmarklet.txt', { cache: 'no-store' });
      const text = (await response.text()).trim().replace(/PAGELM_ORIGIN/g, origin);
      await navigator.clipboard.writeText(text);
      toast('Bookmarklet copied. Paste it as a browser bookmark URL.');
    } catch {
      toast('Could not copy the bookmarklet. Open /web-clipper/bookmarklet.txt instead.');
    }
  };

  const ocr = intel?.ocrCapabilities;
  const ocrUnavailable = ocr && !ocr.local.available && !ocr.vision.configured;

  return (
    <div className="libws" data-library-workspace="">
      <style>{LIBRARY_CSS}</style>
      {error && <div className="libws-notice error" role="alert">{error}</div>}
      {notice && <div className="libws-notice good" role="status">{notice}</div>}
      {lastWarnings && (
        <div className="libws-notice warn" role="status">
          <strong>Duplicate warning for {lastWarnings.filename}:</strong>{' '}
          {lastWarnings.warnings.map(item => {
            const label = item.kind === 'exact' ? 'Exact match' : `Near-duplicate (${Math.round(item.similarity * 100)}%)`;
            return `${label} with "${item.filename}"`;
          }).join(' · ')}. The source was still saved; review duplicates before studying both.
        </div>
      )}

      <section className="libws-panel" aria-label="Library summary and importers">
        <div className="libws-panel-head">
          <div>
            <strong>Library workspace</strong>
            <small> Import PDFs, EPUB textbooks, slides, spreadsheets, YouTube transcripts, articles, Zotero bibliographies and web clips. Each source is owner-scoped.</small>
          </div>
          <div className="libws-actions">
            <span className="libws-badge">{summary.ready} ready</span>
            <span className="libws-badge">{[...new Set((intel?.items ?? []).flatMap(item => item.tags.map(tag => tag.tag)))].length} tags</span>
            {summary.duplicates > 0 && <span className="libws-badge warn">{summary.duplicates} duplicate flag{summary.duplicates === 1 ? '' : 's'}</span>}
            <span className="libws-badge">{summary.annotations} annotation{summary.annotations === 1 ? '' : 's'}</span>
          </div>
        </div>

        <div className="libws-toolbar">
          <label className="libws-field">Add imported sources to notebook
            <select value={targetNotebookId} onChange={event => setTargetNotebookId(event.currentTarget.value)}>
              <option value="">No notebook (library only)</option>
              {notebooks.map(notebook => <option key={notebook.id} value={notebook.id}>{notebook.title}</option>)}
            </select>
          </label>
          <div className="libws-field">OCR pipeline availability
            <span className={`libws-badge ${ocrUnavailable ? 'warn' : 'good'}`} title={ocrUnavailable ? 'Scanned PDFs and images will report an explicit capability error instead of fabricating text.' : 'OCR engine detected.'}>
              {ocrUnavailable ? 'Tesseract / vision OCR not configured' : ocr?.local.available ? `Local tesseract${ocr.local.version ? ` · ${ocr.local.version.slice(0, 28)}` : ''}` : 'Vision OCR configured'}
            </span>
          </div>
        </div>
        {ocr && (
          <div className={`libws-notice ${ocrUnavailable ? 'warn' : ''}`}>
            OCR capability check: local tesseract {ocr.local.available ? 'available' : 'not found'}; PDF rasterizer {ocr.pdfRaster.available ? 'available' : 'not found'}; vision OCR {ocr.vision.configured ? `configured (${ocr.vision.model})` : 'not configured'}. Scanned pages are detected automatically; when no engine is available PageLM reports that explicitly and never invents text.
          </div>
        )}

        <div className="libws-tabs" role="tablist" aria-label="Import source type">
          {([
            ['files', 'Files'],
            ['youtube', 'YouTube transcript'],
            ['url', 'Website / article'],
            ['zotero', 'Zotero'],
            ['clip', 'Web clip'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={importTab === id} className="libws-tab" onClick={() => setImportTab(id)}>{label}</button>
          ))}
        </div>

        {importTab === 'files' && (
          <UploadDropzone
            inputId="libraryFileInput"
            accept=".pdf,.docx,.txt,.md,.markdown,.csv,.epub,.pptx,.xlsx,.bib,.ris,.png,.jpg,.jpeg,.webp,.gif,.tif,.tiff"
            endpoint="/api/v1/sources"
            mode="single"
            extraFields={targetNotebookId ? { notebookId: targetNotebookId } : undefined}
            disabled={uploading}
            title="Drop documents, slides, or images to import into your library"
            subtitle="PDF, DOCX, TXT, Markdown, CSV, EPUB, PPTX, XLSX, BibTeX/RIS, images (OCR) · up to 1 MB each · max 4 per batch"
            onComplete={responses => {
              const allWarnings: { filename: string; warnings: { filename: string; kind: string; similarity: number }[] }[] = [];
              for (const item of responses) {
                if (item && typeof item === 'object') {
                  const data = item as { source?: LibrarySource & { ingestWarnings?: { filename: string; kind: string; similarity: number }[] }; warnings?: { filename: string; kind: string; similarity: number }[] };
                  const warnings = data.warnings ?? data.source?.ingestWarnings ?? [];
                  if (warnings.length && data.source?.filename) {
                    allWarnings.push({ filename: data.source.filename, warnings });
                  }
                }
              }
              if (allWarnings.length) {
                setLastWarnings(allWarnings[0]);
                toast('Imported ' + responses.length + ' file' + (responses.length === 1 ? '' : 's') + ' with a duplicate warning.');
              } else {
                toast('Imported ' + responses.length + ' file' + (responses.length === 1 ? '' : 's') + '.');
              }
              setNotice('Imported ' + responses.length + ' file' + (responses.length === 1 ? '' : 's') + '.');
              void refresh();
            }}
            onError={msg => {
              setError(msg);
              toast(msg);
            }}
          />
        )}

        {importTab === 'youtube' && (
          <div className="libws-form">
            <label className="libws-field">YouTube video URL or 11-character ID
              <input type="url" value={youtubeUrl} placeholder="https://www.youtube.com/watch?v=..." onChange={event => setYoutubeUrl(event.currentTarget.value)} />
            </label>
            <button type="button" className="libws-btn primary" disabled={importBusy === 'youtube'} onClick={() => void importYoutube()}>
              {importBusy === 'youtube' ? 'Fetching captions…' : 'Import transcript'}
            </button>
          </div>
        )}

        {importTab === 'url' && (
          <div className="libws-form">
            <label className="libws-field">Article or webpage URL (public http/https only)
              <input type="url" value={articleUrl} placeholder="https://example.edu/article" onChange={event => setArticleUrl(event.currentTarget.value)} />
            </label>
            <button type="button" className="libws-btn primary" disabled={importBusy === 'url'} onClick={() => void importArticle()}>
              {importBusy === 'url' ? 'Extracting article…' : 'Import article'}
            </button>
          </div>
        )}

        {importTab === 'zotero' && (
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="libws-actions">
              <input ref={zoteroFileInput} type="file" hidden accept=".bib,.bibtex,.ris,.json" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void importZoteroFile(file); }} />
              <button type="button" className="libws-btn primary" disabled={zoteroBusy} onClick={() => zoteroFileInput.current?.click()}>
                Import BibTeX / RIS / CSL-JSON
              </button>
              <span className="libws-muted">Citation metadata, abstracts and notes are preserved as segments.</span>
            </div>
            <div className="libws-notice">
              {zoteroStatus?.connected
                ? <>Connected to Zotero {zoteroStatus.libraryType} library <strong>{zoteroStatus.libraryId}</strong> · {zoteroStatus.hasKey ? 'API key stored owner-scoped' : 'public library (no key)'}{zoteroStatus.updatedAt ? ` · updated ${formatShortDate(zoteroStatus.updatedAt)}` : ''}.</>
                : 'Optional: connect a public or private Zotero library. Your API key is stored only for your session owner and is never returned by the API.'}
            </div>
            <div className="libws-form wrap">
              <label className="libws-field">Library type
                <select value={zoteroForm.libraryType} onChange={event => setZoteroForm(current => ({ ...current, libraryType: event.currentTarget.value }))}>
                  <option value="user">User library</option>
                  <option value="group">Group library</option>
                </select>
              </label>
              <label className="libws-field">Library ID
                <input value={zoteroForm.libraryId} placeholder={zoteroStatus?.libraryId || 'e.g. 1234567'} onChange={event => setZoteroForm(current => ({ ...current, libraryId: event.currentTarget.value }))} />
              </label>
              <label className="libws-field">Collection key (optional)
                <input value={zoteroForm.collectionKey} placeholder="ABCD1234" onChange={event => setZoteroForm(current => ({ ...current, collectionKey: event.currentTarget.value }))} />
              </label>
              <label className="libws-field">Zotero API key (optional for public libraries)
                <input type="password" autoComplete="off" value={zoteroForm.apiKey} placeholder={zoteroStatus?.hasKey ? 'Stored key kept on save' : 'Paste key'} onChange={event => setZoteroForm(current => ({ ...current, apiKey: event.currentTarget.value }))} />
              </label>
            </div>
            <div className="libws-actions">
              <button type="button" className="libws-btn primary" disabled={zoteroBusy || !zoteroForm.libraryId.trim()} onClick={() => void connectZotero('import')}>
                {zoteroBusy ? 'Working with Zotero…' : 'Import Zotero collection'}
              </button>
              <button type="button" className="libws-btn" disabled={zoteroBusy || !zoteroForm.libraryId.trim()} onClick={() => void connectZotero('connect')}>Save connection</button>
              {zoteroStatus?.connected && <button type="button" className="libws-btn danger" disabled={zoteroBusy} onClick={() => void disconnectZotero()}>Disconnect</button>}
            </div>
          </div>
        )}

        {importTab === 'clip' && (
          <div style={{ display: 'grid', gap: 10 }}>
            {clipDraft ? (
              <div className="libws-clip-preview">
                <label className="libws-field">Clip title
                  <input value={clipDraft.title} onChange={event => setClipDraft(current => current ? { ...current, title: event.currentTarget.value } : current)} />
                </label>
                <label className="libws-field">Source URL
                  <input value={clipDraft.url} onChange={event => setClipDraft(current => current ? { ...current, url: event.currentTarget.value } : current)} />
                </label>
                <label className="libws-field">Clipped text
                  <textarea value={clipDraft.text} onChange={event => setClipDraft(current => current ? { ...current, text: event.currentTarget.value } : current)} />
                </label>
                <div className="libws-actions">
                  <button type="button" className="libws-btn primary" disabled={importBusy === 'clip'} onClick={() => void saveClip()}>{importBusy === 'clip' ? 'Saving…' : 'Save clip'}</button>
                  <button type="button" className="libws-btn" onClick={() => setClipDraft(null)}>Discard</button>
                </div>
              </div>
            ) : (
              <div className="libws-notice">
                {clip ? 'Loading clip…' : 'No incoming clip. Use the browser extension, bookmarklet, or the Website / article importer.'}
              </div>
            )}
            <div className="libws-clip-links">
              <span className="libws-muted">Web Clipper:</span>
              <a href="/web-clipper/README.md" target="_blank" rel="noreferrer">Setup guide</a>
              <a href="/web-clipper/manifest.json" target="_blank" rel="noreferrer">manifest.json</a>
              <a href="/web-clipper/popup.html" target="_blank" rel="noreferrer">popup.html</a>
              <a href="/web-clipper/popup.js" target="_blank" rel="noreferrer">popup.js</a>
              <button type="button" className="libws-btn small" onClick={() => void copyBookmarklet()}>Copy bookmarklet</button>
            </div>
          </div>
        )}
      </section>

      <section className="libws-panel" aria-label="Search across notebooks">
        <div className="libws-panel-head">
          <div>
            <strong>Search across notebooks</strong>
            <small> Hybrid lexical + semantic search across your owned library, with citations and highlighted snippets. Filter to one notebook or search all notebooks.</small>
          </div>
          {searchResult && <span className="libws-badge accent">{searchResult.method} · {searchResult.items.length} hits · {searchResult.searchedSources} sources</span>}
        </div>
        <div className="libws-form wrap">
          <label className="libws-field">Query
            <input type="search" value={searchQuery} placeholder="e.g. how does photosynthesis work" onChange={event => setSearchQuery(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void runSearch(); } }} />
          </label>
          <label className="libws-field">Notebook
            <select value={searchNotebookId} onChange={event => setSearchNotebookId(event.currentTarget.value)}>
              <option value="">All notebooks</option>
              {notebooks.map(notebook => <option key={notebook.id} value={notebook.id}>{notebook.title}</option>)}
            </select>
          </label>
          <div className="libws-actions" style={{ alignSelf: 'end' }}>
            <button type="button" className="libws-btn primary" disabled={searchBusy} onClick={() => void runSearch()}>
              <Icon name="search" size={14} /> {searchBusy ? 'Searching…' : 'Search library'}
            </button>
          </div>
        </div>
        {searchError && <div className="libws-notice error" role="alert">{searchError}</div>}
        {searchResult && searchResult.items.length === 0 && (
          <div className="libws-notice">No matching chunks were found for “{searchResult.query}”. Try fewer or different terms, or import more sources.</div>
        )}
        {searchResult && searchResult.items.length > 0 && (
          <ul className="libws-list">
            {searchResult.items.map(hit => (
              <li key={`${hit.chunkId}-${hit.startChar}`} className="libws-result">
                <div className="libws-card-title">
                  <a href={hit.href}>{hit.filename}</a>
                  <span className="libws-badge accent">{hit.anchor.kind === 'page' ? `p.${hit.anchor.page}${hit.anchor.label ? ` · ${hit.anchor.label}` : ''}` : `segment ${hit.segment}${hit.label ? ` · ${hit.label}` : ''}`}</span>
                  <span className="libws-badge">{hit.method}</span>
                  <span className="libws-badge">score {hit.score.toFixed(2)}</span>
                </div>
                <p><HighlightedSnippet snippet={hit.snippet} highlights={hit.highlights} /></p>
                <div className="libws-meta">
                  {hit.notebooks.length ? <span>Notebooks: {hit.notebooks.map(notebook => notebook.title).join(', ')}</span> : <span>Library only</span>}
                  <a href={hit.href} className="libws-muted">Open citation</a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {sources.length > 0 && (
        <section className="libws-folder-strip" aria-label="3D Archive folder preview" data-sources-lifted-folder="">
          <div className="libws-folder-copy">
            <strong>Quick-lift Source Archive</strong>
            <p>
              Preview your recent ready library sources inside a tactile 3D archive folder. Open the folder to lift real source sheets and jump directly into the Evidence PDF Reader, while your searchable catalog remains below.
            </p>
          </div>
          <LiftedArchiveFolder
            label="Sources"
            countLabel={sources.length + ' source' + (sources.length === 1 ? '' : 's')}
            tone="leather"
            items={sources.slice(0, 3).map((src): LiftedFolderItem => {
              const ins = insightById.get(src.id);
              const ext = (src.filename.split('.').pop() || 'DOC').toUpperCase().slice(0, 4);
              return {
                id: src.id,
                title: src.filename,
                kind: ext,
                meta: src.pageCount ? src.pageCount + 'p' : src.bytes ? formatBytes(src.bytes) : src.state,
                snippet: ins?.tags?.length
                  ? ins.tags.slice(0, 3).map(t => '#' + t.tag).join(' ')
                  : 'Revision ' + src.revision + ' · ' + src.state,
              };
            })}
            onOpenItem={item => {
              window.location.href = '/workspace/sources/' + encodeURIComponent(item.id);
            }}
          />
        </section>
      )}

      <section className="libws-panel" aria-label="Library sources">
        <div className="libws-panel-head">
          <div>
            <strong>Sources in your library</strong>
            <small> Auto-tag subject topics, review duplicate and credibility indicators, and select 2–4 sources to compare.</small>
          </div>
          <div className="libws-actions">
            <button type="button" className="libws-btn" disabled={compareBusy} onClick={() => void runComparison()}>
              {compareBusy ? 'Comparing…' : `Compare selected${compareSelection.length ? ` (${compareSelection.length})` : ''}`}
            </button>
            <label className="libws-check">
              <input type="checkbox" checked={synthesize} onChange={event => setSynthesize(event.currentTarget.checked)} />
              Optional AI synthesis
            </label>
            {compareSelection.length > 0 && <button type="button" className="libws-btn small" onClick={() => setCompareSelection([])}>Clear selection</button>}
          </div>
        </div>
        {compareError && <div className="libws-notice error" role="alert">{compareError}</div>}
        {compareBusy && <div className="libws-notice" role="status">Computing deterministic lexical comparison…</div>}
        {comparison && (
          <div style={{ display: 'grid', gap: 12 }} data-source-comparison="">
            <div className="libws-compare-box">
              <h4>Comparison summary · {comparison.method}</h4>
              <div className="libws-chip-row">
                <span className="libws-badge accent">{comparison.summary.agreements} agreements</span>
                <span className="libws-badge warn">{comparison.summary.potentialContradictions} potential contradictions</span>
                <span className="libws-badge">{comparison.summary.coverageGaps} coverage gaps</span>
                <span className="libws-badge">{comparison.summary.uniqueClaimCount} unique claims</span>
                <span className="libws-badge">{comparison.summary.sharedTerms} shared terms</span>
              </div>
              <p className="libws-muted">{comparison.heuristicNote}</p>
              {comparison.sharedTerms.length > 0 && (
                <div className="libws-tags"><span className="libws-muted">Shared terms across all sources:</span>{comparison.sharedTerms.slice(0, 12).map(term => <span key={term} className="libws-tag">{term}</span>)}</div>
              )}
              <div className="libws-chip-row">
                {comparison.sources.map(source => <span key={source.id} className="libws-badge">{source.filename}: {source.wordCount.toLocaleString()} words · {source.segmentCount} segments</span>)}
              </div>
            </div>
            <div className="libws-compare-grid">
              <div className="libws-compare-box">
                <h4>Agreements</h4>
                {comparison.agreements.length === 0 && <p className="libws-muted">No strong sentence-level agreement found in the lexical matrix.</p>}
                {comparison.agreements.map((item, index) => (
                  <div key={index}>
                    <div className="libws-tags">{item.sharedTerms.slice(0, 6).map(term => <span key={term} className="libws-tag">{term}</span>)}<span className="libws-badge">overlap {Math.round(item.similarity * 100)}%</span></div>
                    <blockquote className="libws-quote">“{item.a.excerpt}”<small><a href={anchor_href(item.a)}>{item.a.filename} · {anchor_label(item.a)}</a></small></blockquote>
                    <blockquote className="libws-quote">“{item.b.excerpt}”<small><a href={anchor_href(item.b)}>{item.b.filename} · {anchor_label(item.b)}</a></small></blockquote>
                  </div>
                ))}
              </div>
              <div className="libws-compare-box">
                <h4>Potential contradictions <span className="libws-badge warn">review in context</span></h4>
                {comparison.contradictions.length === 0 && <p className="libws-muted">No lexical negation or opposing-term contrasts were flagged.</p>}
                {comparison.contradictions.map((item, index) => (
                  <div key={index}>
                    <div className="libws-tags"><span className="libws-badge warn">{item.contrast}</span>{item.sharedTerms.slice(0, 5).map(term => <span key={term} className="libws-tag">{term}</span>)}</div>
                    <blockquote className="libws-quote">“{item.a.excerpt}”<small><a href={anchor_href(item.a)}>{item.a.filename} · {anchor_label(item.a)}</a></small></blockquote>
                    <blockquote className="libws-quote">“{item.b.excerpt}”<small><a href={anchor_href(item.b)}>{item.b.filename} · {anchor_label(item.b)}</a></small></blockquote>
                  </div>
                ))}
              </div>
              <div className="libws-compare-box">
                <h4>Coverage gaps</h4>
                {comparison.coverageGaps.length === 0 && <p className="libws-muted">Key terms appear across all selected sources.</p>}
                {comparison.coverageGaps.map(gap => (
                  <div key={gap.term} className="libws-signal">
                    <div><strong>{gap.term}</strong><p>Present in {gap.presentIn.map(item => item.filename).join(', ')} · missing from {gap.missingIn.map(item => item.filename).join(', ')}</p></div>
                  </div>
                ))}
              </div>
              <div className="libws-compare-box">
                <h4>Unique claims</h4>
                {comparison.uniqueClaims.map(item => (
                  <div key={item.sourceId}>
                    <strong style={{ fontSize: 12 }}>{item.filename}</strong>
                    {item.uniqueTerms.length > 0 && <div className="libws-tags" style={{ margin: '5px 0' }}>{item.uniqueTerms.map(term => <span key={term} className="libws-tag">{term}</span>)}</div>}
                    {item.claims.length === 0 && <p className="libws-muted">No unique-claim excerpts were isolated.</p>}
                    {item.claims.map((claim, index) => (
                      <blockquote key={index} className="libws-quote">“{claim.excerpt}”<small><a href={anchor_href(claim)}>{anchor_label(claim)}</a></small></blockquote>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            {comparison.aiSynthesis && (
              <div className="libws-compare-box">
                <h4>AI synthesis</h4>
                {comparison.aiSynthesis.available && comparison.aiSynthesis.text
                  ? <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.6 }}>{comparison.aiSynthesis.text}</div>
                  : <p className="libws-muted">{comparison.aiSynthesis.note}</p>}
              </div>
            )}
            <div className="libws-actions">
              <button type="button" className="libws-btn small" onClick={() => setComparison(null)}>Close comparison</button>
            </div>
          </div>
        )}

        <div className="libws-toolbar">
          <label className="libws-field">Filter library
            <input type="search" value={filterText} placeholder="Filter by filename or title" onChange={event => setFilterText(event.currentTarget.value)} />
          </label>
          <label className="libws-field">Type
            <select value={category} onChange={event => setCategory(event.currentTarget.value)}>
              {CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <div className="libws-chip-row" role="group" aria-label="Filter by tag">
          <button type="button" className="libws-chip" aria-pressed={tagFilter === ''} onClick={() => setTagFilter('')}>All tags</button>
          {(intel?.tags ?? []).slice(0, 24).map(item => (
            <button key={item.tag} type="button" className="libws-chip" aria-pressed={tagFilter === item.tag} onClick={() => setTagFilter(current => current === item.tag ? '' : item.tag)}>
              {item.tag} <span style={{ color: '#8f8f9a' }}>{item.count}</span>
            </button>
          ))}
          {(!intel || intel.tags.length === 0) && <span className="libws-muted">Auto tags appear here after sources are imported.</span>}
        </div>

        {loading ? (
          <div className="source-loading pagelm-orbui" role="status">
            <StatusPill size="sm" icon={<ThinkingSphere size={24} />} label="Loading library sources" active />
          </div>
        ) : sources.length === 0 ? (
          <div className="libws-notice libws-empty pagelm-orbui">
            <span className="source-empty-mark" aria-hidden="true"><AgentStateOrb action="working" size={44} /></span>
            Your library is empty. Use the importers above to add your first source.
          </div>
        ) : visible.length === 0 ? (
          <div className="libws-notice">No sources match the current filter. <button type="button" className="libws-btn small" onClick={() => { setFilterText(''); setCategory('all'); setTagFilter(''); }}>Clear filters</button></div>
        ) : (
          <ul className="libws-list">
            {visible.map(source => {
              const insight = insightById.get(source.id);
              const ready = source.state === 'ready';
              const selected = compareSelection.includes(source.id);
              const duplicate = insight?.duplicateWarnings?.[0];
              const credibility = insight?.credibility;
              const metaTitle = typeof insight?.meta.title === 'string' ? insight.meta.title : '';
              return (
                <li key={source.id} className={`libws-card${selected ? ' selected' : ''}`} data-library-source={source.id}>
                  <div className="libws-card-top">
                    <label className="libws-check" title={ready ? 'Select for comparison' : 'Only ready sources can be compared'}>
                      <input type="checkbox" checked={selected} disabled={!ready} aria-label={`Select ${source.filename} for comparison`} onChange={event => toggleCompare(source.id, event.currentTarget.checked)} />
                    </label>
                    <div className="libws-card-main">
                      <div className="libws-card-title">
                        <a href={`/workspace/sources/${encodeURIComponent(source.id)}`}>{source.filename}</a>
                        <span className="libws-badge accent">{type_badge(source, insight)}</span>
                        {source.state !== 'ready' && <span className="libws-badge warn">{source.state}</span>}
                        {insight?.ocr && insight.ocr.status !== 'not_needed' && (
                          <span className={`libws-badge ${insight.ocr.status === 'applied' ? 'good' : insight.ocr.status === 'unavailable' || insight.ocr.status === 'failed' ? 'warn' : 'accent'}`} title={insight.ocr.detail}>
                            OCR {insight.ocr.status}{insight.ocr.engine ? ` · ${insight.ocr.engine}` : ''}
                          </span>
                        )}
                        {duplicate && (
                          <span className="libws-badge warn" title={`Similar to ${duplicate.filename}`}>
                            {duplicate.kind === 'exact' ? 'Exact duplicate' : `Near-duplicate ${Math.round(duplicate.similarity * 100)}%`}
                          </span>
                        )}
                        {credibility && (
                          <span className={`libws-badge ${credibility.level === 'stronger' ? 'good' : credibility.level === 'moderate' ? 'accent' : 'warn'}`} title="Heuristic indicator — not verified authority">
                            Credibility heuristics: {credibility.level} ({credibility.score}/100)
                          </span>
                        )}
                      </div>
                      <div className="libws-meta">
                        {metaTitle && metaTitle !== source.filename && <span>{metaTitle}</span>}
                        <span>rev {source.revision}</span>
                        {source.pageCount && <span>{source.pageCount} pages</span>}
                        {typeof source.bytes === 'number' && source.bytes > 0 && <span>{formatBytes(source.bytes)}</span>}
                        {source.updatedAt && <span>Updated {formatShortDate(source.updatedAt)}</span>}
                        {insight && insight.annotations > 0 && <span>{insight.annotations} annotation{insight.annotations === 1 ? '' : 's'}</span>}
                        {insight && insight.versions > 0 && <span>{insight.versions} version{insight.versions === 1 ? '' : 's'}</span>}
                      </div>
                      <div className="libws-tags">
                        {(insight?.tags ?? []).map(tag => (
                          <span key={`${tag.kind}-${tag.tag}`} className={`libws-tag ${tag.kind}`} title={tag.kind === 'auto' ? 'Auto-generated tag' : 'Your tag'}>
                            {tag.tag}
                            <button type="button" aria-label={`Remove tag ${tag.tag} from ${source.filename}`} onClick={() => void removeTag(source.id, tag.tag)}>×</button>
                          </span>
                        ))}
                        <input
                          aria-label={`Add a tag to ${source.filename}`}
                          className="libws-field"
                          style={{ width: 128, padding: '3px 7px', fontSize: 11, borderRadius: 999, background: '#101015', border: '1px solid #2a2a33', color: '#e8e8ea' }}
                          placeholder="+ tag"
                          value={tagDrafts[source.id] ?? ''}
                          onChange={event => setTagDrafts(current => ({ ...current, [source.id]: event.currentTarget.value }))}
                          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void addTag(source.id); } }}
                          onBlur={() => { if ((tagDrafts[source.id] ?? '').trim()) void addTag(source.id); }}
                        />
                      </div>
                    </div>
                    <div className="libws-actions">
                      <a className="libws-btn small" href={`/workspace/sources/${encodeURIComponent(source.id)}`}>Read &amp; annotate</a>
                      {source.hasOriginal && <a className="libws-btn small" href={`/api/v1/sources/${encodeURIComponent(source.id)}/content`} download><Icon name="download" size={13} /> Original</a>}
                    </div>
                  </div>
                  {(credibility || duplicate) && (
                    <details className="libws-details">
                      <summary>Insight details: credibility heuristics{duplicate ? ', duplicate signals' : ''}{insight?.tags.length ? ', tags' : ''}</summary>
                      {duplicate && (
                        <div className="libws-notice warn">
                          Possible duplicate of <a href={`/workspace/sources/${encodeURIComponent(duplicate.sourceId)}`} style={{ color: '#f5f5f5' }}>{duplicate.filename}</a> ({duplicate.kind === 'exact' ? 'identical content hash' : `${Math.round(duplicate.similarity * 100)}% near-duplicate similarity`}).
                        </div>
                      )}
                      {credibility && (
                        <>
                          <p className="libws-muted" style={{ marginBottom: 6 }}>{credibility.disclaimer}</p>
                          {credibility.signals.map(signal => (
                            <div key={signal.id} className="libws-signal">
                              <div><strong>{signal.label}</strong><p>{signal.detail}</p></div>
                              <span className={`libws-signal-state ${signal.state}`}>{signal.state}</span>
                            </div>
                          ))}
                        </>
                      )}
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
