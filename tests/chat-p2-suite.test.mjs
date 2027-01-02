import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { applyChatEvent } from '../src/app/(workspace)/workspace/chat/chat-protocol.ts';
import {
  defaultWidgetValues,
  evaluateWidgetCurve,
  evaluateWidgetOutputs,
  extractPromptVariables,
  interpolatePromptTemplate,
  parse_widget_artifact,
  widget_artifact_schema,
} from '../src/app/(workspace)/workspace/chat/p2-client-helpers.ts';

import {
  evaluateSafeFormula,
  validateFormulaAst,
  verifyAnswerClaims,
  verifyMathInText,
} from '../dist/modules/ai/claim-verifier.js';
import { runDeepResearch } from '../dist/modules/ai/deep-research.js';
import {
  createPromptTemplate,
  deletePromptTemplate,
  listPromptTemplates,
  updatePromptTemplate,
} from '../dist/modules/ai/prompt-library.js';
import {
  buildCustomTutorDirective,
  createCustomTutor,
  deleteCustomTutor,
  listCustomTutors,
  resolveCustomTutorByOwner,
} from '../dist/modules/ai/custom-tutors.js';
import {
  createCanvasDocument,
  exportCanvasDocument,
  getCanvasDocument,
  lessonToCanvasMarkdown,
  listCanvasDocuments,
  transformCanvasSelection,
  updateCanvasDocument,
} from '../dist/modules/ai/chat-canvas.js';
import {
  executeChatToolChain,
  parseChatSlashCommand,
} from '../dist/modules/ai/tool-chaining.js';
import {
  chain_chat_to_studio,
  get_chat,
  get_widget_artifact,
  patch_widget_artifact,
  run_voice_tutor_turn,
  select_comparison_candidate,
} from '../dist/modules/next/chat.js';
import { owner_key } from '../dist/modules/db/sqlite.js';
import { open_workspace_db } from '../dist/modules/db/workspace-schema.js';
import { ensure_default_notebook } from '../dist/modules/workspace/db.js';

function withIsolatedWorkspace(fn) {
  const originalCwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-chat-p2-'));
  symlinkSync(join(originalCwd, 'public'), join(dir, 'public'));
  process.chdir(dir);
  const finish = () => {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  };
  try {
    const out = fn(dir);
    if (out && typeof out.then === 'function') {
      return out.finally(finish);
    }
    finish();
    return out;
  } catch (err) {
    finish();
    throw err;
  }
}

test('P2.1 Claim & calculation verifier checks arithmetic, units, percentages, formula AST safety, and citation grounding', () => {
  assert.equal(evaluateSafeFormula('0.5 * m * v^2', { m: 4, v: 3 }), 18);
  assert.equal(validateFormulaAst('window + 1', new Set(['x'])).ok, false);
  assert.equal(validateFormulaAst('eval(2)', new Set()).ok, false);
  assert.equal(validateFormulaAst('__proto__', new Set()).ok, false);

  const goodMath = verifyMathInText('Work done is 24 * 15 = 360 J, and 20% of 250 = 50 while 2.5 km = 2500 m.');
  assert.ok(goodMath.length >= 2);
  assert.equal(goodMath.every((c) => c.status === 'verified'), true);

  const badMath = verifyMathInText('Total yield is 24 * 15 = 385 ATP.');
  assert.equal(badMath.some((c) => c.status === 'check_math'), true);

  const evidence = {
    promptText: '[E01] Oxidative phosphorylation yields approximately 30 to 32 ATP molecules per glucose in eukaryotic mitochondria.',
    items: [
      {
        refId: 'E01',
        chunk: {
          filename: 'Bioenergetics Notes',
          text: 'Oxidative phosphorylation yields approximately 30 to 32 ATP molecules per glucose in eukaryotic mitochondria.',
        },
      },
    ],
  };

  const groundedLesson = {
    title: 'Cellular Respiration Yield',
    introduction: 'Oxidative phosphorylation yields approximately 30 to 32 ATP molecules per glucose in mitochondria, and 12 + 18 = 30.',
    citationIds: ['E01'],
    sections: [
      {
        heading: 'ATP Accounting',
        blocks: [
          {
            type: 'paragraph',
            text: 'Eukaryotic mitochondria couple proton-motive force to synthesize 30 to 32 ATP per glucose.',
            citationIds: ['E01'],
          },
        ],
      },
    ],
    terms: ['ATP synthase'],
    questions: [],
  };

  const verifiedReport = verifyAnswerClaims(groundedLesson, { evidence, scopedSourceCount: 1 });
  assert.equal(verifiedReport.overallStatus, 'verified');
  assert.equal(verifiedReport.badgeLabel, 'Verified');

  const brokenMathLesson = {
    ...groundedLesson,
    introduction: 'Oxidative phosphorylation yields 12 + 18 = 45 ATP per glucose.',
  };
  const checkMathReport = verifyAnswerClaims(brokenMathLesson, { evidence, scopedSourceCount: 1 });
  assert.equal(checkMathReport.overallStatus, 'check_math');
  assert.equal(checkMathReport.badgeLabel, 'Check Math');
});

