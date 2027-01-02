'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LESSON_ROOT_CLASSES } from '../../_components/tailwind-root';
import { StreamingText } from './_orbui/components/streaming-text';
import { ThinkingSphere } from './_orbui/components/thinking-sphere';
import { AiChatMarkdown } from '@/components/pagelm/ai-chat-interface';

type Data = Record<string, unknown>;
const object = (value: unknown): value is Data => !!value && typeof value === 'object' && !Array.isArray(value);
const string = (value: unknown) => typeof value === 'string' ? value : '';
const objects = (value: unknown) => Array.isArray(value) ? value.filter(object) : [];
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const safeLink = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\//i.test(value);
const safeImage = (value: unknown): value is string => typeof value === 'string' && (/^\/api\/v1\/media\/[a-f0-9-]{36}\.(?:png|jpg)$/i.test(value)
  || /^\/storage\/[a-z0-9/_-]+\.(?:png|jpg|jpeg)$/i.test(value));

function parseLesson(raw: string, streaming: boolean): Data | undefined {
  const source = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
  try {
    const data: unknown = JSON.parse(source);
    if (object(data) && (typeof data.title === 'string' || Array.isArray(data.sections))) return data;
  } catch {}
  if (!streaming || !source.startsWith('{')) return;
  const stack: string[] = [];
  const stops: { end: number; closing: string }[] = [];
  let quoted = false;
  let escape = false;
  for (let index = 0; index < source.length; index++) {
    const ch = source[index];
    if (quoted) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '[' || ch === '{') stack.push(ch === '[' ? ']' : '}');
    else if (ch === ']' || ch === '}') stack.pop();
    else if (ch === ',') {
      stops.push({ end: index, closing: [...stack].reverse().join('') });
      if (stops.length > 24) stops.shift();
    }
  }
  stops.push({ end: source.length - (escape ? 1 : 0), closing: (quoted ? '"' : '') + [...stack].reverse().join('') });
  for (const { end, closing } of stops.reverse()) {
    try {
      const data: unknown = JSON.parse(source.slice(0, end).replace(/,\s*$/, '') + closing);
      if (object(data) && (typeof data.title === 'string' || Array.isArray(data.sections))) return data;
    } catch {}
  }
}

function lessonDocument(html: string, origin: string) {
  const base = `${origin}/assets/lessons/`;
  return `<!doctype html><html lang="en" class="${LESSON_ROOT_CLASSES}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' ${base}; script-src 'unsafe-inline' ${base}; img-src data:; media-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"><link rel="stylesheet" href="${base}lesson-kit.css"><link rel="stylesheet" href="${base}lesson-frame.css"><script>window.__PAGELM_THREE_SRC__=${JSON.stringify(base + 'vendor/three.min.js')};</script><script src="${base}lesson-kit.js"></script><script src="${base}lesson-kit-components.js"></script></head><body>${html}<script>(()=>{let last=0;const resize=()=>{const height=Math.ceil(document.body.scrollHeight);if(height!==last){last=height;parent.postMessage({type:'pagelm:embed-height',height},'*')}};const observer=new ResizeObserver(resize);observer.observe(document.body);addEventListener('load',resize);resize()})();</script></body></html>`;
}

function InteractiveLesson({ html, title, caption, height }: { html: string; title: string; caption: string; height: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [origin, setOrigin] = useState('');
  const [measured, setMeasured] = useState(0);
  useEffect(() => {
    setOrigin(location.origin);
    const resize = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== 'null'
        || event.data?.type !== 'pagelm:embed-height' || !Number.isFinite(event.data.height)) return;
      setMeasured(Math.min(900, Math.round(event.data.height)));
    };
    window.addEventListener('message', resize);
    return () => window.removeEventListener('message', resize);
  }, []);
  return <figure className="interactive-embed">
    {origin && <iframe ref={frame} title={title} sandbox="allow-scripts" loading="lazy" referrerPolicy="no-referrer"
      height={Math.max(height, measured)} srcDoc={lessonDocument(html, origin)} />}
    {caption && <figcaption>{caption}</figcaption>}
  </figure>;
}

