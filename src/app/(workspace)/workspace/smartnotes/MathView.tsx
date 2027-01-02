'use client';

import { Fragment, useMemo, type CSSProperties } from 'react';
import { buildFootnoteLookup, type SmartNotesFootnote } from '../../../../modules/study/smartnotes-blocks.ts';
import { parseLatexMath, tokenizeInlineContent, type MathNode } from '../../../../modules/study/smartnotes-math.ts';
import { sn } from './styles';

const UPRIGHT_IDENT = /^[ΓΔΘΛΞΠΣΥΦΨΩ∞∂∇∆∅∀∃∄¬∠⊥∥°∘•∴∵…⋯⋮⋱′]$/;

const MATRIX_FENCES: Record<Extract<MathNode, { kind: 'matrix' }>['env'], [string, string]> = {
  matrix: ['', ''],
  pmatrix: ['(', ')'],
  bmatrix: ['[', ']'],
  Bmatrix: ['{', '}'],
  vmatrix: ['|', '|'],
  Vmatrix: ['‖', '‖'],
  cases: ['{', ''],
  aligned: ['', ''],
};

const ACCENT_GLYPHS: Record<Extract<MathNode, { kind: 'accent' }>['accent'], string> = {
  hat: '^',
  bar: '¯',
  vec: '→',
  tilde: '~',
  dot: '˙',
  ddot: '¨',
  overline: '',
  underline: '',
};

function MathAstNode({ node }: { node: MathNode }) {
  switch (node.kind) {
    case 'row':
      return (
        <>
          {node.items.map((child, idx) => (
            <MathAstNode key={idx} node={child} />
          ))}
        </>
      );
    case 'ident':
      return (
        <span style={{ fontStyle: UPRIGHT_IDENT.test(node.value) ? 'normal' : 'italic' }}>
          {node.value}
        </span>
      );
    case 'num':
      return <span style={{ fontStyle: 'normal' }}>{node.value}</span>;
    case 'op':
      return (
        <span
          style={
            node.large
              ? { fontSize: '1.42em', lineHeight: 1, padding: '0 0.12em', fontStyle: 'normal' }
              : { padding: '0 0.13em', fontStyle: 'normal' }
          }
        >
          {node.value}
        </span>
      );
    case 'text': {
      const style: CSSProperties =
        node.style === 'bold' || node.style === 'bb'
          ? { fontWeight: 700, fontStyle: 'normal' }
          : node.style === 'mono'
            ? { fontFamily: 'var(--mono, monospace)', fontSize: '0.91em', fontStyle: 'normal' }
            : node.style === 'cal'
              ? { fontStyle: 'italic', fontWeight: 600 }
              : { fontStyle: 'normal' };
      return <span style={style}>{node.value}</span>;
    }
    case 'space':
      return (
        <span
          aria-hidden="true"
          style={{
            display: 'inline-block',
            width: node.size === 'quad' ? '1em' : node.size === 'thick' ? '0.42em' : '0.2em',
          }}
        />
      );
    case 'frac':
      return (
        <span className={sn.mathFrac}>
          <span className={node.bar ? sn.mathFracNum : sn.mathFracNoBar}>
            <MathAstNode node={node.num} />
          </span>
          <span className={sn.mathFracDen}>
            <MathAstNode node={node.den} />
          </span>
        </span>
      );
    case 'sqrt':
      return (
        <span className={sn.mathSqrt}>
          {node.degree && (
            <sup style={{ fontSize: '0.65em', marginRight: '-0.15em', alignSelf: 'flex-start' }}>
              <MathAstNode node={node.degree} />
            </sup>
          )}
          <span aria-hidden="true" style={{ fontSize: '1.16em', lineHeight: 1, paddingRight: '0.02em', fontStyle: 'normal' }}>
            √
          </span>
          <span className={sn.mathSqrtBody}>
            <MathAstNode node={node.body} />
          </span>
        </span>
      );
    case 'subsup': {
      if (node.underover) {
        return (
          <span className={sn.mathLimits}>
            {node.sup && (
              <span style={{ fontSize: '0.68em' }}>
                <MathAstNode node={node.sup} />
              </span>
            )}
            <MathAstNode node={node.base} />
            {node.sub && (
              <span style={{ fontSize: '0.68em' }}>
                <MathAstNode node={node.sub} />
              </span>
            )}
          </span>
        );
      }
      if (node.sub && node.sup) {
        return (
          <span style={{ display: 'inline-flex', alignItems: 'baseline' }}>
            <MathAstNode node={node.base} />
            <span className={sn.mathStack}>
              <span>
                <MathAstNode node={node.sup} />
              </span>
              <span>
                <MathAstNode node={node.sub} />
              </span>
            </span>
          </span>
        );
      }
      if (node.sup) {
        return (
          <span style={{ display: 'inline-flex', alignItems: 'baseline' }}>
            <MathAstNode node={node.base} />
            <sup style={{ fontSize: '0.73em', lineHeight: 1, marginLeft: '0.03em' }}>
              <MathAstNode node={node.sup} />
            </sup>
          </span>
        );
      }
      return (
        <span style={{ display: 'inline-flex', alignItems: 'baseline' }}>
          <MathAstNode node={node.base} />
          <sub style={{ fontSize: '0.73em', lineHeight: 1, marginLeft: '0.03em' }}>
            {node.sub ? <MathAstNode node={node.sub} /> : null}
          </sub>
        </span>
      );
    }
    case 'delim':
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
          {node.left && <span style={{ fontSize: '1.22em', padding: '0 0.04em', fontStyle: 'normal' }}>{node.left}</span>}
          <MathAstNode node={node.body} />
          {node.right && <span style={{ fontSize: '1.22em', padding: '0 0.04em', fontStyle: 'normal' }}>{node.right}</span>}
        </span>
      );
    case 'accent': {
      if (node.accent === 'overline') {
        return (
          <span style={{ borderTop: '1.2px solid currentColor', paddingTop: '0.04em' }}>
            <MathAstNode node={node.body} />
          </span>
        );
      }
      if (node.accent === 'underline') {
        return (
          <span style={{ borderBottom: '1.2px solid currentColor', paddingBottom: '0.04em' }}>
            <MathAstNode node={node.body} />
          </span>
        );
      }
      return (
        <span style={{ display: 'inline-grid', justifyItems: 'center', lineHeight: 1.02 }}>
          <span aria-hidden="true" style={{ fontSize: '0.72em', lineHeight: 0.72 }}>
            {ACCENT_GLYPHS[node.accent]}
          </span>
          <span>
            <MathAstNode node={node.body} />
          </span>
        </span>
      );
    }
    case 'matrix': {
      const cols = Math.max(1, ...node.rows.map(r => r.length));
      const [leftFence, rightFence] = MATRIX_FENCES[node.env];
      const leftAlign = node.env === 'cases' || node.env === 'aligned';
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
          {leftFence && <span style={{ fontSize: '1.45em', paddingRight: '0.08em', fontStyle: 'normal' }}>{leftFence}</span>}
          <span
            className={sn.mathMatrix}
            style={{
              gridTemplateColumns: `repeat(${cols}, auto)`,
              justifyItems: leftAlign ? 'start' : 'center',
            }}
          >
            {node.rows.map((row, rIdx) =>
              Array.from({ length: cols }, (_, cIdx) => (
                <span key={`${rIdx}-${cIdx}`}>
                  {row[cIdx] ? <MathAstNode node={row[cIdx]} /> : null}
                </span>
              )),
            )}
          </span>
          {rightFence && <span style={{ fontSize: '1.45em', paddingLeft: '0.08em', fontStyle: 'normal' }}>{rightFence}</span>}
        </span>
      );
    }
  }
}

