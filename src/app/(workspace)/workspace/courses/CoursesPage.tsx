'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Badge, Btn, Card, ErrorNote, Field, InfoNote, ScopePicker, StudioShell, apiFetch, formatDate, jsonBody, useSearchParam, useStudioScope,
} from '../math-lab/studio-kit';
import { AiButton } from '@/components/pagelm/ai-button';
import { GenStatus } from '../_studio/gen-status';

type Activity = { type: string; label: string; description: string; route: string };
type Ref = { sourceId: string; filename: string; revision: number; page: number | null; excerpt: string };
type Lesson = {
  id: string; title: string; objectives: string[]; content: { heading: string; points: string[] }[];
  keyTerms: string[]; estimatedMinutes: number; sourceRefs: Ref[]; activities: Activity[];
};
type Module = { id: string; order: number; title: string; description: string; prerequisites: string[]; concepts: string[]; lessons: Lesson[] };
type Course = {
  id: string; title: string; subject: string; description: string; level: string; mode: string; estimatedMinutes: number;
  modules: Module[]; provenance: { generatedBy: string; notebookId: string | null; sourceIds: string[]; sourceRevisions: Record<string, number>; sources: { id: string; filename: string; revision: number; excerpt: string }[]; createdAt: number };
  warnings: string[];
  progress: { completedLessons: string[]; completedModules: string[]; lessons: number; completedLessonsCount: number; percent: number; updated: number };
  created: number; updated: number;
};

const ACTIVITY_ICON: Record<string, string> = {
  smartnotes: 'SN', flashcards: 'FC', quiz: 'QZ', exam: 'EX', 'math-lab': '∑', 'code-lab': '</>', 'concept-atlas': '◎', assignment: 'AS',
};

