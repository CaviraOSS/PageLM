import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
const list = z.array(text(500)).max(12);
export const study_schema = z.object({
  summary: text(3000), keyPoints: list, topics: list, categories: list, searchableKeywords: list,
  studyGuide: z.object({
    mainConcepts: list, importantTerms: z.array(z.object({ term: text(100), definition: text(1000) }).strict()).max(12),
    questions: list, takeaways: list
  }).strict()
}).strict();
export type study = z.infer<typeof study_schema>;
