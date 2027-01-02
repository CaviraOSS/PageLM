'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { workspace_asset_version } from '../_runtime/assets.generated';
import { platform, type NativeSetupLocations, type NativeSetupState } from '../../../modules/platform';
import { ProviderSettings } from './ProviderSettings';
import { Icon, Mark } from './Icon';
import { useWorkspace, workspaceColors, layouts, type Preferences } from './WorkspaceProvider';
import { backgroundModes, type BackgroundMode } from './background-mode';
import { plates, type PlateId } from '../_design/art';
import Plate from '../_design/Plate';
import DitherLayer from './DitherLayer';
import { Button, MagneticButton, StatefulButton, type ButtonState } from './ui-kit/components/motion/button';
import { Input } from './ui-kit/components/motion/input';
import { Switch } from './ui-kit/components/motion/switch';
import { RangeSlider } from './ui-kit/components/motion/range-slider';
import { Loader } from './ui-kit/components/motion/loader';
import { BouncyAccordion } from './ui-kit/components/motion/bouncy-accordion';
import { RadioGroup, RadioGroupItem } from './ui-kit/components/motion/radio';
import { SwipeDeck } from './ui-kit/components/motion/swipe-deck';
import { Card } from './ui-kit/components/motion/card';
import { WaveReveal } from './ui-kit/components/motion/wave-reveal';
import { TextReveal } from './ui-kit/components/motion/text-reveal';
import { TextShimmer } from './ui-kit/components/motion/text-shimmer';
import {
  ColorSelector,
  ColorSelectorItem,
  ColorSelectorLabel,
  ColorSelectorList,
} from './ui-kit/components/motion/color-selector';
import { SlideConfirm } from './ui-kit/components/bencho/slide-confirm';
import AnimatedStepper from './ui-kit/components/smoothui/animated-stepper';
import { OrbNebula, type OrbNebulaState } from './ui-kit/components/orbui/orb-nebula';
import { BorderBeam } from './ui-kit/components/magicui/border-beam';
import { DotPattern } from './ui-kit/components/magicui/dot-pattern';
import { EASE_OUT, SPRING_PANEL } from './ui-kit/lib/ease';
import '../_design/setup-window.css';

type NativeStatus = NativeSetupState | null | undefined;
type StepId = 'preview' | 'local' | 'style' | 'ready';

const steps: readonly {
  id: StepId;
  tab: string;
  icon: string;
  kicker: string;
  title: string;
  body: string;
}[] = [
  {
    id: 'preview',
    tab: 'Preview',
    icon: 'learn',
    kicker: 'What PageLM does',
    title: 'Study from your own sources.',
    body: 'Follow a question from your notes to an answer, SmartNotes, flashcards and a checked practice question — all inside one workspace.',
  },
  {
    id: 'local',
    tab: 'Local',
    icon: 'folder',
    kicker: 'Local by default',
    title: 'Your workspace lives on this device.',
    body: 'Settings, imported sources, sessions and study data stay in PageLM’s local folders. Nothing needs an account to open.',
  },
  {
    id: 'style',
    tab: 'Style',
    icon: 'settings',
    kicker: 'Make it yours',
    title: 'Set the accent, motion and backdrop.',
    body: 'Changes apply to the preview as you make them and can always be adjusted later in Settings.',
  },
  {
    id: 'ready',
    tab: 'Ready',
    icon: 'check',
    kicker: 'Finish',
    title: 'Ready when you are.',
    body: 'Complete local setup to open the workspace. Connect an AI provider whenever you want to start generating.',
  },
];

/* ── Shared sample data (clearly local; no network request) ─────────────── */

const sampleQuestion = 'Explain photosynthesis in my biology notes.';
const sampleAnswer = 'Plants use light, water and carbon dioxide to make glucose, releasing oxygen as a by-product. The light reactions happen in the thylakoid membranes and the Calvin cycle fixes carbon in the stroma.';

const notes = [
  {
    id: 'overview',
    title: 'Light-dependent reactions',
    description: 'Happen in the thylakoid membranes. Light splits water, releasing oxygen and producing ATP and NADPH.',
  },
  {
    id: 'calvin',
    title: 'The Calvin cycle',
    description: 'Uses ATP and NADPH to fix carbon dioxide into glucose. It runs in the stroma and does not need light directly.',
  },
  {
    id: 'exam',
    title: 'Exam checkpoint',
    description: 'Link each stage to where it happens in the chloroplast: thylakoids for the light reactions, stroma for the Calvin cycle.',
  },
];

type FlashItem = { id: string; label: string; question: string; answer: string };
const flashcards: FlashItem[] = [
  { id: 'f1', label: 'Where do the light reactions happen?', question: 'Where do the light reactions happen?', answer: 'Thylakoid membranes' },
  { id: 'f2', label: 'What does the Calvin cycle fix?', question: 'What does the Calvin cycle fix?', answer: 'Carbon dioxide' },
  { id: 'f3', label: 'Which molecule stores usable energy?', question: 'Which molecule stores usable energy?', answer: 'ATP' },
];

function rgbToHex(rgb: readonly number[]) {
  return `#${rgb.map(value => Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0')).join('')}`;
}

function useTypewriter(text: string, speed = 18, instant = false) {
  const [count, setCount] = useState(() => (instant ? text.length : 0));

  useEffect(() => {
    if (instant) {
      setCount(text.length);
      return;
    }
    setCount(0);
    const id = window.setInterval(() => {
      setCount(current => {
        if (current >= text.length) {
          window.clearInterval(id);
          return current;
        }
        return current + 1;
      });
    }, speed);
    return () => window.clearInterval(id);
  }, [text, speed, instant]);

  return text.slice(0, count);
}

/* ── Frame and background ───────────────────────────────────────────────── */

function SetupFrame({
  material, color, intensity, art, lite, intro, showPen, className = '', children, ref, ...rest
}: {
  material: BackgroundMode;
  color: keyof typeof workspaceColors;
  art: PlateId;
  intensity: number;
  lite: boolean;
  intro?: boolean;
  showPen?: boolean;
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="pagelm-ui" style={{ height: '100%', minHeight: 0, background: '#000' }}>
      <link rel="stylesheet" href={`/assets/workspace/amoled.css?v=${workspace_asset_version}`} />
      <link rel="stylesheet" href={`/assets/workspace/vendor/studio-ui.css?v=${workspace_asset_version}`} />
      <div
        className={`pui-setup ${className}`}
        data-background={material}
        data-intro={intro ? 'true' : undefined}
        {...rest}
      >
        <div className="pui-setup-bg" data-background={material} aria-hidden="true">
          <Plate plate={art} finish={material} accent={rgbToHex(workspaceColors[color])} intensity={intensity} motion={!lite} lite={lite} showPen={showPen} quiet />
        </div>
        <div ref={ref} className="pui-setup-scroll">{children}</div>
      </div>
    </div>
  );
}