test('P2.2 Safe interactive widgets validate AST formulas, evaluate sweeps, enforce If-Match revisions, and isolate owners', () =>
  withIsolatedWorkspace(() => {
    const validWidget = {
      version: 1,
      format: 'widget',
      subtitle: 'Explore kinetic energy and momentum as mass and velocity vary.',
      parameters: [
        { kind: 'slider', id: 'mass', label: 'Mass', unit: 'kg', min: 1, max: 20, step: 0.5, defaultValue: 4 },
        { kind: 'slider', id: 'vel', label: 'Velocity', unit: 'm/s', min: 0, max: 30, step: 1, defaultValue: 5 },
      ],
      outputs: [
        { id: 'momentum', label: 'Momentum', unit: 'kg·m/s', formula: 'mass * vel', precision: 1 },
        { id: 'ke', label: 'Kinetic Energy', unit: 'J', formula: '0.5 * mass * vel^2', precision: 2 },
      ],
      curve: { sweepParamId: 'vel', outputId: 'ke', label: 'KE vs Velocity', samples: 16 },
      presets: [{ label: 'Highway speed', values: { mass: 10, vel: 25 } }],
    };

    const parsed = parse_widget_artifact(validWidget);
    assert.ok(parsed);
    const defaults = defaultWidgetValues(parsed);
    assert.deepEqual(defaults, { mass: 4, vel: 5 });

    const evaluated = evaluateWidgetOutputs(parsed, { mass: 4, vel: 10 });
    assert.equal(evaluated.results.find((r) => r.id === 'momentum')?.value, 40);
    assert.equal(evaluated.results.find((r) => r.id === 'ke')?.value, 200);
    assert.equal(evaluateWidgetCurve(parsed, defaults).length, 16);

    for (const invalid of [
      { ...validWidget, subtitle: '<script>alert(1)</script>' },
      { ...validWidget, outputs: [{ id: 'bad', label: 'Bad', formula: 'unknownVar * 2', precision: 1 }] },
      { ...validWidget, outputs: [{ id: 'div0', label: 'Div0', formula: 'mass / 0', precision: 1 }] },
    ]) {
      assert.equal(widget_artifact_schema.safeParse(invalid).success, false);
    }

    const tokenA = 'owner-token-alpha-' + randomUUID();
    const tokenB = 'owner-token-beta-' + randomUUID();
    const ownerA = owner_key(tokenA);
    const widgetId = randomUUID();
    const now = Date.now();
    // Trigger chat_widgets schema initialization via get_widget_artifact first
    assert.equal(get_widget_artifact(tokenA, widgetId), null);
    const store = open_workspace_db();
    try {
      store
        .prepare(
          `INSERT INTO chat_widgets (id, owner, notebook_id, title, payload_json, citations_json, revision, created_at, updated_at)
           VALUES (?, ?, NULL, ?, ?, '[]', 1, ?, ?)`,
        )
        .run(widgetId, ownerA, 'Kinematics Explorer', JSON.stringify(parsed), now, now);
    } finally {
      store.close();
    }

    const loaded = get_widget_artifact(tokenA, widgetId);
    assert.ok(loaded);
    assert.equal(loaded.title, 'Kinematics Explorer');
    assert.equal(loaded.revision, 1);

    // Cross-owner isolation
    assert.equal(get_widget_artifact(tokenB, widgetId), null);
    assert.equal(patch_widget_artifact(tokenB, widgetId, { title: 'Hijack', revision: 1 }).status, 404);

    // Optimistic concurrency If-Match check
    const updatedWidget = {
      ...parsed,
      subtitle: 'Updated interactive energy explorer.',
    };
    const okPatch = patch_widget_artifact(tokenA, widgetId, {
      title: 'Updated Kinematics Explorer',
      content: updatedWidget,
      revision: 1,
    });
    assert.equal(okPatch.ok, true);
    assert.equal(okPatch.artifact.revision, 2);
    assert.equal(okPatch.artifact.title, 'Updated Kinematics Explorer');

    const stalePatch = patch_widget_artifact(tokenA, widgetId, {
      title: 'Stale write',
      revision: 1,
    });
    assert.equal(stalePatch.status, 409);
  }));

