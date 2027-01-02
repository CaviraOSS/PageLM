'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Badge, Btn, Card, ErrorNote, Field, InfoNote, ScopePicker, StudioShell, apiFetch, formatDate, jsonBody, useSearchParam, useStudioScope,
} from '../math-lab/studio-kit';
import { AiButton } from '@/components/pagelm/ai-button';
import { GenStatus } from '../_studio/gen-status';

type SourceRef = { sourceId: string; filename: string; revision: number; page: number | null; excerpt: string };
type AssignmentQuestion = {
  id: string; number: number; type: string; question: string; marks: number; difficulty: string;
  sourceRefs: SourceRef[]; markingScheme: { criteria: { label: string; marks: number; guidance: string }[]; modelAnswer: string }; hint?: string;
};
type Assignment = {
  id: string; kind: string; title: string; subject: string; created: number; updated: number;
  payload: {
    title: string; kind: string; subject: string; topic: string; instructions: string; difficulty: string; mode: string;
    totalMarks: number; estimatedMinutes: number; questions: AssignmentQuestion[]; warnings: string[];
  };
  provenance: { generatedBy: string; notebookId: string | null; sourceIds: string[]; sourceRevisions: Record<string, number>; sources: { id: string; filename: string; revision: number; excerpt: string }[]; createdAt: number };
};

const KINDS: [string, string][] = [
  ['worksheet', 'Worksheet'],
  ['problem-set', 'Problem set'],
  ['mock-exam', 'Mock exam'],
  ['marking-scheme', 'Marking scheme pack'],
  ['self-study', 'Self-study practice'],
];