/* ── Intro sequence ─────────────────────────────────────────────────────── */

function Intro({ accent, onSkip }: { accent: readonly number[]; onSkip: () => void }) {
  const accentHex = rgbToHex(accent);
  return (
    <motion.div
      className="pui-intro"
      role="presentation"
      onClick={onSkip}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, filter: 'blur(10px)', scale: 1.03 }}
      transition={{ duration: 0.45, ease: EASE_OUT }}
    >
      <motion.span
        className="pui-intro-mark"
        initial={{ scale: 0.72, opacity: 0, rotate: -8 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={SPRING_PANEL}
      >
        <BorderBeam size={70} duration={4.5} colorFrom={accentHex} colorTo="#F5F5F5" />
        <Mark size={40} />
      </motion.span>
      <TextReveal as="p" text="PageLM" split="char" stagger={0.05} className="pui-intro-word" />
      <TextReveal
        as="h1"
        text="Study from your own sources."
        split="word"
        stagger={0.07}
        delay={0.25}
        className="pui-intro-title"
      />
      <motion.p
        className="pui-intro-hint"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.9, duration: 0.4 }}
      >
        Click anywhere to skip
      </motion.p>
    </motion.div>
  );
}

/* ── Step 1: guided study story ────────────────────────────────────────── */

const storyPhases = [
  { id: 'source', label: 'Source' },
  { id: 'ask', label: 'Ask' },
  { id: 'answer', label: 'Answer' },
  { id: 'citation', label: 'Citation' },
  { id: 'notes', label: 'SmartNotes' },
  { id: 'cards', label: 'Flashcards' },
  { id: 'practice', label: 'Practice' },
] as const;

const storyDurations = [2200, 2200, 2800, 2400, 2200, 2800, 3600];

