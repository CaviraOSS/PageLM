'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import EvidenceReaderPage from '../EvidenceReaderPage';

function ReaderRoute() {
  const params = useParams<{ sourceId?: string | string[] }>();
  const raw = Array.isArray(params?.sourceId) ? params.sourceId[0] : params?.sourceId ?? '';
  let sourceId = raw;
  try { sourceId = decodeURIComponent(raw); } catch {}
  return <EvidenceReaderPage sourceId={sourceId} />;
}

export default function SourceEvidenceRoutePage() {
  return (
    <Suspense fallback={<div className="evidence-state" role="status">Loading evidence…</div>}>
      <ReaderRoute />
    </Suspense>
  );
}
