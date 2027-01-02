import { z } from 'zod';
import { has_injected_html, WORKSPACE_LIMITS, type ChatArtifactKind } from './contracts.ts';

export const CHAT_DATA_LIMITS = {
  title: WORKSPACE_LIMITS.TITLE_MAX,
  label: 80,
  cell: 160,
  chartRows: 24,
  tableRows: 30,
  tableColumns: 6,
  chartMagnitude: 1e12,
} as const;

const plain = (min: number, max: number) => z.string().trim().min(min).max(max)
  .refine(value => !/[\u0000-\u001f\u007f-\u009f]/u.test(value) && !has_injected_html(value));

export const chat_artifact_title = plain(1, CHAT_DATA_LIMITS.title);
const label = plain(1, CHAT_DATA_LIMITS.label);

export const chat_artifact_schemas = {
  chart: z.object({
    version: z.literal(1),
    categoryLabel: label,
    valueLabel: label,
    points: z.array(z.object({
      label,
      value: z.number().min(-CHAT_DATA_LIMITS.chartMagnitude).max(CHAT_DATA_LIMITS.chartMagnitude),
    }).strict()).min(1).max(CHAT_DATA_LIMITS.chartRows),
  }).strict(),
  table: z.object({
    version: z.literal(1),
    columns: z.array(label).min(2).max(CHAT_DATA_LIMITS.tableColumns),
    rows: z.array(z.array(plain(0, CHAT_DATA_LIMITS.cell)).min(2).max(CHAT_DATA_LIMITS.tableColumns))
      .min(1).max(CHAT_DATA_LIMITS.tableRows),
  }).strict().refine(table => table.rows.every(row => row.length === table.columns.length)),
};

export type ChartData = z.infer<typeof chat_artifact_schemas.chart>;
export type TableData = z.infer<typeof chat_artifact_schemas.table>;
export type ChatArtifactRef = { kind: ChatArtifactKind; id?: string };
