'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { AnimatedNumber } from '../_studio/motion-bits';
import { DonutChart } from '../_studio/donut-chart';
import { SPRING_LAYOUT } from '../_studio/core';
import type { get_profile, learning_activity, learning_preferences } from '../../../../modules/ai/learning';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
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
  const maxActivity = Math.max(1, goal, ...days.map(day => day.count));
  const idle = !today && !days.some(day => day.count > 0);
  return (
    <section className="learning-section learning-activity">
      <div className="learning-section-head"><h2>Daily momentum</h2><span>{streak ? `${streak} day streak · best ${best_streak}` : best_streak ? `Best streak ${best_streak} days` : ''}</span></div>
      <div className="activity-goal"><strong><AnimatedNumber value={today} duration={0.9} /> / {goal}</strong><span>{today >= goal ? 'Daily goal reached' : 'Study points today'}</span></div>
      <div className="activity-ring">
        <DonutChart
          label="Daily goal progress"
          size={132}
          legend={false}
          thickness={16}
          formatValue={value => `${Math.round(value)} pts`}
          centerValue={Math.max(0, today)}
          totalLabel={`of ${goal} pts goal`}
          segments={[
            { id: 'today', name: 'Today', color: '#d5dcf2', value: Math.max(0, today) },
            { id: 'left', name: 'Remaining', color: '#ffffff12', value: Math.max(0, goal - today) },
          ]}
        />
        <p>{today >= goal ? 'Goal reached today.' : `${Math.max(0, goal - today)} points left to reach today's goal.`}</p>
      </div>
      {idle ? <p className="learning-empty">Finish a quiz, a card review or a focus block and your first day shows up here.</p> : (
        <div className="activity-days" role="img" aria-label={`Study activity over the last 14 days: ${days.map(({ date, count }) => `${date}, ${count} points`).join('; ')}`}>
          {days.map(({ date, count }, index) => <span key={date} className={`activity-day${count ? ' active' : ''}${index === days.length - 1 ? ' is-today' : ''}`}
            title={`${date}: ${count} point${count === 1 ? '' : 's'}`}><motion.i initial={{ height: 0 }} whileInView={{ height: `${count ? Math.max(8, Math.round(100 * count / maxActivity)) : 0}%` }} viewport={{ once: true }} transition={{ ...SPRING_LAYOUT, delay: index * 0.025 }} /><small>{date.slice(8)}</small></span>)}
        </div>
      )}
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
    <ToolPage back={() => navigate('practice')} title="Learning profile" description="Personalised study powered by LongMemory"
      actions={profile && <div className="studio-actions react-study-actions"><button className="action secondary" type="button" disabled={disabled} onClick={retry}>{loading ? 'Refreshing…' : 'Refresh'}</button></div>}>
      <div className="react-study-tool">
        {!profile && loading && <p role="status">Loading your learning profile…</p>}
        {error && <><p role="alert">{error}</p>{!profile && <button className="action secondary" type="button" onClick={retry}>Try again</button>}</>}
        {profile && values && (
          <div className="learning-grid">
            <ProfileInsights profile={profile} navigate={navigate} />
            <div className="learning-side">
              <FocusTimer ready={ready} />
              <section className="learning-panel">
                <h2>How you learn</h2>
                <form id="studioLearningForm" className="live-card-form learning-form" onSubmit={event => { event.preventDefault(); void mutate(new FormData(event.currentTarget)); }}>
                  <label>Learning goal<textarea className="editor" name="goal" maxLength={600} placeholder="What are you working towards?" disabled={disabled} value={values.goal} onChange={event => update('goal', event.target.value)} /></label>
                  <div className="live-form-row">
                    <label>Level<select name="level" disabled={disabled} value={values.level} onChange={event => update('level', event.target.value)}>
                      {Object.entries(levels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select></label>
                    <label>Preferred format<select name="format" disabled={disabled} value={values.format} onChange={event => update('format', event.target.value)}>
                      {Object.entries(formats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select></label>
                  </div>
                  <div className="live-form-row">
                    <label>Preferred style<input name="style" maxLength={300} placeholder="e.g. worked examples, short steps" disabled={disabled} value={values.style} onChange={event => update('style', event.target.value)} /></label>
                    <label>Daily goal<input name="daily_goal" type="number" min={1} max={500} disabled={disabled} value={values.daily_goal} onChange={event => update('daily_goal', event.target.value)} /></label>
                  </div>
                  <label className="check"><input name="personalize" type="checkbox" checked={values.personalize} disabled={disabled} onChange={event => update('personalize', event.target.checked)} /> Personalise answers with this profile</label>
                  <button className="action primary" type="submit" disabled={disabled}>{writing === 'save' ? 'Saving…' : 'Save preferences'}</button>
                  <small>Turning personalisation off keeps your profile but stops reports, videos and chat from reading it.</small>
                </form>
              </section>
              {(profile.events.length > 0 || values.goal || values.style || values.level || values.format) && (
                <button className="action secondary danger learning-clear" type="button" disabled={disabled} onClick={() => void mutate('clear')}>{writing === 'clear' ? 'Clearing…' : 'Clear learning profile'}</button>
              )}
            </div>
          </div>
        )}
        {profile && profile.intelligence && (
          <LearningIntelligencePanels profile={profile} ready={ready} toast={toast} navigate={navigate} refresh={retry} />
        )}
      </div>
    </ToolPage>
  );
}

export default function LearningProfilePage(workspace: StudioWorkspace) {
  const focus = useFocusTimer();
  const content = <ProfileContent {...workspace} />;
  return focus ? content : <FocusTimerProvider ready={workspace.ready} toast={workspace.toast}>{content}</FocusTimerProvider>;
}