function SourcePhase({ reduce }: { reduce: boolean }) {
  const lines = [88, 72, 54, 64, 72, 58];
  return (
    <div className="pui-story-pane is-split">
      <div className="pui-source-doc">
        <div className="pui-source-head">
          <Icon name="file" size={15} />Biology notes.pdf<small>14 pages</small>
        </div>
        {lines.map((width, index) => (
          <motion.span
            key={index}
            className={`pui-source-line w-${width}${index === 1 ? ' is-lit' : ''}`}
            initial={reduce ? { opacity: 1, scaleX: 1 } : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: index * 0.06, duration: 0.4, ease: EASE_OUT }}
            style={{ transformOrigin: 'left center' }}
          />
        ))}
        {!reduce && (
          <motion.span
            className="pui-source-scan"
            aria-hidden="true"
            animate={{ y: ['-110%', '260%'] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
      </div>
      <div className="pui-story-side">
        <span className="pui-demo-tag"><Icon name="spark" size={13} />1 · Local sample source</span>
        <strong>Start from your own notes</strong>
        <p>Imported notes and PDFs stay in your library, ready to be quoted with page-level citations.</p>
        <span className="pui-story-arrow">Next: ask a question <Icon name="right" size={13} /></span>
      </div>
    </div>
  );
}

function AskPhase({ reduce }: { reduce: boolean }) {
  const typed = useTypewriter(sampleQuestion, 28, reduce);
  return (
    <div className="pui-story-pane is-split">
      <div className="pui-story-side">
        <span className="pui-demo-tag"><Icon name="learn" size={13} />2 · Ask</span>
        <strong>Ask in your own words</strong>
        <p>The composer searches your library first, then grounds the answer in the passages it finds.</p>
      </div>
      <div className="pui-chat-form pui-ask-form">
        <Input
          value={typed}
          onChange={() => {}}
          placeholder="Ask something about your notes…"
          aria-label="Sample question"
          leftIcon={<Icon name="search" size={15} />}
          readOnly
          tabIndex={-1}
          classNames={{ root: 'pui-chat-input', field: 'pui-chat-field' }}
        />
        <Button type="button" variant="primary" size="md" tabIndex={-1}>
          Ask<Icon name="right" size={14} />
        </Button>
      </div>
    </div>
  );
}

function AnswerPhase({ reduce, accentHex, onCitation }: {
  reduce: boolean;
  accentHex: string;
  onCitation: () => void;
}) {
  const streamed = useTypewriter(sampleAnswer, 14, reduce);
  return (
    <div className="pui-story-pane">
      <p className="pui-answer-q">{sampleQuestion}</p>
      <div className="pui-answer">
        <OrbNebula
          state="speaking"
          size={46}
          colors={['#0a0a0a', accentHex, '#7ec4ff', '#eb64a0']}
          className="pui-answer-orb"
        />
        <div className="pui-answer-body">
          <p className="pui-answer-text" aria-live="polite">{streamed}</p>
          <button type="button" className="pui-cite" onClick={onCitation}>
            <span className="pui-cite-dot" aria-hidden="true" />
            Biology notes · p. 4
            <Icon name="right" size={12} />
          </button>
        </div>
      </div>
      <span className="pui-demo-tag"><Icon name="spark" size={13} />3 · Streamed from the local sample</span>
    </div>
  );
}

function CitationPhase({ reduce }: { reduce: boolean }) {
  return (
    <div className="pui-story-pane is-split">
      <div className="pui-source-doc">
        <div className="pui-source-head">
          <Icon name="file" size={15} />Biology notes.pdf<small>page 4</small>
        </div>
        {[72, 54, 88, 64, 72, 48].map((width, index) => (
          <span key={index} className={`pui-source-line w-${width}${index === 2 ? ' is-lit' : ''}`} />
        ))}
      </div>
      <motion.div
        className="pui-citation-panel"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reduce ? { duration: 0.15 } : SPRING_PANEL}
      >
        <span className="pui-citation-head"><Icon name="file" size={13} /><span>Citation</span> Biology notes · p. 4</span>
        <blockquote className="pui-citation-quote">
          In the presence of light, <mark>water is split in the thylakoid membranes</mark>, releasing oxygen and producing ATP and NADPH for the Calvin cycle.
        </blockquote>
        <span className="pui-demo-tag">4 · Open the page behind the answer</span>
      </motion.div>
    </div>
  );
}

function NotesPhase() {
  return (
    <div className="pui-notes">
      <span className="pui-demo-tag"><Icon name="notes" size={13} />5 · SmartNotes generated from the answer</span>
      <BouncyAccordion items={notes} defaultValue="overview" className="pui-accordion" />
    </div>
  );
}

function CardsPhase() {
  return (
    <div className="pui-cards">
      <SwipeDeck<FlashItem>
        items={flashcards}
        className="pui-deck"
        cardClassName="pui-deck-card"
        renderCard={item => (
          <div className="pui-flash">
            <span className="pui-demo-tag"><Icon name="card" size={13} />6 · Flashcards</span>
            <p className="pui-flash-q">{item.question}</p>
            <span className="pui-flash-hint">Swipe right if you knew it</span>
          </div>
        )}
      />
      <div className="pui-cards-aside">
        <strong>Active recall</strong>
        <p>Cards you know move on; cards you miss come back in the next round.</p>
      </div>
    </div>
  );
}

function PracticeDemo({ reduce }: { reduce: boolean }) {
  const [choice, setChoice] = useState('');
  const [result, setResult] = useState<ButtonState>('idle');

  const check = () => {
    if (!choice) {
      setResult('error');
      return;
    }
    setResult(choice === 'light' ? 'success' : 'error');
  };

  return (
    <div className="pui-quiz">
      <span className="pui-demo-tag"><Icon name="quiz" size={13} />7 · Practice question</span>
      <p className="pui-quiz-q">Which stage of photosynthesis releases oxygen?</p>
      <RadioGroup
        value={choice}
        onValueChange={value => {
          setChoice(value);
          setResult('idle');
        }}
        aria-label="Practice question answers"
        className="pui-quiz-options"
      >
        <RadioGroupItem value="light" label="Light-dependent reactions" />
        <RadioGroupItem value="calvin" label="Calvin cycle" />
        <RadioGroupItem value="glycolysis" label="Glycolysis" />
      </RadioGroup>
      <div className="pui-quiz-actions">
        <StatefulButton
          variant="primary"
          size="md"
          state={result}
          onClick={result === 'idle' ? check : () => setResult('idle')}
          loadingText="Checking…"
          successText="Correct"
          errorText="Not quite"
        >
          Check answer
        </StatefulButton>
        <AnimatePresence initial={false}>
          {result === 'success' && (
            <motion.span
              className="pui-quiz-explanation is-correct"
              initial={reduce ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              The light-dependent reactions split water and release oxygen.
            </motion.span>
          )}
          {result === 'error' && (
            <motion.span
              className="pui-quiz-explanation"
              initial={reduce ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {choice ? 'Look at the light-dependent reactions in your notes and try again.' : 'Pick an answer first.'}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function StoryDemo({ reduce, accentHex }: { reduce: boolean; accentHex: string }) {
  const [phase, setPhase] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || reduce) return;
    const id = window.setTimeout(() => setPhase(current => (current + 1) % storyPhases.length), storyDurations[phase]);
    return () => window.clearTimeout(id);
  }, [phase, paused, reduce]);

  const select = (index: number) => {
    setPhase(index);
    setPaused(true);
  };

  const phaseId = storyPhases[phase].id;

  return (
    <div className="pui-story">
      <DotPattern width={22} height={22} cr={1} className="pui-story-dots" />
      <div className="pui-story-top">
        <span className="pui-story-tag"><Icon name="play" size={13} /><strong>Guided study session</strong></span>
        <span className="pui-story-local">Local sample · no API call</span>
        {!reduce && (
          <button type="button" className="pui-story-play" aria-pressed={paused} onClick={() => setPaused(value => !value)}>
            <Icon name={paused ? 'play' : 'pause'} size={12} />{paused ? 'Play' : 'Pause'}
          </button>
        )}
      </div>
      <div className="pui-story-chapters" role="tablist" aria-label="Guided study session steps">
        {storyPhases.map((entry, index) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={phase === index}
            aria-current={phase === index ? 'step' : undefined}
            className="pui-story-chapter"
            onClick={() => select(index)}
          >
            {phase === index && (
              reduce
                ? <span className="pui-story-pill" />
                : <motion.span layoutId="pui-story-pill" className="pui-story-pill" transition={{ type: 'spring', stiffness: 320, damping: 30 }} />
            )}
            <span>{entry.label}</span>
          </button>
        ))}
      </div>
      <div className="pui-story-body" onPointerDown={() => setPaused(true)}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={phaseId}
            className="pui-story-pane-wrap"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8, filter: 'blur(6px)' }}
            transition={{ duration: reduce ? 0.12 : 0.32, ease: EASE_OUT }}
          >
            {phaseId === 'source' && <SourcePhase reduce={reduce} />}
            {phaseId === 'ask' && <AskPhase reduce={reduce} />}
            {phaseId === 'answer' && <AnswerPhase reduce={reduce} accentHex={accentHex} onCitation={() => select(3)} />}
            {phaseId === 'citation' && <CitationPhase reduce={reduce} />}
            {phaseId === 'notes' && <NotesPhase />}
            {phaseId === 'cards' && <CardsPhase />}
            {phaseId === 'practice' && <PracticeDemo reduce={reduce} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ── Step 2: local workspace ───────────────────────────────────────────── */

type LocalKey = 'settings' | 'sessions' | 'sources' | 'notes';

const localCategories: readonly {
  id: LocalKey;
  label: string;
  icon: string;
  title: string;
  body: string;
  paths: string[];
}[] = [
  {
    id: 'settings',
    label: 'Settings',
    icon: 'settings',
    title: 'Settings and setup state',
    body: 'Setup completion, the chosen provider selection and theme preferences sit in one JSON file inside PageLM’s app config folder. On Unix the folders are 0700 and the file is 0600.',
    paths: ['settings.json · app config folder'],
  },
  {
    id: 'sessions',
    label: 'Sessions',
    icon: 'history',
    title: 'Chat and study sessions',
    body: 'Conversation history is written to local SQLite files inside PageLM’s storage folder, with owner-only permissions. Your sessions stay on this device.',
    paths: ['storage/*.sqlite · sessions and history'],
  },
  {
    id: 'sources',
    label: 'Sources',
    icon: 'library',
    title: 'Imported sources',
    body: 'Files you add are copied into the app data folder and indexed in your local library. The original on disk is left untouched.',
    paths: ['files/ · app data folder', 'source metadata · local SQLite'],
  },
  {
    id: 'notes',
    label: 'Notes',
    icon: 'notes',
    title: 'Notes and study data',
    body: 'SmartNotes, flashcards, planner entries and practice results are generated on request and saved in the same local storage folder.',
    paths: ['storage/*.sqlite · notes and study data'],
  },
];

function LocalStep({ reduce, accentHex }: { reduce: boolean; accentHex: string }) {
  const [active, setActive] = useState<LocalKey>('settings');
  const [native, setNative] = useState(false);
  const [locations, setLocations] = useState<NativeSetupLocations | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const activeCategory = localCategories.find(entry => entry.id === active) ?? localCategories[0];

  useEffect(() => {
    const isNative = platform.runtime.isTauri();
    setNative(isNative);
    if (!isNative) return;
    let live = true;
    void platform.setup.locations().then(next => { if (live) setLocations(next); });
    return () => { live = false; };
  }, []);

  const reveal = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('');
    try {
      const opened = await platform.setup.reveal();
      setStatus(opened ? `Opened ${opened}` : 'PageLM couldn’t open the app folder.');
    } catch {
      setStatus('PageLM couldn’t open the app folder.');
    } finally {
      setBusy(false);
    }
  };

  const chips = [
    { key: 'sessions', label: 'Sessions', icon: 'history' },
    { key: 'sources', label: 'Sources', icon: 'library' },
    { key: 'notes', label: 'Notes', icon: 'notes' },
  ] as const;

  return (
    <div className="pui-local">
      <div className="pui-local-viz">
        <div className="pui-local-map">
          <svg className="pui-local-wires" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {['M 16 24 C 34 24, 36 50, 50 50', 'M 84 28 C 66 28, 64 50, 50 50', 'M 16 80 C 34 80, 36 50, 50 50'].map((d, index) => (
              <motion.path
                key={d}
                d={d}
                initial={reduce ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ delay: 0.15 + index * 0.12, duration: 0.7, ease: EASE_OUT }}
              />
            ))}
            {!reduce && ['M 16 24 C 34 24, 36 50, 50 50', 'M 84 28 C 66 28, 64 50, 50 50', 'M 16 80 C 34 80, 36 50, 50 50'].map((d, index) => (
              <circle key={`dot-${d}`} r={1} fill="rgb(var(--optical-rgb, 87, 131, 255))" opacity={0.9}>
                <animateMotion dur={`${2.6 + index * 0.5}s`} begin={`${index * 0.7}s`} repeatCount="indefinite" path={d} />
              </circle>
            ))}
          </svg>
          {chips.map((chip, index) => (
            <motion.span
              key={chip.key}
              className={`pui-local-chip is-${'abc'[index]}`}
              animate={reduce ? undefined : { y: [0, -4, 0] }}
              transition={reduce ? undefined : { duration: 3.2 + index * 0.5, repeat: Infinity, ease: 'easeInOut' }}
            >
              <Icon name={chip.icon} size={13} />{chip.label}
            </motion.span>
          ))}
          <div className="pui-local-core">
            <span className="pui-local-halo" aria-hidden="true" />
            <Mark size={28} />
            <strong>App folder</strong>
            <small>owner-only permissions</small>
          </div>
        </div>
        <div className="pui-local-tree" aria-hidden="true">
          <div className="pui-local-tree-head"><Icon name="folder" size={13} />pagelm /</div>
          <div className="pui-local-tree-row" data-active={active === 'settings' || undefined}><code>settings.json</code> app config</div>
          <div className="pui-local-tree-row" data-active={active === 'sources' || undefined}><code>files/</code> imported sources</div>
          <div className="pui-local-tree-row" data-active={active === 'sessions' || active === 'notes' || undefined}><code>storage/</code> sessions &amp; notes</div>
        </div>
        {!reduce && <BorderBeam size={170} duration={12} colorFrom={accentHex} colorTo="#F5F5F5" />}
      </div>

      <div className="pui-local-info">
        <div className="pui-local-cats" role="group" aria-label="Stored on this device">
          {localCategories.map(entry => (
            <button
              key={entry.id}
              type="button"
              className="pui-local-cat"
              aria-pressed={active === entry.id}
              onClick={() => setActive(entry.id)}
            >
              <Icon name={entry.icon} size={13} />{entry.label}
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={activeCategory.id}
            className="pui-local-panel"
            aria-label={activeCategory.title}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: reduce ? 0.1 : 0.24, ease: EASE_OUT }}
          >
            <span className="pui-local-panel-tag"><Icon name={activeCategory.icon} size={14} />{activeCategory.title}</span>
            <p>{activeCategory.body}</p>
            <ul className="pui-local-paths">
              {activeCategory.paths.map(path => <li key={path}><code>{path}</code></li>)}
              {active === 'settings' && locations && <li><code>{locations.settings}</code></li>}
              {active === 'sources' && locations && <li><code>{locations.files}</code></li>}
            </ul>
          </motion.section>
        </AnimatePresence>
        <div className="pui-local-inspect">
          <Button variant="secondary" size="sm" onClick={() => void reveal()} disabled={!native || busy}>
            {busy ? 'Opening…' : 'Inspect app folder'}
          </Button>
          <small aria-live="polite">
            {status || (native
              ? (locations ? `App config folder: ${locations.config}` : 'Opens PageLM’s app config folder.')
              : 'Folder reveal is available in the PageLM desktop app.')}
          </small>
        </div>
        <p className="pui-local-privacy">
          <strong>Privacy.</strong> Your library, sessions and settings are stored on this device by default. When you ask a connected AI provider a question, the request and the source passages it needs are sent to that provider; nothing is generated without one.
        </p>
      </div>
    </div>
  );
}

/* ── Step 3: appearance with a live miniature workspace ─────────────────── */

const miniNav = [
  { id: 'home', label: 'Home', icon: 'home', title: 'Home' },
  { id: 'chat', label: 'Chat', icon: 'learn', title: 'Biology notes' },
  { id: 'library', label: 'Sources', icon: 'library', title: 'Library' },
  { id: 'notes', label: 'SmartNotes', icon: 'notes', title: 'SmartNotes' },
  { id: 'studio', label: 'Studio', icon: 'studio', title: 'Studio' },
] as const;

const miniStudio = [
  { label: 'Slides', icon: 'slides' },
  { label: 'Cards', icon: 'card' },
  { label: 'Quiz', icon: 'quiz' },
  { label: 'Podcast', icon: 'audio' },
];

function StyleStep({ prefs, setPreferences, reduce }: {
  prefs: Preferences;
  setPreferences: (patch: Partial<Preferences>) => void;
  reduce: boolean;
}) {
  const [nav, setNav] = useState<string>('chat');
  const palette = Object.entries(workspaceColors) as [keyof typeof workspaceColors, readonly number[]][];
  const accent = workspaceColors[prefs.color] ?? workspaceColors.blue;
  const accentName = prefs.color.charAt(0).toUpperCase() + prefs.color.slice(1);
  const accentHex = rgbToHex(accent);
  const activeNav = miniNav.find(entry => entry.id === nav) ?? miniNav[1];
  const backdrop = backgroundModes.find(([mode]) => mode === prefs.material);

  return (
    <div className="pui-style">
      <div className="pui-prefs">
        <section className="pui-pref-group" aria-label="Accent">
          <div className="pui-pref-head">
            <strong>Accent</strong>
            <small>Used for highlights, focus and the PageLM mark.</small>
          </div>
          <ColorSelector
            value={prefs.color}
            onValueChange={value => setPreferences({ color: value as keyof typeof workspaceColors })}
            name="pui-accent"
            className="pui-accent-picker"
          >
            <ColorSelectorLabel className="sr-only">Accent colour</ColorSelectorLabel>
            <ColorSelectorList>
              {palette.map(([id, rgb]) => (
                <ColorSelectorItem
                  key={id}
                  value={id}
                  color={`rgb(${rgb.join(' ')})`}
                  label={id.charAt(0).toUpperCase() + id.slice(1)}
                  className="size-9"
                />
              ))}
            </ColorSelectorList>
          </ColorSelector>
        </section>

        <section className="pui-pref-group" aria-label="Motion">
          <div className="pui-pref-head">
            <strong>Interface motion</strong>
            <small>Springs on navigation, dialogs and reveals. Turn it off any time.</small>
          </div>
          <Switch
            checked={prefs.motion}
            onCheckedChange={motion => setPreferences({ motion })}
            ariaLabel="Interface motion"
          />
        </section>

        <section className="pui-pref-group !grid !items-stretch" aria-label="Dither themes">
          <div className="pui-pref-head">
            <strong>Dither themes</strong>
            <small>Choose a scene; the original forest, tree and landscape colors stay in the dithered artwork.</small>
          </div>
          <RadioGroup
            value={prefs.art}
            onValueChange={value => setPreferences({ art: value as Preferences['art'] })}
            orientation="horizontal"
            aria-label="Dither themes"
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
          >
            {plates.map(plate => (
              <Card
                key={plate.id}
                interactive
                selected={prefs.art === plate.id}
                className="!gap-1 !rounded-xl !border-white/10 !bg-black/70 !p-2"
              >
                <span className="relative block h-14 overflow-hidden rounded-lg border border-white/10" aria-hidden="true">
                  <Plate plate={plate.id} finish={prefs.material} accent={rgbToHex(accent)} intensity={prefs.intensity} thumb motion={false} lite />
                </span>
                <RadioGroupItem value={plate.id} label={plate.name} description={plate.note} />
              </Card>
            ))}
          </RadioGroup>
        </section>

        <section className="pui-pref-group" aria-label="Artwork details">
          <div className="pui-pref-head"><strong>Decorative pen</strong><small>Hide the pen without changing your scene.</small></div>
          <Switch ariaLabel="Decorative pen" checked={prefs.showPen} onCheckedChange={showPen => setPreferences({ showPen })} />
        </section>

        <section className="pui-pref-group" aria-label="Dither finish">
          <div className="pui-pref-head">
            <strong>Dither finish</strong>
            <small>Keep the existing Dither or Dither AMOLED finish.</small>
          </div>
          <RadioGroup
            value={prefs.material}
            onValueChange={value => setPreferences({ material: value as BackgroundMode })}
            orientation="horizontal"
            aria-label="Dither finish"
            className="pui-theme-grid"
          >
            {backgroundModes.map(([mode, name, description]) => (
              <Card key={mode} interactive selected={prefs.material === mode} className="pui-theme-card">
                {prefs.material === mode && !reduce && (
                  <BorderBeam size={120} duration={8} colorFrom={accentHex} colorTo="#F5F5F5" className="pui-theme-beam" />
                )}
                <span className={`pui-theme-swatch is-${mode}`} aria-hidden="true">
                  <DitherLayer mode={mode} color={prefs.color} intensity={prefs.intensity} lite={false} />
                </span>
                <RadioGroupItem value={mode} label={name} description={description} />
              </Card>
            ))}
          </RadioGroup>
        </section>

        <section className="pui-pref-group !grid" aria-label="Lamplight intensity">
          <span className="flex items-center justify-between gap-3 text-[13px] font-medium text-[var(--lm-ink)]">
            <span>Lamplight intensity</span><output className="tabular-nums text-xs text-[var(--lm-ink-faint)]">{prefs.intensity}%</output>
          </span>
          <RangeSlider
            value={prefs.intensity}
            min={10}
            max={100}
            step={1}
            showTicks={false}
            aria-label="Lamplight intensity"
            formatValueText={value => `${value}%`}
            onValueChange={intensity => setPreferences({ intensity })}
            className="!h-7 !rounded-md !bg-white/5"
          />
        </section>

        <details className="pui-pref-group !block">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-[var(--lm-ink)]">
            <span>More options</span>
            <span className="text-xs font-normal text-[var(--lm-ink-faint)]">Layout and rendering</span>
          </summary>
          <div className="mt-4 grid gap-4">
            <section className="grid gap-2" aria-label="Workspace layout">
              <div className="pui-pref-head">
                <strong>Workspace layout</strong>
                <small>Choose the navigation shape you want to start with.</small>
              </div>
              <RadioGroup
                value={prefs.layout}
                onValueChange={value => setPreferences({ layout: value as Preferences['layout'] })}
                orientation="horizontal"
                aria-label="Workspace layout"
                className="grid grid-cols-2 gap-x-3 gap-y-2"
              >
                {layouts.map(([id, label, description]) => (
                  <RadioGroupItem key={id} value={id} label={label} description={description} className="rounded-md px-2 py-2 hover:bg-white/5" />
                ))}
              </RadioGroup>
            </section>

            <section className="grid gap-2" aria-label="Rendering preference">
              <div className="pui-pref-head">
                <strong>Rendering</strong>
                <small>Automatic adapts to this device; Full and Lite remain available.</small>
              </div>
              <RadioGroup
                value={prefs.performance}
                onValueChange={value => setPreferences({ performance: value as Preferences['performance'] })}
                orientation="horizontal"
                aria-label="Rendering preference"
                className="grid grid-cols-1 gap-1 sm:grid-cols-3"
              >
                {(['auto', 'full', 'lite'] as const).map(value => (
                  <RadioGroupItem
                    key={value}
                    value={value}
                    label={value === 'auto' ? 'Automatic' : value === 'full' ? 'Full detail' : 'Lite'}
                    description={value === 'auto' ? 'Device-aware' : value === 'full' ? 'Fine grain' : 'Lower GPU use'}
                    className="rounded-md px-2 py-2 hover:bg-white/5"
                  />
                ))}
              </RadioGroup>
            </section>
          </div>
        </details>
      </div>

      <div className="pui-mini" data-backdrop={prefs.material} data-motion={prefs.motion ? 'on' : 'off'}>
        <div className="pui-mini-bg" aria-hidden="true">
          <Plate plate={prefs.art} finish={prefs.material} accent={accentHex} intensity={prefs.intensity} motion={prefs.motion} lite={reduce} showPen={prefs.showPen} quiet />
        </div>
        <div className="pui-mini-window" aria-label="Live workspace preview">
          <aside className="pui-mini-rail" aria-label="Workspace navigation">
            <Mark size={16} />
            <nav>
              {miniNav.map(entry => {
                const selected = nav === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className="pui-mini-nav"
                    data-active={selected ? 'true' : 'false'}
                    aria-label={entry.label}
                    aria-pressed={selected}
                    onClick={() => setNav(entry.id)}
                  >
                    {selected && (prefs.motion
                      ? <motion.span layoutId="pui-mini-active" className="pui-mini-nav-pill" transition={{ type: 'spring', stiffness: 300, damping: 28 }} />
                      : <span className="pui-mini-nav-pill" />)}
                    <Icon name={entry.icon} size={16} />
                  </button>
                );
              })}
            </nav>
          </aside>
          <div className="pui-mini-main">
            <div className="pui-mini-head">
              <strong>{activeNav.title}</strong>
              <span className="pui-mini-chip">SmartNotes</span>
              <i className="pui-mini-live" aria-hidden="true" />
            </div>
            <article className="pui-mini-rows" aria-label="Sample source-grounded answer">
              <p className="m-0 text-xs leading-relaxed text-[var(--lm-ink-soft)]">The light reactions produce ATP and NADPH. The Calvin cycle spends both to build sugars in the stroma.</p>
              <p className="m-0 text-[11px] text-[var(--lm-ink-faint)]">Biology notes · page 4</p>
            </article>
            <div className="pui-mini-composer">
              <Icon name="plus" size={13} />
              <span>Ask your notes…</span>
              <span className="pui-mini-send"><Icon name="send" size={12} /></span>
            </div>
            <div className="pui-mini-studio" aria-hidden="true">
              {miniStudio.map(item => (
                <span key={item.label}><Icon name={item.icon} size={12} />{item.label}</span>
              ))}
            </div>
          </div>
        </div>
        <div className="pui-mini-caption">
          <b><i className="pui-mini-dot" aria-hidden="true" />{accentName} accent</b>
          <span>·</span>
          <b>{backdrop?.[1] ?? 'Dither'}</b>
          <span>·</span>
          <b>Motion {prefs.motion ? 'on' : 'reduced'}</b>
        </div>
      </div>
    </div>
  );
}

/* ── Step 4: completion ────────────────────────────────────────────────── */

function ReadyDone({ reduce }: { reduce: boolean }) {
  return (
    <div className="pui-ready-done" role="status" aria-live="polite">
      <motion.span
        className="pui-ready-check"
        initial={reduce ? { opacity: 0 } : { scale: 0.6, opacity: 0, rotate: -12 }}
        animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1, rotate: 0 }}
        transition={SPRING_PANEL}
      >
        <motion.span
          className="pui-ready-ring"
          aria-hidden="true"
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
          animate={reduce ? { opacity: 0 } : { opacity: [0, 1, 0], scale: [0.8, 1.35, 1.6] }}
          transition={{ duration: 1.6, ease: 'easeOut', delay: 0.15 }}
        />
        <Mark size={38} />
      </motion.span>
      <TextReveal as="h2" text="You’re set." split="char" stagger={0.035} className="pui-ready-title" />
      <p className="pui-ready-sub">
        <TextShimmer duration={2.8}>Opening your workspace…</TextShimmer>
      </p>
      <Loader variant="dots" size={18} label="Opening PageLM" />
    </div>
  );
}

function ReadyStep({ prefs, attempt, failure, done, onConfirm, onRevealComplete, reduce }: {
  prefs: Preferences;
  attempt: ButtonState;
  failure: string;
  done: boolean;
  onConfirm: () => void;
  onRevealComplete: () => void;
  reduce: boolean;
}) {
  const accent = workspaceColors[prefs.color] ?? workspaceColors.blue;
  const accentHex = rgbToHex(accent);
  const backdrop = backgroundModes.find(([mode]) => mode === prefs.material);
  const accentName = prefs.color.charAt(0).toUpperCase() + prefs.color.slice(1);
  const busy = attempt === 'loading' || attempt === 'success';

  return (
    <WaveReveal
      revealed={done}
      type="center"
      duration={reduce ? 0.25 : 1.15}
      distortion={reduce ? 0 : 18}
      colors={[`rgb(${accent.join(' ')})`, '#7ec4ff', '#eb64a0', '#ffb07a', '#7fd9ee']}
      onRevealComplete={value => { if (value) onRevealComplete(); }}
      className="pui-ready-wave"
      revealedContent={<ReadyDone reduce={reduce} />}
    >
      <div className="pui-ready pui-ready-card">
        {!reduce && <BorderBeam size={240} duration={10} colorFrom={accentHex} colorTo="#F5F5F5" />}
        <div className="pui-ready-head">
          <motion.span
            className="pui-ready-mark"
            initial={reduce ? { opacity: 1 } : { scale: 0.86, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={SPRING_PANEL}
            aria-hidden="true"
          >
            <Mark size={26} />
          </motion.span>
          <div>
            <strong>All set locally</strong>
            <small>Your library stays on this device. Connect a provider later in Settings.</small>
          </div>
        </div>

        <ul className="pui-summary-inline" aria-label="Current preferences">
          <li><i className="pui-summary-dot" style={{ background: `rgb(${accent.join(' ')})` }} aria-hidden="true" /><b>{accentName}</b> accent</li>
          <li>Motion <b>{prefs.motion ? 'on' : 'reduced'}</b></li>
          <li><b>{backdrop?.[1] ?? 'Dither'}</b> backdrop</li>
          <li><b>This device</b></li>
        </ul>

        {failure && <p className="pui-setup-error" role="alert">{failure}</p>}

        <div className="pui-ready-action">
          <SlideConfirm
            label="Slide to finish setup"
            doneLabel="Ready"
            onConfirm={onConfirm}
            width={320}
            holdMs={1500}
            disabled={busy}
          />
          <p className="pui-ready-hint" role="status">
            {attempt === 'loading'
              ? 'Saving local setup…'
              : attempt === 'error'
                ? 'Setup didn’t finish. Slide again or press Retry.'
                : 'No API key needed. Nothing is uploaded.'}
          </p>
          <div className="pui-ready-alt">
            <span className="pui-ready-or" aria-hidden="true">or</span>
            <StatefulButton
              variant="secondary"
              size="md"
              state={attempt}
              onClick={onConfirm}
              loadingText="Saving…"
              successText="Ready"
              errorText="Retry"
            >
              {attempt === 'error' ? 'Retry' : 'Finish setup'}
            </StatefulButton>
          </div>
        </div>
      </div>
    </WaveReveal>
  );
}

/* ── Wizard ─────────────────────────────────────────────────────────────── */

function SetupWizard({ onComplete, reduce }: {
  onComplete: (result: NativeStatus) => void;
  reduce: boolean;
}) {
  const { prefs, setPreferences } = useWorkspace();
  const [step, setStep] = useState(0);
  const [attempt, setAttempt] = useState<ButtonState>('idle');
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState(false);
  const [result, setResult] = useState<NativeStatus>(null);
  const [intro, setIntro] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const completed = useRef(false);
  const current = steps[step];
  const busy = attempt === 'loading' || attempt === 'success';
  const accent = workspaceColors[prefs.color] ?? workspaceColors.blue;
  const accentHex = rgbToHex(accent);

  const stepperSteps = useMemo(
    () => steps.map(entry => ({ label: entry.tab, icon: <Icon name={entry.icon} size={15} /> })),
    [],
  );

  const skipIntro = useCallback(() => setIntro(false), []);

  useEffect(() => {
    if (!intro) return;
    const id = window.setTimeout(skipIntro, reduce ? 600 : 1850);
    const onKey = (event: KeyboardEvent) => {
      if (['Enter', ' ', 'Escape', 'ArrowRight', 'Tab'].includes(event.key)) {
        skipIntro();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [intro, reduce, skipIntro]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }, [step, reduce]);

  const completeNow = useCallback((next: NativeStatus) => {
    if (completed.current) return;
    completed.current = true;
    onComplete(next);
  }, [onComplete]);

  const go = (next: number) => {
    if (busy) return;
    setFailure('');
    setAttempt('idle');
    setStep(Math.max(0, Math.min(steps.length - 1, next)));
  };

  const finish = async () => {
    if (busy) return;
    setAttempt('loading');
    setFailure('');
    completed.current = false;
    try {
      const next = await platform.setup.complete();
      if (next && next.state === 'storage-error') {
        setAttempt('error');
        setFailure(next.message || 'PageLM couldn’t save the setup. Try once more.');
        return;
      }
      setResult(next ?? null);
      setAttempt('success');
      setDone(true);
      window.setTimeout(() => completeNow(next ?? null), reduce ? 400 : 1900);
    } catch (error) {
      setAttempt('error');
      setFailure(error instanceof Error ? error.message : 'PageLM couldn’t finish setup. Try once more.');
    }
  };

  return (
    <SetupFrame
      material={prefs.material}
        color={prefs.color}
        intensity={prefs.intensity}
        art={prefs.art}
        lite={reduce}
      intro={intro}
      className="lm-setup-desktop"
      showPen={prefs.showPen && current.id !== 'style'}
      data-setup-step={current.id}
      data-reduced={reduce ? 'true' : undefined}
      ref={scroller}
    >
      <div className="pui-onboard lm-setup-window lm-setup-window--native" inert={intro} style={{ '--optical-rgb': accent.join(',') } as CSSProperties}>
        <SetupTitleBar />
        <header className="pui-onboard-top">
          <span className="pui-wiz-brand">
            <Mark size={22} />
            <span>PageLM</span>
            <em>Setup</em>
          </span>
          <div className="pui-wiz-stepper">
            <AnimatedStepper
              steps={stepperSteps}
              currentStep={step}
              onStepChange={index => { if (index <= step) go(index); }}
              allowClickNavigation
              variant="horizontal"
              className="pui-stepper"
            />
          </div>
        </header>

        <main className="pui-onboard-main">
          <AnimatePresence mode="wait" initial={false}>
            <motion.section
              key={current.id}
              className="pui-step"
              aria-label={current.tab}
              data-step={current.id}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
              transition={{ duration: reduce ? 0.12 : 0.34, ease: EASE_OUT }}
            >
              {!(step === 3 && done) && (
                <header className="pui-step-head">
                  <div>
                    <p className="pui-wiz-kicker">{current.kicker}</p>
                    <h1 className="pui-wiz-title">{current.title}</h1>
                    <p className="pui-wiz-lede">{current.body}</p>
                  </div>
                  {current.id === 'preview' && (
                    <span className="pui-wiz-badge"><Icon name="spark" size={13} />Live preview</span>
                  )}
                </header>
              )}

              {step === 0 && <StoryDemo reduce={reduce} accentHex={accentHex} />}
              {step === 1 && <LocalStep reduce={reduce} accentHex={accentHex} />}
              {step === 2 && <StyleStep prefs={prefs} setPreferences={setPreferences} reduce={reduce} />}
              {step === 3 && (
                <ReadyStep
                  prefs={prefs}
                  attempt={attempt}
                  failure={failure}
                  done={done}
                  onConfirm={() => void finish()}
                  onRevealComplete={() => completeNow(result)}
                  reduce={reduce}
                />
              )}
            </motion.section>
          </AnimatePresence>
        </main>

        <footer className="pui-onboard-foot">
          <div className="pui-wiz-actions">
            {step > 0 ? (
              <Button variant="ghost" size="md" onClick={() => go(step - 1)} disabled={busy}>
                <Icon name="left" size={15} />Back
              </Button>
            ) : <span />}
            {step < steps.length - 1 && (
              <MagneticButton variant="primary" size="lg" onClick={() => go(step + 1)} className="pui-wiz-next">
                {step === 0 ? 'Continue' : 'Next'}
                <Icon name="right" size={16} />
              </MagneticButton>
            )}
          </div>
        </footer>
      </div>

      <AnimatePresence>
        {intro && <Intro accent={accent} onSkip={skipIntro} />}
      </AnimatePresence>
    </SetupFrame>
  );
}

function StorageError({ message, onRetry, reduce }: { message: string; onRetry: () => void; reduce: boolean }) {
  const { prefs, lite } = useWorkspace();
  const accent = workspaceColors[prefs.color] ?? workspaceColors.blue;
  return (
    <SetupFrame material={prefs.material} color={prefs.color} intensity={prefs.intensity} art={prefs.art} lite={lite}>
      <div className="pui-onboard pui-wiz-center">
        <motion.section
          className="pui-error-card"
          aria-label="Local storage error"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_PANEL}
        >
          {!reduce && <BorderBeam size={140} duration={11} colorFrom={rgbToHex(accent)} colorTo="#F5F5F5" />}
          <span className="pui-error-mark" aria-hidden="true"><Icon name="info" size={22} /></span>
          <p className="pui-wiz-kicker">Local setup</p>
          <h1 className="pui-wiz-title">Local storage isn’t ready</h1>
          <p className="pui-wiz-lede" role="alert">{message || 'PageLM couldn’t reach its app config folder.'}</p>
          <div className="pui-error-actions">
            <MagneticButton variant="primary" size="lg" onClick={onRetry}>Retry</MagneticButton>
          </div>
        </motion.section>
      </div>
    </SetupFrame>
  );
}

function SetupTitleBar() {
  return <header className="lm-setup-titlebar">
    <span className="lm-setup-lights" aria-hidden="true"><i /><i /><i /></span>
    <span><Mark size={15} /> PageLM Setup Assistant</span>
  </header>;
}

function WebSetup({ onComplete, reduce }: { onComplete: () => void; reduce: boolean }) {
  const { prefs, setPreferences } = useWorkspace();
  const scene = plates.find(entry => entry.id === prefs.art)!;
  const accent = rgbToHex(workspaceColors[prefs.color]);
  return (
    <SetupFrame className="lm-setup-web" material={prefs.material} color={prefs.color} art={prefs.art} intensity={prefs.intensity} lite={reduce}>
      <article className="lm-setup-window lm-setup-window--web" aria-labelledby="lm-web-setup-title">
        <SetupTitleBar />
        <div className="lm-setup-split">
          <aside className="lm-setup-scene" aria-label="Workspace appearance preview">
            <div className="lm-setup-scene__image">
              <Plate plate={prefs.art} finish={prefs.material} accent={accent} intensity={Math.max(65, prefs.intensity)} showPen={prefs.showPen} motion={!reduce} lite={reduce} />
            </div>
            <div className="lm-setup-scene__copy">
              <span className="lm-setup-appicon"><Mark size={30} /></span>
              <h2>Your sources.<br />Your workspace.</h2>
              <p>Bring your readings, questions, and study tools together in one place.</p>
            </div>
            <div className="lm-setup-scene__foot">
              <div><small>{scene.name}</small><strong>Decorative pen</strong></div>
              <Switch ariaLabel="Decorative pen" checked={prefs.showPen} onCheckedChange={showPen => setPreferences({ showPen })} />
            </div>
          </aside>
          <main className="lm-setup-content">
            <header className="lm-setup-heading">
              <p className="pui-wiz-kicker"><Icon name="settings" size={15} /> First-run setup</p>
              <h1 id="lm-web-setup-title">Connect your AI provider</h1>
              <p>Choose the model for chat, notes, and study tools. You can do this later from Settings.</p>
            </header>
            <ProviderSettings setup onComplete={onComplete} />
            <div className="lm-setup-private"><Icon name="info" size={17} /><p><strong>Keys stay on your PageLM server.</strong> They aren’t stored in your browser or shown again after saving.</p></div>
          </main>
        </div>
      </article>
    </SetupFrame>
  );
}

export function SetupPage({ onComplete, onNativeComplete }: {
  onComplete: () => void;
  onNativeComplete?: () => void;
}) {
  const [status, setStatus] = useState<NativeStatus>(undefined);
  const { lite, prefs } = useWorkspace();
  const reduce = (useReducedMotion() ?? false) || lite || !prefs.motion;

  const refresh = useCallback(async () => {
    const next = await platform.setup.status();
    setStatus(next);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>
      {status === undefined ? (
        <SetupFrame material={prefs.material} color={prefs.color} intensity={prefs.intensity} art={prefs.art} lite={lite} role="status" aria-live="polite">
          <div className="pui-setup-loading">
            <Loader variant="dither" size={30} label="Checking this device" />
            <span>Checking this device…</span>
          </div>
        </SetupFrame>
      ) : status && status.state === 'storage-error' ? (
        <StorageError reduce={reduce} message={status.message} onRetry={() => { setStatus(undefined); void refresh(); }} />
      ) : status && status.state === 'required' ? (
        <SetupWizard reduce={reduce} onComplete={result => { setStatus(result); onNativeComplete?.(); }} />
      ) : (
        <WebSetup reduce={reduce} onComplete={onComplete} />
      )}
    </MotionConfig>
  );
}

export default SetupPage;
