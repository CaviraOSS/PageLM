'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../_components/Icon';
import type { SourceScope } from '../../_components/useSourceScope';
import { notes_component_text } from '../../../../modules/study/notes_kit.ts';
import {
  BLOCK_INSERT_CATALOG,
  BUILTIN_SMARTNOTES_TEMPLATES,
  CALLOUT_TONES,
  STUDY_FORMATS,
  applyTemplateToDocument,
  blockPlainText,
  cloneBlocksWithFreshIds,
  computeCollapsedBlockIds,
  computeDocumentStats,
  createTemplateFromDocument,
  extractDocumentToc,
  extractFlashcardsFromSelection,
  makeBlockId,
  synthesizeSelfCheckBlocks,
  type CalloutTone,
  type DraftFlashcard,
  type SmartNotesBlock,
  type SmartNotesDocument,
  type SmartNotesSnapshot,
  type SmartNotesTemplate,
  type StudyFormat,
  type TemplatePresetSettings,
} from '../../../../modules/study/smartnotes-blocks.ts';
import {
  renderSmartNotesMarkdown,
  renderSmartNotesStandaloneHtml,
  slugifyFilename,
} from '../../../../modules/study/smartnotes-exporters.ts';
import { MATH_SNIPPETS } from '../../../../modules/study/smartnotes-math.ts';
import FlashcardConvertModal from './FlashcardConvertModal';
import InteractiveNotesView from './InteractiveNotesView';
import { MathView, RichInlineText } from './MathView';
import { AiButton } from '@/components/pagelm/ai-button';
import { FormatBar, type BlockAlignKey, type InlineFormatKey } from '@/components/pagelm/format-bar';
import { LineSidebar } from '@/components/pagelm/line-sidebar';
import { SelectionActions, type SelectionActionKind } from '@/components/pagelm/selection-actions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../_components/ui-kit/components/motion/tabs';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { serializeDocumentToPlainNotes } from '../../../../modules/study/smartnotes-blocks.ts';
import type { Appearance, Guide } from './notes-settings';
import { sn } from './styles';
import './smartnotes-fleck.css';

const LOCAL_SNAPSHOTS_KEY = 'pagelm.smartnotes.snapshots.v1';
const LOCAL_TEMPLATES_KEY = 'pagelm.smartnotes.templates.v1';

type ViewMode = 'edit' | 'preview' | 'split';
type DrawerKind = null | 'snapshots' | 'templates' | 'glossary' | 'footnotes';

function readLocalSnapshots(): SmartNotesSnapshot[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_SNAPSHOTS_KEY) || '[]');
    return Array.isArray(raw) ? raw.slice(0, 30) : [];
  } catch {
    return [];
  }
}

function writeLocalSnapshots(snaps: SmartNotesSnapshot[]) {
  try {
    localStorage.setItem(LOCAL_SNAPSHOTS_KEY, JSON.stringify(snaps.slice(0, 30)));
  } catch {}
}

function readLocalTemplates(): SmartNotesTemplate[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_TEMPLATES_KEY) || '[]');
    return Array.isArray(raw) ? raw.slice(0, 50) : [];
  } catch {
    return [];
  }
}

function writeLocalTemplates(templates: SmartNotesTemplate[]) {
  try {
    localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(templates.filter(t => !t.builtin).slice(0, 50)));
  } catch {}
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const CODE_LANGUAGES = ['python', 'typescript', 'javascript', 'sql', 'c', 'cpp', 'rust', 'java', 'bash', 'pseudocode', 'text'] as const;