export default function CoursesPage() {
  const idParam = useSearchParam('id');
  const scope = useStudioScope();
  const [courses, setCourses] = useState<Course[]>([]);
  const [active, setActive] = useState<Course | null>(null);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [moduleCount, setModuleCount] = useState('5');
  const [level, setLevel] = useState('intermediate');
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openLesson, setOpenLesson] = useState<string | null>(null);
  const [toggling, setToggling] = useState('');

  const load_list = useCallback(async () => {
    try {
      const data = await apiFetch<{ courses: Course[] }>('/api/v1/studios/courses');
      setCourses(data.courses ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load courses');
    }
  }, []);

  useEffect(() => { void load_list(); }, [load_list]);

  useEffect(() => {
    if (!idParam) return;
    (async () => {
      try {
        const data = await apiFetch<{ course: Course }>(`/api/v1/studios/courses?id=${encodeURIComponent(idParam)}`);
        setActive(data.course);
      } catch { /* ignore */ }
    })();
  }, [idParam]);

  const open_course = async (id: string) => {
    setError('');
    try {
      const data = await apiFetch<{ course: Course }>(`/api/v1/studios/courses?id=${encodeURIComponent(id)}`);
      setActive(data.course);
      setOpenLesson(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load course');
    }
  };

  const build = async () => {
    setError('');
    const count = Number(moduleCount);
    if (!Number.isInteger(count) || count < 1 || count > 12) { setError('Module count must be between 1 and 12.'); return; }
    if (!scope.notebookId && !scope.sourceIds.length && !topic.trim() && !title.trim()) { setError('Select a notebook/source or enter a topic/title.'); return; }
    setBusy(true);
    try {
      const data = await apiFetch<{ course: Course }>('/api/v1/studios/courses', jsonBody({
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(topic.trim() ? { topic: topic.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        moduleCount: count,
        level,
        ...(scope.notebookId ? { notebookId: scope.notebookId } : {}),
        ...(scope.sourceIds.length ? { sourceIds: scope.sourceIds } : {}),
        useAi,
      }));
      setActive(data.course);
      setOpenLesson(null);
      await load_list();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build course');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await apiFetch(`/api/v1/studios/courses?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (active?.id === id) setActive(null);
      await load_list();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete course');
    }
  };

  const toggle_lesson = async (course: Course, lessonId: string, completed: boolean) => {
    setError('');
    setToggling(lessonId);
    try {
      const data = await apiFetch<{ course: Course }>('/api/v1/studios/courses', jsonBody({ action: 'progress', courseId: course.id, lessonId, completed }));
      setActive(data.course);
      setCourses(current => current.map(item => item.id === data.course.id ? data.course : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update progress');
    } finally {
      setToggling('');
    }
  };

  const reset_progress = async (course: Course) => {
    setToggling('reset');
    try {
      const data = await apiFetch<{ course: Course }>('/api/v1/studios/courses', jsonBody({ action: 'progress', courseId: course.id, reset: true }));
      setActive(data.course);
      setCourses(current => current.map(item => item.id === data.course.id ? data.course : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset progress');
    } finally {
      setToggling('');
    }
  };

  return (
    <StudioShell
      kicker="New Studio Suite · Curriculum"
      title="Course Builder"
      subtitle="Turn study material into a prerequisite-ordered multi-module course with lessons, linked Studio activities (SmartNotes, Flashcards, Quiz, ExamLab, Math/Code Lab), completion tracking and full source provenance."
      accent="cyan"
    >
      <div className="ssl-grid ssl-grid-main">
        <div className="ssl-col">
          <Card title="Build a course" subtitle="Chapters are grouped into prerequisite-ordered modules. Lessons link directly to Studio activities scoped to the same sources.">
            <div className="ssl-col">
              <ScopePicker scope={scope} topicValue={topic} onTopicChange={setTopic} topicPlaceholder="e.g. Organic chemistry, Linear algebra, Data structures" disabled={busy} />
              <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
                <Field label="Course title (optional)">
                  <input className="ssl-input" value={title} maxLength={160} placeholder="Auto-generated from notebook/topic" disabled={busy} onChange={event => setTitle(event.target.value)} />
                </Field>
                <Field label="Modules">
                  <input className="ssl-input" type="number" min={1} max={12} value={moduleCount} disabled={busy} onChange={event => setModuleCount(event.target.value)} />
                </Field>
                <Field label="Level">
                  <select className="ssl-select" value={level} disabled={busy} onChange={event => setLevel(event.target.value)}>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </Field>
              </div>
              <Field label="Description (optional)">
                <input className="ssl-input" value={description} maxLength={1000} placeholder="Who is this course for and what will they master?" disabled={busy} onChange={event => setDescription(event.target.value)} />
              </Field>
              <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                <label className="ssl-muted" style={{ display: 'flex', gap: 7, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={useAi} disabled={busy} onChange={event => setUseAi(event.target.checked)} /> Use AI outline when configured (deterministic fallback)
                </label>
                <AiButton variant="solid" loadingLabel={['Mapping modules', 'Structuring course']} doneLabel="Course ready" disabled={busy} onClick={() => build()}>Build course</AiButton>
                {busy && <GenStatus label="Structuring course" />}
              </div>
              <ErrorNote message={error} />
              <InfoNote><span>Completion is stored per lesson, so progress survives reloads. Every lesson keeps the source filename, revision and excerpt it was built from.</span></InfoNote>
            </div>
          </Card>

          <Card title="Saved courses" subtitle={`${courses.length} course${courses.length === 1 ? '' : 's'}`}>
            {courses.length === 0 ? (
              <p className="ssl-muted">No courses yet. Build one from your notebook sources to get started.</p>
            ) : (
              <ul className="ssl-list">
                {courses.map(item => (
                  <li key={item.id} className="ssl-list-item" data-active={active?.id === item.id}>
                    <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                      <button type="button" className="ssl-click" style={{ background: 'transparent', border: 0, padding: 0 }} onClick={() => void open_course(item.id)}>
                        <div className="ssl-row" style={{ gap: 7, marginBottom: 4 }}>
                          <strong style={{ fontSize: 12.5, color: '#f1f1f8' }}>{item.title}</strong>
                          <Badge tone={item.progress.percent === 100 ? 'good' : 'accent'}>{item.progress.percent}%</Badge>
                          <Badge>{item.modules.length} modules</Badge>
                        </div>
                        <span className="ssl-muted">{item.subject} · {item.level} · {formatDate(item.updated)}</span>
                        <div className="ssl-progress" style={{ marginTop: 7 }}><span style={{ width: `${item.progress.percent}%` }} /></div>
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
            <Card title="Course outline">
              <div className="ssl-empty">
                <h3>Nothing selected</h3>
                <p>Build a course or select a saved one to study its modules, tick off lessons and jump into linked Studio activities.</p>
              </div>
            </Card>
          ) : (
            <>
              <Card
                title={active.title}
                subtitle={`${active.subject} · ${active.level} · ${active.modules.length} modules · ${active.progress.lessons} lessons · ~${active.estimatedMinutes} min`}
                actions={<><Badge tone={active.mode === 'ai' ? 'accent' : 'default'}>{active.mode}</Badge><Btn size="sm" onClick={() => void reset_progress(active)} disabled={toggling === 'reset' || active.progress.completedLessonsCount === 0}>Reset progress</Btn></>}
              >
                <div className="ssl-col">
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#dcdeea' }}>{active.description}</p>
                  <div>
                    <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <span className="ssl-label">Completion</span>
                      <Badge tone={active.progress.percent === 100 ? 'good' : active.progress.percent > 0 ? 'accent' : 'default'}>{active.progress.completedLessonsCount}/{active.progress.lessons} lessons · {active.progress.percent}%</Badge>
                    </div>
                    <div className="ssl-progress"><span style={{ width: `${active.progress.percent}%` }} /></div>
                  </div>
                  {active.progress.percent === 100 && <p className="ssl-success" role="status">Course complete. Use the Concept Atlas or ExamLab to consolidate and test retention.</p>}
                  {active.warnings.map((warning, index) => <p className="ssl-warn" key={index} role="status">{warning}</p>)}
                </div>
              </Card>

              {active.modules.map(module => {
                const moduleComplete = active.progress.completedModules.includes(module.id);
                return (
                  <Card
                    key={module.id}
                    title={`${module.order}. ${module.title}`}
                    subtitle={module.description}
                    actions={<Badge tone={moduleComplete ? 'good' : 'default'}>{moduleComplete ? 'completed' : `${module.lessons.length} lesson${module.lessons.length === 1 ? '' : 's'}`}</Badge>}
                  >
                    <div className="ssl-col">
                      <div className="ssl-row">
                        {module.concepts.slice(0, 6).map(concept => <Badge key={concept}>{concept}</Badge>)}
                      </div>
                      {module.prerequisites.length > 0 && (
                        <p className="ssl-hint" style={{ margin: 0 }}>Prerequisites: {module.prerequisites.join(' · ')}</p>
                      )}
                      <ul className="ssl-list">
                        {module.lessons.map(lesson => {
                          const done = active.progress.completedLessons.includes(lesson.id);
                          const open = openLesson === lesson.id;
                          return (
                            <li key={lesson.id} className="ssl-list-item" data-active={open}>
                              <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                                <button type="button" className="ssl-click" style={{ background: 'transparent', border: 0, padding: 0, flex: 1 }} onClick={() => setOpenLesson(open ? null : lesson.id)}>
                                  <div className="ssl-row" style={{ gap: 7, marginBottom: 4 }}>
                                    <Badge tone={done ? 'good' : 'default'}>{done ? '✓ done' : 'lesson'}</Badge>
                                    <strong style={{ fontSize: 12.5, color: '#f1f1f8' }}>{lesson.title}</strong>
                                  </div>
                                  <span className="ssl-muted">{lesson.estimatedMinutes} min · {lesson.objectives.length} objectives · {lesson.activities.length} activities</span>
                                </button>
                                <Btn size="sm" variant={done ? 'default' : 'primary'} disabled={toggling === lesson.id} onClick={() => void toggle_lesson(active, lesson.id, !done)}>
                                  {toggling === lesson.id ? 'Saving…' : done ? 'Mark incomplete' : 'Mark complete'}
                                </Btn>
                              </div>
                              {open && (
                                <div className="ssl-col" style={{ marginTop: 12 }}>
                                  <div>
                                    <span className="ssl-label">Objectives</span>
                                    <ul className="ssl-list" style={{ marginTop: 6 }}>
                                      {lesson.objectives.map((objective, index) => <li key={index} className="ssl-muted">• {objective}</li>)}
                                    </ul>
                                  </div>
                                  {lesson.content.map((section, index) => (
                                    <div key={index}>
                                      <span className="ssl-label">{section.heading}</span>
                                      <ul className="ssl-list" style={{ marginTop: 6 }}>
                                        {section.points.map((point, pointIndex) => <li key={pointIndex} className="ssl-list-item ssl-muted" style={{ padding: '8px 10px' }}>{point}</li>)}
                                      </ul>
                                    </div>
                                  ))}
                                  {lesson.keyTerms.length > 0 && (
                                    <div>
                                      <span className="ssl-label">Key terms</span>
                                      <div className="ssl-inline-list" style={{ marginTop: 6 }}>
                                        {lesson.keyTerms.map(term => <Badge key={term}>{term}</Badge>)}
                                      </div>
                                    </div>
                                  )}
                                  {lesson.sourceRefs.length > 0 && (
                                    <div>
                                      <span className="ssl-label">Source provenance</span>
                                      <ul className="ssl-list" style={{ marginTop: 6 }}>
                                        {lesson.sourceRefs.map((ref, index) => (
                                          <li key={index} className="ssl-list-item">
                                            <div className="ssl-row" style={{ justifyContent: 'space-between', marginBottom: 3 }}>
                                              <strong style={{ fontSize: 12, color: '#e9e9f4' }}>{ref.filename}</strong>
                                              <Badge>r{ref.revision}{ref.page ? ` · p.${ref.page}` : ''}</Badge>
                                            </div>
                                            <p className="ssl-muted" style={{ margin: 0 }}>{ref.excerpt}</p>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                  <div>
                                    <span className="ssl-label">Linked Studio activities</span>
                                    <div className="ssl-grid ssl-grid-2" style={{ marginTop: 7 }}>
                                      {lesson.activities.map((activity, index) => (
                                        <Link key={index} href={activity.route} className="ssl-list-item ssl-click" style={{ textDecoration: 'none', display: 'block' }}>
                                          <div className="ssl-row" style={{ gap: 7, marginBottom: 3 }}>
                                            <Badge tone="accent">{ACTIVITY_ICON[activity.type] ?? activity.type}</Badge>
                                            <strong style={{ fontSize: 12, color: '#eef0fb' }}>{activity.label}</strong>
                                          </div>
                                          <span className="ssl-muted">{activity.description}</span>
                                        </Link>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </Card>
                );
              })}

              <Card title="Course provenance" subtitle={`Generated by ${active.provenance.generatedBy} · ${formatDate(active.provenance.createdAt)}`}>
                {active.provenance.sources.length === 0 ? (
                  <p className="ssl-muted">Topic-only course; no external sources were attached.</p>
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