function blockContent(block: Data, streaming: boolean): ReactNode {
  const text = string(block.text);
  if (block.type === 'paragraph') return text && <p>{text}</p>;
  if (block.type === 'callout') return text && <aside className={`notice${block.tone === 'caution' ? ' notice-caution' : ''}`}>
    <strong>{string(block.label)}</strong><p>{text}</p>
  </aside>;
  if (block.type === 'list') return <ul>{strings(block.items).map((line, index) => <li key={index}>{line}</li>)}</ul>;
  if (block.type === 'example') return <><h4>{string(block.question)}</h4><p>{string(block.explanation)}</p></>;
  if (block.type === 'table') {
    const columns = strings(block.columns);
    const rows = Array.isArray(block.rows) ? block.rows.map(strings).filter(row => row.length === columns.length) : [];
    return columns.length > 0 && <div className="lesson-table" tabIndex={0} role="region" aria-label="Lesson table">
      <table><thead><tr>{columns.map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>;
  }
  if (block.type === 'image' && !streaming && safeImage(block.src)) {
    const source = safeLink(block.sourceUrl) ? block.sourceUrl : '';
    const caption = string(block.caption);
    const credit = string(block.credit) || string(block.license);
    const image = <img src={block.src} alt={string(block.alt) || caption || 'Reference image'} loading="lazy" decoding="async" referrerPolicy="no-referrer" />;
    return <figure className="lesson-figure">
      {source ? <a className="lesson-figure-link" href={source} target="_blank" rel="noreferrer" aria-label="Open image source in a new tab">{image}</a> : image}
      {(caption || credit || source) && <figcaption>{[caption, credit].filter(Boolean).join(' · ')} {source &&
        <a className="lesson-figure-source" href={source} target="_blank" rel="noreferrer">Image source</a>}</figcaption>}
    </figure>;
  }
  if (block.type === 'html' && typeof block.html === 'string' && block.html.trim() && (!streaming || /<\/html>/i.test(block.html))) {
    const size = typeof block.height === 'number' && Number.isFinite(block.height) ? block.height : 460;
    return <InteractiveLesson html={block.html} title={string(block.title) || 'Interactive example'}
      caption={string(block.caption)} height={Math.max(260, Math.min(640, Math.round(size)))} />;
  }
  return null;
}

export function lessonHeading(raw: string) {
  return string(parseLesson(raw, false)?.title);
}

export default function LessonView({ raw, streaming = false }: { raw: string; streaming?: boolean }) {
  const lesson = useMemo(() => parseLesson(raw, streaming), [raw, streaming]);
  if (!lesson) return streaming && /^\s*(?:```|\{)/.test(raw)
    ? <div className="stream-skeleton" role="status"><span className="pagelm-orbui stream-skeleton-orb"><ThinkingSphere size={18} /></span>Composing lesson…</div>
    : streaming
      ? <p className="lesson-plain streaming-plain pagelm-orbui"><StreamingText text={raw} streaming by="word" /></p>
      : <AiChatMarkdown content={raw} />;
  const sections = objects(lesson.sections);
  const terms = strings(lesson.terms);
  const questions = objects(lesson.questions).filter(item => string(item.question));
  const cards = objects(lesson.flashcards).filter(item => string(item.question));
  const sources = objects(lesson.sources).filter(item => safeLink(item.url));
  return <>
    {string(lesson.title) && <h2>{string(lesson.title)}</h2>}
    <p>{string(lesson.introduction) || string(lesson.summary)}</p>
    {sections.map((section, index) => <section key={index}>
      {string(section.heading) && <h3>{string(section.heading)}</h3>}
      {Array.isArray(section.blocks)
        ? objects(section.blocks).map((block, blockIndex) => <div key={blockIndex}>{blockContent(block, streaming)}</div>)
        : <>{strings(section.paragraphs).map((text, position) => <p key={position}>{text}</p>)}
          {strings(section.key_points).length > 0 && blockContent({ type: 'list', items: section.key_points }, streaming)}</>}
    </section>)}
    {terms.length > 0 && <><h3>Important terms</h3><p>{terms.join(' · ')}</p></>}
    {questions.length > 0 && <><h3>Test your understanding</h3>{questions.map((item, index) => <details key={index}>
      <summary>{string(item.question)}</summary><p>{string(item.answer)}</p>
    </details>)}</>}
    {cards.length > 0 && <><h3>Flashcards</h3><div className="lesson-flashcards">{cards.map((item, index) => <details key={index}>
      <summary>{string(item.question)}</summary><p>{string(item.answer)}</p>
    </details>)}</div></>}
    {sources.length > 0 && <><h3>Sources consulted</h3><ul className="lesson-sources">{sources.map((source, index) => <li key={index}>
      <a href={string(source.url)} target="_blank" rel="noreferrer">{string(source.title) || string(source.url)}</a>
      {string(source.domain) && <small>{string(source.domain)}</small>}
      <p>{string(source.snippet) || string(source.excerpt)}</p>
    </li>)}</ul></>}
  </>;
}