test('P2.3 Deep Research decomposes sub-questions, retrieves notebook/ephemeral evidence, cross-checks gaps, and verifies output', () =>
  withIsolatedWorkspace(async () => {
    const token = 'research-owner-' + randomUUID();
    const owner = owner_key(token);
    const store = open_workspace_db();
    try {
      const progressSteps = [];
      let callCount = 0;
      const mockAsk = async (_sys, _usr) => {
        callCount++;
        if (callCount === 1) {
          return JSON.stringify({
            subQuestions: [
              {
                question: 'How much ATP is produced during glycolysis?',
                searchQuery: 'glycolysis net ATP NADH yield',
                focus: 'Cytosolic payoff phase',
              },
              {
                question: 'How much ATP is produced by oxidative phosphorylation?',
                searchQuery: 'oxidative phosphorylation proton motive force ATP yield',
                focus: 'Mitochondrial inner membrane',
              },
            ],
          });
        }
        return JSON.stringify({
          title: 'Glycolysis vs Oxidative Phosphorylation ATP Accounting',
          introduction:
            'Glycolysis yields a net 4 - 2 = 2 ATP in the cytosol, whereas oxidative phosphorylation generates 30 ATP in mitochondria, giving 2 + 30 = 32 ATP total.',
          citationIds: ['E01'],
          sections: [
            {
              heading: 'Cytosolic Glycolysis Payoff',
              blocks: [
                {
                  type: 'paragraph',
                  text: 'Glycolysis invests 2 ATP and harvests 4 ATP for a net gain of 4 - 2 = 2 ATP and 2 NADH molecules per glucose.',
                  citationIds: ['E01'],
                },
              ],
            },
            {
              heading: 'Mitochondrial Chemiosmosis',
              blocks: [
                {
                  type: 'paragraph',
                  text: 'Proton-motive force across the inner mitochondrial membrane drives ATP synthase to produce approximately 30 ATP per glucose.',
                  citationIds: ['E01'],
                },
              ],
            },
          ],
          terms: ['Glycolysis', 'Chemiosmosis'],
          questions: [{ question: 'What is the net ATP yield of glycolysis?', answer: '2 ATP per glucose.' }],
        });
      };

      const result = await runDeepResearch({
        db: store,
        owner,
        question: 'Compare ATP yields of glycolysis and oxidative phosphorylation.',
        scopedSourceIds: [],
        ephemeralUploads: [
          {
            id: randomUUID(),
            filename: 'metabolism.txt',
            text: 'Glycolysis invests 2 ATP and harvests 4 ATP for a net gain of 2 ATP. Mitochondrial proton-motive force drives ATP synthase to produce approximately 30 ATP per glucose.',
          },
        ],
        webEnabled: false,
        ask: mockAsk,
        onProgress: (ev) => progressSteps.push(ev.step),
      });

      assert.deepEqual(progressSteps, ['decompose', 'retrieve', 'cross_check', 'synthesize', 'verify']);
      assert.equal(result.trace.subQuestions.length, 2);
      assert.equal(result.answer.title, 'Glycolysis vs Oxidative Phosphorylation ATP Accounting');
      assert.equal(result.verification.overallStatus, 'verified');
    } finally {
      store.close();
    }
  }));

