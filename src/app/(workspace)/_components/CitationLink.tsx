'use client';

import Link from 'next/link';
import { Icon } from './Icon';
import { citationHref, type CitationItem } from './workspace-api';

export function citationAnchorLabel(citation: CitationItem): string {
  if (!citation.available) return 'Source unavailable';
  if (citation.anchor.kind === 'page') {
    return citation.anchor.label ? 'p. ' + citation.anchor.label : 'p. ' + citation.anchor.page;
  }
  return 'Extracted text';
}

export default function CitationLink({
  citation,
  compact = false,
}: {
  citation: CitationItem;
  compact?: boolean;
}) {
  const href = citationHref(citation.sourceId, citation.chunkId);
  const label = citationAnchorLabel(citation);

  if (!citation.available) {
    return (
      <Link
        href={href}
        className="citation-chip citation-chip-unavailable"
        title="This cited source is no longer available"
        data-citation-id={citation.id}
        data-citation-available="false"
      >
        <Icon name="info" size={12} />
        <span className="citation-chip-anchor">Unavailable</span>
        {!compact && <span className="citation-chip-file">{citation.filename}</span>}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className={'citation-chip' + (compact ? ' citation-chip-compact' : '')}
      title={'Open ' + citation.filename + ' (' + label + ')'}
      data-citation-id={citation.id}
      data-citation-available="true"
    >
      <Icon name={citation.anchor.kind === 'page' ? 'file' : 'notes'} size={12} />
      <span className="citation-chip-anchor">{label}</span>
      {!compact && <span className="citation-chip-file">{citation.filename}</span>}
    </Link>
  );
}

export function CitationList({
  citations,
  heading = 'Evidence citations',
  showExcerpts = true,
}: {
  citations: CitationItem[];
  heading?: string;
  showExcerpts?: boolean;
}) {
  if (!citations.length) return null;
  return (
    <section className="citation-list-block" aria-label={heading}>
      <h4 className="citation-list-heading">{heading}</h4>
      <ul className="citation-list-items">
        {citations.map(citation => (
          <li key={citation.id} className="citation-list-item">
            <div className="citation-list-row">
              <CitationLink citation={citation} />
              {citation.target && <span className="citation-target-tag">{citation.target}</span>}
            </div>
            {showExcerpts && (
              citation.available && citation.excerpt
                ? <blockquote className="citation-excerpt">{citation.excerpt}</blockquote>
                : <p className="citation-unavailable-note">This cited source is no longer available.</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
