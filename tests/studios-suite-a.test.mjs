import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-studios-suite-a-'));

let sqlite, sources, notebooks, smartnotesStore, smartnotesBlocks, smartnotesSync;
let mathEngine, mathLab, codeLab, answerEvaluator, assignments, courses, conceptAtlas, connectedLoop;

before(async () => {
  process.chdir(dir);
  sqlite = await import('../dist/modules/db/sqlite.js');
  sources = await import('../dist/modules/workspace/sources.js');
  notebooks = await import('../dist/modules/workspace/notebooks.js');
  smartnotesStore = await import('../dist/modules/study/smartnotes-store.js');
  smartnotesBlocks = await import('../dist/modules/study/smartnotes-blocks.js');
  smartnotesSync = await import('../dist/modules/study/smartnotes-source-sync.js');
  mathEngine = await import('../dist/modules/studios-suite/math-engine.js');
  mathLab = await import('../dist/modules/studios-suite/math-lab.js');
  codeLab = await import('../dist/modules/studios-suite/code-lab.js');
  answerEvaluator = await import('../dist/modules/studios-suite/answer-evaluator.js');
  assignments = await import('../dist/modules/studios-suite/assignments.js');
  courses = await import('../dist/modules/studios-suite/courses.js');
  conceptAtlas = await import('../dist/modules/studios-suite/concept-atlas.js');
  connectedLoop = await import('../dist/modules/studios-suite/connected-loop.js');
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

test('math engine computes deterministic results with steps', () => {
  const simplified = mathEngine.compute_math({ operation: 'simplify', expression: '(x + 1)^2 - x^2' });
  assert.equal(simplified.result.simplified, '2 * x + 1');

  const derivative = mathEngine.compute_math({ operation: 'differentiate', expression: 'x^3', variable: 'x' });
  assert.equal(derivative.result.derivative, '3 * x^2');

  const quadratic = mathEngine.compute_math({ operation: 'solve', equation: 'x^2 - 5*x + 6 = 0', variable: 'x' });
  assert.deepEqual(quadratic.result.roots.map(root => root.numeric), [2, 3]);
  assert.ok(quadratic.steps.length >= 4);

  const system = mathEngine.compute_math({ operation: 'linear_system', equations: ['x + y = 3', 'x - y = 1'] });
  assert.equal(system.result.kind, 'unique');
  assert.equal(system.result.solution.x, 2);
  assert.equal(system.result.solution.y, 1);

  const det = mathEngine.compute_math({ operation: 'matrix', matrix_op: 'determinant', a: [[1, 2], [3, 4]] });
  assert.equal(det.result.determinant, -2);
  const inverse = mathEngine.compute_math({ operation: 'matrix', matrix_op: 'inverse', a: [[4, 7], [2, 6]] });
  assert.ok(Math.abs(inverse.result.inverse[0][0] - 0.6) < 1e-9);

  const taylor = mathEngine.compute_math({ operation: 'taylor', expression: 'exp(x)', variable: 'x', center: 0, order: 3 });
  assert.deepEqual(taylor.result.coefficients.map(item => item.coefficient), [1, 1, 0.5, 0.1666666667]);

  const converted = mathEngine.compute_math({ operation: 'convert', value: 12, from: 'km', to: 'mi' });
  assert.ok(Math.abs(converted.result.value - 7.456454) < 0.01);

  assert.throws(() => mathEngine.compute_math({ operation: 'matrix', matrix_op: 'determinant', a: [[1, 2, 3], [4, 5, 6]] }), /square/i);
});

test('studio suite engines, provenance, sync and owner isolation work end to end', async () => {
  const token = 'suite-test-token-a';
  const otherToken = 'suite-test-token-b';
  const owner = sqlite.owner_key(token);
  const otherOwner = sqlite.owner_key(otherToken);

  const created = notebooks.create_notebook(owner, { title: 'Thermodynamics', subject: 'Physics' });
  const notebookId = created.notebook.id;
  const firstText = [
    'Entropy and Heat Engines',
    'Entropy increases when heat flows from hot to cold in an isolated system.',
    'A reversible Carnot engine sets the maximum efficiency between two reservoirs.',
    'The second law limits the conversion of heat into useful work.',
    'Temperature differences drive heat transfer and determine engine efficiency.',
  ].join('\n\n');
  const source = await sources.create_upload_source(owner, { filename: 'heat-engines.md', mime: 'text/markdown', data: Buffer.from(firstText) });
  assert.equal(source.revision, 1);
  notebooks.put_notebook_source(owner, notebookId, source.id, {});

  // Assignment Studio
  const assignment = await assignments.create_assignment(token, { notebookId, kind: 'worksheet', questionCount: 4 });
  assert.equal(assignment.payload.questions.length, 4);
  assert.ok(assignment.payload.totalMarks > 0);
  assert.ok(assignment.provenance.sourceIds.includes(source.id));
  const markdown = assignments.assignment_to_markdown(assignment);
  assert.ok(markdown.includes('# '));
  assert.ok(markdown.includes('Marking scheme'));
  const html = assignments.assignment_to_print_html(assignment);
  assert.ok(html.startsWith('<!doctype html>'));
  assert.equal(assignments.get_assignment(otherToken, assignment.id), null);

  // Course Builder with prerequisite ordering and completion tracking
  const course = await courses.create_course(token, { notebookId, moduleCount: 3 });
  assert.equal(course.modules.length, 3);
  assert.deepEqual(course.modules[0].prerequisites, []);
  assert.ok(course.modules[1].prerequisites.length > 0);
  assert.ok(course.modules[0].lessons[0].activities.some(activity => activity.type === 'smartnotes'));
  assert.ok(course.modules[0].lessons[0].activities.some(activity => activity.route.includes('/workspace/quiz')));
  const lessonId = course.modules[0].lessons[0].id;
  const updatedCourse = courses.update_course_progress(token, { action: 'progress', courseId: course.id, lessonId, completed: true });
  assert.equal(updatedCourse.progress.completedLessonsCount, 1);
  assert.ok(updatedCourse.progress.percent > 0);
  assert.equal(courses.get_course(otherToken, course.id), null);

  // Answer Evaluator deterministic grading + weak concept logging
  const evaluation = await answerEvaluator.evaluate_answer_sheet(token, {
    title: 'Heat engine answer',
    text: 'Entropy increases when heat flows from hot to cold. The second law limits efficiency.',
    rubric: [
      { label: 'Second law statement', concept: 'Second law of thermodynamics', maxPoints: 4, expectedPoints: ['entropy increases', 'heat flows from hot to cold'] },
      { label: 'Carnot efficiency', concept: 'Carnot efficiency', maxPoints: 3, expectedPoints: ['carnot efficiency', 'maximum efficiency'] },
    ],
    useAi: false,
  });
  assert.equal(evaluation.mode, 'deterministic');
  assert.equal(evaluation.rubric.length, 2);
  assert.ok(evaluation.score.earned > 0 && evaluation.score.earned <= evaluation.score.max);
  assert.ok(evaluation.weakConcepts.some(weak => weak.concept === 'Carnot efficiency'));
  assert.equal(answerEvaluator.get_answer_submission(otherToken, evaluation.id), null);

  // Math Lab + Code Lab persistence
  const mathRun = await mathLab.run_math(token, { operation: 'solve', equation: 'x^2 - 5*x + 6 = 0', variable: 'x' });
  assert.equal(mathRun.result.result.roots.length, 2);
  assert.ok(mathLab.list_math_runs(token).some(run => run.id === mathRun.id));
  assert.equal(mathLab.math_overview(otherToken).runs.length, 0);

  const exercise = await codeLab.create_code_exercise(token, { topic: 'arrays hash map two sum' });
  assert.equal(exercise.title, 'Two Sum');
  assert.ok(exercise.tests.length >= 3);
  const attempt = codeLab.record_code_attempt(token, {
    action: 'attempt', exerciseId: exercise.id, code: 'function twoSum(){}',
    results: exercise.tests.map(testCase => ({ name: testCase.name, passed: true })),
    passed: exercise.tests.length, total: exercise.tests.length,
  });
  assert.equal(attempt.passed, exercise.tests.length);
  const walkthrough = await codeLab.code_walkthrough(token, { action: 'walkthrough', exerciseId: exercise.id, code: 'function twoSum(nums, target) {\n  for (let i = 0; i < nums.length; i++) {}\n  return [];\n}' });
  assert.ok(walkthrough.lines.length > 0);
  assert.equal(codeLab.get_code_exercise(otherToken, exercise.id), null);

  // SmartNotes source-change sync: baseline -> source revision -> reviewable block proposal -> accept -> resolved
  const noteId = 'note_sync_test_1';
  const doc = smartnotesBlocks.smartnotes_document_schema.parse({
    id: noteId,
    title: 'Entropy Quick Guide',
    studyFormat: 'standard',
    blocks: [{ id: 'p1', type: 'paragraph', text: 'Entropy increases when heat flows from hot to cold.' }],
    footnotes: [{ id: 'fn1', number: 1, title: 'heat-engines.md', sourceId: source.id }],
  });
  smartnotesStore.upsertSmartNotesDocument(token, doc, { snapshotLabel: 'Initial' });
  const baseline = smartnotesSync.check_smartnotes_source_updates(token, { noteId });
  assert.equal(baseline.status, 'baseline_created');

  const updatedText = `${firstText}\n\nEntropy increases when heat flows from hot to cold and the entropy of the universe always rises in a spontaneous process.`;
  await sources.update_source_version(owner, source.id, { filename: 'heat-engines.md', mime: 'text/markdown', data: Buffer.from(updatedText) });
  const changed = smartnotesSync.check_smartnotes_source_updates(token, { noteId });
  assert.equal(changed.status, 'updates_available');
  assert.ok(changed.proposal && changed.proposal.changes.length > 0);
  assert.ok(changed.proposal.changes[0].diffPreview.added.length > 0);
  const changeId = changed.proposal.changes[0].id;
  const accepted = smartnotesSync.accept_source_sync_changes(token, { action: 'accept', noteId, proposalId: changed.proposal.id, changeIds: [changeId] });
  assert.ok(accepted.applied.includes(changeId));
  assert.ok(accepted.document.blocks.some(block => JSON.stringify(block).includes('Source update')));
  assert.equal(accepted.proposal.status, 'resolved');
  const afterAccept = smartnotesSync.check_smartnotes_source_updates(token, { noteId });
  assert.equal(afterAccept.status, 'up_to_date');
  assert.throws(() => smartnotesSync.check_smartnotes_source_updates(otherToken, { noteId }), /not found/i);

  // Concept Atlas + Connected Learning Loop
  const atlas = conceptAtlas.build_concept_atlas(token);
  assert.ok(atlas.nodes.length > 0);
  assert.ok(atlas.nodes.some(node => node.label.toLowerCase().includes('entropy')));
  assert.ok(atlas.nodes.some(node => node.artifactCount > 0));
  assert.ok(atlas.stats.sources >= 1);
  assert.equal(conceptAtlas.build_concept_atlas(otherToken).nodes.length, 0);

  const run = connectedLoop.run_connected_loop(token, { notebookId });
  assert.equal(run.steps.length, 7);
  assert.ok(run.recommendation.title.length > 0);
  assert.ok(run.recommendation.provenance.notebookId === notebookId);
  assert.ok(run.plannerProposal && run.plannerProposal.tasks.length > 0);
  const plan = connectedLoop.accept_planner_proposal(token, { action: 'accept-plan', proposalId: run.plannerProposal.id });
  assert.equal(plan.createdTaskIds.length, run.plannerProposal.tasks.length);
  assert.equal(plan.proposal.status, 'accepted');
  assert.throws(() => connectedLoop.run_connected_loop(otherToken, { notebookId }), /notebook not found/i);
  assert.equal(connectedLoop.get_connected_loop_run(otherToken, run.id), null);
  void otherOwner;
});