export default function AssignmentsPage() {
  const idParam = useSearchParam('id');
  const scope = useStudioScope();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [active, setActive] = useState<Assignment | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('worksheet');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('mixed');
  const [questionCount, setQuestionCount] = useState('8');
  const [instructions, setInstructions] = useState('');
  const [useAi, setUseAi] = useState(false);
  const [showScheme, setShowScheme] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loadedParam = useCallback((assignment: Assignment) => { setActive(assignment); setShowScheme(true); }, []);

  const load_list = useCallback(async () => {
    try {
      const data = await apiFetch<{ assignments: Assignment[] }>('/api/v1/studios/assignments');
      setAssignments(data.assignments ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load assignments');
    }
  }, []);

  useEffect(() => { void load_list(); }, [load_list]);

  useEffect(() => {
    if (!idParam) return;
    (async () => {
      try {
        const data = await apiFetch<{ assignment: Assignment }>(`/api/v1/studios/assignments?id=${encodeURIComponent(idParam)}`);
        loadedParam(data.assignment);
      } catch { /* ignore */ }
    })();
  }, [idParam, loadedParam]);

  const open_assignment = async (id: string) => {
    setError('');
    try {
      const data = await apiFetch<{ assignment: Assignment }>(`/api/v1/studios/assignments?id=${encodeURIComponent(id)}`);
      loadedParam(data.assignment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load assignment');
    }
  };

  const generate = async () => {
    setError('');
    const count = Number(questionCount);
    if (!Number.isInteger(count) || count < 2 || count > 25) { setError('Question count must be between 2 and 25.'); return; }
    if (!scope.notebookId && !scope.sourceIds.length && !topic.trim()) { setError('Select a notebook/source or enter a topic.'); return; }
    setBusy(true);
    try {
      const data = await apiFetch<{ assignment: Assignment }>('/api/v1/studios/assignments', jsonBody({
        ...(title.trim() ? { title: title.trim() } : {}),
        kind,
        ...(topic.trim() ? { topic: topic.trim() } : {}),
        difficulty,
        questionCount: count,
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
        ...(scope.notebookId ? { notebookId: scope.notebookId } : {}),
        ...(scope.sourceIds.length ? { sourceIds: scope.sourceIds } : {}),
        useAi,
      }));
      loadedParam(data.assignment);
      await load_list();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate assignment');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await apiFetch(`/api/v1/studios/assignments?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (active?.id === id) setActive(null);
      await load_list();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete assignment');
    }
  };

  const base = active ? `/api/v1/studios/assignments?id=${encodeURIComponent(active.id)}` : '';

  return (
    <StudioShell
      kicker="New Studio Suite · Curriculum"
      title="Assignment Studio"
      subtitle="Build printable worksheets, structured problem sets and marking schemes grounded in your notebook sources, with page-level provenance and exportable print-ready HTML and Markdown."
      accent="amber"
      actions={active ? <><a className="ssl-btn ssl-btn-primary" href={`${base}&format=html&scheme=${showScheme ? '1' : '0'}`} target="_blank" rel="noopener noreferrer">Open print view</a><a className="ssl-btn" href={`${base}&format=md`} download>Download Markdown</a></> : undefined}
    >
      <div className="ssl-grid ssl-grid-main">
        <div className="ssl-col">
          <Card title="Build an assignment" subtitle="Questions and marking points are extracted from selected source chapters; AI is optional and falls back to deterministic source-grounded generation.">
            <div className="ssl-col">
              <ScopePicker scope={scope} topicValue={topic} onTopicChange={setTopic} topicPlaceholder="e.g. Thermodynamics, Cell cycle, Recursion" disabled={busy} />
              <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
                <Field label="Title (optional)">
                  <input className="ssl-input" value={title} maxLength={160} placeholder="Auto-generated from notebook/topic" disabled={busy} onChange={event => setTitle(event.target.value)} />
                </Field>
                <Field label="Format">
                  <select className="ssl-select" value={kind} disabled={busy} onChange={event => setKind(event.target.value)}>
                    {KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </Field>
              </div>
              <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
                <Field label="Questions">
                  <input className="ssl-input" type="number" min={2} max={25} value={questionCount} disabled={busy} onChange={event => setQuestionCount(event.target.value)} />
                </Field>
                <Field label="Difficulty">
                  <select className="ssl-select" value={difficulty} disabled={busy} onChange={event => setDifficulty(event.target.value)}>
                    <option value="mixed">Mixed</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </Field>
                <label className="ssl-muted" style={{ display: 'flex', gap: 7, alignItems: 'center', cursor: 'pointer', paddingBottom: 9 }}>
                  <input type="checkbox" checked={useAi} disabled={busy} onChange={event => setUseAi(event.target.checked)} /> Use AI when configured
                </label>
              </div>
              <Field label="Instructions (optional)">
                <input className="ssl-input" value={instructions} maxLength={1200} placeholder="Answer all questions. Show working where marks are indicated." disabled={busy} onChange={event => setInstructions(event.target.value)} />
              </Field>
              <div className="ssl-row" style={{ justifyContent: 'flex-end' }}>
                <AiButton variant="solid" loadingLabel={['Grounding sources', 'Building assignment']} doneLabel="Ready" disabled={busy} onClick={() => generate()}>Generate assignment</AiButton>
                {busy && <GenStatus label="Building assignment" />}
              </div>
              <ErrorNote message={error} />
              <InfoNote>
                <span>Provenance keeps each source&apos;s filename, revision, page and excerpt. Export the print view as PDF from your browser, or download Markdown for editing.</span>
              </InfoNote>
            </div>
          </Card>

          <Card title="Saved assignments" subtitle={`${assignments.length} saved assignment${assignments.length === 1 ? '' : 's'}`}>
            {assignments.length === 0 ? (
              <p className="ssl-muted">No assignments saved yet. Generate one from your sources to keep its provenance and marking scheme.</p>
            ) : (
              <ul className="ssl-list">
                {assignments.map(item => (
                  <li key={item.id} className="ssl-list-item" data-active={active?.id === item.id}>
                    <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                      <button type="button" className="ssl-click" style={{ background: 'transparent', border: 0, padding: 0 }} onClick={() => void open_assignment(item.id)}>
                        <div className="ssl-row" style={{ gap: 7, marginBottom: 4 }}>
                          <strong style={{ fontSize: 12.5, color: '#f1f1f8' }}>{item.title}</strong>
                          <Badge tone="accent">{item.kind}</Badge>
                          <Badge>{item.payload.mode}</Badge>
                        </div>
                        <span className="ssl-muted">{item.payload.questions.length} questions · {item.payload.totalMarks} marks · {formatDate(item.updated)}</span>
                      </button>
                      <Btn size="sm" variant="danger" onClick={() => void remove(item.id)}>Delete</Btn>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="ssl-col">
          {!active ? (
            <Card title="Assignment preview">
              <div className="ssl-empty">
                <h3>Nothing selected</h3>
                <p>Generate an assignment or choose a saved one to preview questions, marking scheme, provenance and print exports.</p>
              </div>
            </Card>
          ) : (
            <>
              <Card
                title={active.payload.title}
                subtitle={`${KINDS.find(([id]) => id === active.payload.kind)?.[1] ?? active.payload.kind} · ${active.payload.subject} · ${active.payload.questions.length} questions · ${active.payload.totalMarks} marks · ~${active.payload.estimatedMinutes} min`}
                actions={<><Badge tone={active.payload.mode === 'ai' ? 'accent' : 'default'}>{active.payload.mode}</Badge><Btn size="sm" onClick={() => setShowScheme(value => !value)}>{showScheme ? 'Hide marking scheme' : 'Show marking scheme'}</Btn></>}
              >
                <div className="ssl-col">
                  {active.payload.topic && <p className="ssl-muted" style={{ margin: 0 }}><strong style={{ color: '#e7e7f0' }}>Topic:</strong> {active.payload.topic}</p>}
                  <p className="ssl-muted" style={{ margin: 0 }}><strong style={{ color: '#e7e7f0' }}>Instructions:</strong> {active.payload.instructions}</p>
                  {active.payload.warnings.map((warning, index) => <p className="ssl-warn" key={index} role="status">{warning}</p>)}
                  <div className="ssl-row">
                    <a className="ssl-btn ssl-btn-sm" href={`${base}&format=html&scheme=${showScheme ? '1' : '0'}`} target="_blank" rel="noopener noreferrer">Print view</a>
                    <a className="ssl-btn ssl-btn-sm" href={`${base}&format=html&scheme=${showScheme ? '1' : '0'}`} download={`${active.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.html`}>Download HTML</a>
                    <a className="ssl-btn ssl-btn-sm" href={`${base}&format=md`} download={`${active.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.md`}>Download Markdown</a>
                  </div>
                </div>
              </Card>

              <Card title="Questions" subtitle="Printable paper preview with marks and per-question provenance.">
                <ol className="ssl-list" style={{ counterReset: 'none' }}>
                  {active.payload.questions.map(question => (
                    <li key={question.id} className="ssl-list-item">
                      <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                        <div className="ssl-row" style={{ gap: 6 }}>
                          <Badge tone="accent">{question.type}</Badge>
                          <Badge>{question.difficulty}</Badge>
                        </div>
                        <Badge tone="warn">{question.marks} mark{question.marks === 1 ? '' : 's'}</Badge>
                      </div>
                      <div style={{ fontSize: 13.5, lineHeight: 1.55, color: '#ededf5' }}><strong>{question.number}.</strong> {question.question}</div>
                      {question.hint && <p className="ssl-hint" style={{ marginTop: 6 }}>Hint: {question.hint}</p>}
                      {question.sourceRefs.map(ref => (
                        <p key={ref.sourceId} className="ssl-hint" style={{ marginTop: 6 }}>
                          Source: {ref.filename} · revision {ref.revision}{ref.page ? ` · p. ${ref.page}` : ''}
                        </p>
                      ))}
                      {showScheme && (
                        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #1b1b23' }}>
                          <span className="ssl-label">Marking scheme</span>
                          <ul className="ssl-list" style={{ marginTop: 6 }}>
                            {question.markingScheme.criteria.map((criterion, index) => (
                              <li key={index} className="ssl-muted" style={{ fontSize: 12 }}>• <strong style={{ color: '#e0e0ea' }}>{criterion.label}</strong> ({criterion.marks}) — {criterion.guidance}</li>
                            ))}
                          </ul>
                          <p className="ssl-muted" style={{ marginTop: 6 }}><strong style={{ color: '#e0e0ea' }}>Model answer:</strong> {question.markingScheme.modelAnswer}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </Card>

              <Card title="Provenance" subtitle={`Generated by ${active.provenance.generatedBy} · ${formatDate(active.provenance.createdAt)}`}>
                {active.provenance.sources.length === 0 ? (
                  <p className="ssl-muted">Topic-only assignment; no external sources were cited.</p>
                ) : (
                  <ul className="ssl-list">
                    {active.provenance.sources.map(source => (
                      <li key={source.id} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <strong style={{ fontSize: 12.5, color: '#f0f0f7' }}>{source.filename}</strong>
                          <Badge>revision {source.revision}</Badge>
                        </div>
                        <p className="ssl-muted" style={{ margin: 0 }}>{source.excerpt}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </StudioShell>
  );
}
