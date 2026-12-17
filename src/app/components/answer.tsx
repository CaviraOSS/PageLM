import { useState } from 'react';
import { parse_answer } from '../../modules/ai/answer.ts';

export default function Answer({ raw, index, practice }: { raw: string; index: number; practice: (topic: string) => void }) {
  const [copied, set_copied] = useState('');
  const data = parse_answer(raw);
  if (!data) return <article className="lesson"><div className="lesson-meta">✦ &nbsp; PageLM <span>· Study explanation</span></div><p className="prose">{raw}</p></article>;
  return <div className="answer-layout"><article className="lesson"><div className="lesson-meta">✦ &nbsp; PageLM <span>· Study explanation</span></div>
    <h2>{data.title}</h2><p>{data.introduction}</p>
    {data.sections.map((section, i) => <section id={`answer-${index}-section-${i}`} key={i}><h3>{String(i + 1).padStart(2, '0')}. {section.heading}</h3>
      {section.blocks.map((block, j) => {
        switch (block.type) {
          case 'paragraph': return <p key={j}>{block.text}</p>;
          case 'callout': return <div className={`takeaway ${block.tone === 'caution' ? 'caution' : ''}`} key={j}><b>{block.label}</b><p>{block.text}</p></div>;
          case 'list': return <ul key={j}>{block.items.map((item, k) => <li key={k}>{item}</li>)}</ul>;
          case 'table': return <div className="lesson-table" key={j}><table><thead><tr>{block.columns.map((column, k) => <th scope="col" key={k}>{column}</th>)}</tr></thead><tbody>{block.rows.map((row, k) => <tr key={k}>{row.map((cell, n) => <td key={n}>{cell}</td>)}</tr>)}</tbody></table></div>;
          case 'example': return <div className="lesson-example" key={j}><b>{block.question}</b><p>{block.explanation}</p></div>;
        }
      })}
    </section>)}
    {data.questions.length > 0 && <section><h3>Test your understanding</h3>{data.questions.map((item, i) => <details key={i}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</section>}
    <div className="lesson-actions"><button type="button" onClick={async () => {
      const sections = data.sections.map(section => [section.heading, ...section.blocks.map(block => {
        switch (block.type) {
          case 'paragraph': return block.text;
          case 'callout': return `${block.label}\n${block.text}`;
          case 'list': return block.items.map(item => `• ${item}`).join('\n');
          case 'table': return [block.columns, ...block.rows].map(row => row.join(' | ')).join('\n');
          case 'example': return `${block.question}\n${block.explanation}`;
        }
      })].join('\n\n'));
      const questions = data.questions.map(item => `${item.question}\n${item.answer}`);
      try { await navigator.clipboard.writeText([data.title, data.introduction, ...sections, ...(data.terms.length ? [`Important terms\n${data.terms.join(', ')}`] : []), ...(questions.length ? ['Test your understanding', ...questions] : [])].join('\n\n')); set_copied('Copied'); }
      catch { set_copied('Could not copy. Select the text to copy it.'); }
    }}>Copy explanation</button><button type="button" onClick={() => practice(data.title)}>Practise this topic</button><span role="status">{copied}</span></div>
  </article><aside className="outline"><b>In this answer</b>{data.sections.map((section, i) => <a href={`#answer-${index}-section-${i}`} key={i}>{section.heading}</a>)}
    {data.terms.length > 0 && <><b>Important terms</b><div className="answer-terms">{data.terms.map((term, i) => <span key={i}>{term}</span>)}</div></>}
    {data.questions.length > 0 && <p>{data.questions.length} recall questions below the lesson</p>}
  </aside></div>;
}
