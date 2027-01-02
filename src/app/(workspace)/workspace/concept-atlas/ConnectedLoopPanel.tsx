'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Btn, Card, ErrorNote, Field, InfoNote, apiFetch, formatDate, jsonBody } from '../math-lab/studio-kit';

type LoopSourceRef = { sourceId: string; filename: string; revision: number; page: number | null; excerpt: string };
type LoopRecommendation = {
  type: string;
  title: string;
  reason: string;
  route: string;
  estimatedMinutes: number;
  concept: string | null;
  leverageScore: number;
  provenance: { notebookId: string; notebookTitle: string; sourceIds: string[]; sources: LoopSourceRef[]; evidence: string[] };
};
type LoopStep = { step: number; title: string; summary: string; details: string[] };
type PlannerTask = { title: string; concept: string | null; reason: string; estMins: number; priority: number; dueInDays: number; sourceRefs: LoopSourceRef[] };
type PlannerProposal = {
  id: string; notebookId: string; notebookTitle: string; status: string; summary: string; tasks: PlannerTask[];
  createdAt: number; updatedAt: number; acceptedTaskIds?: string[];
};
type LoopRun = {
  id: string; notebookId: string; notebookTitle: string; notebookSubject: string; createdAt: number;
  steps: LoopStep[]; recommendation: LoopRecommendation; alternates: LoopRecommendation[];
  plannerProposal: PlannerProposal | null;
  chapters: { title: string; sourceId: string; filename: string; page: number | null; excerpt: string; concepts: string[]; prerequisites: string[] }[];
  mastery: { concept: string; accuracy: number | null; attempts: number; status: string; dueCards: number; retention: number | null }[];
  forgetting: { dueCards: number; atRiskCards: number; averageRetention: number | null; lowRetentionConcepts: string[] };
  warnings: string[];
};
type LoopOverview = {
  notebooks: { id: string; title: string; subject: string; archived: boolean }[];
  runs: LoopRun[];
  proposals: PlannerProposal[];
};

