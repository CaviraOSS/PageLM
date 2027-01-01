'use client';

import CitationLink from '../../_components/CitationLink';
import type { CitationItem } from '../../_components/workspace-api';
import { AnimatedNumber } from './_orbui/components/animated-number';

/** Chat-local citation block: the shared citation list markup with OrbUI's rolling count in the heading. */
export default function ChatCitationList({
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
    <section className="citation-list-block pagelm-orbui" aria-label={heading}>
      <h4 className="citation-list-heading">
        {heading}
        <span className="citation-list-count">
          <AnimatedNumber value={citations.length} />
        </span>
      </h4>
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
