import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-studios-visual-viva-'));

let sqlite, sources, notebooks, smartnotesStore, smartnotesBlocks, learning;
let slides, infographics, whiteboard, viva;

before(async () => {
  process.chdir(dir);
  sqlite = await import('../dist/modules/db/sqlite.js');
  sources = await import('../dist/modules/workspace/sources.js');
  notebooks = await import('../dist/modules/workspace/notebooks.js');
  smartnotesStore = await import('../dist/modules/study/smartnotes-store.js');
  smartnotesBlocks = await import('../dist/modules/study/smartnotes-blocks.js');
  learning = await import('../dist/modules/ai/learning.js');
  slides = await import('../dist/modules/studios-visual/slides.js');
  infographics = await import('../dist/modules/studios-visual/infographics.js');
  whiteboard = await import('../dist/modules/studios-visual/whiteboard.js');
  viva = await import('../dist/modules/studios-visual/viva.js');
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

test('Slide Studio & Infographic Studio generate grounded visual artifacts, enforce XSS-safe exports, and produce valid OpenXML .pptx', async () => {
  const token = 'visual-suite-token-alpha';
  const strangerToken = 'visual-suite-token-stranger';
  const owner = sqlite.owner_key(token);

  const createdNb = notebooks.create_notebook(owner, { title: 'Statistical Mechanics & Entropy', subject: 'Physics' });
  const notebookId = createdNb.notebook.id;
  const srcText = [
    '# Boltzmann Entropy & Thermodynamic Equilibrium',
    'Boltzmann entropy S = k_B ln(Omega) links macroscopic entropy to microscopic multiplicity.',
    'In an isolated thermodynamic system, irreversible processes shift macrostates toward higher multiplicity.',
    'Carnot efficiency depends strictly on the cold and hot reservoir temperatures T_C and T_H.',
    'Phase transitions occur when free energy surfaces intersect across temperature and pressure boundaries.',
  ].join('\n\n');
  const uploaded = await sources.create_upload_source(owner, {
    filename: 'boltzmann-entropy.md',
    mime: 'text/markdown',
    data: Buffer.from(srcText),
  });
  notebooks.put_notebook_source(owner, notebookId, uploaded.id, {});

  // Also seed an existing SmartNotes document to verify SmartNotes -> Slide Deck grounding
  const snDoc = smartnotesBlocks.smartnotes_document_schema.parse({
    id: 'sn_visual_deck_1',
    title: 'Free Energy Study Guide',
    subtitle: 'Helmholtz & Gibbs Potentials',
    summary: 'Gibbs free energy determines spontaneity at constant temperature and pressure.',
    studyFormat: 'standard',
    blocks: [
      { id: 'b1', type: 'heading', level: 1, text: 'Gibbs Free Energy Criterion' },
      { id: 'b2', type: 'paragraph', text: 'Spontaneous reactions minimize Gibbs free energy when temperature and pressure are held constant.' },
      { id: 'b3', type: 'equation', label: 'Gibbs Relation', latex: '\\Delta G = \\Delta H - T\\Delta S', notes: 'Spontaneous when negative' },
    ],
    footnotes: [],
    glossary: [],
    updatedAt: Date.now(),
  });
  smartnotesStore.upsertSmartNotesDocument(token, snDoc);

  // 1. Slide Studio from Notebook Sources + SmartNotes
  const deck = await slides.create_slide_deck(token, {
    notebookId,
    sourceIds: [uploaded.id],
    smartNoteId: snDoc.id,
    slideCount: 7,
    theme: 'academic-slate',
    useAi: false,
  });
  assert.equal(deck.slides.length, 7);
  assert.equal(deck.slides[0].layout, 'title');
  assert.ok(deck.provenance.sourceIds.includes(uploaded.id));
  assert.equal(deck.provenance.smartNoteId, snDoc.id);
  assert.ok(deck.slides.some(s => s.layout === 'quote-formula' && s.formulaLatex.includes('Delta G')));

  // Edit deck with untrusted HTML string to verify strict escaping across HTML & PPTX
  const editedSlides = deck.slides.map((s, idx) =>
    idx === 0 ? { ...s, title: 'Entropy <script>alert("xss")</script> & Multiplicity', speakerNotes: 'Presenter note & reminder <tag>' } : s,
  );
  const updatedDeck = slides.update_slide_deck(token, {
    id: deck.id,
    theme: 'emerald-seminar',
    slides: editedSlides,
  });
  assert.equal(updatedDeck.theme, 'emerald-seminar');

  const mdExport = await slides.export_slide_deck(token, deck.id, 'md');
  assert.ok(String(mdExport.body).includes('$$'));
  assert.ok(String(mdExport.body).includes('Speaker Notes:'));

  const htmlExport = await slides.export_slide_deck(token, deck.id, 'html');
  const htmlText = String(htmlExport.body);
  assert.ok(htmlText.startsWith('<!doctype html>'));
  assert.ok(!htmlText.includes('<script>alert("xss")</script>'));
  assert.ok(htmlText.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));

  // Validate OpenXML .pptx archive via JSZip
  const pptxExport = await slides.export_slide_deck(token, deck.id, 'pptx');
  assert.ok(Buffer.isBuffer(pptxExport.body));
  const zip = await JSZip.loadAsync(pptxExport.body);
  assert.ok(zip.file('[Content_Types].xml'));
  assert.ok(zip.file('ppt/presentation.xml'));
  assert.ok(zip.file('ppt/theme/theme1.xml'));
  assert.ok(zip.file('ppt/slides/slide1.xml'));
  assert.ok(zip.file('ppt/slides/slide7.xml'));
  assert.ok(zip.file('ppt/notesSlides/notesSlide1.xml'));
  const slide1Xml = await zip.file('ppt/slides/slide1.xml').async('string');
  assert.ok(slide1Xml.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(!slide1Xml.includes('<script>alert'));
  const notes1Xml = await zip.file('ppt/notesSlides/notesSlide1.xml').async('string');
  assert.ok(notes1Xml.includes('Presenter note &amp; reminder'));

  // Cross-session owner isolation on Slide Studio
  assert.equal(slides.get_slide_deck(strangerToken, deck.id), null);
  assert.equal(slides.delete_slide_deck(strangerToken, deck.id), false);

  // 2. Infographic Studio across blueprint kinds + SVG/HTML safety
  const inf = await infographics.create_infographic(token, {
    notebookId,
    sourceIds: [uploaded.id],
    kind: 'chronological-timeline',
    theme: 'obsidian-blue',
    useAi: false,
  });
  assert.equal(inf.kind, 'chronological-timeline');
  assert.ok(inf.nodes.length >= 4);
  assert.ok(inf.stats.length >= 3);

  const patchedInf = infographics.update_infographic(token, {
    id: inf.id,
    title: 'Timeline <img src=x onerror=alert(1)>',
    accentOverride: '#6ee7b7',
    geometry: { aspect: 'widescreen', columns: 3, density: 'spacious', cornerRadius: 18, showGrid: true },
  });
  assert.equal(patchedInf.accentOverride, '#6ee7b7');

  const svgExport = infographics.export_infographic(token, inf.id, 'svg');
  assert.ok(svgExport.body.includes('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!svgExport.body.includes('<img src=x'));
  assert.ok(svgExport.body.includes('&lt;img src=x'));

  const posterHtml = infographics.export_infographic(token, inf.id, 'html');
  assert.ok(posterHtml.body.startsWith('<!doctype html>'));
  assert.ok(!posterHtml.body.includes('<img src=x'));

  assert.equal(infographics.get_infographic(strangerToken, inf.id), null);
});

test('Whiteboard & Viva Studio persist state, solve equations on board, trigger follow-up defence questions, log mastery, and isolate owners', async () => {
  const token = 'visual-suite-token-beta';
  const strangerToken = 'visual-suite-token-gamma';
  const owner = sqlite.owner_key(token);

  // 3. Whiteboard save + deterministic LaTeX/equation solver on board
  const savedBoard = whiteboard.save_whiteboard(token, {
    title: 'Calculus & Algebra Scratchpad',
    strokes: [
      { tool: 'pen', color: '#9db4ff', width: 3, opacity: 1, points: [[10, 12, 0.5], [40, 48, 0.7], [85, 62, 0.6]] },
    ],
    equations: [
      { x: 50, y: 120, w: 300, h: 140, label: 'Quadratic', latex: 'x^2 - 7x + 12 = 0', notes: '' },
    ],
  });
  assert.equal(savedBoard.strokes.length, 1);
  assert.equal(savedBoard.equations.length, 1);

  const solvedQuad = await whiteboard.solve_whiteboard_selection(token, {
    boardId: savedBoard.id,
    equations: ['x^2 - 7x + 12 = 0'],
    anchorX: 380,
    anchorY: 120,
    useAi: false,
  });
  assert.equal(solvedQuad.solutionCard.mode, 'deterministic-math');
  assert.ok(solvedQuad.solutionCard.finalAnswer.includes('3') && solvedQuad.solutionCard.finalAnswer.includes('4'));
  assert.ok(solvedQuad.solutionCard.steps.length >= 3);
  assert.equal(solvedQuad.board.solutions.length, 1);

  const solvedLatexSys = await whiteboard.solve_whiteboard_selection(token, {
    boardId: savedBoard.id,
    equations: ['\\begin{cases} x + y = 10 \\\\ x - y = 4 \\end{cases}'],
    useAi: false,
  });
  assert.ok(solvedLatexSys.solutionCard.finalAnswer.includes('x = 7'));
  assert.ok(solvedLatexSys.solutionCard.finalAnswer.includes('y = 3'));
  assert.equal(solvedLatexSys.board.solutions.length, 2);

  const boardSvg = whiteboard.render_whiteboard_svg(solvedLatexSys.board);
  assert.ok(boardSvg.includes('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.equal(whiteboard.get_whiteboard(strangerToken, savedBoard.id), null);

  // 4. Viva Studio oral exam turn loop: vague answer -> probing follow-up defence -> 4-dim rubric -> mastery log -> report
  const nb = notebooks.create_notebook(owner, { title: 'Cellular Respiration', subject: 'Biology' });
  const bioSrc = await sources.create_upload_source(owner, {
    filename: 'oxidative-phosphorylation.md',
    mime: 'text/markdown',
    data: Buffer.from(
      'Proton Motive Force and ATP Synthase\n\n' +
        'The electron transport chain pumps protons across the inner mitochondrial membrane to establish an electrochemical proton gradient.\n\n' +
        'ATP synthase couples proton flux back into the matrix to drive rotary catalysis and phosphorylate ADP into ATP.\n\n' +
        'Uncoupling agents dissipate the proton gradient as heat without ATP synthesis.',
    ),
  });
  notebooks.put_notebook_source(owner, nb.notebook.id, bioSrc.id, {});

  const started = await viva.start_viva_session(token, {
    notebookId: nb.notebook.id,
    sourceIds: [bioSrc.id],
    persona: 'rigorous',
    difficulty: 'advanced',
    questionCount: 2,
    useAi: false,
  });
  assert.equal(started.session.items.length, 2);
  assert.equal(started.session.status, 'active');

  // Vague initial oral answer MUST trigger dynamic probing follow-up / defence question
  const turn1a = await viva.submit_viva_turn(token, {
    sessionId: started.session.id,
    answer: 'It makes ATP in mitochondria maybe.',
    inputMode: 'voice',
    useAi: false,
  });
  assert.equal(turn1a.action, 'follow_up');
  assert.equal(turn1a.session.awaitingFollowUp, true);
  assert.ok(turn1a.session.items[0].followUpQuestion && turn1a.session.items[0].followUpQuestion.length > 20);

  // Answer the probing defence follow-up -> grades Q1 against 4-dimension rubric and advances to Q2
  const turn1b = await viva.submit_viva_turn(token, {
    sessionId: started.session.id,
    answer:
      'Because the electron transport chain pumps protons across the inner mitochondrial membrane, creating an electrochemical gradient, and ATP synthase uses proton flux for rotary phosphorylation of ADP; for example uncoupling agents dissipate this gradient as heat.',
    inputMode: 'voice',
    useAi: false,
  });
  assert.equal(turn1b.action, 'next_question');
  assert.equal(turn1b.session.currentQuestionIndex, 1);
  const q1Rubric = turn1b.gradedItem.rubric;
  assert.ok(q1Rubric);
  assert.ok(q1Rubric.clarity.score > 0 && q1Rubric.clarity.max === 5);
  assert.ok(q1Rubric.conceptualAccuracy.score > 0 && q1Rubric.conceptualAccuracy.max === 5);
  assert.ok(q1Rubric.depth.score > 0 && q1Rubric.depth.max === 5);
  assert.ok(q1Rubric.evidenceUse.score > 0 && q1Rubric.evidenceUse.max === 5);

  // Complete Q2 directly (with skipFollowUp or thorough answer) -> finalizes Viva & logs mastery
  const turn2 = await viva.submit_viva_turn(token, {
    sessionId: started.session.id,
    answer:
      'The inner mitochondrial membrane maintains the proton motive force because electron transfer drives proton pumping, and experimental evidence with uncouplers proves ATP synthase requires that electrochemical gradient.',
    inputMode: 'typed',
    skipFollowUp: true,
    useAi: false,
  });
  assert.equal(turn2.action, 'completed');
  assert.equal(turn2.session.status, 'completed');
  assert.ok(turn2.session.summary);
  assert.ok(turn2.session.summary.overallPercent > 0);

  // Verify mastery profile recorded Viva competency events
  const profile = learning.get_profile(token);
  assert.ok(profile.events.some(ev => ev.kind === 'exam' && String(ev.detail || '').includes('Viva Studio')));
  assert.ok(profile.mastery.length >= 1);

  // Verify WAV header synthesizer & downloadable reports
  const wav = viva.pcm24k_to_wav(Buffer.alloc(480, 0), 24000);
  assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');

  const mdReport = viva.export_viva_report(token, started.session.id, 'md');
  assert.ok(mdReport.body.includes('Examiner Probing Follow-up'));
  assert.ok(mdReport.body.includes('Conceptual Accuracy'));

  const htmlReport = viva.export_viva_report(token, started.session.id, 'html');
  assert.ok(htmlReport.body.startsWith('<!doctype html>'));
  assert.equal(viva.get_viva_session(strangerToken, started.session.id), null);
});
