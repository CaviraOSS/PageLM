'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { AnimatedNumber } from '../_studio/motion-bits';
import { DitherChart } from '@/components/pagelm/dither-chart';
import { DonutChart } from '../_studio/donut-chart';
import { SPRING_LAYOUT } from '../_studio/core';
import type { get_profile, learning_activity, learning_preferences } from '../../../../modules/ai/learning';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import { Field, Notice, Panel, Toolbar } from '@/components/pagelm/page-kit';
import { jsonRequest, studioDate, toolRequest, type StudioWorkspace } from '../report/studio-artifacts';
import { FocusTimer, FocusTimerProvider, useFocusTimer } from './FocusTimer';
import LearningIntelligencePanels from './LearningIntelligencePanels';

type Profile = ReturnType<typeof get_profile>;
type Draft = Omit<learning_preferences, 'updated' | 'daily_goal'> & { daily_goal: string };

const levels = { '': 'No preference', beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', 'exam-prep': 'Exam prep' };
const formats = { '': 'No preference', visual: 'Visual explanations', examples: 'Worked examples', reading: 'Reading and notes', practice: 'Practice questions' };
const asDraft = ({ goal, level, style, format, personalize, daily_goal }: learning_preferences): Draft =>
  ({ goal, level, style, format, personalize, daily_goal: String(daily_goal) });

function Section({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return <section className="learning-section"><div className="learning-section-head"><h2>{title}</h2>{detail && <span>{detail}</span>}</div>{children}</section>;
}

function Progress({ label, percent }: { label: string; percent: number }) {
  return <div className="mastery-track" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
    <motion.i initial={{ scaleX: 0 }} whileInView={{ scaleX: percent / 100 }} viewport={{ once: true, amount: 0.4 }} transition={SPRING_LAYOUT} style={{ width: '100%' }} />
  </div>;
}

function Activity({ activity }: { activity: learning_activity }) {
  const { today, goal, streak, best_streak, days } = activity;
  const idle = !today && !days.some(day => day.count > 0);
  const totalPoints = days.reduce((sum, day) => sum + day.count, 0);
  const chartPoints = days.map(({ date, count }) => ({
    label: date,
    shortLabel: date.slice(5),
    value: count,
    detail: count === 1 ? '1 study point' : `${count} study points`,
  }));

  return (
    <section className="learning-section learning-activity">
      <div className="learning-section-head">
        <h2>Daily momentum</h2>
        <span>{streak ? `${streak} day streak · best ${best_streak}` : best_streak ? `Best streak ${best_streak} days` : ''}</span>
      </div>
      {!idle && (
        <>
          <div className="activity-goal">
            <strong><AnimatedNumber value={today} duration={0.9} /> / {goal}</strong>
            <span>{today >= goal ? 'Daily goal reached' : 'Study points today'}</span>
          </div>
          <div className="activity-ring">
            <DonutChart
              label="Daily goal progress"
              size={124}
              legend={false}
              thickness={14}
              formatValue={value => `${Math.round(value)} pts`}
              centerValue={Math.max(0, today)}
              totalLabel={`of ${goal} pts goal`}
              segments={[
                { id: 'today', name: 'Today', color: '#f5f5f5', value: Math.max(0, today) },
                { id: 'left', name: 'Remaining', color: '#1a1a1d', value: Math.max(0, goal - today) },
              ]}
            />
            <p>{today >= goal ? 'Goal reached today.' : `${Math.max(0, goal - today)} points left to reach today's goal.`}</p>
          </div>
        </>
      )}
      <DitherChart
        title="14-day study activity"
        data={idle ? [] : chartPoints}
        valueLabel="Study points"
        formatValue={v => `${Math.round(v)} pts`}
        headline={`${totalPoints} pts`}
        subline={`Last ${days.length} days · daily goal ${goal} pts`}
        emptyTitle="No study history yet"
        emptyBody="Finish a quiz, a flashcard review, an exam, or a focus block and your 14-day activity chart will appear here."
      />
    </section>
  );
}

function ProfileInsights({ profile, navigate }: { profile: Profile; navigate: StudioWorkspace['navigate'] }) {
  const { activity, mastery, weakTopics, recommendations, events } = profile;
  return (
    <div className="learning-insights">
      <Activity activity={activity} />
      {!mastery.length && !weakTopics.length && !recommendations.length && !events.length && (
        <section className="learning-section learning-start">
          <h2>Nothing recorded yet</h2>
          <p className="learning-empty">Practise once and this page fills in your mastery, the topics that need work and what to study next.</p>
          <div className="studio-actions">
            <button className="action primary" type="button" onClick={() => navigate('quiz')}><Icon name="quiz" size={17} /> Take a quiz</button>
            <button className="action secondary" type="button" onClick={() => navigate('cards')}><Icon name="card" size={17} /> Review flashcards</button>
          </div>
        </section>
      )}
      {!!mastery.length && (
        <Section title="Mastery" detail={`${mastery.length} topic${mastery.length === 1 ? '' : 's'}`}>
          {mastery.map(({ topic, accuracy, correct, total }) => {
            const percent = Math.round(Math.max(0, Math.min(1, accuracy)) * 100);
            return <div className="mastery-row" key={topic}><div className="mastery-top"><strong>{topic}</strong><span>{percent}% · {correct}/{total}</span></div><Progress label={`${topic} mastery`} percent={percent} /></div>;
          })}
        </Section>
      )}
      {!!weakTopics.length && <Section title="Needs attention"><div className="weak-list">{weakTopics.map(({ topic, accuracy }) => <span className="weak-chip" key={topic}>{topic} <b>{Math.round(accuracy * 100)}%</b></span>)}</div></Section>}
      {!!recommendations.length && <Section title="Recommended next"><ol className="learning-recommendations">{recommendations.map((item, index) => <li key={index}>{item}</li>)}</ol></Section>}
      {!!events.length && <Section title="Recent activity"><div className="learning-events">{events.slice(0, 12).map(event => (
        <div className="learning-event" key={event.id}>
          <span className="learning-event-kind">{event.kind || 'study'}</span>
          <span className="learning-event-copy"><strong>{event.topic || 'General'}</strong>{event.detail && <small>{event.detail}</small>}</span>
          <span className="learning-event-meta">{Number.isFinite(event.score) && Number.isFinite(event.total) ? `${event.score}/${event.total} · ` : ''}{studioDate(event.created)}</span>
        </div>
      ))}</div></Section>}
    </div>
  );
}

function ProfileContent({ ready, navigate, toast }: StudioWorkspace) {
  const focus = useFocusTimer();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [writing, setWriting] = useState<'save' | 'clear' | null>(null);
  const [revision, refresh] = useState(0);
  const request = useRef<AbortController>(null);
  const values = draft ?? (profile && asDraft(profile.preferences));

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const fallback = 'Could not load your learning profile.';
    setLoading(true);
    setError('');
    void toolRequest<Profile>('/learning', fallback, { signal: controller.signal }).then(data => {
      if (!data?.preferences || !data.activity || !Array.isArray(data.events) || !Array.isArray(data.mastery) ||
          !Array.isArray(data.weakTopics) || !Array.isArray(data.recommendations)) throw new Error(fallback);
      if (!controller.signal.aborted) setProfile(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError(fallback);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [ready, revision, focus?.logged]);

  async function mutate(input: FormData | 'clear') {
    const operation = input === 'clear' ? 'clear' : 'save';
    if (!ready || !values || request.current || loading) return;
    if (operation === 'clear' && !window.confirm('Clear your learning profile, saved preferences and LongMemory notes?')) return;
    const controller = new AbortController();
    request.current = controller;
    setError('');
    setWriting(operation);
    const fallback = operation === 'save' ? 'Could not save your preferences.' : 'Could not clear your learning profile.';
    try {
      if (input !== 'clear') {
        const payload = {
          goal: String(input.get('goal') || '').trim(),
          level: String(input.get('level') || ''),
          format: String(input.get('format') || ''),
          style: String(input.get('style') || '').trim(),
          personalize: input.get('personalize') === 'on',
          daily_goal: Math.max(1, Math.min(500, Math.round(Number(input.get('daily_goal')) || 20))),
        };
        const data = await toolRequest<{ preferences: learning_preferences }>('/learning/preferences', fallback, { ...jsonRequest(payload), signal: controller.signal });
        if (!data?.preferences) throw new Error(fallback);
        if (controller.signal.aborted) return;
        setProfile(previous => previous && ({ ...previous, preferences: data.preferences }));
      } else {
        await toolRequest('/learning', fallback, { method: 'DELETE', signal: controller.signal });
        if (controller.signal.aborted) return;
        setProfile(null);
        setLoading(true);
      }
      setDraft(null);
      toast(operation === 'save' ? 'Preferences saved.' : 'Learning profile cleared.');
      refresh(value => value + 1);
    } catch {
      if (!controller.signal.aborted) setError(fallback);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setWriting(null);
    }
  }

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft(previous => {
      const current = previous ?? values;
      return current && ({ ...current, [key]: value });
    });
  };
  const disabled = !ready || !!writing || loading;
  const retry = () => refresh(value => value + 1);
  return (
    <ToolPage
      accent="violet"
      icon={<Icon name="chart" size={20} />}
      back={() => navigate('practice')}
      title="Learning profile"
      description="Personalised study powered by LongMemory"
      actions={profile && (
        <div className="studio-actions react-study-actions">
          <button className="pl-btn" type="button" disabled={disabled} onClick={retry}>{loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      )}
    >
      <div className="react-study-tool lp-root">
        {!profile && loading && <p className="pl-hint" role="status">Loading your learning profile…</p>}
        {error && (
          <Notice tone="error">
            {error}
            {!profile && <button className="pl-btn pl-btn--sm" type="button" onClick={retry}>Try again</button>}
          </Notice>
        )}
        {profile && values && (
          <div className="learning-grid">
            <ProfileInsights profile={profile} navigate={navigate} />
            <div className="learning-side">
              <FocusTimer ready={ready} />
              <Panel title="How you learn">
                <form id="studioLearningForm" className="lp-form" onSubmit={event => { event.preventDefault(); void mutate(new FormData(event.currentTarget)); }}>
                  <Field label="Learning goal">
                    <textarea className="editor" name="goal" maxLength={600} placeholder="What are you working towards?" disabled={disabled} value={values.goal} onChange={event => update('goal', event.target.value)} />
                  </Field>
                  <div className="lp-form-row">
                    <Field label="Level">
                      <select name="level" disabled={disabled} value={values.level} onChange={event => update('level', event.target.value)}>
                        {Object.entries(levels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </Field>
                    <Field label="Preferred format">
                      <select name="format" disabled={disabled} value={values.format} onChange={event => update('format', event.target.value)}>
                        {Object.entries(formats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </Field>
                  </div>
                  <div className="lp-form-row">
                    <Field label="Preferred style">
                      <input name="style" maxLength={300} placeholder="e.g. worked examples, short steps" disabled={disabled} value={values.style} onChange={event => update('style', event.target.value)} />
                    </Field>
                    <Field label="Daily goal">
                      <input name="daily_goal" type="number" min={1} max={500} disabled={disabled} value={values.daily_goal} onChange={event => update('daily_goal', event.target.value)} />
                    </Field>
                  </div>
                  <label className="lp-check">
                    <input name="personalize" type="checkbox" checked={values.personalize} disabled={disabled} onChange={event => update('personalize', event.target.checked)} />
                    Personalise answers with this profile
                  </label>
                  <Toolbar>
                    <button className="pl-btn pl-btn--solid" type="submit" disabled={disabled}>{writing === 'save' ? 'Saving…' : 'Save preferences'}</button>
                    <small className="pl-hint">Turning personalisation off keeps your profile but stops reports, videos and chat from reading it.</small>
                  </Toolbar>
                </form>
              </Panel>
              {(profile.events.length > 0 || values.goal || values.style || values.level || values.format) && (
                <button className="pl-btn pl-btn--danger learning-clear" type="button" disabled={disabled} onClick={() => void mutate('clear')}>{writing === 'clear' ? 'Clearing…' : 'Clear learning profile'}</button>
              )}
            </div>
          </div>
        )}
        {profile && profile.intelligence && (
          <LearningIntelligencePanels profile={profile} ready={ready} toast={toast} navigate={navigate} refresh={retry} />
        )}
      </div>
      <style>{`
        .lp-root { display: grid; gap: 18px; }
        .lp-form { display: grid; gap: 12px; }
        .lp-form-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .lp-check { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: #b5b5b5; cursor: pointer; }
        .lp-check input { width: 14px; height: 14px; accent-color: var(--pl-accent); }
        .lp-root .learning-section, .lp-root .learning-panel { background: transparent; border: 0; border-top: 1px solid #252525; border-radius: 0; padding: 16px 0 0; }
        .lp-root .learning-grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 22px; align-items: start; }
        .lp-root .learning-side { display: grid; gap: 18px; }
        @media (max-width: 900px) { .lp-root .learning-grid { grid-template-columns: minmax(0, 1fr); } }
        @media (max-width: 560px) { .lp-form-row { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
    </ToolPage>
  );
}

export default function LearningProfilePage(workspace: StudioWorkspace) {
  const focus = useFocusTimer();
  const content = <ProfileContent {...workspace} />;
  return focus ? content : <FocusTimerProvider ready={workspace.ready} toast={workspace.toast}>{content}</FocusTimerProvider>;
}
