import JSZip from 'jszip';
import { formatLatexAsUnicode } from '../study/smartnotes-math.ts';
import { esc_xml } from './store.ts';
import { SLIDE_THEMES, type SlideDeckRecord, type SlideItem, type SlideThemeSpec } from './slides-types.ts';

// 16:9 Widescreen in EMUs (13.333 in x 7.5 in @ 914400 EMU/in)
const SLIDE_W = 12192000;
const SLIDE_H = 6858000;
const INCH = 914400;
const emu = (inches: number): number => Math.round(inches * INCH);

const hex6 = (color: string, fallback = '060609'): string => {
  const clean = String(color ?? '').trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean.toUpperCase() : fallback;
};

const clean_math_text = (raw: string): string => {
  if (!raw) return '';
  return String(raw).replace(/\$\$([^$]+)\$\$|\$([^$]+)\$/g, (_m, a?: string, b?: string) =>
    formatLatexAsUnicode((a ?? b ?? '').trim()),
  );
};

type TextRunSpec = {
  text: string;
  sizePt?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  font?: string;
};

type ParagraphSpec = {
  runs: TextRunSpec[];
  align?: 'l' | 'ctr' | 'r';
  bullet?: boolean;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  bulletColor?: string;
};

const render_paragraphs = (paragraphs: ParagraphSpec[], defaultFont: string, defaultColor: string): string => {
  if (!paragraphs.length) {
    return '<a:p><a:endParaRPr lang="en-US" dirty="0"/></a:p>';
  }
  return paragraphs
    .map(p => {
      const algn = p.align ? ` algn="${p.align}"` : '';
      const mar = p.bullet ? ' marL="240000" indent="-170000"' : '';
      const spcBef = p.spaceBeforePt ? `<a:spcBef><a:spcPts val="${Math.round(p.spaceBeforePt * 100)}"/></a:spcBef>` : '';
      const spcAft = p.spaceAfterPt ? `<a:spcAft><a:spcPts val="${Math.round(p.spaceAfterPt * 100)}"/></a:spcAft>` : '';
      const buXml = p.bullet
        ? `<a:buClr><a:srgbClr val="${hex6(p.bulletColor || defaultColor)}"/></a:buClr><a:buChar char="•"/>`
        : '<a:buNone/>';
      const pPr = `<a:pPr${algn}${mar}>${spcBef}${spcAft}${buXml}</a:pPr>`;
      const runsXml = p.runs
        .filter(r => r.text.length > 0)
        .map(r => {
          const sz = Math.round((r.sizePt ?? 16) * 100);
          const b = r.bold ? ' b="1"' : '';
          const it = r.italic ? ' i="1"' : '';
          const clr = hex6(r.color || defaultColor);
          const font = esc_xml(r.font || defaultFont);
          const cleaned = clean_math_text(r.text);
          const preserve = /^\s|\s$/.test(cleaned) ? ' xml:space="preserve"' : '';
          return `<a:r><a:rPr lang="en-US" sz="${sz}"${b}${it} dirty="0"><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill><a:latin typeface="${font}"/></a:rPr><a:t${preserve}>${esc_xml(cleaned)}</a:t></a:r>`;
        })
        .join('');
      return `<a:p>${pPr}${runsXml || '<a:endParaRPr lang="en-US" dirty="0"/>'}</a:p>`;
    })
    .join('');
};

type ShapeBoxInput = {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  geom?: 'rect' | 'roundRect' | 'ellipse' | 'rightArrow';
  fillHex?: string | null;
  strokeHex?: string | null;
  strokePt?: number;
  paragraphs?: ParagraphSpec[];
  anchor?: 't' | 'ctr' | 'b';
  padInches?: [number, number, number, number]; // left, top, right, bottom
  defaultFont: string;
  defaultColor: string;
};

