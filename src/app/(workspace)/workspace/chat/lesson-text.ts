type Fields = Record<string, unknown>;
const row = (value: unknown): Fields => value && typeof value === 'object' ? value as Fields : {};
const text = (value: unknown) => typeof value === 'string' ? value : '';
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

export function lessonText(raw: string) {
  let data: Fields;
  try { data = row(JSON.parse(raw)); } catch { return raw; }
  if (!Array.isArray(data.sections)) return raw;
  const pieces = [text(data.title), text(data.introduction) || text(data.summary)];
  for (const value of data.sections) {
    const section = row(value);
    pieces.push(text(section.heading), ...array(section.paragraphs).map(text));
    if (Array.isArray(section.key_points)) pieces.push(section.key_points.map(item => `- ${text(item)}`).join('\n'));
    for (const bit of array(section.blocks)) {
      const block = row(bit);
      switch (block.type) {
        case 'paragraph': pieces.push(text(block.text)); break;
        case 'callout': pieces.push(`${block.tone === 'caution' ? 'Caution · ' : ''}${text(block.label)}: ${text(block.text)}`); break;
        case 'example': pieces.push([text(block.question), text(block.explanation)].join('\n')); break;
        case 'list': pieces.push(array(block.items).map(item => `- ${text(item)}`).join('\n')); break;
        case 'table': pieces.push([array(block.columns), ...array(block.rows).map(array)].map(items => items.map(text).join(' | ')).join('\n')); break;
        case 'image': pieces.push(text(block.caption) || text(block.alt)); break;
        case 'html': pieces.push([text(block.title), text(block.caption)].filter(Boolean).join(' — ')); break;
      }
    }
  }
  const terms = array(data.terms).map(text).filter(Boolean);
  if (terms.length) pieces.push(`Important terms\n${terms.join(' · ')}`);
  for (const entry of [...array(data.questions), ...array(data.flashcards)]) {
    const { question, answer } = row(entry);
    if (text(question)) pieces.push([text(question), text(answer)].filter(Boolean).join('\n'));
  }
  for (const entry of array(data.sources)) {
    const { title, url } = row(entry);
    if (/^https?:\/\//i.test(text(url))) pieces.push([text(title), text(url)].filter(Boolean).join(' — '));
  }
  return pieces.filter(Boolean).join('\n\n');
}