test('P2.4 & P2.5 Prompt Library and Custom Tutors persist owner-scoped records, interpolate parameters, and block cross-owner mutations', () =>
  withIsolatedWorkspace(() => {
    const tokenA = 'owner-prompts-a-' + randomUUID();
    const tokenB = 'owner-prompts-b-' + randomUUID();

    const vars = extractPromptVariables('Derive {{equation}} for {{level=undergraduate}} physics and check {{boundary_case}}.');
    assert.deepEqual(
      vars.map((v) => v.name),
      ['equation', 'level', 'boundary_case'],
    );
    const filled = interpolatePromptTemplate(
      'Derive {{equation}} for {{level=undergraduate}} physics.',
      { equation: 'Euler-Lagrange' },
    );
    assert.equal(filled, 'Derive Euler-Lagrange for undergraduate physics.');

    const createdPrompt = createPromptTemplate(tokenA, {
      title: 'Lagrangian Derivation Drill',
      description: 'Step-by-step variational mechanics check',
      category: 'Problem Solving',
      tags: ['physics', 'calculus'],
      template: 'Derive {{system}} equations of motion using generalized coordinates {{coords=q_i}}.',
    });
    assert.equal(createdPrompt.builtin, false);
    assert.equal(createdPrompt.variables.length, 2);

    const listA = listPromptTemplates(tokenA, { tag: 'physics' });
    assert.equal(listA.prompts.some((p) => p.id === createdPrompt.id), true);
    const listB = listPromptTemplates(tokenB, {});
    assert.equal(listB.prompts.some((p) => p.id === createdPrompt.id), false);

    const bumped = updatePromptTemplate(tokenA, createdPrompt.id, { incrementUsage: true });
    assert.equal(bumped.usageCount, 1);
    assert.equal(deletePromptTemplate(tokenB, createdPrompt.id), false);
    assert.throws(() => deletePromptTemplate(tokenA, 'builtin-feynman-breakdown'));
    assert.equal(deletePromptTemplate(tokenA, createdPrompt.id), true);

    // Custom Tutors
    const builtins = listCustomTutors(tokenA);
    assert.ok(builtins.some((t) => t.builtin && t.id === 'tutor-physics-olympiad'));

    const customTutor = createCustomTutor(tokenA, {
      name: 'Biochemistry Mechanisms Mentor',
      subject: 'Biochemistry',
      pedagogy: 'worked-examples',
      tone: 'encouraging',
      systemInstructions: 'Trace cofactor chemistry, enzyme active-site residues, and delta-G coupling.',
      preferredSourceIds: [],
    });
    assert.equal(customTutor.builtin, false);
    assert.match(buildCustomTutorDirective(customTutor), /Biochemistry Mechanisms Mentor/);

    assert.equal(resolveCustomTutorByOwner(owner_key(tokenB), customTutor.id), null);
    assert.equal(deleteCustomTutor(tokenB, customTutor.id), false);
    assert.throws(() => deleteCustomTutor(tokenA, 'tutor-physics-olympiad'));
    assert.equal(deleteCustomTutor(tokenA, customTutor.id), true);
  }));