export default function SmartNotesBlockEditor({
  doc,
  onChangeDoc,
  appearance,
  selectedStyleId,
  guide,
  onApplyPresetSettings,
  onImportPlainNotes,
  hasPlainNotes,
  scope,
  toast,
  onOpenFlashcards,
}: {
  doc: SmartNotesDocument;
  onChangeDoc: (next: SmartNotesDocument) => void;
  appearance: Appearance;
  selectedStyleId: string;
  guide: Guide;
  onApplyPresetSettings?: (preset: TemplatePresetSettings) => void;
  onImportPlainNotes?: () => void;
  hasPlainNotes?: boolean;
  scope?: SourceScope;
  toast: (msg: string) => void;
  onOpenFlashcards: () => void;
}) {
  const [viewMode, setViewMode] = useState<ViewMode>('edit');
  const [actionTray, setActionTray] = useState<'study' | 'export' | null>(null);
  const reduceMotion = useReducedMotion();
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [activeTocId, setActiveTocId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dragSourceId, setDragSourceId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [insertMenuAfterId, setInsertMenuAfterId] = useState<string | null>(null);
  const [slashState, setSlashState] = useState<{ blockId: string; query: string; index: number } | null>(null);
  const [highlightedText, setHighlightedText] = useState<{ blockId: string; text: string } | null>(null);
  const [flashcardDraft, setFlashcardDraft] = useState<DraftFlashcard[] | null>(null);
  const [exportBusy, setExportBusy] = useState<'pdf' | 'md' | 'html' | 'docx' | null>(null);

  const [snapshots, setSnapshots] = useState<SmartNotesSnapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [customTemplates, setCustomTemplates] = useState<SmartNotesTemplate[]>([]);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplIncludeAppearance, setTplIncludeAppearance] = useState(true);

  const blockRefs = useRef<Map<string, HTMLElement>>(new Map());
  const previewHeadingRefs = useRef<Map<string, HTMLElement>>(new Map());
  const focusedEditorRef = useRef<{ blockId: string; el: HTMLTextAreaElement } | null>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const [showFormatModes, setShowFormatModes] = useState(false);
  const [activeFormats, setActiveFormats] = useState<Partial<Record<InlineFormatKey, boolean>>>({});
  const [activeBlockMode, setActiveBlockMode] = useState<BlockAlignKey | undefined>(undefined);
  const [savedStamp, setSavedStamp] = useState('Saved');

  const registerBlockRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) blockRefs.current.set(id, el);
    else blockRefs.current.delete(id);
  }, []);

  const registerPreviewHeadingRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) previewHeadingRefs.current.set(id, el);
    else previewHeadingRefs.current.delete(id);
  }, []);

  useEffect(() => {
    setSnapshots(readLocalSnapshots());
    setCustomTemplates(readLocalTemplates());

    void fetch('/smartnotes/templates', { cache: 'no-store' })
      .then(async r => (r.ok ? r.json() : null))
      .then(data => {
        if (data?.ok && Array.isArray(data.templates)) {
          const remoteCustom = (data.templates as SmartNotesTemplate[]).filter(t => !t.builtin);
          if (remoteCustom.length) {
            setCustomTemplates(remoteCustom);
            writeLocalTemplates(remoteCustom);
          }
        }
      })
      .catch(() => {});
  }, []);

  const toc = useMemo(() => extractDocumentToc(doc), [doc]);
  const stats = useMemo(() => computeDocumentStats(doc), [doc]);
  const { hiddenIds, foldedCounts } = useMemo(() => computeCollapsedBlockIds(doc.blocks), [doc.blocks]);

  function commitDoc(patch: Partial<SmartNotesDocument>) {
    onChangeDoc({ ...doc, ...patch, updatedAt: Date.now() });
  }

  function createSnapshotRecord(label: string, targetDoc: SmartNotesDocument = doc): SmartNotesSnapshot {
    const targetStats = computeDocumentStats(targetDoc);
    const snap: SmartNotesSnapshot = {
      id: makeBlockId('snap'),
      label: label.trim().slice(0, 120) || 'Draft checkpoint',
      studyFormat: targetDoc.studyFormat,
      createdAt: Date.now(),
      wordCount: targetStats.words,
      blockCount: targetStats.blocks,
      document: structuredClone(targetDoc),
    };
    const next = [snap, ...snapshots].slice(0, 30);
    setSnapshots(next);
    writeLocalSnapshots(next);

    void fetch('/smartnotes/documents', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ document: targetDoc, snapshotLabel: snap.label }),
    }).catch(() => {});
    return snap;
  }

  function handleSaveManualSnapshot() {
    const label = snapshotLabel.trim() || ('Checkpoint · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    createSnapshotRecord(label);
    setSnapshotLabel('');
    toast('Saved version snapshot.');
  }

  function handleRestoreSnapshot(snap: SmartNotesSnapshot) {
    createSnapshotRecord('Auto-backup before restore');
    onChangeDoc({ ...structuredClone(snap.document), updatedAt: Date.now() });
    toast('Restored snapshot: ' + snap.label);
  }

  function handleDeleteSnapshot(id: string) {
    const next = snapshots.filter(s => s.id !== id);
    setSnapshots(next);
    writeLocalSnapshots(next);
  }

  async function handleSaveTemplate() {
    const name = tplName.trim() || (doc.title.slice(0, 60) + ' Template');
    const presetSettings: TemplatePresetSettings | undefined = tplIncludeAppearance
      ? {
          ...(selectedStyleId ? { style: selectedStyleId } : {}),
          palette: appearance.palette,
          ...(appearance.surface ? { surface: appearance.surface } : {}),
          ...(appearance.design ? { design: appearance.design } : {}),
          ...(appearance.accent ? { accent: appearance.accent } : {}),
          ...(guide.length ? { guideLength: guide.length, guideDetail: guide.detail } : {}),
        }
      : undefined;

    const created = createTemplateFromDocument(doc, {
      name,
      description: tplDesc.trim(),
      presetSettings,
    });

    const nextLocal = [created, ...customTemplates.filter(t => t.id !== created.id)];
    setCustomTemplates(nextLocal);
    writeLocalTemplates(nextLocal);
    setTplName('');
    setTplDesc('');

    try {
      const r = await fetch('/smartnotes/templates', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(created),
      });
      if (r.ok) {
        const data = await r.json();
        if (Array.isArray(data?.templates)) {
          const remoteCustom = (data.templates as SmartNotesTemplate[]).filter(t => !t.builtin);
          setCustomTemplates(remoteCustom);
          writeLocalTemplates(remoteCustom);
        }
      }
    } catch {}
    toast('Saved personal template: ' + created.name);
  }

  function handleApplyTemplate(tpl: SmartNotesTemplate) {
    if (doc.blocks.length > 0) {
      createSnapshotRecord('Before template: ' + tpl.name);
    }
    const nextDoc = applyTemplateToDocument(tpl, doc.id);
    onChangeDoc(nextDoc);
    if (tpl.presetSettings && onApplyPresetSettings) {
      onApplyPresetSettings(tpl.presetSettings);
    }
    setDrawer(null);
    toast('Applied template: ' + tpl.name);
  }

  async function handleDeleteTemplate(id: string) {
    const next = customTemplates.filter(t => t.id !== id);
    setCustomTemplates(next);
    writeLocalTemplates(next);
    try {
      await fetch('/smartnotes/templates/' + encodeURIComponent(id), { method: 'DELETE' });
    } catch {}
    toast('Deleted personal template.');
  }

  function updateBlock(id: string, updater: (prev: SmartNotesBlock) => SmartNotesBlock) {
    commitDoc({
      blocks: doc.blocks.map(b => (b.id === id ? updater(b) : b)),
    });
  }

  function insertBlockAt(index: number, newBlock: SmartNotesBlock) {
    const next = [...doc.blocks];
    next.splice(Math.max(0, Math.min(next.length, index)), 0, newBlock);
    commitDoc({ blocks: next });
    setInsertMenuAfterId(null);
  }

  function moveBlock(id: string, delta: -1 | 1) {
    const idx = doc.blocks.findIndex(b => b.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= doc.blocks.length) return;
    const next = [...doc.blocks];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commitDoc({ blocks: next });
  }

  function reorderBlockOnDrop(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const fromIdx = doc.blocks.findIndex(b => b.id === sourceId);
    const toIdx = doc.blocks.findIndex(b => b.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...doc.blocks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitDoc({ blocks: next });
  }

  function duplicateBlock(id: string) {
    const idx = doc.blocks.findIndex(b => b.id === id);
    if (idx < 0) return;
    const [cloned] = cloneBlocksWithFreshIds([doc.blocks[idx]]);
    insertBlockAt(idx + 1, cloned);
  }

  function deleteBlock(id: string) {
    if (doc.blocks.length <= 1) {
      commitDoc({ blocks: [{ id: makeBlockId('p'), type: 'paragraph', text: '' }] });
      return;
    }
    commitDoc({ blocks: doc.blocks.filter(b => b.id !== id) });
    setSelectedIds(prev => {
      if (!prev.has(id)) return prev;
      const copy = new Set(prev);
      copy.delete(id);
      return copy;
    });
  }

  function turnBlockInto(block: SmartNotesBlock, specKey: string) {
    const spec = BLOCK_INSERT_CATALOG.find(item => item.key === specKey);
    if (!spec) return;
    const fresh = spec.create();
    const text = blockPlainText(block).trim();
    let converted: SmartNotesBlock = { ...fresh, id: block.id };
    if (converted.type === 'heading') {
      converted = { ...converted, text: text.split('\n')[0]?.slice(0, 240) || converted.text };
    } else if (converted.type === 'paragraph') {
      converted = { ...converted, text };
    } else if (converted.type === 'callout') {
      converted = { ...converted, text: text || converted.text };
    } else if (converted.type === 'equation') {
      converted = { ...converted, latex: text.replace(/^\$\$|\$\$$/g, '').trim() || converted.latex };
    } else if (converted.type === 'code') {
      converted = { ...converted, code: text || converted.code };
    } else if (converted.type === 'collapsible') {
      const [firstLine, ...rest] = text.split('\n');
      converted = {
        ...converted,
        summary: firstLine?.slice(0, 240) || converted.summary,
        body: rest.join('\n').trim() || firstLine || converted.body,
      };
    } else if (converted.type === 'list') {
      const isChecklist = converted.style === 'checklist';
      const lines = text.split('\n').map(l => l.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean);
      if (lines.length) {
        converted = {
          ...converted,
          items: lines.map(l => ({ id: makeBlockId('li'), text: l, ...(isChecklist ? { checked: false } : {}) })),
        };
      }
    }
    updateBlock(block.id, () => converted);
  }

  function jumpToTocHeading(id: string) {
    setActiveTocId(id);
    const targetEl =
      viewMode === 'preview'
        ? previewHeadingRefs.current.get(id)
        : blockRefs.current.get(id) ?? previewHeadingRefs.current.get(id);
    targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function findNearestHeading(blockId: string): string {
    let heading = doc.title;
    for (const blk of doc.blocks) {
      if (blk.type === 'heading' && blk.text.trim()) heading = blk.text.trim();
      if (blk.id === blockId) break;
    }
    return heading;
  }

  function openFlashcardsForBlocks(targetBlocks: SmartNotesBlock[], selectedSubstring?: string) {
    const nearest = targetBlocks[0] ? findNearestHeading(targetBlocks[0].id) : doc.title;
    const cards = extractFlashcardsFromSelection(targetBlocks, doc.title, {
      selectedText: selectedSubstring,
      nearestHeading: nearest,
    });
    setFlashcardDraft(cards);
  }

  function handleGenerateSelfChecks() {
    const quizzes = synthesizeSelfCheckBlocks(doc);
    if (!quizzes.length) {
      toast('Add equations, callouts, or glossary terms first, or insert a /quiz block.');
      return;
    }
    commitDoc({ blocks: [...doc.blocks, ...quizzes] });
    toast('Added ' + quizzes.length + ' quick self-check toggles.');
  }

  async function handleExport(format: 'pdf' | 'md' | 'html' | 'docx') {
    if (exportBusy) return;
    const slug = slugifyFilename(doc.title, 'smartnotes');

    if (format === 'md') {
      const md = renderSmartNotesMarkdown(doc);
      triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), slug + '.md');
      toast('Exported Markdown (' + slug + '.md).');
      return;
    }
    if (format === 'html') {
      const html = renderSmartNotesStandaloneHtml(doc, {
        surface: appearance.surface || undefined,
        accent: appearance.accent || undefined,
      });
      triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), slug + '.html');
      toast('Exported standalone printable HTML (' + slug + '.html).');
      return;
    }

    setExportBusy(format);
    try {
      const response = await fetch('/smartnotes/export', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          document: doc,
          format,
          ...(selectedStyleId ? { style: selectedStyleId } : {}),
          theme: appearance.palette,
          ...(appearance.surface || appearance.design || appearance.accent
            ? {
                appearance: {
                  ...(appearance.surface ? { surface: appearance.surface } : {}),
                  ...(appearance.design ? { design: appearance.design } : {}),
                  ...(appearance.accent ? { accent: appearance.accent } : {}),
                },
              }
            : {}),
        }),
      });
      if (!response.ok) throw new Error('Export failed');
      const blob = await response.blob();
      triggerBlobDownload(blob, slug + '.' + format);
      toast('Exported ' + format.toUpperCase() + ' (' + slug + '.' + format + ').');
    } catch {
      toast('Could not export ' + format.toUpperCase() + '. Try again.');
    } finally {
      setExportBusy(null);
    }
  }

  useEffect(() => {
    setSavedStamp('Saved');
  }, [doc.updatedAt]);

  useEffect(() => {
    const handleMouseUp = () => {
      const container = previewContainerRef.current;
      if (!container) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.anchorNode || !container.contains(sel.anchorNode)) return;
      const text = sel.toString().trim();
      if (text.length >= 4) {
        setHighlightedText({ blockId: doc.blocks[0]?.id ?? 'reader', text: text.slice(0, 1200) });
      }
    };
    document.addEventListener('mouseup', handleMouseUp);
    return () => document.removeEventListener('mouseup', handleMouseUp);
  }, [doc.blocks]);

  function syncActiveFormatsFromSelection(el: HTMLTextAreaElement) {
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = el.value.slice(start, end);
    const around = el.value.slice(Math.max(0, start - 3), Math.min(el.value.length, end + 4));
    setActiveFormats({
      bold: /^\*\*.*\*\*$/.test(selected) || (around.includes('**') && selected.length > 0),
      italic: /^\*[^*].*\*$/.test(selected),
      underline: /^<u>.*<\/u>$/.test(selected),
      code: /^\`.*\`$/.test(selected),
      math: /^\$.*\$$/.test(selected),
      link: /^\[.*\]\(.*\)$/.test(selected),
    });
  }

  function applyInlineFormat(format: InlineFormatKey) {
    const target = focusedEditorRef.current;
    const fallbackBlock =
      (target ? doc.blocks.find(b => b.id === target.blockId) : null) ??
      doc.blocks.find(b => b.type === 'paragraph' || b.type === 'callout' || b.type === 'collapsible');

    if (!fallbackBlock) {
      toast('Select text inside a paragraph, callout, or toggle block to format.');
      return;
    }

    const wrappers: Record<InlineFormatKey, [string, string, string]> = {
      bold: ['**', '**', 'bold text'],
      italic: ['*', '*', 'italic text'],
      underline: ['<u>', '</u>', 'underlined'],
      code: ['`', '`', 'code'],
      math: ['$', '$', 'x^2'],
      link: ['[', '](https://)', 'link text'],
    };
    const [open, close, placeholder] = wrappers[format];

    const el = target && target.blockId === fallbackBlock.id ? target.el : null;
    const currentText =
      fallbackBlock.type === 'paragraph' || fallbackBlock.type === 'callout'
        ? fallbackBlock.text
        : fallbackBlock.type === 'collapsible'
          ? fallbackBlock.body
          : '';

    const start = el ? el.selectionStart ?? currentText.length : currentText.length;
    const end = el ? el.selectionEnd ?? currentText.length : currentText.length;
    const picked = currentText.slice(start, end);
    const alreadyWrapped = picked.startsWith(open) && picked.endsWith(close) && picked.length >= open.length + close.length;
    const replacement = alreadyWrapped
      ? picked.slice(open.length, picked.length - close.length)
      : open + (picked || placeholder) + close;
    const nextText = currentText.slice(0, start) + replacement + currentText.slice(end);

    updateBlock(fallbackBlock.id, b => {
      if (b.type === 'paragraph' || b.type === 'callout') return { ...b, text: nextText };
      if (b.type === 'collapsible') return { ...b, body: nextText };
      return b;
    });

    setActiveFormats(prev => ({ ...prev, [format]: !alreadyWrapped }));

    if (el) {
      requestAnimationFrame(() => {
        el.focus();
        const nextStart = alreadyWrapped ? start : start + open.length;
        const nextEnd = nextStart + (picked ? (alreadyWrapped ? replacement.length : picked.length) : placeholder.length);
        try {
          el.setSelectionRange(nextStart, nextEnd);
        } catch {}
      });
    }
  }

  function applyBlockMode(mode: BlockAlignKey) {
    setActiveBlockMode(mode);
    const focused = focusedEditorRef.current;
    const keyMap: Record<BlockAlignKey, string> = {
      paragraph: 'paragraph',
      heading: 'h2',
      list: 'bullet_list',
      callout: 'callout',
    };
    const specKey = keyMap[mode];
    if (focused) {
      const blk = doc.blocks.find(b => b.id === focused.blockId);
      if (blk) {
        turnBlockInto(blk, specKey);
        return;
      }
    }
    const spec = BLOCK_INSERT_CATALOG.find(item => item.key === specKey);
    if (spec) insertBlockAt(doc.blocks.length, spec.create());
  }

  async function runSelectionCompanion(kind: SelectionActionKind, text: string, signal: AbortSignal): Promise<string> {
    const question =
      kind === 'explain'
        ? 'Explain this study note passage clearly with intuition and any key caveat:\n\n' + text
        : 'Summarize this study note passage in 2 to 3 concise, high-retention bullet points:\n\n' + text;
    const response = await fetch('/api/companion/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        question,
        documentText: serializeDocumentToPlainNotes(doc) || text,
        documentTitle: doc.title || 'SmartNotes',
        topic: doc.title || 'SmartNotes',
      }),
    });
    const data = await response.json().catch(() => null) as { ok?: boolean; error?: string; companion?: { answer?: string } } | null;
    if (!response.ok || !data?.ok || !data.companion?.answer) {
      throw new Error(data?.error || 'Configure an AI provider in Settings to run live Explain / Summarize.');
    }
    return data.companion.answer;
  }

  function insertSelectionResult(kind: SelectionActionKind, resultText: string) {
    const targetId = highlightedText?.blockId;
    const targetIdx = targetId ? doc.blocks.findIndex(b => b.id === targetId) : doc.blocks.length - 1;
    const newBlock: SmartNotesBlock = {
      id: makeBlockId('cal'),
      type: 'callout',
      tone: kind === 'explain' ? 'idea' : 'tip',
      label: kind === 'explain' ? 'AI Explanation' : 'AI Summary',
      text: resultText.slice(0, 3500),
    };
    insertBlockAt((targetIdx >= 0 ? targetIdx : doc.blocks.length - 1) + 1, newBlock);
    setHighlightedText(null);
    toast(kind === 'explain' ? 'Inserted explanation callout.' : 'Inserted summary callout.');
  }

  const slashMatches = useMemo(() => {
    if (!slashState) return [];
    const q = slashState.query.toLowerCase();
    return BLOCK_INSERT_CATALOG.filter(
      spec =>
        !q ||
        spec.slash.slice(1).includes(q) ||
        spec.label.toLowerCase().includes(q) ||
        spec.key.toLowerCase().includes(q),
    );
  }, [slashState]);

  function handleParagraphKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, block: Extract<SmartNotesBlock, { type: 'paragraph' }>) {
    if (!slashState || slashState.blockId !== block.id || !slashMatches.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSlashState(s => (s ? { ...s, index: (s.index + 1) % slashMatches.length } : null));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSlashState(s => (s ? { ...s, index: (s.index - 1 + slashMatches.length) % slashMatches.length } : null));
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      const chosen = slashMatches[slashState.index] ?? slashMatches[0];
      if (chosen) {
        const fresh = chosen.create();
        updateBlock(block.id, () => ({ ...fresh, id: block.id }));
        setSlashState(null);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setSlashState(null);
    }
  }

  const allTemplates = useMemo(
    () => [...BUILTIN_SMARTNOTES_TEMPLATES, ...customTemplates],
    [customTemplates],
  );

  const selectedBlocksList = useMemo(
    () => doc.blocks.filter(b => selectedIds.has(b.id)),
    [doc.blocks, selectedIds],
  );

  const pillAccent = sn.pillBtn + ' ' + sn.pillBtnAccent;

  const editorCanvas = (
    <div className={sn.blockStack}>
      <header className="sn-doc-header">
        <div className="sn-doc-meta">
          <span className="sn-doc-kicker">
            {STUDY_FORMATS.find(f => f.id === doc.studyFormat)?.label ?? 'Study Guide'}
          </span>
          <div className="sn-doc-meta-actions">
            {hasPlainNotes && onImportPlainNotes && (
              <button type="button" className="sn-text-action" onClick={onImportPlainNotes}>
                Import plain notes
              </button>
            )}
            <button
              type="button"
              className="sn-text-action"
              aria-pressed={drawer === 'glossary'}
              onClick={() => setDrawer(d => (d === 'glossary' ? null : 'glossary'))}
            >
              Glossary {doc.glossary.length}
            </button>
            <button
              type="button"
              className="sn-text-action"
              aria-pressed={drawer === 'footnotes'}
              onClick={() => setDrawer(d => (d === 'footnotes' ? null : 'footnotes'))}
            >
              Footnotes {doc.footnotes.length}
            </button>
          </div>
        </div>

        <input
          type="text"
          className={sn.titleInput}
          value={doc.title}
          maxLength={240}
          aria-label="Notes document title"
          placeholder="Untitled SmartNotes Guide…"
          onChange={event => commitDoc({ title: event.target.value })}
        />

        <input
          type="text"
          className="sn-doc-subtitle"
          value={doc.subtitle}
          maxLength={320}
          aria-label="Document subtitle"
          placeholder="Optional subtitle, course code, or exam unit…"
          onChange={event => commitDoc({ subtitle: event.target.value })}
        />

        <label className="sn-doc-summary">
          <span className="sn-doc-summary-label">
            {doc.studyFormat === 'cornell' ? 'Cornell summary footer' : 'Overview'}
          </span>
          <textarea
            rows={2}
            value={doc.summary}
            maxLength={4000}
            placeholder={
              doc.studyFormat === 'cornell'
                ? 'Synthesize the overarching cause-and-effect takeaway for your Cornell Summary footer…'
                : 'Concise overview (supports inline $LaTeX$ math and [1] footnotes)…'
            }
            onSelect={event => {
              const el = event.currentTarget;
              const sub = el.value.slice(el.selectionStart, el.selectionEnd).trim();
              if (sub.length >= 4) setHighlightedText({ blockId: doc.blocks[0]?.id ?? 'summary', text: sub });
            }}
            onChange={event => commitDoc({ summary: event.target.value })}
          />
        </label>
      </header>

      {drawer === 'glossary' && (
        <section className={sn.drawer} aria-label="Glossary editor">
          <div className={sn.rowBetween}>
            <strong>Glossary & Precision Definitions ({doc.glossary.length})</strong>
            <div className={sn.rowWrap}>
              <button
                type="button"
                className={sn.pillBtn}
                onClick={() =>
                  commitDoc({
                    glossary: [...doc.glossary, { id: makeBlockId('trm'), term: 'New Term', definition: 'Definition…', formula: '' }],
                  })
                }
              >
                <Icon name="plus" size={13} /> Add term
              </button>
              <button type="button" className={sn.iconBtn} onClick={() => setDrawer(null)} aria-label="Close glossary editor">
                <Icon name="close" size={14} />
              </button>
            </div>
          </div>
          {doc.glossary.length === 0 && <p className="sn-hint">No glossary terms yet. Add key concepts and optional formulas.</p>}
          {doc.glossary.map(item => (
            <div key={item.id} className={sn.blockCard}>
              <div className={sn.rowWrap}>
                <input
                  type="text"
                  style={{ flex: '1 1 150px' }}
                  value={item.term}
                  placeholder="Term"
                  onChange={e =>
                    commitDoc({
                      glossary: doc.glossary.map(g => (g.id === item.id ? { ...g, term: e.target.value } : g)),
                    })
                  }
                />
                <input
                  type="text"
                  style={{ flex: '1 1 140px', fontFamily: 'var(--mono, monospace)' }}
                  value={item.formula ?? ''}
                  placeholder="Optional LaTeX (e.g. dS >= 0)"
                  onChange={e =>
                    commitDoc({
                      glossary: doc.glossary.map(g => (g.id === item.id ? { ...g, formula: e.target.value } : g)),
                    })
                  }
                />
                <button
                  type="button"
                  className={sn.iconBtn}
                  onClick={() => commitDoc({ glossary: doc.glossary.filter(g => g.id !== item.id) })}
                  aria-label="Remove glossary term"
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
              <textarea
                rows={2}
                value={item.definition}
                placeholder="Clear definition…"
                onChange={e =>
                  commitDoc({
                    glossary: doc.glossary.map(g => (g.id === item.id ? { ...g, definition: e.target.value } : g)),
                  })
                }
              />
            </div>
          ))}
        </section>
      )}

      {drawer === 'footnotes' && (
        <section className={sn.drawer} aria-label="Source-linked footnotes editor">
          <div className={sn.rowBetween}>
            <strong>Source-Linked Footnotes ({doc.footnotes.length})</strong>
            <div className={sn.rowWrap}>
              <button
                type="button"
                className={sn.pillBtn}
                onClick={() => {
                  const nextNum = doc.footnotes.reduce((m, f) => Math.max(m, f.number), 0) + 1;
                  commitDoc({
                    footnotes: [
                      ...doc.footnotes,
                      { id: makeBlockId('fn'), number: nextNum, title: 'Source ' + nextNum, pageLabel: 'p. 1', url: '', excerpt: '' },
                    ],
                  });
                }}
              >
                <Icon name="plus" size={13} /> Add footnote
              </button>
              <button type="button" className={sn.iconBtn} onClick={() => setDrawer(null)} aria-label="Close footnotes editor">
                <Icon name="close" size={14} />
              </button>
            </div>
          </div>
          <p className="sn-hint">
            Cite any source inside a block using <code>[1]</code>, <code>[2]</code>, etc. Notebook sources used during AI generation automatically populate here with page anchors and excerpts.
          </p>
          {doc.footnotes.map(fn => (
            <div key={fn.id} className={sn.blockCard}>
              <div className={sn.rowBetween}>
                <span className={sn.badge}>[{fn.number}]{fn.citationId ? ' · ' + fn.citationId : ''}</span>
                <div className={sn.rowWrap}>
                  <button
                    type="button"
                    className={sn.iconBtn}
                    onClick={() => {
                      void navigator.clipboard?.writeText('[' + fn.number + ']');
                      toast('Copied citation [' + fn.number + '] to clipboard.');
                    }}
                  >
                    <Icon name="copy" size={12} /> Copy [{fn.number}]
                  </button>
                  <button
                    type="button"
                    className={sn.iconBtn}
                    onClick={() => commitDoc({ footnotes: doc.footnotes.filter(f => f.id !== fn.id) })}
                    aria-label="Delete footnote"
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </div>
              <div className={sn.rowWrap}>
                <input
                  type="text"
                  style={{ flex: '2 1 180px' }}
                  value={fn.title}
                  placeholder="Source filename or article title"
                  onChange={e =>
                    commitDoc({
                      footnotes: doc.footnotes.map(f => (f.id === fn.id ? { ...f, title: e.target.value } : f)),
                    })
                  }
                />
                <input
                  type="text"
                  style={{ flex: '1 1 90px' }}
                  value={fn.pageLabel ?? ''}
                  placeholder="Page (e.g. p. 14)"
                  onChange={e =>
                    commitDoc({
                      footnotes: doc.footnotes.map(f => (f.id === fn.id ? { ...f, pageLabel: e.target.value } : f)),
                    })
                  }
                />
              </div>
              <input
                type="url"
                value={fn.url ?? ''}
                placeholder="Evidence link (https://…)"
                onChange={e =>
                  commitDoc({
                    footnotes: doc.footnotes.map(f => (f.id === fn.id ? { ...f, url: e.target.value } : f)),
                  })
                }
              />
              <textarea
                rows={2}
                value={fn.excerpt ?? ''}
                placeholder="Supporting excerpt or evidence quote…"
                onChange={e =>
                  commitDoc({
                    footnotes: doc.footnotes.map(f => (f.id === fn.id ? { ...f, excerpt: e.target.value } : f)),
                  })
                }
              />
            </div>
          ))}
        </section>
      )}

      {selectedBlocksList.length > 0 && (
        <div className={sn.drawer}>
          <div className={sn.rowBetween}>
            <span>
              <strong>{selectedBlocksList.length}</strong> {selectedBlocksList.length === 1 ? 'block' : 'blocks'} selected
            </span>
            <div className={sn.rowWrap}>
              <button
                type="button"
                className={pillAccent}
                onClick={() => openFlashcardsForBlocks(selectedBlocksList)}
              >
                <Icon name="card" size={14} /> Convert {selectedBlocksList.length} to Flashcards
              </button>
              <button type="button" className={sn.pillBtn} onClick={() => setSelectedIds(new Set())}>
                Clear selection
              </button>
            </div>
          </div>
        </div>
      )}

      {doc.blocks.map((block, index) => {
        if (hiddenIds.has(block.id)) return null;
        const isSelected = selectedIds.has(block.id);
        const isDragOver = dragOverId === block.id && dragSourceId !== block.id;
        const foldedCount = foldedCounts.get(block.id) ?? 0;

        return (
          <div
            key={block.id}
            ref={el => registerBlockRef(block.id, el)}
            className={[
              sn.blockCard,
              isSelected ? sn.blockCardSelected : '',
              isDragOver ? sn.blockCardDragOver : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onDragOver={event => {
              if (!dragSourceId) return;
              event.preventDefault();
              if (dragOverId !== block.id) setDragOverId(block.id);
            }}
            onDragLeave={() => {
              if (dragOverId === block.id) setDragOverId(null);
            }}
            onDrop={event => {
              event.preventDefault();
              if (dragSourceId) reorderBlockOnDrop(dragSourceId, block.id);
              setDragSourceId(null);
              setDragOverId(null);
            }}
          >
            <div className={sn.blockToolbar}>
              <div className={sn.rowWrap}>
                <input
                  type="checkbox"
                  checked={isSelected}
                  aria-label={'Select block ' + (index + 1)}
                  onChange={event => {
                    setSelectedIds(prev => {
                      const next = new Set(prev);
                      if (event.target.checked) next.add(block.id);
                      else next.delete(block.id);
                      return next;
                    });
                  }}
                />
                <span
                  className={sn.dragHandle}
                  draggable
                  title="Drag to reorder block"
                  onDragStart={event => {
                    setDragSourceId(block.id);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', block.id);
                  }}
                  onDragEnd={() => {
                    setDragSourceId(null);
                    setDragOverId(null);
                  }}
                >
                  ⋮⋮
                </span>
                <select
                  className={sn.compactSelect}
                  aria-label="Block type"
                  value={
                    block.type === 'heading'
                      ? 'h' + block.level
                      : block.type === 'list'
                        ? block.style === 'checklist'
                          ? 'checklist'
                          : 'bullet'
                        : block.type === 'component'
                          ? 'component'
                          : block.type
                  }
                  onChange={event => {
                    if (event.target.value !== 'component') turnBlockInto(block, event.target.value);
                  }}
                >
                  {BLOCK_INSERT_CATALOG.map(spec => (
                    <option key={spec.key} value={spec.key}>
                      {spec.badge} {spec.label}
                    </option>
                  ))}
                  {block.type === 'component' && <option value="component">✦ Recipe ({block.name})</option>}
                </select>

                {block.type === 'heading' && (
                  <button
                    type="button"
                    className={sn.iconBtn}
                    aria-expanded={!block.collapsed}
                    title={block.collapsed ? 'Expand folded section' : 'Collapse section under this heading'}
                    onClick={() =>
                      updateBlock(block.id, b =>
                        b.type === 'heading' ? { ...b, collapsed: !b.collapsed } : b,
                      )
                    }
                  >
                    {block.collapsed ? '▸ Expand (' + foldedCount + ')' : '▾ Fold'}
                  </button>
                )}
              </div>

              <div className={sn.rowWrap}>
                <button
                  type="button"
                  className={sn.iconBtn}
                  disabled={index === 0}
                  title="Move block up"
                  aria-label="Move block up"
                  onClick={() => moveBlock(block.id, -1)}
                >
                  <Icon name="up" size={13} />
                </button>
                <button
                  type="button"
                  className={sn.iconBtn}
                  disabled={index === doc.blocks.length - 1}
                  title="Move block down"
                  aria-label="Move block down"
                  onClick={() => moveBlock(block.id, 1)}
                >
                  <Icon name="down" size={13} />
                </button>
                <button
                  type="button"
                  className={sn.iconBtn}
                  title={
                    highlightedText?.blockId === block.id && highlightedText.text
                      ? 'Convert highlighted text to Flashcard'
                      : 'Convert block to Flashcards'
                  }
                  onClick={() =>
                    openFlashcardsForBlocks(
                      [block],
                      highlightedText?.blockId === block.id ? highlightedText.text : undefined,
                    )
                  }
                >
                  <Icon name="card" size={13} />
                  <span>{highlightedText?.blockId === block.id && highlightedText.text ? 'Selection → Card' : 'To Card'}</span>
                </button>
                <button
                  type="button"
                  className={sn.iconBtn}
                  title="Insert block below"
                  aria-label="Insert block below"
                  onClick={() => setInsertMenuAfterId(cur => (cur === block.id ? null : block.id))}
                >
                  <Icon name="plus" size={13} />
                </button>
                <button
                  type="button"
                  className={sn.iconBtn}
                  title="Duplicate block"
                  aria-label="Duplicate block"
                  onClick={() => duplicateBlock(block.id)}
                >
                  <Icon name="copy" size={13} />
                </button>
                <button
                  type="button"
                  className={sn.iconBtn}
                  title="Delete block"
                  aria-label="Delete block"
                  onClick={() => deleteBlock(block.id)}
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
            </div>

            {block.type === 'heading' && (
              <div style={{ display: 'grid', gap: '7px' }}>
                <input
                  type="text"
                  value={block.text}
                  maxLength={240}
                  placeholder={'Heading ' + block.level + ' title…'}
                  style={{
                    fontWeight: 650,
                    fontSize: block.level === 1 ? '1.1rem' : block.level === 2 ? '0.98rem' : '0.9rem',
                  }}
                  onChange={event =>
                    updateBlock(block.id, b => (b.type === 'heading' ? { ...b, text: event.target.value } : b))
                  }
                />
                {doc.studyFormat === 'cornell' && (
                  <input
                    type="text"
                    value={block.cue ?? ''}
                    maxLength={240}
                    placeholder="Cornell Cue Column prompt / recall question for this section…"
                    style={{ borderColor: 'var(--lm-line)', color: 'var(--lm-ink-soft)', fontSize: '0.82rem' }}
                    onChange={event =>
                      updateBlock(block.id, b => (b.type === 'heading' ? { ...b, cue: event.target.value } : b))
                    }
                  />
                )}
              </div>
            )}

            {block.type === 'paragraph' && (
              <div style={{ display: 'grid', gap: '7px' }}>
                <textarea
                  rows={3}
                  value={block.text}
                  maxLength={6000}
                  placeholder="Write notes, inline $LaTeX$ math (e.g. $E = mc^2$), or type / for block commands…"
                  onFocus={event => {
                    focusedEditorRef.current = { blockId: block.id, el: event.currentTarget };
                    setActiveBlockMode('paragraph');
                    syncActiveFormatsFromSelection(event.currentTarget);
                  }}
                  onKeyDown={event => handleParagraphKeyDown(event, block)}
                  onSelect={event => {
                    const el = event.currentTarget;
                    focusedEditorRef.current = { blockId: block.id, el };
                    syncActiveFormatsFromSelection(el);
                    const sub = el.value.slice(el.selectionStart, el.selectionEnd).trim();
                    if (sub.length >= 4) setHighlightedText({ blockId: block.id, text: sub });
                    else if (highlightedText?.blockId === block.id) setHighlightedText(null);
                  }}
                  onChange={event => {
                    const val = event.target.value;
                    updateBlock(block.id, b => (b.type === 'paragraph' ? { ...b, text: val } : b));
                    const slashMatch = val.match(/^\/([a-z0-9]*)$/i);
                    if (slashMatch) {
                      setSlashState({ blockId: block.id, query: slashMatch[1], index: 0 });
                    } else if (slashState?.blockId === block.id) {
                      setSlashState(null);
                    }
                  }}
                />

                {slashState?.blockId === block.id && slashMatches.length > 0 && (
                  <div className={sn.slashMenu} role="listbox" aria-label="Slash block commands">
                    {slashMatches.map((spec, sIdx) => (
                      <button
                        key={spec.key}
                        type="button"
                        role="option"
                        aria-selected={sIdx === slashState.index}
                        className={sn.slashItem + (sIdx === slashState.index ? ' ' + sn.slashItemActive : '')}
                        onClick={() => {
                          const fresh = spec.create();
                          updateBlock(block.id, () => ({ ...fresh, id: block.id }));
                          setSlashState(null);
                        }}
                      >
                        <span>
                          <strong style={{ marginRight: '8px', color: 'var(--lm-ink)' }}>{spec.badge}</strong>
                          <strong>{spec.label}</strong>
                          <small style={{ marginLeft: '8px', color: 'var(--lm-ink-faint)' }}>{spec.description}</small>
                        </span>
                        <code style={{ fontSize: '11px', color: 'var(--lm-ink-faint)' }}>{spec.slash}</code>
                      </button>
                    ))}
                  </div>
                )}

                {/\$|\\\(|\\\[|\[\^?\d+\]|\[E\d{2}\]/.test(block.text) && (
                  <div
                    style={{
                      padding: '8px 11px',
                      borderRadius: '8px',
                      border: '1px solid var(--lm-line)',
                      background: 'transparent',
                      fontSize: '0.85rem',
                      lineHeight: 1.55,
                    }}
                  >
                    <small style={{ display: 'block', color: 'var(--lm-ink-faint)', fontSize: '10.5px', marginBottom: '3px', fontFamily: 'var(--mono, monospace)' }}>
                      LIVE MATH & CITATION PREVIEW
                    </small>
                    <RichInlineText text={block.text} footnotes={doc.footnotes} />
                  </div>
                )}
              </div>
            )}

            {block.type === 'equation' && (
              <div style={{ display: 'grid', gap: '9px' }}>
                <div className={sn.rowWrap}>
                  <input
                    type="text"
                    style={{ flex: '1 1 200px' }}
                    value={block.label ?? ''}
                    maxLength={140}
                    placeholder="Equation name / number (e.g. (1) Carnot Efficiency)"
                    onChange={e =>
                      updateBlock(block.id, b => (b.type === 'equation' ? { ...b, label: e.target.value } : b))
                    }
                  />
                </div>

                <div className={sn.snippetRow} role="group" aria-label="Insert LaTeX math construct">
                  {MATH_SNIPPETS.map(snip => (
                    <button
                      key={snip.id}
                      type="button"
                      className={sn.snippetChip}
                      title={'Insert ' + snip.label + ': ' + snip.latex}
                      onClick={() =>
                        updateBlock(block.id, b =>
                          b.type === 'equation'
                            ? { ...b, latex: (b.latex ? b.latex + ' ' + snip.latex : snip.latex).slice(0, 4000) }
                            : b,
                        )
                      }
                    >
                      <strong>{snip.preview}</strong>
                      <span>{snip.label}</span>
                    </button>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={block.latex}
                  maxLength={4000}
                  aria-label="LaTeX equation input"
                  placeholder="e.g. \eta = 1 - \frac{T_C}{T_H}"
                  style={{ fontFamily: 'var(--mono, monospace)', fontSize: '0.85rem' }}
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'equation' ? { ...b, latex: e.target.value } : b))
                  }
                />

                <div className={sn.eqPreviewBox} aria-live="polite">
                  {block.latex.trim() ? (
                    <MathView latex={block.latex} display />
                  ) : (
                    <span className="sn-hint">Live mathematical preview renders here…</span>
                  )}
                </div>

                <input
                  type="text"
                  value={block.notes ?? ''}
                  maxLength={1200}
                  placeholder="Domain conditions, assumptions, or limiting cases…"
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'equation' ? { ...b, notes: e.target.value } : b))
                  }
                />

                <div style={{ display: 'grid', gap: '6px' }}>
                  <div className={sn.rowBetween}>
                    <small>Variables & Units ({block.variables?.length ?? 0})</small>
                    <button
                      type="button"
                      className={sn.iconBtn}
                      onClick={() =>
                        updateBlock(block.id, b =>
                          b.type === 'equation'
                            ? {
                                ...b,
                                variables: [...(b.variables ?? []), { symbol: 'x', meaning: 'Quantity', unit: 'SI' }],
                              }
                            : b,
                        )
                      }
                    >
                      <Icon name="plus" size={12} /> Add variable
                    </button>
                  </div>
                  {(block.variables ?? []).map((v, vIdx) => (
                    <div key={vIdx} className={sn.rowWrap}>
                      <input
                        type="text"
                        style={{ flex: '0 1 95px', fontFamily: 'var(--mono, monospace)' }}
                        value={v.symbol}
                        placeholder="Symbol"
                        onChange={e =>
                          updateBlock(block.id, b =>
                            b.type === 'equation'
                              ? {
                                  ...b,
                                  variables: (b.variables ?? []).map((item, i) =>
                                    i === vIdx ? { ...item, symbol: e.target.value } : item,
                                  ),
                                }
                              : b,
                          )
                        }
                      />
                      <input
                        type="text"
                        style={{ flex: '2 1 160px' }}
                        value={v.meaning}
                        placeholder="Physical / mathematical meaning"
                        onChange={e =>
                          updateBlock(block.id, b =>
                            b.type === 'equation'
                              ? {
                                  ...b,
                                  variables: (b.variables ?? []).map((item, i) =>
                                    i === vIdx ? { ...item, meaning: e.target.value } : item,
                                  ),
                                }
                              : b,
                          )
                        }
                      />
                      <input
                        type="text"
                        style={{ flex: '0 1 95px' }}
                        value={v.unit ?? ''}
                        placeholder="Unit (e.g. J/K)"
                        onChange={e =>
                          updateBlock(block.id, b =>
                            b.type === 'equation'
                              ? {
                                  ...b,
                                  variables: (b.variables ?? []).map((item, i) =>
                                    i === vIdx ? { ...item, unit: e.target.value } : item,
                                  ),
                                }
                              : b,
                          )
                        }
                      />
                      <button
                        type="button"
                        className={sn.iconBtn}
                        aria-label="Remove variable"
                        onClick={() =>
                          updateBlock(block.id, b =>
                            b.type === 'equation'
                              ? { ...b, variables: (b.variables ?? []).filter((_, i) => i !== vIdx) }
                              : b,
                          )
                        }
                      >
                        <Icon name="close" size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {block.type === 'callout' && (
              <div style={{ display: 'grid', gap: '7px' }}>
                <div className={sn.rowWrap}>
                  <select
                    className={sn.compactSelect}
                    aria-label="Callout tone"
                    value={block.tone}
                    onChange={e =>
                      updateBlock(block.id, b =>
                        b.type === 'callout' ? { ...b, tone: e.target.value as CalloutTone } : b,
                      )
                    }
                  >
                    {CALLOUT_TONES.map(t => (
                      <option key={t} value={t}>
                        {t[0].toUpperCase() + t.slice(1)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    style={{ flex: '1 1 180px' }}
                    value={block.label}
                    maxLength={120}
                    placeholder="Callout heading (e.g. Exam Trap, Key Theorem, Mnemonic)"
                    onChange={e =>
                      updateBlock(block.id, b => (b.type === 'callout' ? { ...b, label: e.target.value } : b))
                    }
                  />
                </div>
                <textarea
                  rows={2}
                  value={block.text}
                  maxLength={3500}
                  placeholder="Callout body (supports inline $LaTeX$ and [1] footnotes)…"
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'callout' ? { ...b, text: e.target.value } : b))
                  }
                />
              </div>
            )}

            {block.type === 'list' && (
              <div style={{ display: 'grid', gap: '7px' }}>
                <div className={sn.rowWrap}>
                  <select
                    className={sn.compactSelect}
                    aria-label="List style"
                    value={block.style}
                    onChange={e =>
                      updateBlock(block.id, b =>
                        b.type === 'list'
                          ? { ...b, style: e.target.value as 'bullet' | 'numbered' | 'checklist' }
                          : b,
                      )
                    }
                  >
                    <option value="bullet">• Bullet list</option>
                    <option value="numbered">1. Numbered list</option>
                    <option value="checklist">✓ Checklist</option>
                  </select>
                  <input
                    type="text"
                    style={{ flex: '1 1 180px' }}
                    value={block.title}
                    maxLength={180}
                    placeholder="Optional list heading…"
                    onChange={e =>
                      updateBlock(block.id, b => (b.type === 'list' ? { ...b, title: e.target.value } : b))
                    }
                  />
                </div>

                {block.items.map((item, itemIdx) => (
                  <div key={item.id} className={sn.rowWrap}>
                    {block.style === 'checklist' ? (
                      <input
                        type="checkbox"
                        checked={Boolean(item.checked)}
                        onChange={e =>
                          updateBlock(block.id, b =>
                            b.type === 'list'
                              ? {
                                  ...b,
                                  items: b.items.map(it =>
                                    it.id === item.id ? { ...it, checked: e.target.checked } : it,
                                  ),
                                }
                              : b,
                          )
                        }
                      />
                    ) : (
                      <span style={{ color: 'var(--lm-ink-faint)', fontFamily: 'var(--mono, monospace)', fontSize: '12px', minWidth: '18px' }}>
                        {block.style === 'numbered' ? (itemIdx + 1) + '.' : '•'}
                      </span>
                    )}
                    <input
                      type="text"
                      style={{ flex: 1 }}
                      value={item.text}
                      maxLength={1200}
                      placeholder="List item (press Enter to add next)…"
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          updateBlock(block.id, b => {
                            if (b.type !== 'list') return b;
                            const nextItems = [...b.items];
                            nextItems.splice(itemIdx + 1, 0, {
                              id: makeBlockId('li'),
                              text: '',
                              ...(b.style === 'checklist' ? { checked: false } : {}),
                            });
                            return { ...b, items: nextItems };
                          });
                        } else if (e.key === 'Backspace' && !item.text && block.items.length > 1) {
                          e.preventDefault();
                          updateBlock(block.id, b =>
                            b.type === 'list' ? { ...b, items: b.items.filter(it => it.id !== item.id) } : b,
                          );
                        }
                      }}
                      onChange={e =>
                        updateBlock(block.id, b =>
                          b.type === 'list'
                            ? {
                                ...b,
                                items: b.items.map(it =>
                                  it.id === item.id ? { ...it, text: e.target.value } : it,
                                ),
                              }
                            : b,
                        )
                      }
                    />
                    {block.items.length > 1 && (
                      <button
                        type="button"
                        className={sn.iconBtn}
                        aria-label="Remove list item"
                        onClick={() =>
                          updateBlock(block.id, b =>
                            b.type === 'list' ? { ...b, items: b.items.filter(it => it.id !== item.id) } : b,
                          )
                        }
                      >
                        <Icon name="close" size={12} />
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  className={sn.pillBtn}
                  style={{ justifySelf: 'start' }}
                  onClick={() =>
                    updateBlock(block.id, b =>
                      b.type === 'list'
                        ? {
                            ...b,
                            items: [
                              ...b.items,
                              { id: makeBlockId('li'), text: '', ...(b.style === 'checklist' ? { checked: false } : {}) },
                            ],
                          }
                        : b,
                    )
                  }
                >
                  <Icon name="plus" size={13} /> Add item
                </button>
              </div>
            )}

            {block.type === 'table' && (
              <div style={{ display: 'grid', gap: '8px' }}>
                <div className={sn.rowBetween}>
                  <input
                    type="text"
                    style={{ flex: '1 1 200px' }}
                    value={block.caption ?? ''}
                    maxLength={240}
                    placeholder="Optional table caption…"
                    onChange={e =>
                      updateBlock(block.id, b => (b.type === 'table' ? { ...b, caption: e.target.value } : b))
                    }
                  />
                  <div className={sn.rowWrap}>
                    <button
                      type="button"
                      className={sn.iconBtn}
                      disabled={block.columns.length >= 8}
                      onClick={() =>
                        updateBlock(block.id, b =>
                          b.type === 'table'
                            ? {
                                ...b,
                                columns: [...b.columns, 'Col ' + (b.columns.length + 1)],
                                rows: b.rows.map(r => [...r, '']),
                              }
                            : b,
                        )
                      }
                    >
                      + Col
                    </button>
                    <button
                      type="button"
                      className={sn.iconBtn}
                      disabled={block.columns.length <= 2}
                      onClick={() =>
                        updateBlock(block.id, b =>
                          b.type === 'table'
                            ? {
                                ...b,
                                columns: b.columns.slice(0, -1),
                                rows: b.rows.map(r => r.slice(0, -1)),
                              }
                            : b,
                        )
                      }
                    >
                      − Col
                    </button>
                    <button
                      type="button"
                      className={sn.iconBtn}
                      disabled={block.rows.length >= 30}
                      onClick={() =>
                        updateBlock(block.id, b =>
                          b.type === 'table'
                            ? { ...b, rows: [...b.rows, Array.from({ length: b.columns.length }, () => '')] }
                            : b,
                        )
                      }
                    >
                      + Row
                    </button>
                  </div>
                </div>
                <div className={sn.tableEditWrap}>
                  <table className={sn.tableEdit}>
                    <thead>
                      <tr>
                        {block.columns.map((col, cIdx) => (
                          <th key={cIdx} className={sn.tableCell}>
                            <input
                              type="text"
                              value={col}
                              style={{ fontWeight: 650 }}
                              onChange={e =>
                                updateBlock(block.id, b =>
                                  b.type === 'table'
                                    ? {
                                        ...b,
                                        columns: b.columns.map((c, idx) => (idx === cIdx ? e.target.value : c)),
                                      }
                                    : b,
                                )
                              }
                            />
                          </th>
                        ))}
                        <th className={sn.tableCell} style={{ width: '34px' }} />
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {block.columns.map((_, cIdx) => (
                            <td key={cIdx} className={sn.tableCell}>
                              <input
                                type="text"
                                value={row[cIdx] ?? ''}
                                onChange={e =>
                                  updateBlock(block.id, b =>
                                    b.type === 'table'
                                      ? {
                                          ...b,
                                          rows: b.rows.map((r, ri) =>
                                            ri === rIdx
                                              ? Array.from({ length: b.columns.length }, (_, ci) =>
                                                  ci === cIdx ? e.target.value : (r[ci] ?? ''),
                                                )
                                              : r,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                              />
                            </td>
                          ))}
                          <td className={sn.tableCell}>
                            {block.rows.length > 1 && (
                              <button
                                type="button"
                                className={sn.iconBtn}
                                aria-label="Remove table row"
                                onClick={() =>
                                  updateBlock(block.id, b =>
                                    b.type === 'table' ? { ...b, rows: b.rows.filter((_, ri) => ri !== rIdx) } : b,
                                  )
                                }
                              >
                                <Icon name="close" size={11} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {block.type === 'code' && (
              <div style={{ display: 'grid', gap: '7px' }}>
                <div className={sn.rowWrap}>
                  <select
                    className={sn.compactSelect}
                    aria-label="Code language"
                    value={block.language}
                    onChange={e =>
                      updateBlock(block.id, b => (b.type === 'code' ? { ...b, language: e.target.value } : b))
                    }
                  >
                    {CODE_LANGUAGES.map(lang => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    style={{ flex: '1 1 180px' }}
                    value={block.title ?? ''}
                    maxLength={140}
                    placeholder="Snippet title / complexity note…"
                    onChange={e =>
                      updateBlock(block.id, b => (b.type === 'code' ? { ...b, title: e.target.value } : b))
                    }
                  />
                </div>
                <textarea
                  rows={4}
                  value={block.code}
                  maxLength={12000}
                  style={{ fontFamily: 'var(--mono, monospace)', fontSize: '0.83rem' }}
                  placeholder="Write code or pseudocode…"
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'code' ? { ...b, code: e.target.value } : b))
                  }
                />
              </div>
            )}

            {block.type === 'collapsible' && (
              <div style={{ display: 'grid', gap: '7px' }}>
                <div className={sn.rowWrap}>
                  <input
                    type="text"
                    style={{ flex: '1 1 220px', fontWeight: 600 }}
                    value={block.summary}
                    maxLength={240}
                    placeholder="Collapsible toggle title (e.g. Worked Proof / Step-by-Step Derivation)…"
                    onChange={e =>
                      updateBlock(block.id, b =>
                        b.type === 'collapsible' ? { ...b, summary: e.target.value } : b,
                      )
                    }
                  />
                  <label className="sn-check" style={{ fontSize: '12px' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(block.defaultOpen)}
                      onChange={e =>
                        updateBlock(block.id, b =>
                          b.type === 'collapsible' ? { ...b, defaultOpen: e.target.checked } : b,
                        )
                      }
                    />
                    Open by default
                  </label>
                </div>
                <textarea
                  rows={3}
                  value={block.body}
                  maxLength={6000}
                  placeholder="Hidden walkthrough, derivation, or deeper proof (supports $LaTeX$)…"
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'collapsible' ? { ...b, body: e.target.value } : b))
                  }
                />
              </div>
            )}

            {block.type === 'quiz' && (
              <div style={{ display: 'grid', gap: '7px' }}>
                <input
                  type="text"
                  value={block.question}
                  maxLength={800}
                  placeholder="Quick self-check question…"
                  style={{ fontWeight: 600 }}
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'quiz' ? { ...b, question: e.target.value } : b))
                  }
                />
                <div style={{ display: 'grid', gap: '5px' }}>
                  <div className={sn.rowBetween}>
                    <small>Optional choices (click radio to mark correct option)</small>
                    <button
                      type="button"
                      className={sn.iconBtn}
                      disabled={(block.options?.length ?? 0) >= 5}
                      onClick={() =>
                        updateBlock(block.id, b =>
                          b.type === 'quiz'
                            ? { ...b, options: [...(b.options ?? []), 'Option ' + ((b.options?.length ?? 0) + 1)] }
                            : b,
                        )
                      }
                    >
                      + Choice
                    </button>
                  </div>
                  {(block.options ?? []).map((opt, oIdx) => (
                    <div key={oIdx} className={sn.rowWrap}>
                      <input
                        type="radio"
                        name={'quiz_correct_' + block.id}
                        checked={(block.correctIndex ?? 0) === oIdx}
                        title="Mark as correct option"
                        onChange={() =>
                          updateBlock(block.id, b => (b.type === 'quiz' ? { ...b, correctIndex: oIdx } : b))
                        }
                      />
                      <input
                        type="text"
                        style={{ flex: 1 }}
                        value={opt}
                        placeholder={'Choice ' + String.fromCharCode(65 + oIdx)}
                        onChange={e =>
                          updateBlock(block.id, b =>
                            b.type === 'quiz'
                              ? {
                                  ...b,
                                  options: (b.options ?? []).map((item, i) => (i === oIdx ? e.target.value : item)),
                                }
                              : b,
                          )
                        }
                      />
                      <button
                        type="button"
                        className={sn.iconBtn}
                        aria-label="Remove choice"
                        onClick={() =>
                          updateBlock(block.id, b =>
                            b.type === 'quiz'
                              ? { ...b, options: (b.options ?? []).filter((_, i) => i !== oIdx) }
                              : b,
                          )
                        }
                      >
                        <Icon name="close" size={12} />
                      </button>
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  value={block.hint ?? ''}
                  maxLength={600}
                  placeholder="Optional progressive hint…"
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'quiz' ? { ...b, hint: e.target.value } : b))
                  }
                />
                <textarea
                  rows={2}
                  value={block.answer}
                  maxLength={2500}
                  placeholder="Explained answer (revealed on toggle in Interactive Web Notes)…"
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'quiz' ? { ...b, answer: e.target.value } : b))
                  }
                />
              </div>
            )}

            {block.type === 'component' && (
              <div style={{ display: 'grid', gap: '6px' }}>
                <input
                  type="text"
                  value={block.caption ?? ''}
                  maxLength={400}
                  placeholder={'Component caption (' + block.name + ')'}
                  onChange={e =>
                    updateBlock(block.id, b => (b.type === 'component' ? { ...b, caption: e.target.value } : b))
                  }
                />
                <div style={{ padding: '8px 11px', borderRadius: '8px', background: 'transparent', border: '1px solid var(--lm-line)', fontSize: '0.82rem', color: 'var(--lm-ink-soft)' }}>
                  {notes_component_text(block.name, block.props).slice(0, 5).map((line, lIdx) => (
                    <div key={lIdx}>{line}</div>
                  ))}
                </div>
              </div>
            )}

            {insertMenuAfterId === block.id && (
              <div className={sn.quickInsertBar}>
                <small style={{ width: '100%' }}>Insert below:</small>
                {BLOCK_INSERT_CATALOG.map(spec => (
                  <button
                    key={spec.key}
                    type="button"
                    className={sn.snippetChip}
                    onClick={() => insertBlockAt(index + 1, spec.create())}
                  >
                    <strong>{spec.badge}</strong> {spec.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <div className={sn.quickInsertBar} role="toolbar" aria-label="Quick insert block bar">
        <span style={{ fontSize: '11.5px', fontWeight: 650, color: 'var(--lm-ink-faint)', marginRight: '4px' }}>
          + Quick Insert:
        </span>
        {BLOCK_INSERT_CATALOG.map(spec => (
          <button
            key={spec.key}
            type="button"
            className={sn.snippetChip}
            onClick={() => insertBlockAt(doc.blocks.length, spec.create())}
          >
            <strong>{spec.badge}</strong> {spec.label}
          </button>
        ))}
      </div>
    </div>
  );

  const previewCanvas = (
    <div ref={previewContainerRef}>
      <InteractiveNotesView
      doc={doc}
      registerHeadingRef={registerPreviewHeadingRef}
      onToggleChecklist={(blockId, itemId) =>
        updateBlock(blockId, b =>
          b.type === 'list'
            ? {
                ...b,
                items: b.items.map(it => (it.id === itemId ? { ...it, checked: !it.checked } : it)),
              }
            : b,
        )
      }
      onToggleHeadingCollapse={blockId =>
        updateBlock(blockId, b => (b.type === 'heading' ? { ...b, collapsed: !b.collapsed } : b))
      }
      onConvertToFlashcards={blocks => openFlashcardsForBlocks(blocks)}
      onGenerateSelfChecks={handleGenerateSelfChecks}
    />
    </div>
  );

  return (
    <section className="sn-fleck-studio" aria-label="SmartNotes document editor" data-smartnotes-editor="">
      <Tabs value={viewMode} onValueChange={setViewMode} variant="segment" className="sn-workbench-editor">
      <div className="sn-fleck-topbar">
        <div className={sn.rowWrap}>
          <TabsList aria-label="Editor and reader view mode">
            {(
              [
                ['edit', 'Write'],
                ['preview', 'Read'],
                ['split', 'Split'],
              ] as const
            ).map(([id, label]) => (
              <TabsTrigger key={id} value={id}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>

          <button
            type="button"
            className="sn-text-action sn-fleck-mobile-outline-toggle"
            aria-expanded={mobileOutlineOpen}
            onClick={() => setMobileOutlineOpen(v => !v)}
          >
            Outline {toc.length}
          </button>
        </div>

        <div className={sn.rowWrap}>
          <span className="sn-fleck-status" aria-live="polite">{savedStamp}</span>
          <button
            type="button"
            className="sn-text-action"
            aria-expanded={showFormatModes}
            aria-pressed={showFormatModes}
            onClick={() => setShowFormatModes(v => !v)}
          >
            {STUDY_FORMATS.find(f => f.id === doc.studyFormat)?.label ?? 'Standard'} format
          </button>

          <button
            type="button"
            className="sn-text-action"
            aria-pressed={drawer === 'snapshots'}
            onClick={() => setDrawer(d => (d === 'snapshots' ? null : 'snapshots'))}
          >
            Snapshots {snapshots.length}
          </button>

          <button
            type="button"
            className="sn-text-action"
            aria-pressed={drawer === 'templates'}
            onClick={() => setDrawer(d => (d === 'templates' ? null : 'templates'))}
          >
            Templates {allTemplates.length}
          </button>
        </div>
      </div>

      {showFormatModes && (
        <div role="group" aria-label="Specialized study format mode">
          <div className={sn.formatGrid}>
            {STUDY_FORMATS.map(fmt => {
              const active = doc.studyFormat === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  aria-pressed={active}
                  className={sn.formatCard + (active ? ' ' + sn.formatCardActive : '')}
                  onClick={() => commitDoc({ studyFormat: fmt.id as StudyFormat })}
                >
                  <span className={sn.formatCardTitle}>
                    <span>{fmt.label}</span>
                    {active && <Icon name="check" size={13} />}
                  </span>
                  <span className={sn.formatCardDesc}>{fmt.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="sn-fleck-ribbon">
        <FormatBar
          activeFormats={activeFormats}
          activeBlock={activeBlockMode}
          onFormat={applyInlineFormat}
          onBlockMode={applyBlockMode}
        />

        <div className="sn-action-tray" onKeyDown={event => {
          if (event.key !== 'Escape' || !actionTray) return;
          event.preventDefault();
          event.currentTarget.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
          setActionTray(null);
        }}>
          <div className="sn-action-tray-buttons" role="group" aria-label="Document action groups">
            {(['study', 'export'] as const).map(id => (
              <button key={id} type="button" className={sn.pillBtn}
                aria-expanded={actionTray === id} aria-controls={actionTray === id ? 'sn-action-panel' : undefined}
                onClick={() => setActionTray(current => current === id ? null : id)}>
                <Icon name={id === 'study' ? 'card' : 'download'} size={14} /> {id === 'study' ? 'Study' : 'Export'}
              </button>
            ))}
          </div>
          <AnimatePresence initial={false}>
          {actionTray && (
          <motion.div id="sn-action-panel" className="sn-action-panel" role="group"
            aria-label={actionTray === 'study' ? 'Study actions' : 'Export formats'}
            layout={reduceMotion ? false : 'size'}
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.9, y: reduceMotion ? 0 : -5 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.94 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            style={{ transformOrigin: actionTray === 'study' ? '70% 0%' : '100% 0%' }}>
          {actionTray === 'study' ? <>
          <AiButton
            variant="soft"
            loadingLabel={['Scanning notes', 'Adding checks']}
            doneLabel="Added"
            onClick={async () => {
              handleGenerateSelfChecks();
            }}
          >
            Self-checks
          </AiButton>
          <button
            type="button"
            className={sn.pillBtn}
            onClick={() =>
              openFlashcardsForBlocks(selectedBlocksList.length ? selectedBlocksList : doc.blocks)
            }
          >
            <Icon name="card" size={13} />
            {selectedBlocksList.length ? selectedBlocksList.length + ' → Cards' : 'To Cards'}
          </button>
          </> : <>
          <button
            type="button"
            className={pillAccent}
            disabled={exportBusy !== null}
            onClick={() => void handleExport('pdf')}
          >
            <Icon name="download" size={13} /> {exportBusy === 'pdf' ? 'PDF…' : 'PDF'}
          </button>
          <button
            type="button"
            className={sn.pillBtn}
            disabled={exportBusy !== null}
            onClick={() => void handleExport('md')}
          >
            MD
          </button>
          <button
            type="button"
            className={sn.pillBtn}
            disabled={exportBusy !== null}
            onClick={() => void handleExport('html')}
          >
            HTML
          </button>
          <button
            type="button"
            className={sn.pillBtn}
            disabled={exportBusy !== null}
            onClick={() => void handleExport('docx')}
          >
            {exportBusy === 'docx' ? 'DOCX…' : 'DOCX'}
          </button>
          </>}
          </motion.div>
          )}
          </AnimatePresence>
        </div>
      </div>

      {drawer === 'snapshots' && (
        <section className={sn.drawer} aria-labelledby="snSnapshotsHeading">
          <div className={sn.rowBetween}>
            <h3 id="snSnapshotsHeading" style={{ fontSize: '0.94rem' }}>
              Version Snapshots & Draft Checkpoints
            </h3>
            <button type="button" className={sn.iconBtn} onClick={() => setDrawer(null)} aria-label="Close snapshots">
              <Icon name="close" size={14} />
            </button>
          </div>
          <div className={sn.rowWrap}>
            <input
              type="text"
              style={{ flex: '1 1 220px' }}
              value={snapshotLabel}
              maxLength={120}
              placeholder="Checkpoint label (e.g. Before condensing to Cheat Sheet)…"
              onChange={e => setSnapshotLabel(e.target.value)}
            />
            <button type="button" className={pillAccent} onClick={handleSaveManualSnapshot}>
              <Icon name="plus" size={14} /> Save snapshot
            </button>
          </div>
          {snapshots.length === 0 ? (
            <p className="sn-hint">No checkpoints yet. Save a snapshot anytime to preserve a draft state while editing.</p>
          ) : (
            <div style={{ display: 'grid', gap: '7px', maxHeight: '260px', overflowY: 'auto' }}>
              {snapshots.map(snap => (
                <div key={snap.id} className={sn.blockCard}>
                  <div className={sn.rowBetween}>
                    <div>
                      <strong>{snap.label}</strong>
                      <small style={{ display: 'block' }}>
                        {new Date(snap.createdAt).toLocaleString()} · {snap.blockCount} blocks · {snap.wordCount} words · {snap.studyFormat}
                      </small>
                    </div>
                    <div className={sn.rowWrap}>
                      <button type="button" className={sn.pillBtn} onClick={() => handleRestoreSnapshot(snap)}>
                        Restore
                      </button>
                      <button
                        type="button"
                        className={sn.iconBtn}
                        aria-label="Delete snapshot"
                        onClick={() => handleDeleteSnapshot(snap.id)}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {drawer === 'templates' && (
        <section className={sn.drawer} aria-labelledby="snTemplatesHeading">
          <div className={sn.rowBetween}>
            <h3 id="snTemplatesHeading" style={{ fontSize: '0.94rem' }}>
              Reusable Study Templates (Built-in & Personal)
            </h3>
            <button type="button" className={sn.iconBtn} onClick={() => setDrawer(null)} aria-label="Close templates">
              <Icon name="close" size={14} />
            </button>
          </div>

          <div className={sn.blockCard}>
            <strong>Save current block layout as a personal template</strong>
            <div className={sn.rowWrap}>
              <input
                type="text"
                style={{ flex: '1 1 180px' }}
                value={tplName}
                maxLength={120}
                placeholder="Template name (e.g. My Physics Derivation Sheet)…"
                onChange={e => setTplName(e.target.value)}
              />
              <input
                type="text"
                style={{ flex: '2 1 220px' }}
                value={tplDesc}
                maxLength={300}
                placeholder="Optional description…"
                onChange={e => setTplDesc(e.target.value)}
              />
            </div>
            <div className={sn.rowBetween}>
              <label className="sn-check" style={{ fontSize: '12px' }}>
                <input
                  type="checkbox"
                  checked={tplIncludeAppearance}
                  onChange={e => setTplIncludeAppearance(e.target.checked)}
                />
                Include current PDF style, palette & guide length settings
              </label>
              <button
                type="button"
                className={pillAccent}
                onClick={() => void handleSaveTemplate()}
              >
                <Icon name="bookmark" size={13} /> Save personal template
              </button>
            </div>
          </div>

          <div className={sn.formatGrid}>
            {allTemplates.map(tpl => (
              <div key={tpl.id} className={sn.blockCard}>
                <div className={sn.rowBetween}>
                  <span className={sn.badge}>{tpl.builtin ? 'Built-in' : 'My Template'} · {tpl.studyFormat}</span>
                  {!tpl.builtin && (
                    <button
                      type="button"
                      className={sn.iconBtn}
                      aria-label={'Delete template ' + tpl.name}
                      onClick={() => void handleDeleteTemplate(tpl.id)}
                    >
                      <Icon name="trash" size={12} />
                    </button>
                  )}
                </div>
                <strong>{tpl.name}</strong>
                <small>{tpl.description}</small>
                <button
                  type="button"
                  className={sn.pillBtn}
                  style={{ marginTop: '4px' }}
                  onClick={() => handleApplyTemplate(tpl)}
                >
                  Apply template ({tpl.blocks.length} blocks)
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {flashcardDraft && (
        <FlashcardConvertModal
          initialCards={flashcardDraft}
          defaultTag={doc.title}
          scope={scope}
          onClose={() => setFlashcardDraft(null)}
          onImported={count => toast('Added ' + count + ' ' + (count === 1 ? 'flashcard' : 'flashcards') + ' to your deck.')}
          onOpenFlashcards={onOpenFlashcards}
        />
      )}

      <div className="sn-fleck-layout">
        <aside className="sn-fleck-rail" data-mobile-open={mobileOutlineOpen ? 'true' : 'false'}>
          <LineSidebar
            headings={toc.map(item => ({
              id: item.id,
              level: item.level,
              text: item.text,
              collapsed: item.collapsed,
            }))}
            activeId={activeTocId}
            onSelect={id => {
              jumpToTocHeading(id);
              setMobileOutlineOpen(false);
            }}
          />

          <div className="sn-fleck-stats" aria-label="Document statistics">
            <div className="sn-fleck-stat">
              <strong>{stats.words}</strong>
              words
            </div>
            <div className="sn-fleck-stat">
              <strong>{stats.blocks}</strong>
              blocks
            </div>
            <div className="sn-fleck-stat">
              <strong>{stats.equations}</strong>
              equations
            </div>
            <div className="sn-fleck-stat">
              <strong>{stats.quizzes}</strong>
              checks
            </div>
          </div>
        </aside>

        <div className={'sn-fleck-doc-column' + (viewMode === 'split' ? ' is-split' : '')}>
          <TabsContent value="edit" className="sn-workbench-canvas">{viewMode === 'edit' && editorCanvas}</TabsContent>
          <TabsContent value="preview" className="sn-workbench-canvas">{viewMode === 'preview' && previewCanvas}</TabsContent>
          <TabsContent value="split" className="sn-workbench-canvas">{viewMode === 'split' && (
            <div className={sn.splitGrid}>
              {editorCanvas}
              {previewCanvas}
            </div>
          )}</TabsContent>

          <SelectionActions
            selectedText={highlightedText?.text ?? ''}
            selectionSource={doc.title || 'SmartNotes'}
            onExplain={(text, signal) => runSelectionCompanion('explain', text, signal)}
            onSummarize={(text, signal) => runSelectionCompanion('summarize', text, signal)}
            onFlashcards={text => {
              const targetBlock =
                (highlightedText?.blockId && doc.blocks.find(b => b.id === highlightedText.blockId)) ||
                doc.blocks[0];
              openFlashcardsForBlocks(targetBlock ? [targetBlock] : doc.blocks, text);
            }}
            onInsertResult={(kind, resultText) => insertSelectionResult(kind, resultText)}
            onDismiss={() => setHighlightedText(null)}
          />
        </div>
      </div>
      </Tabs>
    </section>
  );
}