export default function ConnectedLoopPanel() {
  const [overview, setOverview] = useState<LoopOverview | null>(null);
  const [notebookId, setNotebookId] = useState('');
  const [run, setRun] = useState<LoopRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [acting, setActing] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load_overview = useCallback(async () => {
    try {
      const data = await apiFetch<LoopOverview>('/api/v1/studios/connected-loop');
      setOverview(data);
      setNotebookId(current => current || data.notebooks[0]?.id || '');
      setRun(current => current ?? data.runs[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the Connected Learning Loop');
    }
  }, []);

  useEffect(() => { void load_overview(); }, [load_overview]);

  const pick_notebook = (id: string) => {
    setNotebookId(id);
    const latest = overview?.runs.find(item => item.notebookId === id) ?? null;
    setRun(latest);
    setNotice('');
    setError('');
  };

  const run_loop = async () => {
    if (!notebookId) { setError('Select a notebook first.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await apiFetch<{ run: LoopRun }>('/api/v1/studios/connected-loop', jsonBody({ action: 'run', notebookId }));
      setRun(data.run);
      setNotice(`Loop complete: ${data.run.recommendation.title}`);
      await load_overview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run the connected loop');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (action: 'accept-plan' | 'reject-plan', proposal: PlannerProposal) => {
    setActing(proposal.id); setError(''); setNotice('');
    try {
      const data = await apiFetch<{ proposal: PlannerProposal; createdTaskIds?: string[] }>('/api/v1/studios/connected-loop', jsonBody({ action, proposalId: proposal.id }));
      if (run?.plannerProposal?.id === proposal.id) setRun({ ...run, plannerProposal: data.proposal });
      setNotice(action === 'accept-plan'
        ? `Added ${data.createdTaskIds?.length ?? 0} task${(data.createdTaskIds?.length ?? 0) === 1 ? '' : 's'} to your Planner.`
        : 'Planner revision proposal rejected. Nothing was added.');
      await load_overview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the proposal');
    } finally {
      setActing('');
    }
  };

  return (
    <div style={{ marginTop: 18 }}>
      <Card
        title="Connected Learning Loop (§12)"
        subtitle="Seven-step loop per notebook: extract chapters/concepts/prerequisites → check mastery and forgetting curve → review mistakes → map prerequisite gaps → stage a reviewable Planner revision proposal → recommend the highest-leverage next activity with full provenance."
        actions={<Btn variant="primary" onClick={() => void run_loop()} disabled={busy || !notebookId}>{busy ? 'Running 7 steps…' : 'Run connected loop'}</Btn>}
      >
        <div className="ssl-col">
          <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
            <Field label="Notebook">
              <select className="ssl-select" value={notebookId} disabled={busy} onChange={event => pick_notebook(event.target.value)}>
                <option value="">Choose a notebook…</option>
                {(overview?.notebooks ?? []).map(notebook => (
                  <option key={notebook.id} value={notebook.id}>{notebook.title} · {notebook.subject}{notebook.archived ? ' (archived)' : ''}</option>
                ))}
              </select>
            </Field>
          </div>
          <ErrorNote message={error} />
          {notice && <p className="ssl-success" role="status">{notice}</p>}
          {!overview?.notebooks.length && !error && (
            <p className="ssl-muted">No notebooks yet. Create a notebook and add sources first.</p>
          )}

          {run && (
            <>
              <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <span className="ssl-label">Loop run · {run.notebookTitle}</span>
                  <div className="ssl-muted">{run.notebookSubject} · {formatDate(run.createdAt)} · {run.chapters.length} chapters · {run.mastery.length} concepts · {run.forgetting.dueCards} due cards</div>
                </div>
                <Badge tone="accent">leverage {run.recommendation.leverageScore}</Badge>
              </div>
              {run.warnings.map((warning, index) => <p className="ssl-warn" key={index} role="status">{warning}</p>)}

              <ol className="ssl-steps">
                {run.steps.map(step => (
                  <li key={step.step} className="ssl-step">
                    <h4>{step.step}. {step.title}</h4>
                    <p>{step.summary}</p>
                    {step.details.length > 0 && (
                      <ul className="ssl-list" style={{ marginTop: 7 }}>
                        {step.details.slice(0, 6).map((detail, index) => <li key={index} className="ssl-hint">• {detail}</li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>

              <div className="ssl-card" style={{ background: '#0b1018', borderColor: '#33456e' }}>
                <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <Badge tone="good">Recommended next activity</Badge>
                  <Badge>{run.recommendation.estimatedMinutes} min · {run.recommendation.type}</Badge>
                </div>
                <h3 style={{ margin: '0 0 6px', fontSize: 16, color: '#fbfbfd', letterSpacing: '-.02em' }}>{run.recommendation.title}</h3>
                <p style={{ margin: '0 0 10px', fontSize: 13, lineHeight: 1.55, color: '#cdd6ef' }}>{run.recommendation.reason}</p>
                <div className="ssl-row" style={{ marginBottom: 10 }}>
                  <Link className="ssl-btn ssl-btn-primary" href={run.recommendation.route}>Start activity</Link>
                  <Link className="ssl-btn" href={`/workspace/notebooks/${encodeURIComponent(run.notebookId)}`}>Open notebook</Link>
                  {run.recommendation.concept && <Link className="ssl-btn" href={`/workspace/quiz?topic=${encodeURIComponent(run.recommendation.concept)}`}>Practice concept</Link>}
                </div>
                {run.recommendation.provenance.evidence.length > 0 && (
                  <ul className="ssl-list">
                    {run.recommendation.provenance.evidence.map((evidence, index) => <li key={index} className="ssl-clue ssl-muted">• {evidence}</li>)}
                  </ul>
                )}
                {run.recommendation.provenance.sources.length > 0 && (
                  <div className="ssl-inline-list" style={{ marginTop: 10 }}>
                    {run.recommendation.provenance.sources.slice(0, 4).map(source => (
                      <Link key={source.sourceId} className="ssl-chip" style={{ textDecoration: 'none' }} href={`/workspace/sources/${encodeURIComponent(source.sourceId)}`}>
                        {source.filename} r{source.revision}{source.page ? ` · p.${source.page}` : ''}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {run.plannerProposal && (
                <div className="ssl-card" style={{ background: '#0c0c11' }}>
                  <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong style={{ fontSize: 13.5, color: '#f4f4fa' }}>Reviewable Planner revision proposal</strong>
                    <Badge tone={run.plannerProposal.status === 'accepted' ? 'good' : run.plannerProposal.status === 'pending' ? 'warn' : 'default'}>{run.plannerProposal.status}</Badge>
                  </div>
                  <p className="ssl-muted" style={{ margin: '0 0 10px' }}>{run.plannerProposal.summary}</p>
                  <ul className="ssl-list">
                    {run.plannerProposal.tasks.map((task, index) => (
                      <li key={index} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <strong style={{ fontSize: 12.5, color: '#f0f0f8' }}>{task.title}</strong>
                          <Badge tone="warn">{task.estMins} min · due +{task.dueInDays}d</Badge>
                        </div>
                        <p className="ssl-muted" style={{ margin: 0 }}>{task.reason}</p>
                      </li>
                    ))}
                  </ul>
                  {run.plannerProposal.status === 'pending' && (
                    <div className="ssl-row" style={{ marginTop: 10 }}>
                      <Btn variant="primary" onClick={() => void decide('accept-plan', run.plannerProposal!)} disabled={acting === run.plannerProposal.id}>Accept &amp; add to Planner</Btn>
                      <Btn variant="danger" onClick={() => void decide('reject-plan', run.plannerProposal!)} disabled={acting === run.plannerProposal.id}>Reject proposal</Btn>
                    </div>
                  )}
                  {run.plannerProposal.status === 'accepted' && (
                    <p className="ssl-success" role="status">
                      Added {run.plannerProposal.acceptedTaskIds?.length ?? 0} task{(run.plannerProposal.acceptedTaskIds?.length ?? 0) === 1 ? '' : 's'} to your Planner. <Link href="/workspace/planner" style={{ color: '#fff', textDecoration: 'underline' }}>Open Planner</Link>
                    </p>
                  )}
                  {run.plannerProposal.status === 'rejected' && <p className="ssl-muted">Rejected — nothing was written to your Planner.</p>}
                  {run.plannerProposal.status === 'superseded' && <p className="ssl-muted">Superseded by a newer loop run.</p>}
                </div>
              )}

              {run.alternates.length > 0 && (
                <div>
                  <span className="ssl-label">Alternative next activities</span>
                  <ul className="ssl-list" style={{ marginTop: 7 }}>
                    {run.alternates.map((alternate, index) => (
                      <li key={index} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', gap: 8 }}>
                          <div>
                            <strong style={{ fontSize: 12.5, color: '#f0f0f8' }}>{alternate.title}</strong>
                            <div className="ssl-muted">{alternate.type} · {alternate.estimatedMinutes} min · leverage {alternate.leverageScore}</div>
                          </div>
                          <Link className="ssl-btn ssl-btn-sm" href={alternate.route}>Open</Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {run.mastery.length > 0 && (
                <details>
                  <summary className="ssl-label" style={{ cursor: 'pointer' }}>Concept mastery evidence ({run.mastery.length})</summary>
                  <ul className="ssl-list" style={{ marginTop: 8 }}>
                    {run.mastery.map(item => (
                      <li key={item.concept} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 12.5, color: '#ececf5' }}>{item.concept}</span>
                          <div className="ssl-row" style={{ gap: 5 }}>
                            {item.accuracy !== null && <Badge>{Math.round(item.accuracy * 100)}%</Badge>}
                            <Badge tone={item.status === 'mastered' ? 'good' : item.status === 'weak' ? 'bad' : item.status === 'learning' ? 'warn' : 'default'}>{item.status}</Badge>
                            {item.dueCards > 0 && <Badge tone="warn">{item.dueCards} due</Badge>}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {run.chapters.length > 0 && (
                <details>
                  <summary className="ssl-label" style={{ cursor: 'pointer' }}>Extracted chapters &amp; prerequisites ({run.chapters.length})</summary>
                  <ul className="ssl-list" style={{ marginTop: 8 }}>
                    {run.chapters.map((chapter, index) => (
                      <li key={index} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <strong style={{ fontSize: 12.5, color: '#f0f0f8' }}>{chapter.title}</strong>
                          <Link className="ssl-chip" href={`/workspace/sources/${encodeURIComponent(chapter.sourceId)}`} style={{ textDecoration: 'none' }}>{chapter.filename}{chapter.page ? ` · p.${chapter.page}` : ''}</Link>
                        </div>
                        <p className="ssl-muted" style={{ margin: 0 }}>{chapter.excerpt}</p>
                        {chapter.prerequisites.length > 0 && <p className="ssl-hint" style={{ marginTop: 5 }}>After: {chapter.prerequisites.join(', ')}</p>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}

          {!run && overview?.notebooks.length ? (
            <InfoNote><span>Run the loop on a notebook to see the 7-step trace, the recommended next activity with source provenance, and a reviewable Planner revision proposal.</span></InfoNote>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
