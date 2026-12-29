import { z } from 'zod';
import { heading_key, type notes } from './notes_schema.ts';

const text = (max: number) => z.string().trim().min(1).max(max);
const node_id = z.string().regex(/^[A-Za-z0-9_-]{1,20}$/);
const figure = { title: text(100), caption: text(180) };
const side = z.object({ title: text(50), items: z.array(text(105)).min(2).max(3) }).strict();

export const chapter_visual_schema = z.discriminatedUnion('name', [
  z.object({ ...figure, name: z.literal('concept-map'),
    nodes: z.array(z.object({ id: node_id, label: text(42) }).strict()).min(3).max(5),
    edges: z.array(z.object({ from: node_id, to: node_id, label: text(24) }).strict()).min(2).max(6)
  }).strict(),
  z.object({ ...figure, name: z.literal('flow'),
    items: z.array(z.object({ title: text(50), text: text(105) }).strict()).min(3).max(4)
  }).strict(),
  z.object({ ...figure, name: z.literal('timeline'),
    events: z.array(z.object({ date: text(24), title: text(55), text: text(105) }).strict()).min(3).max(4)
  }).strict(),
  z.object({ ...figure, name: z.literal('compare'), left: side, right: side }).strict()
]);

type chapter_visual = z.infer<typeof chapter_visual_schema>;
type block = notes['sections'][number]['blocks'][number];

const distinct = (labels: string[]) => {
  const keys = new Set(labels.map(heading_key));
  return !keys.has('') && keys.size === labels.length;
};

export const chapter_visual_key = (visual: chapter_visual) => {
  const labels = visual.name === 'concept-map' ? visual.nodes.map(node => node.label)
    : visual.name === 'flow' ? visual.items.map(item => item.title)
      : visual.name === 'timeline' ? visual.events.map(event => event.title)
        : [visual.left.title, visual.right.title];
  return `${visual.name}:${labels.map(heading_key).sort().join('|')}`;
};

export const chapter_visual_issue = (visual: chapter_visual) => {
  if (visual.name === 'concept-map') {
    const ids = new Set(visual.nodes.map(node => node.id));
    const linked = new Set<string>(), edges = new Set<string>();
    if (ids.size !== visual.nodes.length || !distinct(visual.nodes.map(node => node.label))) {
      return 'Diagram nodes need distinct IDs and labels.';
    }
    for (const { from, to } of visual.edges) {
      const key = `${from}:${to}`;
      if (!ids.has(from) || !ids.has(to) || from === to || edges.has(key)) {
        return 'Diagram edges must connect two different existing nodes without duplicate edges.';
      }
      linked.add(from);
      linked.add(to);
      edges.add(key);
    }
    if (linked.size !== ids.size) return 'Connect each node to the diagram with a labeled relationship.';
  } else {
    const labels = visual.name === 'flow' ? visual.items.map(item => item.title)
      : visual.name === 'timeline' ? visual.events.map(event => event.title)
        : [visual.left.title, visual.right.title];
    if (!distinct(labels)) return 'Give every stage, event, or comparison side a distinct title.';
  }
};

export const insert_chapter_figure = (blocks: block[], figure: block, after_paragraph = 1) => {
  const at = blocks.findIndex(block => block.type === 'paragraph' && --after_paragraph === 0);
  const index = at < 0 ? blocks.length : at + 1;
  return [...blocks.slice(0, index), figure, ...blocks.slice(index)];
};

export const chapter_visual_block = ({ name, caption, ...props }: chapter_visual): block =>
  ({ type: 'component', name, caption, props });
