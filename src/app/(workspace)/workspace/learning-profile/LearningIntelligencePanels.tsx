'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { get_profile } from '../../../../modules/ai/learning';
import type { feynman_critique } from '../../../../modules/study/mastery-intelligence';
import { Icon } from '../../_components/Icon';
import { jsonRequest, toolRequest, type StudioWorkspace } from '../report/studio-artifacts';

type Profile = ReturnType<typeof get_profile>;

const statusLabel: Record<string, string> = {
  unassessed: 'Not assessed', weak: 'Needs work', learning: 'Learning', mastered: 'Mastered'
};
const kindLabel: Record<string, string> = {
  review_cards: 'Flashcards', remediate: 'Remediate', practice: 'Memory curve', new_topic: 'New topic'
};
const severityLabel: Record<string, string> = { high: 'High', medium: 'Medium', low: 'Low' };

function PercentBar({ value, tone = 'accent' }: { value: number; tone?: 'accent' | 'warn' | 'good' }) {
  return <span className={`li-bar is-${tone}`} aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, Math.round(value * 100)))}%` }} /></span>;
}

function Curve({ points }: { points: { day: number; retention: number }[] }) {
  if (!points.length) return null;
  const path = points.map((point, index) => `${(index / Math.max(1, points.length - 1)) * 100},${32 - point.retention * 28}`).join(' ');
  return (
    <svg className="li-curve" viewBox="0 0 100 34" preserveAspectRatio="none" role="img" aria-label={`Forgetting curve over ${points.length - 1} days: ${points.map(point => `${point.day}d ${Math.round(point.retention * 100)}%`).join(', ')}`}>
      <polyline points={path} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Readiness({ profile, navigate, ready, toast, refresh }: Pick<StudioWorkspace, 'navigate' | 'ready' | 'toast'> & { profile: Profile; refresh: () => void }) {
  const [syncing, setSyncing] = useState(false);
  const readiness = profile.intelligence.readiness;
  async function syncPlanner() {
    if (!ready || syncing) return;
    setSyncing(true);
    try {
      const result = await toolRequest<{ summary?: string }>('/planner/revisions', 'Could not sync revision blocks into the planner.', { ...jsonRequest({}) });
      toast(result.summary || 'Revision blocks synced to the planner.');
      refresh();
    } catch (err) { toast(err instanceof Error ? err.message : 'Could not sync revision blocks into the planner.'); }
    finally { setSyncing(false); }
  }
  return (
    <section className="learning-section li-readiness" aria-labelledby="readinessTitle">
      <div className="learning-section-head"><h2 id="readinessTitle">Exam readiness estimate</h2><span>{readiness.status === 'estimated' ? `${readiness.confidence} confidence` : 'Minimum evidence required'}</span></div>
      {readiness.status === 'estimated' && readiness.estimate !== null && readiness.interval ? (
        <>
          <div className="li-readiness-top">
            <strong>{Math.round(readiness.estimate * 100)}%</strong>
            <div>
              <p>Likely range <b>{Math.round(readiness.interval.low * 100)}–{Math.round(readiness.interval.high * 100)}%</b></p>
              <div className="li-range" role="img" aria-label={`Uncertainty interval ${Math.round(readiness.interval.low * 100)} to ${Math.round(readiness.interval.high * 100)} percent, estimate ${Math.round(readiness.estimate * 100)} percent`}>
                <span style={{ left: `${readiness.interval.low * 100}%`, width: `${Math.max(2, (readiness.interval.high - readiness.interval.low) * 100)}%` }} />
                <i style={{ left: `${readiness.estimate * 100}%` }} />
              </div>
            </div>
          </div>
          <p className="li-muted">{readiness.message}</p>
          <dl className="li-stats">
            <div><dt>Evidence units</dt><dd>{readiness.evidence.evidenceUnits}</dd></div>
            <div><dt>Topics</dt><dd>{readiness.evidence.topics}</dd></div>
            <div><dt>Reviewed cards</dt><dd>{readiness.evidence.reviewedCards}</dd></div>
            <div><dt>Quiz sessions</dt><dd>{readiness.evidence.scoredEvents}</dd></div>
          </dl>
          <ul className="li-caveats">{readiness.caveats.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </>
      ) : (
        <>
          <p className="li-muted">{readiness.message}</p>
          <ul className="li-caveats">
            {readiness.missing.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
          <small className="li-note">Readiness stays hidden until at least {readiness.requirements.minEvidenceUnits} evidence units across {readiness.requirements.minTopics} topics and {readiness.requirements.minRetentionSamples} retention samples exist, so sparse attempts never produce a fake confidence score.</small>
        </>
      )}
      <div className="studio-actions">
        <button className="action primary" type="button" disabled={!ready || syncing} onClick={() => void syncPlanner()}><Icon name="clock" size={16} /> {syncing ? 'Syncing…' : 'Sync revisions to planner'}</button>
        <button className="action secondary" type="button" onClick={() => navigate('cards')}><Icon name="card" size={16} /> Review flashcards</button>
      </div>
    </section>
  );
}

function StudySession({ profile, navigate }: { profile: Profile; navigate: StudioWorkspace['navigate'] }) {
  const session = profile.intelligence.dailySession;
  const path = profile.intelligence.learningPath;
  return (
    <section className="learning-section" aria-labelledby="sessionTitle">
      <div className="learning-section-head"><h2 id="sessionTitle">Today&apos;s study session</h2><span>{session.targetMinutes} min target</span></div>
      <p className="li-session-summary">{session.summary}</p>
      {session.items.length ? <ol className="li-path">
        {session.items.map(item => <li key={item.id} className="li-path-item">
          <span className={`li-kind is-${item.kind}`}>{kindLabel[item.kind] || item.kind}</span>
          <span className="li-path-copy"><strong>{item.title}</strong><small>{item.reason} · {item.minutes} min</small></span>
        </li>)}
      </ol> : <p className="learning-empty">Complete a quiz or review a deck to generate a personalised session.</p>}
      {path.length > session.items.length && <details className="li-details">
        <summary>Full learning path ({path.length} blocks)</summary>
        <ol className="li-path">
          {path.map(item => <li key={item.id} className="li-path-item">
            <span className={`li-kind is-${item.kind}`}>{kindLabel[item.kind] || item.kind}</span>
            <span className="li-path-copy"><strong>{item.title}</strong><small>{item.reason} · {item.minutes} min</small></span>
          </li>)}
        </ol>
      </details>}
      <div className="studio-actions">
        <button className="action secondary" type="button" onClick={() => navigate('planner')}><Icon name="clock" size={16} /> Open planner</button>
      </div>
    </section>
  );
}

function RetentionPanel({ profile }: { profile: Profile }) {
  const retention = profile.intelligence.retention;
  return (
    <section className="learning-section" aria-labelledby="retentionTitle">
      <div className="learning-section-head"><h2 id="retentionTitle">Forgetting curve &amp; retention</h2><span>{retention.length} topic{retention.length === 1 ? '' : 's'}</span></div>
      {retention.length ? <div className="li-retention-grid">
        {retention.slice(0, 8).map(item => <article key={item.topic} className="li-retention-card">
          <div className="li-retention-head"><strong>{item.topic}</strong><span>{item.retention === null ? 'No reviews yet' : `${Math.round(item.retention * 100)}% recall`}</span></div>
          <Curve points={item.curve} />
          <small>{item.reviewedCards}/{item.cards} reviewed · {item.dueCards} due · stability {item.averageStability || '—'} d{item.lapses ? ` · ${item.lapses} lapse${item.lapses === 1 ? '' : 's'}` : ''}</small>
        </article>)}
      </div> : <p className="learning-empty">Review a flashcard deck and FSRS retention curves will appear here.</p>}
    </section>
  );
}

function DiagnosisPanel({ profile }: { profile: Profile }) {
  const { misconceptions, prerequisites } = profile.intelligence;
  return (
    <section className="learning-section" aria-labelledby="diagnosisTitle">
      <div className="learning-section-head"><h2 id="diagnosisTitle">Misconceptions &amp; prerequisites</h2><span>{misconceptions.length + prerequisites.length} signal{misconceptions.length + prerequisites.length === 1 ? '' : 's'}</span></div>
      {misconceptions.length ? <ul className="li-alerts">
        {misconceptions.map((item, index) => <li key={`${item.kind}-${item.topic}-${index}`} className={`li-alert is-${item.severity}`}>
          <span className="li-alert-head"><b>{severityLabel[item.severity] || item.severity} · {item.kind.replace(/_/g, ' ')}</b><em>{item.topic}</em></span>
          <span>{item.evidence}</span>
          <small>{item.suggestion}</small>
        </li>)}
      </ul> : <p className="learning-empty">No repeated misconceptions detected yet. Accuracy below 60% or retention below 75% will surface here.</p>}
      {prerequisites.length > 0 && <div className="li-prereqs">
        <h3>Prerequisite alerts</h3>
        <ul className="li-alerts">
          {prerequisites.map((alert, index) => <li key={`${alert.topic}-${alert.prerequisite}-${index}`} className="li-alert is-medium">
            <span className="li-alert-head"><b>{alert.status === 'missing' ? 'Missing prerequisite' : 'Weak prerequisite'}</b><em>{alert.prerequisite} → {alert.topic}</em></span>
            <span>{alert.evidence}</span>
            <small>{alert.suggestion}</small>
          </li>)}
        </ul>
      </div>}
    </section>
  );
}

function SyllabusPanel({ profile, ready, toast, refresh }: { profile: Profile; ready: boolean; toast: (message: string) => void; refresh: () => void }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<'add' | 'delete' | null>(null);
  const coverage = profile.intelligence.coverage;
  const items = coverage.items;
  const coveragePercent = coverage.total ? coverage.coverageRatio : 0;
  async function addSyllabus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    const lines = draft.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 100);
    if (!lines.length) { toast('Add at least one syllabus topic.'); return; }
    const topics = lines.map(line => {
      const [topic, prereqText = ''] = line.split('|').map(part => part.trim());
      const prerequisites = prereqText ? prereqText.split(/[,;]/).map(item => item.trim()).filter(Boolean) : [];
      return { topic, prerequisites };
    }).filter(item => item.topic);
    if (!topics.length) { toast('Each line needs a topic name.'); return; }
    setBusy('add');
    try {
      await toolRequest('/learning/syllabus', 'Could not save the syllabus.', { ...jsonRequest({ topics }) });
      setDraft('');
      toast(`Saved ${topics.length} syllabus topic${topics.length === 1 ? '' : 's'}.`);
      refresh();
    } catch (err) { toast(err instanceof Error ? err.message : 'Could not save the syllabus.'); }
    finally { setBusy(null); }
  }
  async function removeTopic(topic: string) {
    if (!ready || busy) return;
    setBusy('delete');
    try {
      await toolRequest(`/learning/syllabus?topic=${encodeURIComponent(topic)}`, 'Could not remove the syllabus topic.', { method: 'DELETE' });
      toast('Topic removed from your syllabus.');
      refresh();
    } catch (err) { toast(err instanceof Error ? err.message : 'Could not remove the syllabus topic.'); }
    finally { setBusy(null); }
  }
  return (
    <section className="learning-section" aria-labelledby="syllabusTitle">
      <div className="learning-section-head"><h2 id="syllabusTitle">Syllabus coverage tracker</h2><span>{coverage.assessed}/{coverage.total} assessed · {coverage.mastered} mastered</span></div>
      <div className="li-coverage-top">
        <span>Coverage {Math.round(coveragePercent * 100)}%</span>
        <PercentBar value={coveragePercent} />
        <span>Mastered {Math.round(coverage.masteredRatio * 100)}%</span>
        <PercentBar value={coverage.masteredRatio} tone="good" />
      </div>
      {items.length ? <ul className="li-syllabus">
        {items.map(item => <li key={item.topic} className={`li-syllabus-row is-${item.status}`}>
          <span className="li-status">{statusLabel[item.status] || item.status}</span>
          <span className="li-syllabus-copy"><strong>{item.topic}</strong><small>{item.reason}{item.prerequisites.length ? ` · Requires: ${item.prerequisites.join(', ')}` : ''}</small></span>
          <button className="icon-button li-remove" type="button" title="Remove from syllabus" aria-label={`Remove ${item.topic} from syllabus`} disabled={!ready || !!busy} onClick={() => void removeTopic(item.topic)}><Icon name="trash" size={15} /></button>
        </li>)}
      </ul> : <p className="learning-empty">Add your syllabus topics below to track coverage and prerequisite gaps.</p>}
      <form className="live-card-form li-syllabus-form" onSubmit={addSyllabus}>
        <label>Syllabus topics<textarea name="syllabus" maxLength={8000} placeholder={'Thermodynamics | Kinematics, Energy\nElectromagnetism | Calculus'} value={draft} disabled={!ready || !!busy} onChange={event => setDraft(event.target.value)} /></label>
        <small>One topic per line. Optionally add prerequisites after a vertical bar and separate multiple prerequisites with commas. Coverage needs evidence from quizzes, exams or reviewed cards; mastery requires at least 4 evidence units with 80% accuracy and 75% retention.</small>
        <button className="action secondary" type="submit" disabled={!ready || !!busy || !draft.trim()}>{busy === 'add' ? 'Saving…' : 'Save syllabus'}</button>
      </form>
    </section>
  );
}

function WeeklyPanel({ profile }: { profile: Profile }) {
  const report = profile.intelligence.weeklyReport;
  const max = Math.max(1, ...report.daily.map(day => day.points));
  return (
    <section className="learning-section" aria-labelledby="weeklyTitle">
      <div className="learning-section-head"><h2 id="weeklyTitle">Weekly learning report</h2><span>{report.totals.activeDays} active day{report.totals.activeDays === 1 ? '' : 's'}</span></div>
      <div className="li-week-bars" role="img" aria-label={`Weekly points by day: ${report.daily.map(day => `${day.date} ${day.points}`).join(', ')}`}>
        {report.daily.map(day => <span key={day.date} className="li-week-day" title={`${day.date}: ${day.points} points, ${day.cards} cards, ${day.focusMinutes} focus min`}>
          <i style={{ height: `${Math.max(4, Math.round((day.points / max) * 100))}%` }} />
          <small>{day.date.slice(8)}</small>
        </span>)}
      </div>
      <dl className="li-stats li-week-stats">
        <div><dt>Points</dt><dd>{report.totals.points}<small> vs {report.previous.points} last week</small></dd></div>
        <div><dt>Focus minutes</dt><dd>{report.totals.focusMinutes}<small> vs {report.previous.focusMinutes}</small></dd></div>
        <div><dt>Cards reviewed</dt><dd>{report.totals.cardsReviewed}<small> vs {report.previous.cardsReviewed}</small></dd></div>
        <div><dt>Card recall</dt><dd>{report.totals.cardAccuracy === null ? '—' : `${Math.round(report.totals.cardAccuracy * 100)}%`}</dd></div>
        <div><dt>Quiz accuracy</dt><dd>{report.totals.quizAccuracy === null ? '—' : `${Math.round(report.totals.quizAccuracy * 100)}%`}</dd></div>
      </dl>
      {report.improvements.length > 0 && <div className="li-week-block"><h3>Improved this week</h3><ul className="li-chips">{report.improvements.map(item => <li key={item.topic} className="li-chip is-good">{item.topic} +{Math.round(item.delta * 100)} pts</li>)}</ul></div>}
      {report.weaker.length > 0 && <div className="li-week-block"><h3>Needs attention</h3><ul className="li-chips">{report.weaker.map(item => <li key={item.topic} className="li-chip is-warn">{item.topic} {Math.round(item.accuracy * 100)}%</li>)}</ul></div>}
      {report.recommendations.length > 0 && <ol className="learning-recommendations">{report.recommendations.map((item, index) => <li key={index}>{item}</li>)}</ol>}
      <small className="li-note">{report.note}</small>
    </section>
  );
}

function FeynmanPanel({ profile, ready, toast }: { profile: Profile; ready: boolean; toast: (message: string) => void }) {
  const [concept, setConcept] = useState('');
  const [explanation, setExplanation] = useState('');
  const [critique, setCritique] = useState<feynman_critique | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const suggestions = [...new Set([...profile.weakTopics.map(item => item.topic), ...profile.intelligence.misconceptions.map(item => item.topic)])].slice(0, 5);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy || !concept.trim() || explanation.trim().length < 10) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError('');
    try {
      const result = await toolRequest<{ critique: feynman_critique }>('/learning/teach', 'Could not review your explanation.', { ...jsonRequest({ concept: concept.trim(), explanation: explanation.trim() }), signal: controller.signal });
      if (!result?.critique || typeof result.critique.summary !== 'string') throw new Error('Could not read the teach-back review.');
      if (!controller.signal.aborted) setCritique(result.critique);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not review your explanation.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (request.current === controller) request.current = null;
    }
  }
  return (
    <section className="learning-section" aria-labelledby="feynmanTitle">
      <div className="learning-section-head"><h2 id="feynmanTitle">Teach the AI · Feynman technique</h2><span>{critique ? (critique.mode === 'ai' ? 'AI critique' : 'Local checklist') : 'Explain in your own words'}</span></div>
      <form className="live-card-form li-feynman-form" onSubmit={submit}>
        <label>Concept<input name="concept" maxLength={160} required placeholder="e.g. Entropy" value={concept} disabled={!ready || busy} onChange={event => setConcept(event.target.value)} /></label>
        {suggestions.length > 0 && <div className="li-suggestions">{suggestions.map(item => <button type="button" className="action secondary" key={item} disabled={!ready || busy} onClick={() => setConcept(item)}>{item}</button>)}</div>}
        <label>Your explanation<textarea name="explanation" maxLength={6000} required placeholder="Explain it simply, as if teaching a classmate. Cover what it is, why it works and an example." value={explanation} disabled={!ready || busy} onChange={event => setExplanation(event.target.value)} /></label>
        <small>PageLM checks accuracy, gaps, misconceptions and prerequisites. Without an AI provider it falls back to a local structural checklist using your stored learning evidence.</small>
        <button className="action primary" type="submit" disabled={!ready || busy || !concept.trim() || explanation.trim().length < 10}>{busy ? 'Reviewing…' : 'Critique my explanation'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {critique && <article className={`li-critique is-${critique.mode}`}>
        <div className="li-critique-head"><strong>{critique.concept}</strong><span>{Math.round(critique.score * 100)}% · {critique.confidence}</span></div>
        <p>{critique.summary}</p>
        {critique.strengths.length > 0 && <div><h3>Strengths</h3><ul>{critique.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
        {critique.gaps.length > 0 && <div><h3>Gaps</h3><ul>{critique.gaps.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
        {critique.misconceptions.length > 0 && <div><h3>Possible misconceptions</h3><ul>{critique.misconceptions.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
        {critique.missingPrerequisites.length > 0 && <div><h3>Check first</h3><ul>{critique.missingPrerequisites.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
        {critique.nextSteps.length > 0 && <div><h3>Next steps</h3><ol>{critique.nextSteps.map((item, index) => <li key={index}>{item}</li>)}</ol></div>}
        {critique.note && <small className="li-note">{critique.note}</small>}
      </article>}
    </section>
  );
}

export default function LearningIntelligencePanels({ profile, ready, toast, navigate, refresh }: Pick<StudioWorkspace, 'ready' | 'toast' | 'navigate'> & { profile: Profile; refresh: () => void }) {
  const report = profile.intelligence;
  return (
    <div className="li-wrap">
      <style>{`
        .li-wrap { display: grid; gap: 14px; margin-top: 14px; min-width: 0; }
        .li-wrap .learning-section { min-width: 0; }
        .li-wrap .learning-section h3 { margin: 12px 0 6px; font-size: 12px; color: var(--tool-muted); text-transform: uppercase; letter-spacing: .06em; }
        .li-wrap p { margin: 0; line-height: 1.55; }
        .li-muted { color: var(--tool-muted); font-size: 13px; }
        .li-note { display: block; color: var(--tool-muted); font-size: 11.5px; line-height: 1.5; }
        .li-readiness-top { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
        .li-readiness-top > strong { font-size: clamp(34px, 6vw, 46px); line-height: 1; letter-spacing: -.05em; font-variant-numeric: tabular-nums; color: #f2f4ff; }
        .li-readiness-top > div { flex: 1 1 220px; display: grid; gap: 8px; min-width: 0; }
        .li-readiness-top p { color: var(--tool-muted); font-size: 12.5px; }
        .li-readiness-top p b { color: #dfe5fb; }
        .li-range { position: relative; height: 8px; border-radius: 99px; background: #1b1b22; }
        .li-range span { position: absolute; top: 0; bottom: 0; border-radius: 99px; background: #2c365c; }
        .li-range i { position: absolute; top: -3px; width: 3px; height: 14px; margin-left: -1.5px; border-radius: 2px; background: var(--tool-accent); }
        .li-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 8px; margin: 4px 0 0; }
        .li-stats div { padding: 9px 11px; border: 1px solid var(--tool-line); border-radius: 10px; background: #0a0a0d; min-width: 0; }
        .li-stats dt { color: var(--tool-muted); font-size: 11px; }
        .li-stats dd { margin: 4px 0 0; font-size: 17px; font-weight: 650; color: #f0f1f6; font-variant-numeric: tabular-nums; }
        .li-stats dd small { display: block; font-size: 10.5px; font-weight: 400; color: var(--tool-muted); }
        .li-caveats { margin: 0; padding-left: 18px; color: var(--tool-muted); font-size: 12px; line-height: 1.55; display: grid; gap: 3px; }
        .li-session-summary { font-size: 14px; color: #e6e8f2; }
        .li-path { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
        .li-path-item { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 9px; padding: 9px 10px; border: 1px solid var(--tool-line); border-radius: 10px; background: #0a0a0d; }
        .li-kind { padding: 3px 6px; border: 1px solid #363b54; border-radius: 6px; background: #141827; color: #c9d4ff; font-size: 10px; font-weight: 650; white-space: nowrap; }
        .li-kind.is-remediate { border-color: #553338; background: #1c1114; color: #ffc4bd; }
        .li-kind.is-practice { border-color: #514633; background: #19150d; color: #f1d7a7; }
        .li-kind.is-new_topic { border-color: #2d4a41; background: #0e1916; color: #b9e6d5; }
        .li-path-copy { display: grid; gap: 3px; min-width: 0; }
        .li-path-copy small { color: var(--tool-muted); font-size: 11.5px; }
        .li-details summary { cursor: pointer; color: #c6d1f5; font-size: 12px; padding: 4px 0; }
        .li-details .li-path { margin-top: 8px; }
        .li-retention-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; }
        .li-retention-card { display: grid; gap: 6px; padding: 11px 12px; border: 1px solid var(--tool-line); border-radius: 11px; background: #0a0a0d; min-width: 0; }
        .li-retention-head { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; font-size: 12.5px; }
        .li-retention-head span { color: var(--tool-muted); font-size: 11px; white-space: nowrap; }
        .li-retention-card small { color: var(--tool-muted); font-size: 10.5px; }
        .li-curve { width: 100%; height: 38px; color: #93a8ee; }
        .li-alerts { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; }
        .li-alert { display: grid; gap: 4px; padding: 9px 11px; border: 1px solid var(--tool-line); border-left: 3px solid #8d97b8; border-radius: 10px; background: #0a0a0d; font-size: 12.5px; }
        .li-alert.is-high { border-left-color: #e08a80; }
        .li-alert.is-medium { border-left-color: #d8b579; }
        .li-alert-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; }
        .li-alert-head b { font-size: 10.5px; text-transform: uppercase; letter-spacing: .05em; color: #b9c2dd; }
        .li-alert-head em { font-style: normal; color: #dfe4f5; font-weight: 600; }
        .li-alert small { color: var(--tool-muted); font-size: 11.5px; line-height: 1.45; }
        .li-prereqs { margin-top: 4px; }
        .li-coverage-top { display: grid; grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px 10px; font-size: 12px; color: var(--tool-muted); }
        .li-bar { display: block; height: 6px; border-radius: 99px; background: #1d1d24; overflow: hidden; }
        .li-bar i { display: block; height: 100%; border-radius: inherit; background: var(--tool-accent); }
        .li-bar.is-good i { background: #86d6ba; }
        .li-syllabus { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
        .li-syllabus-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 8px 10px; border: 1px solid var(--tool-line); border-radius: 10px; background: #0a0a0d; }
        .li-status { padding: 3px 7px; border: 1px solid #34343d; border-radius: 6px; color: var(--tool-muted); font-size: 10px; font-weight: 650; white-space: nowrap; }
        .li-syllabus-row.is-mastered .li-status { border-color: #2f5146; color: #a9e6d0; background: #0d1a16; }
        .li-syllabus-row.is-weak .li-status { border-color: #5b3535; color: #ffc0b8; background: #1a1011; }
        .li-syllabus-row.is-learning .li-status { border-color: #3e4668; color: #cbd6ff; background: #111526; }
        .li-syllabus-copy { display: grid; gap: 2px; min-width: 0; }
        .li-syllabus-copy small { color: var(--tool-muted); font-size: 11px; line-height: 1.4; }
        .li-remove { width: 32px; height: 32px; min-height: 32px; padding: 0; }
        .li-syllabus-form { margin: 8px 0 0 !important; }
        .li-week-bars { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; align-items: end; height: 82px; padding: 6px 0 0; }
        .li-week-day { display: grid; grid-template-rows: 1fr auto; align-items: end; justify-items: center; gap: 4px; height: 100%; color: var(--tool-muted); font-size: 10px; }
        .li-week-day i { width: min(100%, 24px); border-radius: 5px 5px 2px 2px; background: #2b365d; min-height: 3px; }
        .li-week-day:nth-last-child(-n+2) i { background: #4a5b9e; }
        .li-week-stats { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }
        .li-week-block h3 { margin-top: 4px; }
        .li-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
        .li-chip { padding: 5px 8px; border: 1px solid var(--tool-line); border-radius: 8px; font-size: 11.5px; color: var(--tool-muted); }
        .li-chip.is-good { color: #b4e6d4; border-color: #2f4c43; }
        .li-chip.is-warn { color: #f0c7b8; border-color: #4e3a35; }
        .li-feynman-form { margin: 4px 0 0 !important; }
        .li-suggestions { display: flex; flex-wrap: wrap; gap: 6px; }
        .li-suggestions .action { min-height: 29px !important; padding: 4px 9px !important; font-size: 11px !important; }
        .li-critique { display: grid; gap: 10px; padding: 14px; border: 1px solid #2c3348; border-radius: 12px; background: #0b0d14; font-size: 13px; line-height: 1.55; }
        .li-critique.is-local { border-color: #383530; background: #100f0d; }
        .li-critique-head { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
        .li-critique-head span { color: var(--tool-muted); font-size: 11.5px; }
        .li-critique h3 { margin: 0 0 4px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: #aeb6cf; }
        .li-critique ul, .li-critique ol { margin: 0; padding-left: 18px; display: grid; gap: 4px; }
        @media (max-width: 640px) {
          .li-coverage-top { grid-template-columns: 1fr; }
          .li-coverage-top .li-bar { margin-bottom: 4px; }
          .li-alert-head { flex-direction: column; gap: 2px; }
          .li-syllabus-row { grid-template-columns: auto minmax(0, 1fr); }
          .li-syllabus-row .li-remove { grid-column: 2; justify-self: end; }
        }
      `}</style>
      <Readiness profile={profile} navigate={navigate} ready={ready} toast={toast} refresh={refresh} />
      <div className="li-two-col">
        <StudySession profile={profile} navigate={navigate} />
        <FeynmanPanel profile={profile} ready={ready} toast={toast} />
      </div>
      <style>{`.li-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; } @media (max-width: 860px) { .li-two-col { grid-template-columns: minmax(0, 1fr); } }`}</style>
      <RetentionPanel profile={profile} />
      <DiagnosisPanel profile={profile} />
      <SyllabusPanel profile={profile} ready={ready} toast={toast} refresh={refresh} />
      <WeeklyPanel profile={profile} />
    </div>
  );
}