export function MathView({ latex, display = false }: { latex: string; display?: boolean }) {
  const ast = useMemo(() => parseLatexMath(latex), [latex]);
  const content = (
    <span className={sn.mathRoot} role="math" aria-label={latex}>
      <MathAstNode node={ast} />
    </span>
  );
  return display ? <div className={sn.mathDisplay}>{content}</div> : content;
}

export function RichInlineText({
  text,
  footnotes = [],
  onFootnoteClick,
}: {
  text: string;
  footnotes?: readonly SmartNotesFootnote[];
  onFootnoteClick?: (footnoteNumber: number) => void;
}) {
  const lookup = useMemo(() => buildFootnoteLookup(footnotes), [footnotes]);
  const fnByNumber = useMemo(() => {
    const map = new Map<number, SmartNotesFootnote>();
    for (const fn of footnotes) map.set(fn.number, fn);
    return map;
  }, [footnotes]);
  const tokens = useMemo(() => tokenizeInlineContent(text, lookup), [text, lookup]);

  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.kind === 'text') {
          const lines = tok.value.split('\n');
          return (
            <Fragment key={idx}>
              {lines.map((segment, sIdx) => (
                <Fragment key={sIdx}>
                  {sIdx > 0 && <br />}
                  {segment}
                </Fragment>
              ))}
            </Fragment>
          );
        }
        if (tok.kind === 'bold') return <strong key={idx}>{tok.value}</strong>;
        if (tok.kind === 'italic') return <em key={idx}>{tok.value}</em>;
        if (tok.kind === 'code') {
          return (
            <code
              key={idx}
              style={{
                fontFamily: 'var(--mono, monospace)',
                fontSize: '0.88em',
                padding: '1px 5px',
                borderRadius: '5px',
                border: '1px solid rgba(130, 145, 195, 0.28)',
                background: 'rgba(20, 24, 38, 0.55)',
              }}
            >
              {tok.value}
            </code>
          );
        }
        if (tok.kind === 'math') {
          return <MathView key={idx} latex={tok.latex} display={tok.display} />;
        }
        const num = tok.number;
        const fn = num ? fnByNumber.get(num) : undefined;
        const tooltip = fn
          ? `[${fn.number}] ${fn.title}${fn.pageLabel ? ` (${fn.pageLabel})` : ''}`
          : `Source [${tok.label}]`;
        return (
          <button
            key={idx}
            type="button"
            className={sn.fnChip}
            title={tooltip}
            aria-label={`Jump to footnote ${tooltip}`}
            onClick={() => {
              if (num && onFootnoteClick) onFootnoteClick(num);
            }}
          >
            [{num ?? tok.label}]
          </button>
        );
      })}
    </>
  );
}
