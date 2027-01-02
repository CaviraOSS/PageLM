'use client';

import { useMemo, useRef, useState } from 'react';
import { Icon } from '../../_components/Icon';
import { notes_component_text } from '../../../../modules/study/notes_kit.ts';
import {
  STUDY_FORMATS,
  computeCollapsedBlockIds,
  groupBlocksForCornell,
  type QuizBlock,
  type SmartNotesBlock,
  type SmartNotesDocument,
  type SmartNotesFootnote,
} from '../../../../modules/study/smartnotes-blocks.ts';
import { MathView, RichInlineText } from './MathView';
import { sn } from './styles';

function QuizInteractiveCard({
  quiz,
  footnotes,
  mastered,
  onToggleMastered,
  onFootnoteClick,
  onConvertToFlashcards,
  paperLight,
}: {
  quiz: QuizBlock;
  footnotes: readonly SmartNotesFootnote[];
  mastered: boolean;
  onToggleMastered: () => void;
  onFootnoteClick: (num: number) => void;
  onConvertToFlashcards: (blocks: SmartNotesBlock[]) => void;
  paperLight: boolean;
}) {
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);

  const validOptions = (quiz.options ?? []).filter(o => o.trim().length > 0);
  const hasCorrectIdx = typeof quiz.correctIndex === 'number' && quiz.correctIndex >= 0 && quiz.correctIndex < validOptions.length;

  return (
    <section
      className={sn.quizCard}
      style={
        paperLight
          ? { background: '#fffdf5', borderColor: '#d4cab0', color: '#1b2648' }
          : undefined
      }
    >
      <div className={sn.rowBetween}>
        <span className={sn.badge}>
          <Icon name="quiz" size={12} /> Quick Self-Check
        </span>
        <div className={sn.rowWrap}>
          <button
            type="button"
            className={`${sn.pillBtn} ${mastered ? sn.pillBtnAccent : ''}`}
            aria-pressed={mastered}
            onClick={onToggleMastered}
          >
            <Icon name="check" size={13} /> {mastered ? 'Mastered' : 'Mark got it'}
          </button>
          <button
            type="button"
            className={sn.iconBtn}
            title="Convert question to Flashcard"
            onClick={() => onConvertToFlashcards([quiz])}
          >
            <Icon name="card" size={13} />
          </button>
        </div>
      </div>

      <div style={{ fontWeight: 650, fontSize: '0.95rem', lineHeight: 1.45 }}>
        <RichInlineText text={quiz.question} footnotes={footnotes} onFootnoteClick={onFootnoteClick} />
      </div>

      {validOptions.length > 0 && (
        <div style={{ display: 'grid', gap: '6px' }}>
          {validOptions.map((opt, idx) => {
            const picked = selectedOpt === idx;
            const isRight = hasCorrectIdx && quiz.correctIndex === idx;
            const stateClass =
              selectedOpt === null
                ? ''
                : isRight
                  ? sn.quizOptCorrect
                  : picked
                    ? sn.quizOptWrong
                    : '';
            return (
              <button
                key={idx}
                type="button"
                className={`${sn.quizOptBtn} ${stateClass}`}
                aria-pressed={picked}
                onClick={() => {
                  setSelectedOpt(idx);
                  setShowAnswer(true);
                }}
              >
                <strong style={{ fontFamily: 'var(--mono, monospace)' }}>{String.fromCharCode(65 + idx)}.</strong>
                <span>
                  <RichInlineText text={opt} footnotes={footnotes} onFootnoteClick={onFootnoteClick} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className={sn.rowWrap}>
        {quiz.hint?.trim() && (
          <button
            type="button"
            className={sn.pillBtn}
            aria-expanded={showHint}
            onClick={() => setShowHint(v => !v)}
          >
            {showHint ? 'Hide hint' : 'Show hint'}
          </button>
        )}
        <button
          type="button"
          className={sn.pillBtn}
          aria-expanded={showAnswer}
          onClick={() => setShowAnswer(v => !v)}
        >
          {showAnswer ? 'Hide explanation' : 'Reveal explanation'}
        </button>
      </div>

      {showHint && quiz.hint?.trim() && (
        <div
          style={{
            padding: '9px 12px',
            borderRadius: '8px',
            border: '1px dashed rgba(130, 150, 220, 0.35)',
            fontSize: '0.84rem',
            opacity: 0.92,
          }}
        >
          <strong>Hint: </strong>
          <RichInlineText text={quiz.hint} footnotes={footnotes} onFootnoteClick={onFootnoteClick} />
        </div>
      )}

      {showAnswer && (
        <div
          style={{
            padding: '10px 13px',
            borderRadius: '9px',
            borderLeft: '3px solid #34b385',
            background: paperLight ? '#eefaf3' : '#0b1813',
            fontSize: '0.88rem',
            lineHeight: 1.55,
          }}
        >
          <strong style={{ color: paperLight ? '#065f46' : '#7ce8be' }}>Answer: </strong>
          <RichInlineText text={quiz.answer} footnotes={footnotes} onFootnoteClick={onFootnoteClick} />
        </div>
      )}
    </section>
  );
}

export default function InteractiveNotesView({
  doc,
  registerHeadingRef,
  onToggleChecklist,
  onToggleHeadingCollapse,
  onConvertToFlashcards,
  onGenerateSelfChecks,
}: {
  doc: SmartNotesDocument;
  registerHeadingRef?: (id: string, el: HTMLElement | null) => void;
  onToggleChecklist?: (blockId: string, itemId: string) => void;
  onToggleHeadingCollapse?: (blockId: string) => void;
  onConvertToFlashcards: (blocks: SmartNotesBlock[]) => void;
  onGenerateSelfChecks: () => void;
}) {
  const [paperLight, setPaperLight] = useState(false);
  const [coverCornellNotes, setCoverCornellNotes] = useState(false);
  const [revealedCornellRows, setRevealedCornellRows] = useState<Record<string, boolean>>({});
  const [masteredQuizzes, setMasteredQuizzes] = useState<Record<string, boolean>>({});
  const [activeFootnote, setActiveFootnote] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const footnoteRefs = useRef<Map<number, HTMLLIElement>>(new Map());

  const formatMeta = STUDY_FORMATS.find(f => f.id === doc.studyFormat) ?? STUDY_FORMATS[0];
  const isHandwritten = doc.studyFormat === 'handwritten';
  const useLightPaper = isHandwritten && paperLight;

  const { hiddenIds, foldedCounts } = useMemo(() => computeCollapsedBlockIds(doc.blocks), [doc.blocks]);

  const quizBlocks = useMemo(
    () => doc.blocks.filter((b): b is QuizBlock => b.type === 'quiz'),
    [doc.blocks],
  );
  const masteredCount = quizBlocks.filter(q => masteredQuizzes[q.id]).length;

  function handleFootnoteJump(num: number) {
    setActiveFootnote(num);
    const target = footnoteRefs.current.get(num);
    target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderBlock(block: SmartNotesBlock) {
    if (hiddenIds.has(block.id)) return null;

    if (block.type === 'heading') {
      const Tag = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4';
      const folded = foldedCounts.get(block.id) ?? 0;
      return (
        <div
          key={block.id}
          ref={el => registerHeadingRef?.(block.id, el)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginTop: block.level === 1 ? '10px' : '4px',
            paddingBottom: block.level === 1 ? '6px' : '2px',
            borderBottom: block.level === 1 ? '1px solid rgba(130, 140, 175, 0.22)' : 'none',
          }}
        >
          <Tag
            style={{
              margin: 0,
              fontSize: block.level === 1 ? '1.22rem' : block.level === 2 ? '1.04rem' : '0.93rem',
              color: useLightPaper ? '#162246' : '#f4f5fa',
            }}
          >
            <RichInlineText text={block.text || 'Untitled section'} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
          </Tag>
          {onToggleHeadingCollapse && (
            <button
              type="button"
              className={sn.iconBtn}
              aria-expanded={!block.collapsed}
              title={block.collapsed ? `Expand ${folded} folded blocks` : 'Collapse section'}
              onClick={() => onToggleHeadingCollapse(block.id)}
            >
              {block.collapsed ? `▸ ${folded} folded` : '▾'}
            </button>
          )}
        </div>
      );
    }

    if (block.type === 'paragraph') {
      if (!block.text.trim()) return null;
      return (
        <div key={block.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
          <p style={{ margin: 0, lineHeight: 1.65, flex: 1 }}>
            <RichInlineText text={block.text} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
          </p>
          <button
            type="button"
            className={sn.iconBtn}
            title="Convert paragraph to Flashcards"
            aria-label="Convert paragraph to Flashcards"
            onClick={() => onConvertToFlashcards([block])}
          >
            <Icon name="card" size={13} />
          </button>
        </div>
      );
    }

    if (block.type === 'equation') {
      return (
        <figure
          key={block.id}
          style={{
            margin: 0,
            padding: '13px 16px',
            borderRadius: '11px',
            border: useLightPaper ? '1px solid #d5ccb4' : '1px solid #252b3d',
            background: useLightPaper ? '#fffdf6' : '#0b0e17',
            display: 'grid',
            gap: '8px',
          }}
        >
          <div className={sn.rowBetween}>
            <figcaption style={{ fontWeight: 650, fontSize: '0.83rem', color: useLightPaper ? '#222222' : 'var(--lm-ink-soft)' }}>
              {block.label || 'Formula'}
            </figcaption>
            <button
              type="button"
              className={sn.iconBtn}
              title="Convert formula to Flashcard"
              onClick={() => onConvertToFlashcards([block])}
            >
              <Icon name="card" size={13} />
            </button>
          </div>
          <MathView latex={block.latex} display />
          {block.variables && block.variables.length > 0 && (
            <div className={sn.tableEditWrap}>
              <table className={sn.tableEdit}>
                <thead>
                  <tr>
                    <th className={sn.tableCell} style={{ textAlign: 'left' }}>Symbol</th>
                    <th className={sn.tableCell} style={{ textAlign: 'left' }}>Meaning</th>
                    <th className={sn.tableCell} style={{ textAlign: 'left' }}>Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {block.variables.map((v, idx) => (
                    <tr key={idx}>
                      <td className={sn.tableCell}><MathView latex={v.symbol} /></td>
                      <td className={sn.tableCell}>
                        <RichInlineText text={v.meaning} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                      </td>
                      <td className={sn.tableCell}>{v.unit || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {block.notes?.trim() && (
            <p style={{ margin: 0, fontSize: '0.83rem', opacity: 0.85 }}>
              <RichInlineText text={block.notes} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
            </p>
          )}
        </figure>
      );
    }

    if (block.type === 'callout') {
      const toneCls =
        block.tone === 'caution'
          ? sn.calloutCaution
          : block.tone === 'tip' || block.tone === 'mnemonic'
            ? sn.calloutTip
            : '';
      return (
        <aside
          key={block.id}
          className={`${sn.calloutBox} ${toneCls}`}
          style={
            useLightPaper
              ? {
                  background: block.tone === 'caution' ? '#fef3c7' : block.tone === 'mnemonic' ? '#dcfce7' : '#eef2ff',
                  color: '#1b2648',
                  borderColor: '#d4cab0',
                }
              : undefined
          }
        >
          <div className={sn.rowBetween}>
            <strong style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: useLightPaper ? '#222222' : 'var(--lm-ink-faint)' }}>
              {block.label || block.tone}
            </strong>
            <button
              type="button"
              className={sn.iconBtn}
              title="Convert callout to Flashcard"
              onClick={() => onConvertToFlashcards([block])}
            >
              <Icon name="card" size={13} />
            </button>
          </div>
          <div style={{ lineHeight: 1.58 }}>
            <RichInlineText text={block.text} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
          </div>
        </aside>
      );
    }

    if (block.type === 'list') {
      const ListTag = block.style === 'numbered' ? 'ol' : 'ul';
      return (
        <div key={block.id} style={{ display: 'grid', gap: '6px' }}>
          {block.title?.trim() && (
            <div className={sn.rowBetween}>
              <strong style={{ fontSize: '0.88rem' }}>
                <RichInlineText text={block.title} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
              </strong>
              <button type="button" className={sn.iconBtn} title="Convert list to Flashcards" onClick={() => onConvertToFlashcards([block])}>
                <Icon name="card" size={13} />
              </button>
            </div>
          )}
          <ListTag
            style={{
              margin: 0,
              paddingLeft: block.style === 'checklist' ? '2px' : '20px',
              listStyle: block.style === 'checklist' ? 'none' : undefined,
              display: 'grid',
              gap: '5px',
            }}
          >
            {block.items.map(item => (
              <li key={item.id} style={{ display: block.style === 'checklist' ? 'flex' : undefined, alignItems: 'baseline', gap: '8px' }}>
                {block.style === 'checklist' && (
                  <input
                    type="checkbox"
                    checked={Boolean(item.checked)}
                    onChange={() => onToggleChecklist?.(block.id, item.id)}
                  />
                )}
                <span style={{ textDecoration: block.style === 'checklist' && item.checked ? 'line-through' : 'none', opacity: block.style === 'checklist' && item.checked ? 0.68 : 1 }}>
                  <RichInlineText text={item.text} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                </span>
              </li>
            ))}
          </ListTag>
        </div>
      );
    }

    if (block.type === 'table') {
      return (
        <div key={block.id} style={{ display: 'grid', gap: '6px' }}>
          <div className={sn.rowBetween}>
            {block.caption?.trim() ? (
              <strong style={{ fontSize: '0.85rem' }}>
                <RichInlineText text={block.caption} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
              </strong>
            ) : (
              <span />
            )}
            <button type="button" className={sn.iconBtn} title="Convert table rows to Flashcards" onClick={() => onConvertToFlashcards([block])}>
              <Icon name="card" size={13} />
            </button>
          </div>
          <div className={sn.tableEditWrap}>
            <table className={sn.tableEdit}>
              <thead>
                <tr>
                  {block.columns.map((col, idx) => (
                    <th
                      key={idx}
                      className={sn.tableCell}
                      style={{ textAlign: 'left', background: useLightPaper ? '#f3ebd6' : '#121625' }}
                    >
                      <RichInlineText text={col} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {block.columns.map((_, cIdx) => (
                      <td key={cIdx} className={sn.tableCell}>
                        <RichInlineText text={row[cIdx] ?? ''} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (block.type === 'code') {
      return (
        <div
          key={block.id}
          style={{
            border: '1px solid #242838',
            borderRadius: '10px',
            overflow: 'hidden',
            background: '#06070b',
            color: '#e8ebf5',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 11px',
              background: '#0e111b',
              borderBottom: '1px solid #1f2333',
              fontSize: '0.76rem',
              fontFamily: 'var(--mono, monospace)',
            }}
          >
            <span>{block.title ? `${block.title} · ${block.language}` : block.language || 'code'}</span>
            <button
              type="button"
              className={sn.iconBtn}
              onClick={() => {
                void navigator.clipboard?.writeText(block.code);
                setCopiedId(block.id);
                window.setTimeout(() => setCopiedId(cur => (cur === block.id ? null : cur)), 1400);
              }}
            >
              <Icon name={copiedId === block.id ? 'check' : 'copy'} size={12} /> {copiedId === block.id ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre style={{ margin: 0, padding: '12px', overflowX: 'auto', fontSize: '0.82rem', fontFamily: 'var(--mono, monospace)', lineHeight: 1.5 }}>
            <code>{block.code}</code>
          </pre>
        </div>
      );
    }

    if (block.type === 'collapsible') {
      return (
        <details
          key={block.id}
          open={block.defaultOpen}
          style={{
            border: useLightPaper ? '1px solid #d5ccb4' : '1px solid #25293a',
            borderRadius: '10px',
            padding: '10px 13px',
            background: useLightPaper ? '#fffdf7' : '#0b0d14',
          }}
        >
          <summary style={{ fontWeight: 650, color: useLightPaper ? '#222222' : 'var(--lm-ink-soft)' }}>
            <RichInlineText text={block.summary || 'Expand walkthrough'} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
          </summary>
          <div style={{ marginTop: '9px', paddingTop: '9px', borderTop: '1px dashed rgba(130, 145, 195, 0.25)', lineHeight: 1.6 }}>
            <RichInlineText text={block.body} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
          </div>
        </details>
      );
    }

    if (block.type === 'quiz') {
      return (
        <QuizInteractiveCard
          key={block.id}
          quiz={block}
          footnotes={doc.footnotes}
          mastered={Boolean(masteredQuizzes[block.id])}
          onToggleMastered={() =>
            setMasteredQuizzes(prev => ({ ...prev, [block.id]: !prev[block.id] }))
          }
          onFootnoteClick={handleFootnoteJump}
          onConvertToFlashcards={onConvertToFlashcards}
          paperLight={useLightPaper}
        />
      );
    }

    if (block.type === 'component') {
      const lines = notes_component_text(block.name, block.props);
      return (
        <aside key={block.id} className={sn.calloutBox}>
          <div className={sn.rowBetween}>
            <span className={sn.badge}>{block.caption || block.name}</span>
            <button type="button" className={sn.iconBtn} title="Convert component to Flashcard" onClick={() => onConvertToFlashcards([block])}>
              <Icon name="card" size={13} />
            </button>
          </div>
          <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '4px' }}>
            {lines.map((line, idx) => (
              <li key={idx}>
                <RichInlineText text={line.replace(/^•\s*/, '')} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
              </li>
            ))}
          </ul>
        </aside>
      );
    }

    return null;
  }

  const equationBlocks = doc.blocks.filter(
    (b): b is Extract<SmartNotesBlock, { type: 'equation' }> => b.type === 'equation',
  );
  const cornellRows = useMemo(
    () => (doc.studyFormat === 'cornell' || doc.studyFormat === 'cheat-sheet' ? groupBlocksForCornell(doc.blocks) : []),
    [doc.blocks, doc.studyFormat],
  );

  const surfaceCls = [
    sn.readerSurface,
    isHandwritten ? (useLightPaper ? sn.readerHandwrittenPaper : sn.readerHandwrittenInk) : '',
  ]
    .filter(Boolean)
    .join(' ');

  const activeFnObj = activeFootnote ? doc.footnotes.find(f => f.number === activeFootnote) : undefined;

  return (
    <article className={surfaceCls} aria-label={`Interactive web notes: ${doc.title}`}>
      <header style={{ borderBottom: '1px solid rgba(130, 140, 175, 0.22)', paddingBottom: '14px', display: 'grid', gap: '8px' }}>
        <div className={sn.rowBetween}>
          <span className={sn.badge}>{formatMeta.label}</span>
          <div className={sn.rowWrap}>
            {quizBlocks.length > 0 ? (
              <span className={sn.badge}>
                <Icon name="quiz" size={12} /> Self-Check: {masteredCount}/{quizBlocks.length} mastered
              </span>
            ) : (
              <button type="button" className={sn.pillBtn} onClick={onGenerateSelfChecks}>
                <Icon name="quiz" size={13} /> Add quick self-checks
              </button>
            )}
            {doc.studyFormat === 'cornell' && (
              <button
                type="button"
                className={`${sn.pillBtn} ${coverCornellNotes ? sn.pillBtnAccent : ''}`}
                aria-pressed={coverCornellNotes}
                onClick={() => {
                  setCoverCornellNotes(v => !v);
                  setRevealedCornellRows({});
                }}
              >
                {coverCornellNotes ? 'Show all Notes' : 'Cover Notes (Active Recall)'}
              </button>
            )}
            {isHandwritten && (
              <button
                type="button"
                className={sn.pillBtn}
                aria-pressed={paperLight}
                onClick={() => setPaperLight(v => !v)}
              >
                {paperLight ? 'Dark Slate Ink' : 'Warm Notebook Paper'}
              </button>
            )}
          </div>
        </div>
        <h2 style={{ fontSize: '1.55rem', letterSpacing: '-0.03em', color: useLightPaper ? '#121c3b' : '#f6f7fb' }}>
          {doc.title}
        </h2>
        {doc.subtitle.trim() && (
          <p style={{ margin: 0, color: useLightPaper ? '#4b5563' : '#9ca3b5' }}>{doc.subtitle}</p>
        )}
      </header>

      {activeFnObj && (
        <aside className={sn.calloutBox} role="status">
          <div className={sn.rowBetween}>
            <strong>
              Evidence [{activeFnObj.number}]: {activeFnObj.title}
              {activeFnObj.pageLabel ? ` (${activeFnObj.pageLabel})` : ''}
            </strong>
            <button type="button" className={sn.iconBtn} onClick={() => setActiveFootnote(null)} aria-label="Dismiss footnote preview">
              <Icon name="close" size={13} />
            </button>
          </div>
          {activeFnObj.excerpt && <p style={{ margin: 0, fontSize: '0.84rem', fontStyle: 'italic' }}>“{activeFnObj.excerpt}”</p>}
          {activeFnObj.url && /^https?:\/\//i.test(activeFnObj.url) && (
            <a href={activeFnObj.url} target="_blank" rel="noopener noreferrer" style={{ color: '#9fb6ff', fontSize: '0.82rem' }}>
              {activeFnObj.url}
            </a>
          )}
        </aside>
      )}

      {doc.summary.trim() && doc.studyFormat !== 'cornell' && (
        <div
          style={{
            padding: '12px 15px',
            borderRadius: '10px',
            borderLeft: '3.5px solid #5f7be0',
            background: useLightPaper ? '#f5efe0' : '#0d111d',
            lineHeight: 1.6,
          }}
        >
          <strong>Overview: </strong>
          <RichInlineText text={doc.summary} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
        </div>
      )}

      {doc.studyFormat === 'cornell' ? (
        <div className={sn.cornellWrap}>
          <div className={sn.cornellHead}>
            <div style={{ padding: '9px 14px', borderRight: '1px solid #262a3a' }}>Cue / Recall Column</div>
            <div style={{ padding: '9px 14px' }}>Notes Column</div>
          </div>
          {cornellRows.map(row => {
            const hidden = coverCornellNotes && !revealedCornellRows[row.id];
            return (
              <div
                key={row.id}
                ref={el => {
                  if (row.headingId) registerHeadingRef?.(row.headingId, el);
                }}
                className={sn.cornellRow}
              >
                <div className={sn.cornellCueCell}>
                  <div>
                    <RichInlineText text={row.cue} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                  </div>
                  <button
                    type="button"
                    className={sn.iconBtn}
                    style={{ justifySelf: 'start' }}
                    title="Convert Cue & Notes row to Flashcards"
                    onClick={() => onConvertToFlashcards(row.blocks)}
                  >
                    <Icon name="card" size={12} /> Card
                  </button>
                </div>
                <div className={sn.cornellNotesCell}>
                  {hidden ? (
                    <button
                      type="button"
                      className={sn.pillBtn}
                      onClick={() => setRevealedCornellRows(prev => ({ ...prev, [row.id]: true }))}
                    >
                      Reveal notes ({row.blocks.length} {row.blocks.length === 1 ? 'block' : 'blocks'})
                    </button>
                  ) : (
                    <>
                      {row.heading && (
                        <h3 style={{ margin: 0, fontSize: '1.08rem', color: '#f3f5fc' }}>
                          <RichInlineText text={row.heading} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                        </h3>
                      )}
                      {row.blocks.map(renderBlock)}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          <footer className={sn.cornellSummary}>
            <span style={{ fontFamily: 'var(--mono, monospace)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.09em', color: '#9ab0f5', fontWeight: 650 }}>
              Cornell Summary Footer
            </span>
            <p style={{ margin: 0, lineHeight: 1.6 }}>
              {doc.summary.trim() ? (
                <RichInlineText text={doc.summary} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
              ) : (
                <span style={{ opacity: 0.65 }}>Add a bottom synthesis summary in the Block Editor to complete your Cornell sheet.</span>
              )}
            </p>
          </footer>
        </div>
      ) : doc.studyFormat === 'cheat-sheet' ? (
        <div className={sn.cheatGrid}>
          {cornellRows.map(row => (
            <section
              key={row.id}
              ref={el => {
                if (row.headingId) registerHeadingRef?.(row.headingId, el);
              }}
              className={sn.cheatCard}
            >
              {row.heading && (
                <h3 style={{ margin: 0, fontSize: '0.98rem', borderBottom: '1px solid #222638', paddingBottom: '6px', color: '#dfe7ff' }}>
                  <RichInlineText text={row.heading} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                </h3>
              )}
              {row.blocks.map(renderBlock)}
            </section>
          ))}
        </div>
      ) : doc.studyFormat === 'formula-glossary' ? (
        <div style={{ display: 'grid', gap: '18px' }}>
          {equationBlocks.length > 0 && (
            <section style={{ display: 'grid', gap: '10px' }}>
              <h3 style={{ fontSize: '0.98rem', color: '#b8c8ff' }}>Formula Compendium ({equationBlocks.length})</h3>
              {equationBlocks.map(renderBlock)}
            </section>
          )}
          <section style={{ display: 'grid', gap: '12px' }}>
            {doc.blocks.filter(b => b.type !== 'equation').map(renderBlock)}
          </section>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '13px' }}>{doc.blocks.map(renderBlock)}</div>
      )}

      {doc.glossary.length > 0 && (
        <section style={{ display: 'grid', gap: '10px', paddingTop: '10px', borderTop: '1px solid rgba(130, 140, 175, 0.2)' }}>
          <h3 style={{ fontSize: '1.05rem', color: useLightPaper ? '#162246' : '#f2f4fa' }}>
            Glossary & Key Terms ({doc.glossary.length})
          </h3>
          <div className={sn.glossaryGrid}>
            {doc.glossary.map(term => (
              <div
                key={term.id}
                className={sn.termCard}
                style={useLightPaper ? { background: '#fffdf7', borderColor: '#d5ccb4', color: '#1b2648' } : undefined}
              >
                <div className={sn.rowBetween}>
                  <strong>{term.term}</strong>
                  {term.formula && <MathView latex={term.formula} />}
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', opacity: 0.88 }}>
                  <RichInlineText text={term.definition} footnotes={doc.footnotes} onFootnoteClick={handleFootnoteJump} />
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {doc.footnotes.length > 0 && (
        <footer style={{ display: 'grid', gap: '8px', paddingTop: '12px', borderTop: '1px solid rgba(130, 140, 175, 0.2)', fontSize: '0.82rem' }}>
          <h3 style={{ fontSize: '0.92rem', color: useLightPaper ? '#162246' : '#d5dcf2' }}>
            Source-Linked Footnotes ({doc.footnotes.length})
          </h3>
          <ol style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '7px' }}>
            {[...doc.footnotes]
              .sort((a, b) => a.number - b.number)
              .map(fn => (
                <li
                  key={fn.id}
                  value={fn.number}
                  ref={el => {
                    if (el) footnoteRefs.current.set(fn.number, el);
                    else footnoteRefs.current.delete(fn.number);
                  }}
                  style={{
                    padding: activeFootnote === fn.number ? '6px 9px' : '2px 0',
                    borderRadius: '7px',
                    background: activeFootnote === fn.number ? 'rgba(79, 108, 209, 0.18)' : 'transparent',
                  }}
                >
                  <strong>{fn.title}</strong>
                  {fn.pageLabel ? ` · ${fn.pageLabel}` : ''}
                  {fn.citationId ? ` [${fn.citationId}]` : ''}
                  {fn.url && /^https?:\/\//i.test(fn.url) && (
                    <>
                      {' · '}
                      <a href={fn.url} target="_blank" rel="noopener noreferrer" style={{ color: '#9eb6ff' }}>
                        Open source
                      </a>
                    </>
                  )}
                  {fn.excerpt && (
                    <div style={{ opacity: 0.78, fontStyle: 'italic', marginTop: '2px' }}>
                      “{fn.excerpt}”
                    </div>
                  )}
                </li>
              ))}
          </ol>
        </footer>
      )}
    </article>
  );
}