test('P2.6 & P2.7 AI Canvas versions/transforms/exports and Studio/Planner tool chaining work with strict owner isolation', () =>
  withIsolatedWorkspace(async () => {
    const tokenA = 'canvas-owner-a-' + randomUUID();
    const tokenB = 'canvas-owner-b-' + randomUUID();
    const ownerA = owner_key(tokenA);

    const store = open_workspace_db();
    let notebook;
    try {
      notebook = ensure_default_notebook(store, ownerA);
    } finally {
      store.close();
    }

    const lessonJson = JSON.stringify({
      title: 'Carnot Efficiency',
      introduction: 'No heat engine operating between two reservoirs can exceed Carnot efficiency 1 - Tc/Th.',
      sections: [
        {
          heading: 'Reversible Cycle',
          blocks: [{ type: 'paragraph', text: 'Two isothermal and two adiabatic steps form the closed Carnot cycle.' }],
        },
      ],
      terms: ['Entropy'],
      questions: [{ question: 'When does Carnot efficiency approach 1?', answer: 'As Tc approaches 0 K.' }],
    });

    const md = lessonToCanvasMarkdown(lessonJson);
    assert.match(md.content, /Carnot Efficiency/);

    const created = createCanvasDocument(tokenA, {
      lessonRaw: lessonJson,
      notebookId: notebook.id,
    });
    assert.equal(created.document.version, 1);
    assert.equal(listCanvasDocuments(tokenB).length, 0);
    assert.equal(getCanvasDocument(tokenB, created.document.id), null);

    const updated = updateCanvasDocument(tokenA, created.document.id, {
      content: created.document.content + '\n\n## Second Law Corollary\nEntropy of an isolated system never decreases.',
      createVersion: true,
      snapshotLabel: 'Added Second Law section',
    });
    assert.equal(updated.document.version, 2);
    assert.ok(updated.versions.length >= 2);

    const transformed = await transformCanvasSelection(
      tokenA,
      created.document.id,
      {
        action: 'simplify',
        selectionStart: 0,
        selectionEnd: 24,
      },
      {
        ask: async () => '# Simple Carnot Law',
      },
    );
    assert.match(transformed.document.content, /# Simple Carnot Law/);

    const exportedReport = await exportCanvasDocument(tokenA, created.document.id, {
      target: 'artifact',
      studyFormat: 'standard',
    });
    assert.equal(exportedReport.target, 'artifact');
    assert.ok(exportedReport.artifactId);

    const exportedNotes = await exportCanvasDocument(tokenA, created.document.id, {
      target: 'smartnotes',
      studyFormat: 'cheat-sheet',
    });
    assert.equal(exportedNotes.target, 'smartnotes');
    assert.ok(exportedNotes.noteId);
    assert.ok(exportedNotes.artifactId);

    // Slash command parsing + Studio & Smart Planner chaining
    assert.deepEqual(parseChatSlashCommand('/planner Review Carnot cycle problems'), {
      tool: 'planner',
      argument: 'Review Carnot cycle problems',
    });
    assert.deepEqual(parseChatSlashCommand('/flashcards Carnot cycle'), {
      tool: 'flashcards',
      argument: 'Carnot cycle',
    });

    const plannerChain = await chain_chat_to_studio(
      tokenA,
      {
        tool: 'planner',
        topicOrPrompt: 'Solve 5 Carnot cycle practice problems',
        notebookId: notebook.id,
      },
      {
        ask: async () =>
          JSON.stringify({
            title: 'Solve 5 Carnot cycle practice problems',
            subject: 'Physics',
            priority: 'high',
            estimatedMinutes: 45,
            notes: 'Focus on reversible adiabatic vs isothermal work.',
          }),
      },
    );
    assert.equal(plannerChain.tool, 'planner');
    assert.equal(plannerChain.route, 'planner');
    assert.ok(plannerChain.taskId);

    const flashcardsChain = await executeChatToolChain(
      tokenA,
      {
        tool: 'flashcards',
        topicOrPrompt: 'Carnot Efficiency',
        sourceLessonRaw: lessonJson,
        notebookId: notebook.id,
      },
      {
        ask: async () =>
          JSON.stringify({
            cards: [
              { question: 'What is the Carnot efficiency formula?', answer: 'eta = 1 - Tc / Th', tag: 'Thermodynamics' },
              { question: 'Which cuatro processes make up a Carnot cycle?', answer: 'Two isothermal and two adiabatic reversible steps.', tag: 'Thermodynamics' },
            ],
          }),
      },
    );
    assert.equal(flashcardsChain.tool, 'flashcards');
    assert.ok(flashcardsChain.itemCount >= 2);

    const quizChain = await executeChatToolChain(
      tokenA,
      {
        tool: 'quiz',
        topicOrPrompt: 'Carnot Efficiency',
        sourceLessonRaw: lessonJson,
        notebookId: notebook.id,
      },
      { ask: async () => 'invalid-json-triggers-deterministic-fallback' },
    );
    assert.equal(quizChain.tool, 'quiz');
    assert.ok(quizChain.artifactId);

    const mindmapChain = await executeChatToolChain(
      tokenA,
      {
        tool: 'mindmap',
        topicOrPrompt: 'Carnot Efficiency',
        sourceLessonRaw: lessonJson,
        notebookId: notebook.id,
      },
      { ask: async () => 'invalid-json-triggers-deterministic-fallback' },
    );
    assert.equal(mindmapChain.tool, 'mindmap');
    assert.ok(mindmapChain.artifactId);

    const notesChain = await executeChatToolChain(
      tokenA,
      {
        tool: 'smartnotes',
        topicOrPrompt: 'Carnot Efficiency',
        sourceLessonRaw: lessonJson,
        notebookId: notebook.id,
      },
      { ask: async () => '# Carnot Cycle\n\n## Key Law\n- Reversible upper bound' },
    );
    assert.equal(notesChain.tool, 'smartnotes');
    assert.ok(notesChain.artifactId);
    assert.ok(notesChain.downloadUrl);
  }));

test('P2.8 Voice Tutor, Multi-Model Comparison selection, and applyChatEvent protocol preserve backward compatibility & isolation', () =>
  withIsolatedWorkspace(async () => {
    const tokenA = 'voice-owner-a-' + randomUUID();
    const tokenB = 'voice-owner-b-' + randomUUID();

    // Voice Tutor turn
    const voiceTurn = await run_voice_tutor_turn(
      tokenA,
      {
        text: 'Explain why ice floats on liquid water.',
        tutorId: 'tutor-organic-chem',
        socratic: true,
      },
      {
        ask: async () =>
          JSON.stringify({
            title: 'Hydrogen Bonding in Ice',
            spokenReply:
              'Water molecules form an open hexagonal hydrogen-bonded crystal lattice when they freeze, which spaces molecules farther apart than in liquid water so solid ice is about 9 percent less dense.',
            keyTakeaways: [
              'Open hexagonal hydrogen-bond lattice lowers solid density.',
              'Liquid water reaches maximum density near 4 degrees Celsius.',
            ],
            followUpQuestion: 'What do you think happens to those hydrogen bonds as water warms from 0 to 4 degrees Celsius?',
          }),
      },
    );

    assert.equal(voiceTurn.ok, true);
    assert.ok(voiceTurn.chatId);
    assert.match(voiceTurn.spokenText, /hexagonal/);
    assert.equal(voiceTurn.tutor?.id, 'tutor-organic-chem');
    assert.equal(get_chat(tokenB, voiceTurn.chatId), null);

    // Seed a comparison message on voiceTurn.chatId and verify select_comparison_candidate + cross-owner block
    const store = open_workspace_db();
    try {
      const compPayload = {
        selectedCandidateId: 'cand-1',
        candidates: [
          {
            candidateId: 'cand-1',
            provider: 'openai',
            providerLabel: 'OpenAI',
            model: 'gpt-4o-mini',
            content: voiceTurn.answer,
            citations: [],
            durationMs: 420,
          },
          {
            candidateId: 'cand-2',
            provider: 'anthropic',
            providerLabel: 'Anthropic',
            model: 'claude-sonnet',
            content: JSON.stringify({
              title: 'Anthropic Ice Lattice Explanation',
              introduction: 'Tetrahedral hydrogen bonding creates a lower-density crystal.',
              sections: [{ heading: 'Crystal Geometry', blocks: [{ type: 'paragraph', text: 'Four hydrogen-bond neighbors lock molecules into hexagonal rings.' }] }],
              terms: [],
              questions: [],
            }),
            citations: [],
            durationMs: 510,
          },
        ],
      };
      store
        .prepare(
          `UPDATE chat_message_p2 SET comparison_json = ? WHERE chat = ? AND seq = ?`,
        )
        .run(JSON.stringify(compPayload), voiceTurn.chatId, voiceTurn.assistantSeq);
    } finally {
      store.close();
    }

    assert.equal(
      select_comparison_candidate(tokenB, voiceTurn.chatId, voiceTurn.assistantSeq, 'cand-2').status,
      404,
    );

    const switched = select_comparison_candidate(tokenA, voiceTurn.chatId, voiceTurn.assistantSeq, 'cand-2');
    assert.equal(switched.ok, true);
    assert.equal(switched.selectedCandidateId, 'cand-2');
    assert.match(switched.content, /Anthropic Ice Lattice Explanation/);

    const reloaded = get_chat(tokenA, voiceTurn.chatId);
    assert.equal(reloaded.messages.at(-1).comparison.selectedCandidateId, 'cand-2');

    // applyChatEvent protocol compatibility
    let state = { messages: [{ role: 'user', content: 'Research fusion' }], partial: '', phase: '', error: '', received: false, pending: true };
    state = applyChatEvent(state, {
      type: 'research_step',
      step: 'decompose',
      label: 'Planning sub-questions',
      detail: '3 sub-questions',
    });
    assert.equal(state.liveResearchSteps?.length, 1);
    state = applyChatEvent(state, { type: 'token', text: 'Drafting...' });
    assert.equal(state.partial, 'Drafting...');
    const wid = randomUUID();
    state = applyChatEvent(state, {
      type: 'answer',
      seq: 2,
      answer: 'Final verified synthesis',
      artifact: { kind: 'widget', id: wid },
      verification: {
        overallStatus: 'verified',
        badgeLabel: 'Verified',
        confidenceScore: 0.96,
        summary: 'All checks passed',
        mathChecks: [],
        factualChecks: [],
        stats: { mathTotal: 1, mathVerified: 1, mathMismatches: 0, claimsTotal: 1, claimsVerified: 1, claimsUnverified: 0 },
      },
    });
    assert.equal(state.received, true);
    assert.equal(state.liveResearchSteps, undefined);
    assert.deepEqual(state.messages.at(-1).artifact, { kind: 'widget', id: wid });
    assert.equal(state.messages.at(-1).verification.overallStatus, 'verified');
    state = applyChatEvent(state, { type: 'done' });
    assert.equal(state.pending, false);
  }));
