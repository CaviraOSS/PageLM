'use client';

import { Fragment } from 'react';
import { Mic } from 'lucide-react';
import ToolPage from '../../_components/ToolPage';
import { Icon } from '../../_components/Icon';
import { Field, Notice, Panel, Toolbar } from '@/components/pagelm/page-kit';

type Materials = {
  summary: string;
  keyPoints: string[];
  topics: string[];
  categories: string[];
  searchableKeywords: string[];
  studyGuide: {
    mainConcepts: string[];
    importantTerms: { term: string; definition: string }[];
    questions: string[];
    takeaways: string[];
  };
};

export type TranscribeModel = {
  text: string;
  filename: string;
  busy: boolean;
  done: boolean;
  error: string;
  notice: string;
  materials: Materials | null;
  back: () => void;
  selectFile: (file: File) => void;
  setText: (text: string) => void;
  submit: () => void;
  exportText: () => void;
};

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <Panel title={title}>
      <ul className="tr-list">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </Panel>
  );
}

export default function TranscribePage({ model }: { model: TranscribeModel }) {
  const { materials: value } = model;
  const notice = model.notice ? <Notice tone="info">{model.notice}</Notice> : null;

  return (
    <ToolPage
      accent="sky"
      icon={<Mic size={20} strokeWidth={1.6} />}
      back={model.back}
      title="Voice transcribe"
      description="Turn a lecture or recording into editable text"
      actions={
        <button type="button" className="pl-btn" disabled={!model.text} onClick={model.exportText}>
          <Icon name="download" size={15} />
          <span>Export</span>
        </button>
      }
    >
      <Panel>
        <form id="liveTranscriptForm" className="tr-upload" onSubmit={event => { event.preventDefault(); model.submit(); }}>
          <Field label="Recording" hint={model.filename || 'Audio or video · up to 10 MB'}>
            <input
              name="recording"
              type="file"
              accept="audio/*,video/*"
              disabled={model.busy}
              onChange={event => {
                const file = event.target.files?.[0];
                if (file) model.selectFile(file);
                event.target.value = '';
              }}
            />
          </Field>
          <Toolbar>
            <button className="pl-btn pl-btn--solid" type="submit" disabled={model.busy || !model.filename}>
              {model.busy ? 'Transcribing…' : 'Transcribe recording'}
            </button>
            <small className="pl-hint">
              Your recording is sent to the transcription provider. For longer transcripts, the first 50,000 characters are also
              sent to the configured model for study materials.
            </small>
          </Toolbar>
        </form>
        {model.error ? <Notice tone="error">{model.error}</Notice> : null}
        {model.busy ? <Notice tone="info">Transcribing your recording…</Notice> : null}
      </Panel>

      <Panel
        title="Transcript"
        note={model.text ? `${model.text.length.toLocaleString()} characters` : undefined}
      >
        <textarea
          id="liveTranscriptText"
          className="tr-editor"
          aria-label="Edit transcript"
          disabled={model.busy}
          placeholder={model.done ? 'No speech was detected.' : 'Your transcript will appear here.'}
          value={model.text}
          onChange={event => model.setText(event.target.value)}
        />
      </Panel>

      {value ? (
        <Panel title="Study materials">
          {notice}
          <p className="tr-summary">{value.summary}</p>
          <List title="Key points" items={value.keyPoints} />
          <List title="Topics" items={value.topics} />
          <List title="Categories" items={value.categories} />
          <List title="Search keywords" items={value.searchableKeywords} />
          <List title="Main concepts" items={value.studyGuide.mainConcepts} />
          {value.studyGuide.importantTerms.length > 0 && (
            <Panel title="Important terms">
              <dl className="tr-terms">
                {value.studyGuide.importantTerms.map((item, index) => (
                  <Fragment key={index}>
                    <dt>{item.term}</dt>
                    <dd>{item.definition}</dd>
                  </Fragment>
                ))}
              </dl>
            </Panel>
          )}
          <List title="Questions" items={value.studyGuide.questions} />
          <List title="Takeaways" items={value.studyGuide.takeaways} />
        </Panel>
      ) : (
        notice
      )}
      <style>{`
        .tr-upload { display: grid; gap: 12px; }
        .tr-editor { min-height: 240px; line-height: 1.7; font-size: 14px; }
        .tr-summary { margin: 0; font-size: 13.5px; line-height: 1.65; color: #d4d4d8; max-width: 74ch; }
        .tr-list { margin: 0; padding-left: 18px; display: grid; gap: 5px; font-size: 13px; line-height: 1.55; color: #d4d4d8; }
        .tr-terms { margin: 0; display: grid; grid-template-columns: minmax(0, 180px) minmax(0, 1fr); gap: 8px 16px; font-size: 12.5px; }
        .tr-terms dt { color: #f5f5f5; font-weight: 600; }
        .tr-terms dd { margin: 0; color: #b5b5b5; line-height: 1.5; }
        @media (max-width: 560px) { .tr-terms { grid-template-columns: minmax(0, 1fr); gap: 3px 0; } }
      `}</style>
    </ToolPage>
  );
}
