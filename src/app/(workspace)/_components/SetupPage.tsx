'use client';

import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { platform, type NativeSetupState } from '../../../modules/platform';
import { ProviderSettings } from './ProviderSettings';
import { Icon, Mark } from './Icon';
import { useWorkspace, workspaceColors, type Preferences } from './WorkspaceProvider';
import { backgroundModes, type BackgroundMode } from './background-mode';
import DitherLayer from './DitherLayer';
import { Button, MagneticButton, StatefulButton, type ButtonState } from './ui-kit/components/motion/button';
import { Input } from './ui-kit/components/motion/input';
import { NumberTicker } from './ui-kit/components/motion/number-ticker';
import { Switch } from './ui-kit/components/motion/switch';
import { Loader } from './ui-kit/components/motion/loader';
import { Tabs, TabsList, TabsTrigger } from './ui-kit/components/motion/tabs';
import { ExpandableTabs } from './ui-kit/components/motion/expandable-tabs';
import { BouncyAccordion } from './ui-kit/components/motion/bouncy-accordion';
import { RadioGroup, RadioGroupItem } from './ui-kit/components/motion/radio';
import { SwipeDeck } from './ui-kit/components/motion/swipe-deck';
import { Card } from './ui-kit/components/motion/card';
import { WaveReveal } from './ui-kit/components/motion/wave-reveal';
import {
  ColorSelector,
  ColorSelectorItem,
  ColorSelectorLabel,
  ColorSelectorList,
} from './ui-kit/components/motion/color-selector';
import { ActionNode } from './ui-kit/components/bencho/action-node';
import { Checklist } from './ui-kit/components/bencho/checklist';
import { SlideConfirm } from './ui-kit/components/bencho/slide-confirm';
import { EASE_OUT, SPRING_PANEL } from './ui-kit/lib/ease';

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
    body: 'Ask questions grounded in your notes, read SmartNotes, swipe flashcards and check yourself — all from the same workspace.',
  },
  {
    id: 'local',
    tab: 'Local',
    icon: 'folder',
    kicker: 'Local by default',
    title: 'Your files stay on this device.',
    body: 'Settings, sessions and notes live in your own app config folder. No account and no API key are needed to open PageLM.',
  },
  {
    id: 'style',
    tab: 'Style',
    icon: 'settings',
    kicker: 'Make it yours',
    title: 'Set the accent, motion and backdrop.',
    body: 'Changes apply immediately and can always be adjusted later in Settings.',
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

const localTasks = [
  'Settings saved to this device',
  'Sessions kept locally',
  'Sources stay in your library',
];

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

const chatSamples = [
  {
    q: 'Explain photosynthesis in my biology notes.',
    a: 'Plants use light, water and carbon dioxide to make glucose, releasing oxygen as a by-product.',
    source: 'Biology notes · p. 4',
    test: /photo|plant|chloro|oxygen|light/i,
  },
  {
    q: 'What does the mitochondrion do?',
    a: 'It produces ATP through cellular respiration, giving the cell usable energy.',
    source: 'Biology notes · p. 12',
    test: /mito|cell|energy|atp|respir/i,
  },
];

function SetupFrame({ className = '', children, ref, ...rest }: {
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="pagelm-ui" style={{ height: '100%', minHeight: 0, background: '#000' }}>
      <div ref={ref} className={`pui-setup ${className}`} {...rest}>{children}</div>
    </div>
  );
}

function ChatDemo() {
  const [draft, setDraft] = useState('');
  const [asked, setAsked] = useState<(typeof chatSamples)[number] & { q: string }>(() => chatSamples[0]);

  const ask = (event: React.FormEvent) => {
    event.preventDefault();
    const question = draft.trim();
    if (!question) return;
    const found = chatSamples.find(sample => sample.test.test(question));
    setAsked(found
      ? { ...found, q: question }
      : {
          q: question,
          a: 'Nothing in this preview covers that yet — try asking about photosynthesis or mitochondria.',
          source: 'Preview sources',
          test: /.*/,
        });
    setDraft('');
  };

  return (
    <div className="pui-chat">
      <div className="pui-chat-thread" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={asked.q}
            className="pui-chat-turn"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
          >
            <p className="pui-chat-q">{asked.q}</p>
            <div className="pui-chat-a">
              <span className="pui-chat-avatar" aria-hidden="true"><Mark size={15} /></span>
              <div className="pui-chat-answer">
                <p>{asked.a}</p>
                <span className="pui-chat-cite"><Icon name="file" size={13} />{asked.source}</span>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
      <form className="pui-chat-form" onSubmit={ask}>
        <Input
          value={draft}
          onChange={setDraft}
          placeholder="Ask something about your notes…"
          aria-label="Ask a question"
          leftIcon={<Icon name="search" size={15} />}
          classNames={{ root: 'pui-chat-input', field: 'pui-chat-field' }}
        />
        <Button type="submit" variant="secondary" size="md">
          Ask<Icon name="right" size={14} />
        </Button>
      </form>
    </div>
  );
}

function NotesDemo() {
  return (
    <div className="pui-notes">
      <span className="pui-demo-tag"><Icon name="notes" size={13} />Biology notes · SmartNotes</span>
      <BouncyAccordion items={notes} defaultValue="overview" className="pui-accordion" />
    </div>
  );
}

function CardsDemo() {
  return (
    <div className="pui-cards">
      <SwipeDeck<FlashItem>
        items={flashcards}
        className="pui-deck"
        cardClassName="pui-deck-card"
        renderCard={item => (
          <div className="pui-flash">
            <span className="pui-demo-tag"><Icon name="card" size={13} />Flashcards</span>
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

function PracticeDemo() {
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
      <span className="pui-demo-tag"><Icon name="quiz" size={13} />Practice question</span>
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
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              The light-dependent reactions split water and release oxygen.
            </motion.span>
          )}
          {result === 'error' && (
            <motion.span
              className="pui-quiz-explanation"
              initial={{ opacity: 0, y: 6 }}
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

function PreviewStep() {
  const [feature, setFeature] = useState<string>('chat');
  const items = [
    {
      id: 'chat',
      label: 'Chat',
      icon: <Icon name="learn" size={16} />,
      content: <div className="pui-preview-panel"><ChatDemo /></div>,
    },
    {
      id: 'notes',
      label: 'SmartNotes',
      icon: <Icon name="notes" size={16} />,
      content: <div className="pui-preview-panel"><NotesDemo /></div>,
    },
    {
      id: 'cards',
      label: 'Flashcards',
      icon: <Icon name="card" size={16} />,
      content: <div className="pui-preview-panel"><CardsDemo /></div>,
    },
    {
      id: 'practice',
      label: 'Practice',
      icon: <Icon name="quiz" size={16} />,
      content: <div className="pui-preview-panel"><PracticeDemo /></div>,
    },
  ];

  return (
    <div className="pui-preview">
      <ExpandableTabs
        items={items}
        value={feature}
        onValueChange={id => { if (id) setFeature(id); }}
        className="pui-preview-tabs"
        classNames={{ panel: 'pui-preview-tabs-panel', bar: 'pui-preview-tabs-bar' }}
      />
      <p className="pui-preview-hint">These are live samples from the study tools already in PageLM.</p>
    </div>
  );
}

function LocalStep({ reduce }: { reduce: boolean }) {
  return (
    <div className="pui-local">
      <section className="pui-local-panel">
        <header className="pui-local-phead">
          <span className="pui-local-picon" aria-hidden="true"><Icon name="folder" size={15} /></span>
          <div><strong>On this device</strong><small>Hover the node to open its corner controls</small></div>
        </header>
        <div className="pui-local-stage">
          <ActionNode
            name="This device"
            summary="Settings, sessions and notes live in your app config folder."
            still={reduce}
          />
        </div>
        <p className="pui-local-note">Local by default — nothing leaves this machine unless you connect a provider.</p>
      </section>
      <section className="pui-local-panel">
        <header className="pui-local-phead">
          <span className="pui-local-picon" aria-hidden="true"><Icon name="check" size={15} /></span>
          <div><strong>Local check</strong><small>Tick each line to finish the check</small></div>
        </header>
        <div className="pui-local-stage">
          <Checklist tasks={localTasks} />
        </div>
        <p className="pui-local-note">Settings, sessions and sources — all kept in your app config folder.</p>
      </section>
      <ul className="pui-local-facts" aria-label="Local-first facts">
        <li><Icon name="folder" size={14} />App config folder</li>
        <li><Icon name="check" size={14} />Owner-only permissions</li>
        <li><Icon name="close" size={14} />No uploads by default</li>
      </ul>
    </div>
  );
}

function StyleStep({ prefs, setPreferences }: {
  prefs: Preferences;
  setPreferences: (patch: Partial<Preferences>) => void;
}) {
  const palette = Object.entries(workspaceColors) as [keyof typeof workspaceColors, readonly number[]][];
  const accent = workspaceColors[prefs.color] ?? workspaceColors.blue;
  const accentName = prefs.color.charAt(0).toUpperCase() + prefs.color.slice(1);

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

        <section className="pui-pref-group" aria-label="Backdrop">
          <div className="pui-pref-head">
            <strong>Backdrop</strong>
            <small>The dithered texture behind the workspace.</small>
          </div>
          <RadioGroup
            value={prefs.material}
            onValueChange={value => setPreferences({ material: value as BackgroundMode })}
            orientation="horizontal"
            aria-label="Backdrop"
            className="pui-theme-grid"
          >
            {backgroundModes.map(([mode, name, description]) => (
              <Card
                key={mode}
                interactive
                selected={prefs.material === mode}
                className="pui-theme-card"
              >
                <span className={`pui-theme-swatch is-${mode}`} aria-hidden="true">
                  <DitherLayer mode={mode} color={prefs.color} intensity={prefs.intensity} lite={false} />
                </span>
                <RadioGroupItem value={mode} label={name} description={description} />
              </Card>
            ))}
          </RadioGroup>
        </section>
      </div>

      <div className="pui-style-preview" data-backdrop={prefs.material} aria-label="Live preview of your choices">
        <div className="pui-style-canvas" aria-hidden="true">
          <DitherLayer mode={prefs.material} color={prefs.color} intensity={prefs.intensity} lite={false} />
        </div>
        <div className="pui-style-window">
          <div className="pui-style-bar">
            <Mark size={16} />
            <span>PageLM</span>
            <i className="pui-style-pill">Study</i>
          </div>
          <div className="pui-style-row">
            <span className="pui-style-swatch" style={{ background: `rgb(${accent.join(' ')})` }} aria-hidden="true" />
            <div>
              <strong>{accentName} accent</strong>
              <small>Highlights, focus rings and the mark</small>
            </div>
          </div>
          <div className="pui-style-row">
            <Loader variant="dots" size={16} />
            <div>
              <strong>Motion {prefs.motion ? 'on' : 'reduced'}</strong>
              <small>{prefs.motion ? 'Springs and reveals are active' : 'Transitions settle instantly'}</small>
            </div>
          </div>
          <div className="pui-style-row">
            <span className="pui-style-dither" data-backdrop={prefs.material} aria-hidden="true" />
            <div>
              <strong>{backgroundModes.find(([mode]) => mode === prefs.material)?.[1] ?? 'Dither AMOLED'}</strong>
              <small>{backgroundModes.find(([mode]) => mode === prefs.material)?.[2] ?? 'Near-black with a fine pattern'}</small>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReadyDone({ reduce }: { reduce: boolean }) {
  return (
    <div className="pui-ready-done" role="status" aria-live="polite">
      <motion.span
        className="pui-ready-check"
        initial={reduce ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
        animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1 }}
        transition={SPRING_PANEL}
      >
        <Icon name="check" size={26} />
      </motion.span>
      <h2>You’re set.</h2>
      <p>Opening your workspace…</p>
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
      <div className="pui-ready">
        <dl className="pui-summary">
          <div>
            <dt>Accent</dt>
            <dd><i className="pui-summary-dot" style={{ background: `rgb(${accent.join(' ')})` }} aria-hidden="true" />{accentName}</dd>
          </div>
          <div>
            <dt>Motion</dt>
            <dd>{prefs.motion ? 'On' : 'Reduced'}</dd>
          </div>
          <div>
            <dt>Backdrop</dt>
            <dd>{backdrop?.[1] ?? 'Dither AMOLED'}</dd>
          </div>
          <div>
            <dt>Storage</dt>
            <dd>This device</dd>
          </div>
        </dl>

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
          {attempt === 'error' && (
            <StatefulButton variant="primary" size="md" state="idle" onClick={onConfirm} successText="Ready">
              Retry
            </StatefulButton>
          )}
        </div>
      </div>
    </WaveReveal>
  );
}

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
  const scroller = useRef<HTMLDivElement>(null);
  const completed = useRef(false);
  const current = steps[step];
  const progress = Math.round(((step + 1) / steps.length) * 100);
  const busy = attempt === 'loading' || attempt === 'success';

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
      window.setTimeout(() => completeNow(next ?? null), reduce ? 400 : 2600);
    } catch (error) {
      setAttempt('error');
      setFailure(error instanceof Error ? error.message : 'PageLM couldn’t finish setup. Try once more.');
    }
  };

  return (
    <SetupFrame data-setup-step={current.id} data-reduced={reduce ? 'true' : undefined} ref={scroller}>
      <div className="pui-wiz">
        <header className="pui-wiz-top">
          <span className="pui-wiz-brand">
            <Mark size={22} />
            <span>PageLM</span>
            <em>Setup</em>
          </span>
          <Tabs
            value={current.id}
            onValueChange={value => {
              const index = steps.findIndex(entry => entry.id === value);
              if (index >= 0 && index <= step) go(index);
            }}
            className="pui-wiz-tabs"
          >
            <TabsList aria-label="Setup steps" className="pui-wiz-tablist">
              {steps.map((entry, index) => (
                <TabsTrigger
                  key={entry.id}
                  value={entry.id}
                  disabled={index > step || busy}
                  className="pui-wiz-tab"
                >
                  <Icon name={entry.icon} size={15} />
                  <span>{entry.tab}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <span className="pui-wiz-percent" aria-hidden="true">
            <NumberTicker value={progress} suffix="%" />
          </span>
        </header>

        <div className="pui-wiz-stage">
          <AnimatePresence mode="wait" initial={false}>
            <motion.section
              key={current.id}
              className="pui-wiz-step"
              aria-label={current.tab}
              data-step={current.id}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
              transition={{ duration: reduce ? 0.12 : 0.28, ease: EASE_OUT }}
            >
              <header className="pui-wiz-head">
                <div>
                  <p className="pui-wiz-kicker">{current.kicker}</p>
                  <h1 className="pui-wiz-title">{current.title}</h1>
                  <p className="pui-wiz-lede">{current.body}</p>
                </div>
                {current.id === 'preview' && (
                  <span className="pui-wiz-badge"><Icon name="spark" size={13} />Live preview</span>
                )}
              </header>

              <div className="pui-wiz-body">
                {step === 0 && <PreviewStep />}
                {step === 1 && <LocalStep reduce={reduce} />}
                {step === 2 && <StyleStep prefs={prefs} setPreferences={setPreferences} />}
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
              </div>
            </motion.section>
          </AnimatePresence>
        </div>

        <footer className="pui-wiz-foot">
          <div
            className="pui-wiz-meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label="Setup progress"
          >
            <div className="pui-wiz-track" aria-hidden="true">
              {steps.map((entry, index) => (
                <span
                  key={entry.id}
                  className="pui-wiz-seg"
                  data-state={index < step ? 'done' : index === step ? 'active' : 'todo'}
                >
                  <motion.i
                    initial={false}
                    animate={{ scaleX: index <= step ? 1 : 0 }}
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 150, damping: 24, mass: 0.8 }}
                  />
                </span>
              ))}
            </div>
            <span className="pui-wiz-step-label">Step {step + 1} of {steps.length}</span>
          </div>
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
    </SetupFrame>
  );
}

function StorageError({ message, onRetry, reduce }: { message: string; onRetry: () => void; reduce: boolean }) {
  return (
    <SetupFrame>
      <div className="pui-wiz pui-wiz-center">
        <motion.section
          className="pui-error-card"
          aria-label="Local storage error"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_PANEL}
        >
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
        <SetupFrame role="status" aria-live="polite">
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
        <div className="page-scroll setup-page-scroll">
          <article className="setup-page">
            <header className="setup-header">
              <p className="setup-kicker">First-run setup</p>
              <h1>Connect your AI provider</h1>
              <p className="setup-lede">Choose the model PageLM uses for lessons, notes, and study tools. You can change it later in Settings.</p>
            </header>
            <div className="setup-layout">
              <ProviderSettings setup onComplete={onComplete} />
              <aside aria-label="Setup overview" className="setup-aside">
                <h2>Kept on this machine</h2>
                <p>PageLM saves your key to the server’s <code>.env</code> file with owner-only permissions. It isn’t stored in your browser or displayed again.</p>
              </aside>
            </div>
          </article>
        </div>
      )}
    </MotionConfig>
  );
}

export default SetupPage;
