import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
export const mindmap_schema = z.object({
  topic: text(100), summary: text(1000),
  branches: z.array(z.object({ title: text(80), description: text(1000) }).strict()).min(3).max(8)
}).strict();
export type mindmap = z.infer<typeof mindmap_schema>;
