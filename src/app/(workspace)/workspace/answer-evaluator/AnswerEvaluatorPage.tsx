'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Badge, Btn, Card, ErrorNote, Field, InfoNote, Modal, ScopePicker, StudioShell, apiFetch, formatDate, jsonBody, pct, useSearchParam, useStudioScope,
} from '../math-lab/studio-kit';
import { AiButton } from '@/components/pagelm/ai-button';
import { GenStatus } from '../_studio/gen-status';

type CriterionInput = { id?: string; label: string; concept: string; maxPoints: number; description: string; expectedPoints: string };

type GradedCriterion = {
  id: string; label: string; concept: string; maxPoints: number; awarded: number; fraction: number;
  feedback: string; evidence: string; strengths: string[]; gaps: string[]; misconceptions: string[];
};

type Evaluation = {
  id: string;
  title: string;
  inputKind: string;
  extractedText: string;
  ocrEngine: string | null;
  mode: 'ai' | 'deterministic';
  rubric: GradedCriterion[];
  score: { earned: number; max: number; percent: number; band: string };
  strengths: string[];
  gaps: string[];
  misconceptions: string[];
  weakConcepts: { concept: string; criterionId: string; accuracy: number }[];
  feedback: string;
  warnings: string[];
  created: number;
};

type Overview = {
  submissions: Evaluation[];
  weakConcepts: { concept: string; detail: string; attempts: number; updated: number }[];
  capabilities: { aiGrading: boolean };
  rubricTemplate: { label: string; concept: string; maxPoints: number; description: string; expectedPoints: string[] }[];
};

const DEFAULT_RUBRIC: CriterionInput[] = [
  { label: 'Concept accuracy', concept: 'Core concept', maxPoints: 4, description: 'States the central idea correctly.', expectedPoints: 'definition\nkey relationship' },
  { label: 'Reasoning / working', concept: 'Method', maxPoints: 3, description: 'Shows a correct, complete method.', expectedPoints: 'step-by-step working\njustification' },
  { label: 'Final answer', concept: 'Result', maxPoints: 2, description: 'Reaches the correct final result with units.', expectedPoints: 'final answer\nunits' },
  { label: 'Presentation & notation', concept: 'Notation', maxPoints: 1, description: 'Clear notation and structure.', expectedPoints: 'clear structure' },
];

const to_rubric_payload = (criteria: CriterionInput[]) => criteria.map((criterion, index) => ({
  id: criterion.id ?? `c${index + 1}`,
  label: criterion.label.trim(),
  concept: criterion.concept.trim() || undefined,
  maxPoints: Number(criterion.maxPoints),
  description: criterion.description.trim() || undefined,
  expectedPoints: criterion.expectedPoints.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 20),
}));