const shape_xml = (box: ShapeBoxInput): string => {
  const geom = box.geom ?? 'rect';
  const fill = box.fillHex ? `<a:solidFill><a:srgbClr val="${hex6(box.fillHex)}"/></a:solidFill>` : '<a:noFill/>';
  const ln = box.strokeHex
    ? `<a:ln w="${Math.round((box.strokePt ?? 1) * 12700)}"><a:solidFill><a:srgbClr val="${hex6(box.strokeHex)}"/></a:solidFill></a:ln>`
    : '<a:ln><a:noFill/></a:ln>';
  const avLst = geom === 'roundRect' ? '<a:avLst><a:gd name="adj" fmla="val 12000"/></a:avLst>' : '<a:avLst/>';
  const [lIn, tIn, rIn, bIn] = box.padInches ?? [0.18, 0.14, 0.18, 0.14];
  const anchor = box.anchor ?? 't';
  const bodyPr = `<a:bodyPr wrap="square" lIns="${emu(lIn)}" tIns="${emu(tIn)}" rIns="${emu(rIn)}" bIns="${emu(bIn)}" anchor="${anchor}"><a:normAutofit fontScale="90000"/></a:bodyPr>`;
  const txBody = `<p:txBody>${bodyPr}<a:lstStyle/>${render_paragraphs(box.paragraphs ?? [], box.defaultFont, box.defaultColor)}</p:txBody>`;
  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${box.id}" name="${esc_xml(box.name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${Math.round(box.x)}" y="${Math.round(box.y)}"/><a:ext cx="${Math.max(1, Math.round(box.w))}" cy="${Math.max(1, Math.round(box.h))}"/></a:xfrm>
      <a:prstGeom prst="${geom}">${avLst}</a:prstGeom>
      ${fill}
      ${ln}
    </p:spPr>
    ${txBody}
  </p:sp>`;
};

const line_connector_xml = (id: number, name: string, x1: number, y1: number, x2: number, y2: number, colorHex: string, arrow = true): string => {
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  const cx = Math.max(12700, Math.abs(x2 - x1));
  const cy = Math.max(12700, Math.abs(y2 - y1));
  const flipH = x2 < x1 ? ' flipH="1"' : '';
  const flipV = y2 < y1 ? ' flipV="1"' : '';
  const tail = arrow ? '<a:tailEnd type="triangle" w="med" len="med"/>' : '';
  return `<p:cxnSp>
    <p:nvCxnSpPr><p:cNvPr id="${id}" name="${esc_xml(name)}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>
    <p:spPr>
      <a:xfrm${flipH}${flipV}><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.round(cx)}" cy="${Math.round(cy)}"/></a:xfrm>
      <a:prstGeom prst="line"><a:avLst/></a:prstGeom>
      <a:ln w="22225"><a:solidFill><a:srgbClr val="${hex6(colorHex)}"/></a:solidFill>${tail}</a:ln>
    </p:spPr>
  </p:cxnSp>`;
};

const bullet_paragraphs = (items: readonly string[], theme: SlideThemeSpec, sizePt = 16): ParagraphSpec[] =>
  items.filter(Boolean).slice(0, 8).map(item => ({
    bullet: true,
    bulletColor: theme.accent,
    spaceAfterPt: 8,
    runs: [{ text: item, sizePt, color: theme.ink, font: theme.bodyFont }],
  }));

const render_slide_xml = (slide: SlideItem, index: number, total: number, deckTitle: string, theme: SlideThemeSpec): string => {
  let nextId = 2;
  const shapes: string[] = [];

  // Top accent rule
  shapes.push(
    shape_xml({
      id: nextId++,
      name: 'TopAccentBar',
      x: 0,
      y: 0,
      w: SLIDE_W,
      h: emu(0.08),
      fillHex: theme.accent,
      strokeHex: null,
      defaultFont: theme.bodyFont,
      defaultColor: theme.ink,
    }),
  );

  if (slide.layout === 'title') {
    // Dramatic left accent pillar + hero typography + takeaway card
    shapes.push(
      shape_xml({
        id: nextId++,
        name: 'HeroAccentPillar',
        x: emu(0.85),
        y: emu(1.35),
        w: emu(0.09),
        h: emu(3.2),
        fillHex: theme.accent,
        defaultFont: theme.headingFont,
        defaultColor: theme.ink,
      }),
    );
    shapes.push(
      shape_xml({
        id: nextId++,
        name: 'HeroHeadingBox',
        x: emu(1.15),
        y: emu(1.25),
        w: emu(10.9),
        h: emu(3.35),
        paragraphs: [
          {
            spaceAfterPt: 10,
            runs: [{ text: (slide.kicker || deckTitle || 'STUDY DECK').toUpperCase(), sizePt: 12, bold: true, color: theme.accent, font: theme.bodyFont }],
          },
          {
            spaceAfterPt: 14,
            runs: [{ text: slide.title || deckTitle, sizePt: 40, bold: true, color: theme.ink, font: theme.headingFont }],
          },
          ...(slide.subtitle
            ? [{ spaceAfterPt: 10, runs: [{ text: slide.subtitle, sizePt: 19, color: theme.muted, font: theme.bodyFont }] }]
            : []),
        ],
        defaultFont: theme.headingFont,
        defaultColor: theme.ink,
      }),
    );
    const takeaway = slide.takeaway || slide.bullets[0] || '';
    if (takeaway) {
      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'HeroTakeawayCard',
          x: emu(1.15),
          y: emu(4.95),
          w: emu(10.9),
          h: emu(1.3),
          geom: 'roundRect',
          fillHex: theme.surface,
          strokeHex: theme.border,
          anchor: 'ctr',
          paragraphs: [
            {
              spaceAfterPt: 4,
              runs: [{ text: 'CORE THESIS  ', sizePt: 10, bold: true, color: theme.accent }, { text: takeaway, sizePt: 15, color: theme.ink }],
            },
          ],
          defaultFont: theme.bodyFont,
          defaultColor: theme.ink,
        }),
      );
    }
  } else {
    // Standard slide header
    shapes.push(
      shape_xml({
        id: nextId++,
        name: 'SlideHeader',
        x: emu(0.75),
        y: emu(0.42),
        w: emu(11.8),
        h: emu(1.32),
        paragraphs: [
          {
            spaceAfterPt: 3,
            runs: [{ text: (slide.kicker || slide.layout.replace('-', ' ')).toUpperCase(), sizePt: 10, bold: true, color: theme.accent, font: theme.bodyFont }],
          },
          {
            spaceAfterPt: 4,
            runs: [{ text: slide.title, sizePt: 27, bold: true, color: theme.ink, font: theme.headingFont }],
          },
          ...(slide.subtitle
            ? [{ runs: [{ text: slide.subtitle, sizePt: 13.5, color: theme.muted, font: theme.bodyFont }] }]
            : []),
        ],
        padInches: [0.05, 0.04, 0.05, 0.04],
        defaultFont: theme.headingFont,
        defaultColor: theme.ink,
      }),
    );

    if (slide.layout === 'two-column' || slide.layout === 'comparison') {
      const colH = slide.layout === 'comparison' && slide.verdict ? emu(3.8) : emu(4.55);
      const leftItems = slide.leftBullets.length ? slide.leftBullets : slide.bullets.slice(0, Math.ceil(slide.bullets.length / 2));
      const rightItems = slide.rightBullets.length ? slide.rightBullets : slide.bullets.slice(Math.ceil(slide.bullets.length / 2));

      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'LeftColumnCard',
          x: emu(0.75),
          y: emu(1.92),
          w: emu(5.72),
          h: colH,
          geom: 'roundRect',
          fillHex: theme.surface,
          strokeHex: theme.border,
          padInches: [0.25, 0.22, 0.25, 0.2],
          paragraphs: [
            { spaceAfterPt: 10, runs: [{ text: slide.leftTitle || 'Perspective A', sizePt: 17, bold: true, color: theme.accent, font: theme.headingFont }] },
            ...bullet_paragraphs(leftItems, theme, 14.5),
          ],
          defaultFont: theme.bodyFont,
          defaultColor: theme.ink,
        }),
      );
      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'RightColumnCard',
          x: emu(6.75),
          y: emu(1.92),
          w: emu(5.75),
          h: colH,
          geom: 'roundRect',
          fillHex: theme.surfaceAlt,
          strokeHex: theme.border,
          padInches: [0.25, 0.22, 0.25, 0.2],
          paragraphs: [
            { spaceAfterPt: 10, runs: [{ text: slide.rightTitle || 'Perspective B', sizePt: 17, bold: true, color: theme.accent, font: theme.headingFont }] },
            ...bullet_paragraphs(rightItems, theme, 14.5),
          ],
          defaultFont: theme.bodyFont,
          defaultColor: theme.ink,
        }),
      );
      if (slide.layout === 'comparison' && slide.verdict) {
        shapes.push(
          shape_xml({
            id: nextId++,
            name: 'VerdictBanner',
            x: emu(0.75),
            y: emu(5.88),
            w: emu(11.75),
            h: emu(0.72),
            geom: 'roundRect',
            fillHex: theme.accentSoft,
            strokeHex: theme.accent,
            anchor: 'ctr',
            paragraphs: [
              { runs: [{ text: 'SYNTHESIS: ', sizePt: 11, bold: true, color: theme.accent }, { text: slide.verdict, sizePt: 13.5, color: theme.ink }] },
            ],
            defaultFont: theme.bodyFont,
            defaultColor: theme.ink,
          }),
        );
      }
    } else if (slide.layout === 'visual-bullets') {
      const vItems = slide.visualItems.length ? slide.visualItems : slide.bullets.slice(0, 2);
      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'VisualSpotlightCard',
          x: emu(0.75),
          y: emu(1.92),
          w: emu(4.45),
          h: emu(4.55),
          geom: 'roundRect',
          fillHex: theme.accentSoft,
          strokeHex: theme.accent,
          padInches: [0.26, 0.26, 0.26, 0.24],
          paragraphs: [
            { spaceAfterPt: 6, runs: [{ text: slide.visualMetric || 'KEY INSIGHT', sizePt: 30, bold: true, color: theme.accent, font: theme.headingFont }] },
            { spaceAfterPt: 14, runs: [{ text: slide.visualCaption || slide.takeaway || slide.title, sizePt: 14, bold: true, color: theme.ink }] },
            ...bullet_paragraphs(vItems, theme, 13),
          ],
          defaultFont: theme.bodyFont,
          defaultColor: theme.ink,
        }),
      );
      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'MainBulletsCard',
          x: emu(5.45),
          y: emu(1.92),
          w: emu(7.05),
          h: emu(4.55),
          geom: 'roundRect',
          fillHex: theme.surface,
          strokeHex: theme.border,
          padInches: [0.28, 0.26, 0.28, 0.24],
          paragraphs: bullet_paragraphs(slide.bullets, theme, 15.5),
          defaultFont: theme.bodyFont,
          defaultColor: theme.ink,
        }),
      );
    } else if (slide.layout === 'timeline') {
      const steps = (slide.milestones.length
        ? slide.milestones
        : slide.bullets.slice(0, 4).map((b, i) => ({ id: `m${i}`, label: `Step ${i + 1}`, title: `Phase ${i + 1}`, detail: b }))
      ).slice(0, 5);
      const count = Math.max(1, steps.length);
      const gap = 0.22;
      const totalW = 11.75;
      const cardW = (totalW - gap * (count - 1)) / count;

      // Connector rail
      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'TimelineRail',
          x: emu(0.95),
          y: emu(2.38),
          w: emu(11.35),
          h: emu(0.05),
          fillHex: theme.accent,
          defaultFont: theme.bodyFont,
          defaultColor: theme.ink,
        }),
      );

      steps.forEach((step, idx) => {
        const xIn = 0.75 + idx * (cardW + gap);
        shapes.push(
          shape_xml({
            id: nextId++,
            name: `MilestoneBadge_${idx + 1}`,
            x: emu(xIn + 0.15),
            y: emu(2.16),
            w: emu(Math.min(1.4, cardW - 0.2)),
            h: emu(0.46),
            geom: 'roundRect',
            fillHex: theme.accent,
            anchor: 'ctr',
            padInches: [0.08, 0.04, 0.08, 0.04],
            paragraphs: [
              { align: 'ctr', runs: [{ text: step.label || `0${idx + 1}`, sizePt: 11, bold: true, color: theme.dark ? '#060609' : '#FFFFFF' }] },
            ],
            defaultFont: theme.bodyFont,
            defaultColor: theme.ink,
          }),
        );
        shapes.push(
          shape_xml({
            id: nextId++,
            name: `MilestoneCard_${idx + 1}`,
            x: emu(xIn),
            y: emu(2.78),
            w: emu(cardW),
            h: emu(3.68),
            geom: 'roundRect',
            fillHex: theme.surface,
            strokeHex: theme.border,
            padInches: [0.18, 0.2, 0.18, 0.18],
            paragraphs: [
              { spaceAfterPt: 8, runs: [{ text: step.title, sizePt: 15, bold: true, color: theme.ink, font: theme.headingFont }] },
              { runs: [{ text: step.detail, sizePt: 12.5, color: theme.muted, font: theme.bodyFont }] },
            ],
            defaultFont: theme.bodyFont,
            defaultColor: theme.ink,
          }),
        );
      });
    } else if (slide.layout === 'quote-formula') {
      const displayFormula = slide.formulaLatex
        ? formatLatexAsUnicode(slide.formulaLatex)
        : slide.quote || slide.takeaway || slide.bullets[0] || slide.title;
      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'FormulaOrQuoteSpotlight',
          x: emu(0.75),
          y: emu(1.92),
          w: emu(11.75),
          h: emu(2.25),
          geom: 'roundRect',
          fillHex: theme.accentSoft,
          strokeHex: theme.accent,
          anchor: 'ctr',
          padInches: [0.35, 0.24, 0.35, 0.22],
          paragraphs: [
            {
              align: 'ctr',
              spaceAfterPt: 8,
              runs: [{ text: displayFormula, sizePt: slide.formulaLatex ? 28 : 22, bold: Boolean(slide.formulaLatex), italic: !slide.formulaLatex, color: theme.ink, font: theme.headingFont }],
            },
            ...(slide.attribution
              ? [{ align: 'ctr' as const, runs: [{ text: `— ${slide.attribution}`, sizePt: 12.5, bold: true, color: theme.accent }] }]
              : []),
          ],
          defaultFont: theme.headingFont,
          defaultColor: theme.ink,
        }),
      );
      shapes.push(
        shape_xml({
          id: nextId++,
          name: 'FormulaNotesCard',
          x: emu(0.75),
          y: emu(4.36),
          w: emu(11.75),
          h: emu(2.15),
          geom: 'roundRect',
          fillHex: theme.surface,
          strokeHex: theme.border,
          padInches: [0.28, 0.2, 0.28, 0.18],
          paragraphs: bullet_paragraphs(slide.bullets, theme, 14),
          defaultFont: theme.bodyFont,
          defaultColor: theme.ink,
        }),
      );
    } else {
      // Diagram layout
      const nodes = (slide.nodes.length
        ? slide.nodes
        : slide.bullets.slice(0, 4).map((b, idx) => ({ id: `n${idx + 1}`, label: `Stage ${idx + 1}`, detail: b }))
      ).slice(0, 5);
      const count = Math.max(1, nodes.length);
      const boxW = Math.min(2.35, (11.2 - (count - 1) * 0.45) / count);
      const startX = 0.75 + (11.75 - (count * boxW + (count - 1) * 0.45)) / 2;
      const centers = new Map<string, { x: number; y: number; right: number; left: number }>();

      nodes.forEach((node, idx) => {
        const xIn = startX + idx * (boxW + 0.45);
        const yIn = slide.diagramKind === 'hierarchy' && idx > 0 ? 3.55 : slide.diagramKind === 'hierarchy' ? 2.0 : 2.35;
        const xPos = slide.diagramKind === 'hierarchy' && idx === 0 ? 5.45 : slide.diagramKind === 'hierarchy'
          ? 0.95 + (idx - 1) * ((11.35 - Math.max(1, count - 1) * boxW) / Math.max(1, count - 2 || 1) + boxW)
          : xIn;
        centers.set(node.id, {
          x: emu(xPos + boxW / 2),
          y: emu(yIn + 0.85),
          left: emu(xPos),
          right: emu(xPos + boxW),
        });
        shapes.push(
          shape_xml({
            id: nextId++,
            name: `DiagramNode_${idx + 1}`,
            x: emu(xPos),
            y: emu(yIn),
            w: emu(boxW),
            h: emu(1.75),
            geom: 'roundRect',
            fillHex: idx === 0 ? theme.accentSoft : theme.surface,
            strokeHex: idx === 0 ? theme.accent : theme.border,
            anchor: 'ctr',
            padInches: [0.15, 0.14, 0.15, 0.14],
            paragraphs: [
              { align: 'ctr', spaceAfterPt: 5, runs: [{ text: node.label, sizePt: 14, bold: true, color: theme.accent, font: theme.headingFont }] },
              { align: 'ctr', runs: [{ text: node.detail, sizePt: 11.5, color: theme.ink, font: theme.bodyFont }] },
            ],
            defaultFont: theme.bodyFont,
            defaultColor: theme.ink,
          }),
        );
      });

      const edges = slide.edges.length
        ? slide.edges
        : nodes.slice(0, -1).map((n, idx) => ({ from: n.id, to: nodes[idx + 1].id }));
      edges.forEach((edge, idx) => {
        const a = centers.get(edge.from);
        const b = centers.get(edge.to);
        if (!a || !b || edge.from === edge.to) return;
        const x1 = a.right <= b.left ? a.right : a.x;
        const x2 = a.right <= b.left ? b.left : b.x;
        shapes.push(line_connector_xml(nextId++, `DiagramEdge_${idx + 1}`, x1, a.y, x2, b.y, theme.accent, true));
      });

      if (slide.bullets.length) {
        shapes.push(
          shape_xml({
            id: nextId++,
            name: 'DiagramKeyNotes',
            x: emu(0.75),
            y: emu(5.42),
            w: emu(11.75),
            h: emu(1.12),
            geom: 'roundRect',
            fillHex: theme.surface,
            strokeHex: theme.border,
            anchor: 'ctr',
            paragraphs: bullet_paragraphs(slide.bullets.slice(0, 2), theme, 12.5),
            defaultFont: theme.bodyFont,
            defaultColor: theme.ink,
          }),
        );
      }
    }
  }

  // Footer provenance + slide index
  const citeLabel = slide.sourceRefs.length
    ? `Sources: ${slide.sourceRefs.map(r => `${r.filename}${r.page ? ` p.${r.page}` : ''}`).join(' · ')}`
    : deckTitle;
  shapes.push(
    shape_xml({
      id: nextId++,
      name: 'SlideFooter',
      x: emu(0.75),
      y: emu(6.92),
      w: emu(11.75),
      h: emu(0.42),
      padInches: [0.02, 0.02, 0.02, 0.02],
      paragraphs: [
        {
          runs: [
            { text: `${index + 1} / ${total}   ·   `, sizePt: 9.5, bold: true, color: theme.accent },
            { text: citeLabel, sizePt: 9.5, color: theme.muted },
          ],
        },
      ],
      defaultFont: theme.bodyFont,
      defaultColor: theme.muted,
    }),
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg>
      <p:bgPr>
        <a:solidFill><a:srgbClr val="${hex6(theme.bg)}"/></a:solidFill>
        <a:effectLst/>
      </p:bgPr>
    </p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
};

const render_notes_slide_xml = (slide: SlideItem, index: number): string => {
  const lines = (slide.speakerNotes || `Slide ${index + 1}: ${slide.title}`)
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  const paras = (lines.length ? lines : [slide.title])
    .map(
      line =>
        `<a:p><a:r><a:rPr lang="en-US" sz="1200" dirty="0"/><a:t>${esc_xml(clean_math_text(line))}</a:t></a:r></a:p>`,
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Notes Body"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="6858000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:notes>`;
};

const render_theme_xml = (theme: SlideThemeSpec): string => {
  const bg = hex6(theme.bg);
  const ink = hex6(theme.ink);
  const surface = hex6(theme.surface);
  const muted = hex6(theme.muted);
  const accent = hex6(theme.accent);
  const accentSoft = hex6(theme.accentSoft);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${esc_xml(theme.label)}">
  <a:themeElements>
    <a:clrScheme name="${esc_xml(theme.label)}">
      <a:dk1><a:srgbClr val="${theme.dark ? bg : ink}"/></a:dk1>
      <a:lt1><a:srgbClr val="${theme.dark ? ink : bg}"/></a:lt1>
      <a:dk2><a:srgbClr val="${surface}"/></a:dk2>
      <a:lt2><a:srgbClr val="${muted}"/></a:lt2>
      <a:accent1><a:srgbClr val="${accent}"/></a:accent1>
      <a:accent2><a:srgbClr val="${accentSoft}"/></a:accent2>
      <a:accent3><a:srgbClr val="38BDF8"/></a:accent3>
      <a:accent4><a:srgbClr val="6EE7B7"/></a:accent4>
      <a:accent5><a:srgbClr val="FBBF24"/></a:accent5>
      <a:accent6><a:srgbClr val="FB7185"/></a:accent6>
      <a:hlink><a:srgbClr val="${accent}"/></a:hlink>
      <a:folHlink><a:srgbClr val="${muted}"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="PageLM">
      <a:majorFont><a:latin typeface="${esc_xml(theme.headingFont)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="${esc_xml(theme.bodyFont)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="PageLM">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
  <a:objectDefaults/>
  <a:extraClrSchemeLst/>
</a:theme>`;
};

export async function render_deck_pptx(deck: SlideDeckRecord): Promise<Buffer> {
  const zip = new JSZip();
  const theme = SLIDE_THEMES[deck.theme] ?? SLIDE_THEMES['amoled-noir'];
  const slides = deck.slides.length
    ? deck.slides
    : [
        {
          id: 's1',
          layout: 'title' as const,
          kicker: 'PageLM Slide Studio',
          title: deck.title || 'Presentation',
          subtitle: deck.subtitle || deck.topic,
          takeaway: '',
          bullets: [],
          leftTitle: '',
          leftBullets: [],
          rightTitle: '',
          rightBullets: [],
          visualMetric: '',
          visualCaption: '',
          visualItems: [],
          verdict: '',
          milestones: [],
          formulaLatex: '',
          quote: '',
          attribution: '',
          diagramKind: 'flow' as const,
          nodes: [],
          edges: [],
          speakerNotes: '',
          sourceRefs: [],
        },
      ];

  const slideOverrides = slides
    .map(
      (_s, idx) =>
        `  <Override PartName="/ppt/slides/slide${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>\n  <Override PartName="/ppt/notesSlides/notesSlide${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`,
    )
    .join('\n');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>
  <Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>
  <Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
${slideOverrides}
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`,
  );

  const isoNow = new Date(deck.updated || Date.now()).toISOString();
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${esc_xml(deck.title)}</dc:title>
  <dc:subject>${esc_xml(deck.topic)}</dc:subject>
  <dc:creator>PageLM Slide Studio</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:modified>
</cp:coreProperties>`,
  );

  zip.file(
    'docProps/app.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>PageLM Slide Studio</Application>
  <Slides>${slides.length}</Slides>
  <Notes>${slides.length}</Notes>
  <PresentationFormat>Widescreen</PresentationFormat>
</Properties>`,
  );

  const presSlideIds = slides
    .map((_s, idx) => `    <p:sldId id="${256 + idx}" r:id="rId${10 + idx}"/>`)
    .join('\n');

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rId1"/>
  </p:sldMasterIdLst>
  <p:notesMasterIdLst>
    <p:notesMasterId r:id="rId2"/>
  </p:notesMasterIdLst>
  <p:sldIdLst>
${presSlideIds}
  </p:sldIdLst>
  <p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/>
  <p:notesSz cx="6858000" cy="9144000"/>
  <p:defaultTextStyle/>
</p:presentation>`,
  );

  const presSlideRels = slides
    .map(
      (_s, idx) =>
        `  <Relationship Id="rId${10 + idx}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${idx + 1}.xml"/>`,
    )
    .join('\n');

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>
${presSlideRels}
</Relationships>`,
  );

  zip.file(
    'ppt/presProps.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`,
  );
  zip.file(
    'ppt/viewProps.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:viewPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:normalViewPr/><p:slideViewPr/><p:notesTextViewPr/></p:viewPr>`,
  );
  zip.file(
    'ppt/tableStyles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
  );

  zip.file('ppt/theme/theme1.xml', render_theme_xml(theme));

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst>
    <p:sldLayoutId id="2147483649" r:id="rId1"/>
  </p:sldLayoutIdLst>
  <p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles>
</p:sldMaster>`,
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank">
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/notesMasters/notesMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:notesStyle/>
</p:notesMaster>`,
  );

  zip.file(
    'ppt/notesMasters/_rels/notesMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );

  slides.forEach((slide, idx) => {
    const n = idx + 1;
    zip.file(`ppt/slides/slide${n}.xml`, render_slide_xml(slide, idx, slides.length, deck.title, theme));
    zip.file(
      `ppt/slides/_rels/slide${n}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>
</Relationships>`,
    );
    zip.file(`ppt/notesSlides/notesSlide${n}.xml`, render_notes_slide_xml(slide, idx));
    zip.file(
      `ppt/notesSlides/_rels/notesSlide${n}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${n}.xml"/>
</Relationships>`,
    );
  });

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
