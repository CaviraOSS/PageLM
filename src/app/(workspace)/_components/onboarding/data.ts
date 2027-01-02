/* Local sample content for the first-run onboarding. No network requests. */

export const sampleSource = {
  name: 'Photosynthesis — Lecture 4.pdf',
  meta: 'PDF · 6 pages · 2.4 MB',
  lines: [86, 72, 58, 64, 74, 52],
  excerpt:
    'Within the thylakoid membrane, photosystems II and I drive a chain of electron transfers. Each turn of the Calvin cycle consumes three ATP and two NADPH per CO₂ fixed.',
  citation: 'Lecture 4 · p. 12',
};

export const sampleQuestion = 'Why does the Calvin cycle need ATP from the light reactions?';

export const sampleAnswer = [
  'The light reactions convert photon energy into two portable currencies — ATP and NADPH — on the thylakoid membrane.',
  'The Calvin cycle spends both in the stroma to fix carbon dioxide into sugar.',
];

export const sampleSmartNotes = [
  { id: 'n1', title: 'Light reactions make ATP and NADPH', description: 'Photosystem II splits water; the electron transport chain pumps protons and ATP synthase turns them into ATP.' },
  { id: 'n2', title: 'Where the Calvin cycle spends ATP', description: 'Phosphorylation of 3-phosphoglycerate, then regeneration of ribulose-1,5-bisphosphate so the cycle can run again.' },
  { id: 'n3', title: 'RuBP regeneration closes the loop', description: 'The final step readies the cycle for another CO₂, which is why it depends on the light reactions twice over.' },
];

export const sampleFlashcards = [
  { id: 'f1', question: 'Where do the light reactions happen?', answer: 'Thylakoid membranes' },
  { id: 'f2', question: 'What does the Calvin cycle fix?', answer: 'Carbon dioxide' },
  { id: 'f3', question: 'How many ATP does one turn consume?', answer: 'Three ATP and two NADPH' },
];

export const sampleQuiz = {
  question: 'Which step directly spends ATP?',
  options: ['Carbon dioxide fixation', 'Regeneration of RuBP', 'Hydrolysis of water', 'Photolysis in photosystem II'],
  correct: 1,
  explanation: 'Regenerating ribulose-1,5-bisphosphate uses ATP from the light reactions.',
};

export const samplePodcast = {
  title: 'Calvin cycle, three ATP at a time',
  meta: 'Generated from Lecture 4 · 2 min 14 s',
  chapters: [
    { at: 0, label: 'The two currencies' },
    { at: 46, label: 'Where ATP goes' },
    { at: 101, label: 'Closing the loop' },
  ],
  transcript:
    'Every turn of the cycle spends three ATP and two NADPH. The ATP is used where the chemistry has to be pushed uphill…',
};

export const sampleSlides = [
  { title: 'Photosynthesis, in two halves', points: ['Light reactions: thylakoid membrane', 'Calvin cycle: stroma', 'ATP and NADPH link the two'] },
  { title: 'Where the ATP goes', points: ['Phosphorylates 3-PGA', 'Regenerates RuBP', 'Three ATP per CO₂'] },
  { title: 'Exam checkpoint', points: ['Match each stage to its compartment', 'State the energy carriers'] },
];

export const sampleMindMap = {
  root: 'Photosynthesis',
  branches: [
    { label: 'Light reactions', leaves: ['Thylakoid', 'H₂O → O₂', 'ATP · NADPH'] },
    { label: 'Calvin cycle', leaves: ['Stroma', 'CO₂ fixed', 'RuBP'] },
    { label: 'Exam links', leaves: ['Compartments', 'Energy carriers'] },
  ],
};

export const sampleSmartNoteSheet = {
  chapter: 'Chapter 04 · Bioenergetics',
  title: 'Light Reactions & the Calvin Cycle',
  summary: 'Photon energy captured on the thylakoid membrane generates ATP and NADPH, driving carbon fixation into triose phosphate sugars in the stroma.',
  equation: '3 CO₂ + 9 ATP + 6 NADPH → G3P + 9 ADP + 8 Pᵢ + 6 NADP⁺',
  calloutTitle: 'Why the stroma needs both carriers',
  calloutBody: 'Phosphorylating 3-PGA consumes 6 ATP and regenerating RuBP consumes 3 more — locking the Calvin cycle directly to light-reaction output.',
  pdfName: 'Photosynthesis-SmartNotes.pdf',
  pdfMeta: 'A4 Print · 4 pages · Vector diagrams',
};

export const storageBooks = [
  {
    id: 'settings',
    title: 'Settings',
    author: 'CONFIG',
    color: '#704d27',
    thickness: 46,
    path: 'settings.json',
    where: 'App config folder',
    body: 'Setup state, chosen provider and theme preferences live in one JSON file. On Unix the folder is 0700 and the file is 0600.',
  },
  {
    id: 'sources',
    title: 'Sources',
    author: 'FILES',
    color: '#254a5e',
    thickness: 52,
    path: 'files/',
    where: 'App data folder',
    body: 'Every PDF, note or web page you import is copied into the app data folder and indexed for search. The original on disk is left untouched.',
  },
  {
    id: 'sessions',
    title: 'Sessions',
    author: 'CHATS',
    color: '#2d4b37',
    thickness: 48,
    path: 'storage/',
    where: 'Storage folder',
    body: 'Chat history, branches and citations are written to local SQLite files with owner-only permissions.',
  },
  {
    id: 'notes',
    title: 'SmartNotes',
    author: 'NOTES',
    color: '#6b2c3d',
    thickness: 44,
    path: 'storage/',
    where: 'Storage folder',
    body: 'Generated SmartNotes, printable PDFs, flashcards, quizzes and podcast scripts are saved in the same local storage folder.',
  },
  {
    id: 'study',
    title: 'Practice',
    author: 'EXAMS',
    color: '#403869',
    thickness: 48,
    path: 'storage/',
    where: 'Storage folder',
    body: 'Practice attempts, planner entries and study progress stay on this device alongside your sessions.',
  },
] as const;
