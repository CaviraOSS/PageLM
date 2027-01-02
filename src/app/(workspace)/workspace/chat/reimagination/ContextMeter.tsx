'use client';

import { useState } from 'react';

export type MeasuredContext = {
  messages: number;
  documents: number;
  citations: number;
  characters: number;
};

/**
 * Bencho `context-meter` bar geometry (stacked segments, rounded outer edges,
 * rolling figure) driven only by measured session facts. Unmeasured model window
 * data is never invented; the character-derived token figure is labelled as an
 * estimate.
 */
export default function ContextMeter({ measured }: { measured: MeasuredContext }) {
  const [open, setOpen] = useState(false);
  const total = Math.max(1, measured.messages + measured.documents + measured.citations);
  const segments = [
    { id: 'messages', value: measured.messages, label: 'Messages' },
    { id: 'documents', value: measured.documents, label: 'Attachments' },
    { id: 'citations', value: measured.citations, label: 'Citations' },
  ];
  const estimate = Math.round(measured.characters / 4);

  return (
    <div className="lm-rm-meter">
      <button
        type="button"
        className="lm-rm-meter__trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Session context: ${measured.messages} messages, ${measured.documents} attachments, ${measured.citations} citations`}
        onClick={() => setOpen(value => !value)}
      >
        <span className="lm-rm-meter__title">Context</span>
        <span className="lm-rm-meter__bar" aria-hidden="true">
          {segments.map((segment, index) => (
            <i
              key={segment.id}
              data-kind={segment.id}
              style={{ flexGrow: Math.max(segment.value, segment.value === 0 ? 0 : 0.001), borderRadius: index === 0 ? '5px 2px 2px 5px' : '2px 5px 5px 2px' }}
            />
          ))}
        </span>
        <span className="lm-rm-meter__count">{measured.messages + measured.documents + measured.citations}</span>
      </button>
      {open && (
        <div className="lm-rm-meter__pop" role="dialog" aria-label="Measured session context">
          <p className="lm-rm-meter__head">Measured in this session</p>
          <ul>
            <li><i data-kind="messages" /> {measured.messages} message{measured.messages === 1 ? '' : 's'}</li>
            <li><i data-kind="documents" /> {measured.documents} attachment{measured.documents === 1 ? '' : 's'}</li>
            <li><i data-kind="citations" /> {measured.citations} citation{measured.citations === 1 ? '' : 's'}</li>
          </ul>
          <p className="lm-rm-meter__note">
            {measured.characters.toLocaleString()} characters in this session · ≈{estimate.toLocaleString()} tokens (estimate, characters ÷ 4)
          </p>
        </div>
      )}
    </div>
  );
}
