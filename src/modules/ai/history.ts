import { parse_answer } from './answer.ts';

type message = { role: string; content: string };

const readable = (content: string) => {
  const answer = parse_answer(content);
  if (!answer) return content;
  return [answer.title, answer.introduction,
    ...(answer.terms.length ? [`Important terms: ${answer.terms.join(', ')}`] : []),
    ...answer.questions.map(item => `Recall question: ${item.question}\nAnswer: ${item.answer}`),
    ...answer.sections.flatMap(section => [section.heading, ...section.blocks.map(block => {
    switch (block.type) {
      case 'paragraph': case 'callout': return block.text;
      case 'list': return block.items.join('\n');
      case 'table': return [block.columns, ...block.rows].map(row => row.join(' | ')).join('\n');
      case 'example': return `${block.question}\n${block.explanation}`;
      case 'image': return `[Image: ${block.caption}]`;
      case 'html': return `[Interactive example: ${block.title}]${block.caption ? ` ${block.caption}` : ''}`;
    }
  })])].join('\n');
};

// Bound history sent to the model, keeping complete recent messages where possible.
export const model_history = (rows: message[]) => {
  const out: message[] = [];
  let remaining = 24000;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.role !== 'user' && row.role !== 'assistant') continue;
    let content = row.role === 'assistant' ? readable(row.content) : row.content;
    if (row.role === 'assistant' && content.length > 8000) {
      const suffix = '\n[Previous answer truncated]';
      let end = 8000 - suffix.length;
      if (content.charCodeAt(end - 1) >= 0xd800 && content.charCodeAt(end - 1) <= 0xdbff) end--;
      content = content.slice(0, end) + suffix;
    }
    if (content.length > remaining) break;
    out.push({ role: row.role, content }); remaining -= content.length;
  }
  out.reverse();
  if (out[0]?.role === 'assistant') out.shift();
  return out;
};
