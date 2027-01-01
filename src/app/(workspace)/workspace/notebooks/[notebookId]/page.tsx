'use client';

import { useParams } from 'next/navigation';
import NotebookDetailPage from '../NotebookDetailPage';

export default function NotebookDetailRoutePage() {
  const params = useParams<{ notebookId?: string | string[] }>();
  const raw = Array.isArray(params?.notebookId) ? params.notebookId[0] : params?.notebookId ?? '';
  let notebookId = raw;
  try { notebookId = decodeURIComponent(raw); } catch {}
  return <NotebookDetailPage notebookId={notebookId} />;
}
