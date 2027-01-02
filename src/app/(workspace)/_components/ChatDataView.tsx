import { chat_artifact_schemas, type ChartData, type TableData } from '../../../modules/workspace/chat-artifacts';

export type ChatData = { kind: 'chart'; data: ChartData } | { kind: 'table'; data: TableData };

export function parseChatData(kind: 'chart' | 'table', value: unknown): ChatData | null {
  if (kind === 'chart') {
    const chart = chat_artifact_schemas.chart.safeParse(value);
    return chart.success ? { kind, data: chart.data } : null;
  }
  const table = chat_artifact_schemas.table.safeParse(value);
  return table.success ? { kind, data: table.data } : null;
}

function DataTable({ title, columns, rows, rowHeadings }: {
  title: string;
  columns: string[];
  rows: string[][];
  rowHeadings?: boolean;
}) {
  return <div className="chat-data-scroll" role="region" aria-label={title + ' data'} tabIndex={0}>
    <table className="chat-data-table">
      <caption className="chat-sr">{title}</caption>
      <thead><tr>{columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, position) => rowHeadings && position === 0
        ? <th key={position} scope="row">{cell}</th> : <td key={position}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export default function ChatDataView({ title, content }: { title: string; content: ChatData }) {
  if (content.kind === 'table') {
    return <DataTable title={title} columns={content.data.columns} rows={content.data.rows} />;
  }
  const { categoryLabel, valueLabel, points } = content.data;
  const values = points.map(point => point.value);
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const span = max - min || 1;
  const zero = (-min / span) * 100;
  return <>
    <div className="chat-data-chart" aria-hidden="true">
      <div className="chat-data-axis"><span>{categoryLabel}</span><span>{valueLabel}</span></div>
      {points.map(({ label, value }, index) => {
        const end = ((value - min) / span) * 100;
        return <div className="chat-data-bar-row" key={index}>
          <span>{label}</span>
          <div className="chat-data-track">
            <span className="chat-data-zero" style={{ left: `${zero}%` }} />
            <span className={`chat-data-bar${value < 0 ? ' is-negative' : ''}`}
              style={{ left: `${Math.min(end, zero)}%`, width: `${Math.abs(end - zero)}%` }} />
          </div>
          <span className="chat-data-value">{String(value)}</span>
        </div>;
      })}
    </div>
    <details className="chat-data-alternative">
      <summary>View data table</summary>
      <DataTable title={title} columns={[categoryLabel, valueLabel]} rows={points.map(point => [point.label, String(point.value)])} rowHeadings />
    </details>
  </>;
}