export default function AnswerEvaluatorPage() {
  const idParam = useSearchParam('id');
  const scope = useStudioScope();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'text' | 'file'>('text');
  const [answerText, setAnswerText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [rubric, setRubric] = useState<CriterionInput[]>(DEFAULT_RUBRIC);
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [showText, setShowText] = useState(false);
  const [rubricOpen, setRubricOpen] = useState(false);

  const load_overview = useCallback(async () => {
    try {
      const data = await apiFetch<Overview>('/api/v1/studios/answer-evaluator');
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Answer Evaluator');
    }
  }, []);

  useEffect(() => { void load_overview(); }, [load_overview]);

  useEffect(() => {
    if (!idParam) return;
    (async () => {
      try {
        const data = await apiFetch<{ submission: Evaluation }>(`/api/v1/studios/answer-evaluator?id=${encodeURIComponent(idParam)}`);
        setEvaluation(data.submission);
      } catch { /* ignore missing id */ }
    })();
  }, [idParam]);

  const updateCriterion = (index: number, patch: Partial<CriterionInput>) => {
    setRubric(current => current.map((criterion, i) => i === index ? { ...criterion, ...patch } : criterion));
  };

  const addCriterion = () => {
    setRubric(current => [...current, { label: `Criterion ${current.length + 1}`, concept: '', maxPoints: 2, description: '', expectedPoints: '' }]);
  };

  const removeCriterion = (index: number) => {
    setRubric(current => current.length <= 1 ? current : current.filter((_, i) => i !== index));
  };

  const load_template = () => {
    if (!overview?.rubricTemplate) return;
    setRubric(overview.rubricTemplate.map(item => ({
      label: item.label, concept: item.concept, maxPoints: item.maxPoints, description: item.description, expectedPoints: item.expectedPoints.join('\n'),
    })));
  };

  const evaluate = async () => {
    setError('');
    const clean = rubric.map((criterion, index) => ({
      id: criterion.id ?? `c${index + 1}`,
      label: criterion.label.trim(),
      concept: criterion.concept.trim() || undefined,
      maxPoints: Number(criterion.maxPoints),
      description: criterion.description.trim() || undefined,
      expectedPoints: criterion.expectedPoints.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 20),
    }));
    if (clean.some(criterion => !criterion.label)) { setError('Every rubric criterion needs a label.'); return; }
    if (clean.some(criterion => !Number.isFinite(criterion.maxPoints) || criterion.maxPoints <= 0)) { setError('Every criterion needs a positive mark allocation.'); return; }
    if (mode === 'text' && !answerText.trim()) { setError('Paste or type the learner answer first.'); return; }
    if (mode === 'file' && !file) { setError('Choose an answer sheet image, PDF or text file.'); return; }
    setBusy(true);
    try {
      let data: { evaluation: Evaluation };
      if (mode === 'file' && file) {
        const form = new FormData();
        form.append('file', file);
        form.append('rubric', JSON.stringify(to_rubric_payload(rubric)));
        if (title.trim()) form.append('title', title.trim());
        if (scope.notebookId) form.append('notebookId', scope.notebookId);
        if (useAi) form.append('useAi', 'true');
        const response = await fetch('/api/v1/studios/answer-evaluator', { method: 'POST', body: form, credentials: 'same-origin' });
        const json = await response.json().catch(() => null) as { ok?: boolean; error?: string; evaluation?: Evaluation } | null;
        if (!response.ok || !json?.ok || !json.evaluation) throw new Error(json?.error || `Evaluation failed (${response.status})`);
        data = { evaluation: json.evaluation };
      } else {
        data = await apiFetch<{ evaluation: Evaluation }>('/api/v1/studios/answer-evaluator', jsonBody({
          title: title.trim() || 'Answer sheet',
          text: answerText,
          rubric: to_rubric_payload(rubric),
          ...(scope.notebookId ? { notebookId: scope.notebookId } : {}),
          useAi,
        }));
      }
      setEvaluation(data.evaluation);
      setShowText(false);
      await load_overview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed');
    } finally {
      setBusy(false);
    }
  };

  const load_submission = async (id: string) => {
    setError('');
    try {
      const data = await apiFetch<{ submission: Evaluation }>(`/api/v1/studios/answer-evaluator?id=${encodeURIComponent(id)}`);
      setEvaluation(data.submission);
      setShowText(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load submission');
    }
  };

  const remove_submission = async (id: string) => {
    try {
      await apiFetch(`/api/v1/studios/answer-evaluator?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (evaluation?.id === id) setEvaluation(null);
      await load_overview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete submission');
    }
  };

  const totalMax = rubric.reduce((sum, criterion) => sum + (Number(criterion.maxPoints) || 0), 0);

  return (
    <StudioShell
      kicker="New Studio Suite · Evaluation Labs"
      title="Answer Evaluator"
      subtitle="Upload handwritten, scanned or typed answer sheets, extract the text through OCR/PDF/text pipelines, grade criterion-by-criterion against an explicit marking rubric, and log weak concepts to your mastery profile."
      accent="emerald"
      actions={<Btn onClick={() => setRubricOpen(true)}>Edit rubric ({rubric.length} criteria · {totalMax} marks)</Btn>}
    >
      <div className="ssl-grid ssl-grid-main">
        <div className="ssl-col">
          <Card title="Answer sheet" subtitle="Images use local tesseract or configured vision OCR; PDFs use the document extractor; typed answers go straight through.">
            <div className="ssl-col">
              <Field label="Title (optional)">
                <input className="ssl-input" value={title} maxLength={160} placeholder="e.g. Thermodynamics mock Q3" disabled={busy} onChange={event => setTitle(event.target.value)} />
              </Field>
              <ScopePicker scope={scope} showTopic={false} disabled={busy} />
              <div className="ssl-tabs" role="tablist" aria-label="Answer input mode">
                <button type="button" role="tab" className="ssl-tab" aria-selected={mode === 'text'} onClick={() => setMode('text')}>Typed answer</button>
                <button type="button" role="tab" className="ssl-tab" aria-selected={mode === 'file'} onClick={() => setMode('file')}>Upload sheet (image / PDF / text)</button>
              </div>
              {mode === 'text' ? (
                <Field label="Learner answer" hint="Paste the full answer including working. Up to 30,000 characters.">
                  <textarea className="ssl-textarea" style={{ minHeight: 190 }} value={answerText} maxLength={30000} disabled={busy} onChange={event => setAnswerText(event.target.value)} placeholder="Type or paste the learner's answer here…" />
                </Field>
              ) : (
                <Field label="Answer sheet file" hint="PNG, JPEG, WEBP, TIFF, PDF, TXT or MD up to 1 MB. OCR availability is reported by the server.">
                  <input className="ssl-input" type="file" accept="image/*,application/pdf,text/plain,text/markdown,.txt,.md" disabled={busy} onChange={event => setFile(event.target.files?.[0] ?? null)} />
                </Field>
              )}
              <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                <label className="ssl-muted" style={{ display: 'flex', gap: 7, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={useAi} disabled={busy} onChange={event => setUseAi(event.target.checked)} />
                  Use AI examiner when configured {overview && !overview.capabilities.aiGrading ? '(not configured — deterministic rubric matching will run)' : '(falls back to deterministic matching)'}
                </label>
                <AiButton variant="solid" loadingLabel={['Checking rubric', 'Grading answer']} doneLabel="Graded" disabled={busy} onClick={() => evaluate()}>Grade answer</AiButton>
                {busy && <GenStatus label="Grading answer" />}
              </div>
              <ErrorNote message={error} />
              {overview && (
                <InfoNote>
                  <span>Deterministic mode matches expected rubric points and key terms conservatively, producing partial credit, evidence excerpts and gap notes without any provider. {overview.capabilities.aiGrading ? 'AI grading is available on this machine.' : 'No AI provider is configured right now.'}</span>
                </InfoNote>
              )}
            </div>
          </Card>

          <Card title="Recent submissions" subtitle={`${overview?.submissions.length ?? 0} saved evaluation${(overview?.submissions.length ?? 0) === 1 ? '' : 's'}`}>
            {!overview?.submissions.length ? (
              <p className="ssl-muted">No graded answers yet. Submit one above to see criterion feedback and weak-concept tracking.</p>
            ) : (
              <ul className="ssl-list">
                {overview.submissions.map(item => (
                  <li key={item.id} className="ssl-list-item" data-active={evaluation?.id === item.id}>
                    <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                      <button type="button" className="ssl-click" style={{ background: 'transparent', border: 0, padding: 0 }} onClick={() => void load_submission(item.id)}>
                        <div className="ssl-row" style={{ gap: 7, marginBottom: 4 }}>
                          <strong style={{ fontSize: 12.5, color: '#f0f0f7' }}>{item.title}</strong>
                          <Badge tone={item.score.percent >= 70 ? 'good' : item.score.percent >= 50 ? 'warn' : 'bad'}>{Math.round(item.score.percent)}%</Badge>
                          <Badge>{item.inputKind}</Badge>
                        </div>
                        <span className="ssl-muted">{item.score.earned}/{item.score.max} marks · {formatDate(item.created)}</span>
                      </button>
                      <Btn size="sm" variant="danger" onClick={() => void remove_submission(item.id)}>Delete</Btn>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {(overview?.weakConcepts.length ?? 0) > 0 && (
            <Card title="Weak concepts logged to mastery profile" subtitle="Concepts under 70% are recorded as quiz evidence and kept in the Answer Evaluator weak-concept ledger.">
              <ul className="ssl-list">
                {overview!.weakConcepts.slice(0, 10).map(item => (
                  <li key={item.concept} className="ssl-list-item">
                    <div className="ssl-row" style={{ justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 12.5, color: '#f1f1f7' }}>{item.concept}</strong>
                        <div className="ssl-muted">{item.detail}</div>
                      </div>
                      <Link href={`/workspace/quiz?topic=${encodeURIComponent(item.concept)}`} className="ssl-btn ssl-btn-sm" style={{ textDecoration: 'none' }}>Practise</Link>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="ssl-col">
          {!evaluation ? (
            <Card title="Evaluation">
              <div className="ssl-empty">
                <h3>No evaluation selected</h3>
                <p>Submit an answer sheet or pick a saved submission to review criterion-by-criterion marks, partial-credit strengths, gaps and misconceptions.</p>
              </div>
            </Card>
          ) : (
            <>
              <Card
                title={evaluation.title}
                subtitle={`${formatDate(evaluation.created)} · ${evaluation.inputKind}${evaluation.ocrEngine ? ` · OCR via ${evaluation.ocrEngine}` : ''} · ${evaluation.rubric.length} criteria`}
                actions={<><Badge tone={evaluation.mode === 'ai' ? 'accent' : 'default'}>{evaluation.mode === 'ai' ? 'AI examiner' : 'deterministic'}</Badge><Badge tone={evaluation.score.percent >= 85 ? 'good' : evaluation.score.percent >= 50 ? 'warn' : 'bad'}>{evaluation.score.band}</Badge></>}
              >
                <div className="ssl-col">
                  <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
                    <div>
                      <div style={{ fontSize: 38, fontWeight: 750, letterSpacing: '-.05em', color: '#fbfbfd', lineHeight: 1 }}>{Math.round(evaluation.score.percent)}%</div>
                      <div className="ssl-muted" style={{ marginTop: 4 }}>{evaluation.score.earned} / {evaluation.score.max} marks</div>
                    </div>
                    <div style={{ flex: 1, minWidth: 140, marginLeft: 16 }}>
                      <div className="ssl-progress"><span style={{ width: `${Math.max(0, Math.min(100, evaluation.score.percent))}%` }} /></div>
                      <p className="ssl-hint" style={{ marginTop: 6 }}>{evaluation.feedback}</p>
                    </div>
                  </div>
                  {evaluation.warnings.length > 0 && evaluation.warnings.map((warning, index) => <p className="ssl-warn" key={index} role="status">{warning}</p>)}
                  {evaluation.weakConcepts.length > 0 && (
                    <div>
                      <span className="ssl-label">Weak concepts logged</span>
                      <div className="ssl-inline-list" style={{ marginTop: 7 }}>
                        {evaluation.weakConcepts.map(weak => (
                          <Link key={weak.criterionId} href={`/workspace/quiz?topic=${encodeURIComponent(weak.concept)}`} className="ssl-chip" style={{ textDecoration: 'none' }}>
                            {weak.concept} · {pct(weak.accuracy)}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </Card>

              <Card title="Criterion-by-criterion feedback">
                <ul className="ssl-list">
                  {evaluation.rubric.map(criterion => {
                    const fraction = criterion.maxPoints > 0 ? criterion.awarded / criterion.maxPoints : 0;
                    return (
                      <li key={criterion.id} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                          <div>
                            <strong style={{ fontSize: 13, color: '#f3f3f9' }}>{criterion.label}</strong>
                            <div className="ssl-muted">{criterion.concept}</div>
                          </div>
                          <Badge tone={fraction >= 0.85 ? 'good' : fraction > 0 ? 'warn' : 'bad'}>{criterion.awarded}/{criterion.maxPoints} marks</Badge>
                        </div>
                        <div className="ssl-progress" style={{ marginBottom: 8 }}><span style={{ width: `${Math.round(fraction * 100)}%` }} /></div>
                        <p style={{ margin: '0 0 8px', fontSize: 12.5, color: '#d6d6e2', lineHeight: 1.55 }}>{criterion.feedback}</p>
                        {criterion.evidence && (
                          <details>
                            <summary className="ssl-hint" style={{ cursor: 'pointer' }}>Evidence from answer</summary>
                            <p className="ssl-muted" style={{ marginTop: 6, padding: '8px 10px', background: '#07070a', borderRadius: 8, border: '1px solid #1a1a22' }}>&ldquo;{criterion.evidence}&rdquo;</p>
                          </details>
                        )}
                        {criterion.strengths.length > 0 && <div className="ssl-muted" style={{ marginTop: 6 }}><strong style={{ color: '#95e8ba' }}>Strength:</strong> {criterion.strengths.join(' ')}</div>}
                        {criterion.gaps.length > 0 && <div className="ssl-muted" style={{ marginTop: 4 }}><strong style={{ color: '#f1d08d' }}>Gap:</strong> {criterion.gaps.join(' ')}</div>}
                        {criterion.misconceptions.length > 0 && <div className="ssl-muted" style={{ marginTop: 4 }}><strong style={{ color: '#ffabb4' }}>Misconception:</strong> {criterion.misconceptions.join(' ')}</div>}
                      </li>
                    );
                  })}
                </ul>
              </Card>

              {(evaluation.strengths.length > 0 || evaluation.gaps.length > 0 || evaluation.misconceptions.length > 0) && (
                <Card title="Summary of strengths, gaps and misconceptions">
                  <div className="ssl-col">
                    {evaluation.strengths.length > 0 && (
                      <div><span className="ssl-label">Strengths</span><ul className="ssl-list" style={{ marginTop: 7 }}>{evaluation.strengths.map((item, index) => <li key={index} className="ssl-list-item ssl-muted">{item}</li>)}</ul></div>
                    )}
                    {evaluation.gaps.length > 0 && (
                      <div><span className="ssl-label">Gaps</span><ul className="ssl-list" style={{ marginTop: 7 }}>{evaluation.gaps.map((item, index) => <li key={index} className="ssl-list-item ssl-muted">{item}</li>)}</ul></div>
                    )}
                    {evaluation.misconceptions.length > 0 && (
                      <div><span className="ssl-label">Misconceptions</span><ul className="ssl-list" style={{ marginTop: 7 }}>{evaluation.misconceptions.map((item, index) => <li key={index} className="ssl-list-item ssl-muted">{item}</li>)}</ul></div>
                    )}
                  </div>
                </Card>
              )}

              <Card title="Extracted answer text" subtitle={`${evaluation.extractedText.length} characters extracted${evaluation.ocrEngine ? ` via ${evaluation.ocrEngine}` : ''}`} actions={<Btn size="sm" onClick={() => setShowText(value => !value)}>{showText ? 'Hide' : 'Show text'}</Btn>}>
                {showText && <pre className="ssl-pre" style={{ maxHeight: 300, marginTop: 8 }}>{evaluation.extractedText}</pre>}
                {!showText && <p className="ssl-muted">The extracted text is stored with the submission so every mark stays auditable.</p>}
              </Card>
            </>
          )}
        </div>
      </div>

      <Modal open={rubricOpen} title="Marking rubric" onClose={() => setRubricOpen(false)} width={840}>
        <div className="ssl-col">
          <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
            <p className="ssl-hint">Explicit criteria drive grading. Add expected marking points (one per line) so deterministic and AI grading share the same standard. Total: {totalMax} marks.</p>
            <div className="ssl-row">
              <Btn size="sm" onClick={load_template} disabled={!overview?.rubricTemplate}>Load template</Btn>
              <Btn size="sm" onClick={addCriterion}>Add criterion</Btn>
            </div>
          </div>
          <div style={{ maxHeight: '58vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rubric.map((criterion, index) => (
              <div key={index} className="ssl-list-item">
                <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <Badge tone="accent">Criterion {index + 1}</Badge>
                  <Btn size="sm" variant="danger" onClick={() => removeCriterion(index)} disabled={rubric.length <= 1}>Remove</Btn>
                </div>
                <div className="ssl-grid ssl-grid-2">
                  <Field label="Label">
                    <input className="ssl-input" value={criterion.label} onChange={event => updateCriterion(index, { label: event.target.value })} />
                  </Field>
                  <Field label="Concept (for mastery logging)">
                    <input className="ssl-input" value={criterion.concept} placeholder={criterion.label} onChange={event => updateCriterion(index, { concept: event.target.value })} />
                  </Field>
                </div>
                <div className="ssl-row" style={{ alignItems: 'flex-end', marginTop: 8 }}>
                  <Field label="Max points">
                    <input className="ssl-input" type="number" min={0.5} step={0.5} value={criterion.maxPoints} onChange={event => updateCriterion(index, { maxPoints: Number(event.target.value) })} />
                  </Field>
                  <Field label="Description">
                    <input className="ssl-input" value={criterion.description} onChange={event => updateCriterion(index, { description: event.target.value })} />
                  </Field>
                </div>
                <Field label="Expected marking points (one per line)">
                  <textarea className="ssl-textarea" style={{ minHeight: 64 }} value={criterion.expectedPoints} onChange={event => updateCriterion(index, { expectedPoints: event.target.value })} />
                </Field>
              </div>
            ))}
          </div>
          <div className="ssl-row" style={{ justifyContent: 'flex-end' }}>
            <Btn variant="primary" onClick={() => setRubricOpen(false)}>Done</Btn>
          </div>
        </div>
      </Modal>
    </StudioShell>
  );
}
