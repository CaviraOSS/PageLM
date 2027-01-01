'use client';

import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { platform, type NativeSetupState } from '../../../modules/platform';
import { ProviderSettings } from './ProviderSettings';
import { Icon, Mark } from './Icon';
import { useWorkspace, workspaceColors } from './WorkspaceProvider';
import { Button, MagneticButton, StatefulButton, type ButtonState } from './ui-kit/components/motion/button';
import { NumberTicker } from './ui-kit/components/motion/number-ticker';
import { Switch } from './ui-kit/components/motion/switch';
import { Loader } from './ui-kit/components/motion/loader';
import { TextReveal } from './ui-kit/components/motion/text-reveal';
import { Tabs, TabsList, TabsTrigger } from './ui-kit/components/motion/tabs';
import { ParticleMorph, type ParticleIcon } from './ui-kit/components/motion/particle-morph';
import {
  ColorSelector,
  ColorSelectorItem,
  ColorSelectorLabel,
  ColorSelectorList,
} from './ui-kit/components/motion/color-selector';
import { ContextMeter } from './ui-kit/components/bencho/context-meter';
import { ActionNode } from './ui-kit/components/bencho/action-node';
import { EASE_OUT, SPRING_PANEL } from './ui-kit/lib/ease';

type NativeStatus = NativeSetupState | null | undefined;
type StepId = 'welcome' | 'local' | 'taste' | 'finish';

const shapes: Record<StepId, ParticleIcon> = {
  welcome: {
    label: 'The PageLM mark',
    viewBox: 32,
    strokeWidth: 1.8,
    path: 'M16 26V8C12 5 7 4 3 6v17c4-2 9-1 13 3Zm0 0V8c4-3 9-4 13-2v17c-4-2-9-1-13 3Z',
  },
  local: {
    label: 'A drive',
    viewBox: 24,
    strokeWidth: 2,
    path: 'M22 12H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11ZM6 16h.01M10 16h.01',
  },
  taste: {
    label: 'A gear',
    viewBox: 24,
    strokeWidth: 2,
    path: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  },
  finish: {
    label: 'A checkmark',
    viewBox: 24,
    strokeWidth: 3,
    path: 'M20 6 9 17l-5-5',
  },
};

const steps = [
  {
    id: 'welcome' as const,
    tab: 'Welcome',
    label: 'Welcome',
    title: ['Your study', 'workspace.'],
    body: 'Chat with your sources, read SmartNotes, drill flashcards and run practice tools — set up on this device in a few moments.',
    caption: 'Point at the mark, or tap it, to scatter the dots.',
  },
  {
    id: 'local' as const,
    tab: 'Local',
    label: 'Local by default',
    title: ['Local by', 'default.'],
    body: 'PageLM writes its settings into your own app config folder. No account, no key, nothing uploaded.',
    caption: 'Everything a session keeps in context stays on this device.',
  },
  {
    id: 'taste' as const,
    tab: 'Yours',
    label: 'Make it yours',
    title: ['Make it', 'yours.'],
    body: 'Pick how the interface moves. Providers, models, layout and backgrounds live in Settings whenever you want them.',
    caption: 'Hover the node — its controls come out of the corner.',
  },
  {
    id: 'finish' as const,
    tab: 'Ready',
    label: 'Ready',
    title: ['You’re set.', 'Let’s begin.'],
    body: 'Local setup finishes now. Connect an AI provider whenever you want to start generating; PageLM opens either way.',
    caption: 'Ready on this device.',
  },
] as const;

const ledger = [
  ['Settings file', 'Your app config folder'],
  ['Permissions', 'Owner-only'],
  ['Account', 'Not needed'],
  ['Uploads', 'None'],
] as const;

const checklist = [
  'App config folder located',
  'Settings written with owner-only permissions',
  'Workspace ready on this device',
] as const;

const traits = ['Sources & chat', 'SmartNotes', 'Flashcards', 'Practice'] as const;

const agenda = [
  ['01', 'Welcome', 'What PageLM is for'],
  ['02', 'Local', 'Where your settings live'],
  ['03', 'Yours', 'Motion and accent'],
  ['04', 'Ready', 'Open the workspace'],
] as const;

const accentText = 'text-[rgb(var(--optical-rgb,87,131,255))]';
const morphClass = `pui-morph h-[clamp(130px,20vh,210px)] ${accentText}`;
const soloMorphClass = `pui-morph h-[clamp(200px,34vh,340px)] ${accentText}`;

function SetupFrame({ className = '', children, ref, ...rest }: { className?: string; children: ReactNode; ref?: Ref<HTMLDivElement> } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="pagelm-ui" style={{ height: '100%', minHeight: 0, background: '#000' }}>
      <div ref={ref} className={`pui-setup ${className}`} {...rest}>{children}</div>
    </div>
  );
}

function StepWork({ step, reduce, prefs, setPreferences, onBack, onFinish, attempt, failure }: {
  step: StepId;
  reduce: boolean;
  prefs: ReturnType<typeof useWorkspace>['prefs'];
  setPreferences: ReturnType<typeof useWorkspace>['setPreferences'];
  onBack: () => void;
  onFinish: () => void;
  attempt: ButtonState;
  failure: string;
}) {
  const palette = Object.entries(workspaceColors) as [keyof typeof workspaceColors, readonly number[]][];

  if (step === 'welcome') {
    return null;
  }

  if (step === 'local') {
    return (
      <dl className="pui-setup-ledger">
        {ledger.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    );
  }

  if (step === 'taste') {
    return (
      <div className="pui-setup-taste">
        <div className="pui-setting-row">
          <div className="pui-setting-copy">
            <strong>Interface motion</strong>
            <small>Springs on navigation, dialogs and reveals. Turn it off any time.</small>
          </div>
          <Switch
            checked={prefs.motion}
            onCheckedChange={motion => setPreferences({ motion })}
            ariaLabel="Interface motion"
          />
        </div>
        <div className="pui-setting-row pui-setting-row-accent">
          <div className="pui-setting-copy">
            <strong>Accent</strong>
            <small>The colour PageLM uses for highlights, focus and the mark.</small>
          </div>
          <ColorSelector
            value={prefs.color}
            onValueChange={value => setPreferences({ color: value as keyof typeof workspaceColors })}
            name="pui-accent"
            className="pui-accent-picker"
          >
            <ColorSelectorLabel className="sr-only">Accent</ColorSelectorLabel>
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
        </div>
        <div className="pui-setting-row">
          <div className="pui-setting-copy">
            <strong>Backdrop</strong>
            <small>{prefs.material === 'dither-amoled' ? 'Dither AMOLED' : 'Dither'} is active — change the preset or add a wallpaper in Settings.</small>
          </div>
          <span className="pui-setting-chip">{prefs.material === 'dither-amoled' ? 'AMOLED' : 'Warm'}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="pui-setup-finish">
      <ul className="pui-setup-checks">
        {checklist.map((item, index) => (
          <motion.li
            key={item}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.08 * index, duration: 0.3, ease: EASE_OUT }}
          >
            <motion.span
              className="pui-setup-check"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.16 + 0.08 * index, ...SPRING_PANEL }}
            >
              <Icon name="check" size={14} />
            </motion.span>
            {item}
          </motion.li>
        ))}
      </ul>
      {failure && <p className="pui-setup-error" role="alert">{failure}</p>}
      <div className="pui-setup-nav">
        <Button variant="ghost" size="md" onClick={onBack} disabled={attempt === 'loading'}>
          Back
        </Button>
        <StatefulButton
          variant="primary"
          size="lg"
          onClick={onFinish}
          state={attempt}
          loadingText="Setting up…"
          successText="Opening PageLM"
          errorText="Try again"
          icon={<Icon name="right" size={16} />}
        >
          Enter PageLM
        </StatefulButton>
      </div>
    </div>
  );
}

function SetupPlate({ step, reduce }: { step: StepId; reduce: boolean }) {
  const current = steps.find(entry => entry.id === step) ?? steps[0];
  const hasLive = step === 'local' || step === 'taste';
  return (
    <aside className="pui-plate pagelm-ui" aria-label="Live preview">
      <div className="pui-plate-stage">
        <ParticleMorph
          shape={shapes[step]}
          gap={4}
          duration={reduce ? 0.2 : 0.95}
          scatterRadius={reduce ? 0 : 56}
          className={hasLive ? morphClass : soloMorphClass}
        />
      </div>
      <div className="pui-plate-live">
        <AnimatePresence mode="wait" initial={false}>
          {step === 'local' && (
            <motion.div
              key="context"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
              transition={{ duration: 0.32, ease: EASE_OUT }}
            >
              <ContextMeter style="Field" />
            </motion.div>
          )}
          {step === 'taste' && (
            <motion.div
              key="node"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
              transition={{ duration: 0.32, ease: EASE_OUT }}
            >
              <ActionNode
                name="Interface"
                summary="Every control waits in its corner until you reach for it."
                still={reduce}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <p className="pui-plate-caption">{current.caption}</p>
    </aside>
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
  const scroller = useRef<HTMLDivElement>(null);
  const current = steps[step];
  const progress = Math.round(((step + 1) / steps.length) * 100);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }, [step, reduce]);

  const go = (next: number) => {
    setFailure('');
    setAttempt('idle');
    setStep(Math.max(0, Math.min(steps.length - 1, next)));
  };

  const finish = async () => {
    if (attempt === 'loading') return;
    setAttempt('loading');
    setFailure('');
    try {
      const result = await platform.setup.complete();
      if (result && result.state === 'storage-error') {
        setAttempt('error');
        setFailure(result.message || 'PageLM couldn’t save the setup. Try once more.');
        return;
      }
      setAttempt('success');
      window.setTimeout(() => onComplete(result ?? null), reduce ? 120 : 520);
    } catch (error) {
      setAttempt('error');
      setFailure(error instanceof Error ? error.message : 'PageLM couldn’t finish setup. Try once more.');
    }
  };

  return (
    <SetupFrame data-setup-step={current.id} ref={scroller}>
      <div className="pui-setup-shell">
        <header className="pui-setup-top">
          <span className="pui-setup-brand">
            <Mark size={22} />
            <span>PageLM</span>
          </span>
          <Tabs
            value={current.id}
            onValueChange={value => {
              const index = steps.findIndex(entry => entry.id === value);
              if (index >= 0 && index <= step) go(index);
            }}
            className="pui-setup-tabs"
          >
            <TabsList aria-label="Setup steps" className="border border-white/10">
              {steps.map((entry, index) => (
                <TabsTrigger
                  key={entry.id}
                  value={entry.id}
                  disabled={index > step}
                  className="px-4 py-2 text-[14px]"
                >
                  {entry.tab}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </header>

        <div
          className="pui-setup-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label="Setup progress"
        >
          <motion.span
            className="pui-setup-progress-fill"
            initial={false}
            animate={{ width: `${progress}%` }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 22, mass: 0.9 }}
          />
        </div>

        <div className="pui-setup-grid">
          <div className="pui-setup-content">
            <AnimatePresence mode="wait" initial={false}>
              <motion.section
                key={current.id}
                className="pui-setup-step"
                aria-label={current.label}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
                transition={{ duration: 0.32, ease: EASE_OUT }}
              >
                <header className="pui-setup-copy">
                  <TextReveal
                    as="h1"
                    className="pui-setup-title"
                    text={current.title}
                    stagger={0.06}
                    yOffset="34%"
                    blur={10}
                  />
                  <p className="pui-setup-body">{current.body}</p>
                </header>

                {step === 0 && (
                  <>
                    <ul className="pui-setup-traits" aria-label="What PageLM does">
                      {traits.map(item => <li key={item}>{item}</li>)}
                    </ul>
                    <ol className="pui-setup-agenda" aria-label="The setup run of show">
                      {agenda.map(([number, name, line], index) => (
                        <li key={number} className={index === 0 ? 'is-current' : undefined}>
                          <span className="pui-agenda-n">{number}</span>
                          <strong>{name}</strong>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ol>
                  </>
                )}

                {step > 0 && (
                  <div className="pui-setup-work">
                    <StepWork
                      step={current.id}
                      reduce={reduce}
                      prefs={prefs}
                      setPreferences={setPreferences}
                      onBack={() => go(step - 1)}
                      onFinish={() => void finish()}
                      attempt={attempt}
                      failure={failure}
                    />
                  </div>
                )}

                {step < steps.length - 1 && (
                  <div className="pui-setup-nav">
                    {step > 0 ? (
                      <Button variant="ghost" size="md" onClick={() => go(step - 1)}>Back</Button>
                    ) : <span />}
                    <MagneticButton variant="primary" size="lg" onClick={() => go(step + 1)} className="pui-setup-cta">
                      {step === 0 ? 'Begin setup' : 'Continue'}
                      <Icon name="right" size={16} />
                    </MagneticButton>
                  </div>
                )}
              </motion.section>
            </AnimatePresence>
          </div>

          <SetupPlate step={current.id} reduce={reduce} />
        </div>

        <footer className="pui-setup-foot">
          <span>No account · No API key · Local first</span>
          <span className="pui-setup-progress-meta">
            <span>Step {step + 1} of {steps.length}</span>
            <span className="pui-setup-progress-value"><NumberTicker value={progress} suffix="%" /></span>
          </span>
        </footer>
      </div>
    </SetupFrame>
  );
}

function StorageError({ message, onRetry, reduce }: { message: string; onRetry: () => void; reduce: boolean }) {
  return (
    <SetupFrame>
      <div className="pui-setup-shell pui-setup-shell-center">
        <motion.section
          className="pui-setup-error-card"
          aria-label="Local storage error"
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_PANEL}
        >
          <ParticleMorph
            shape={{
              label: 'A warning',
              viewBox: 24,
              strokeWidth: 2,
              path: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3ZM12 9v4M12 17h.01',
            }}
            duration={reduce ? 0.2 : 0.9}
            scatterRadius={reduce ? 0 : 48}
            className={morphClass}
          />
          <h1 className="pui-setup-title">Local storage isn’t ready</h1>
          <p className="pui-setup-body" role="alert">{message || 'PageLM couldn’t reach its app config folder.'}</p>
          <div className="pui-setup-buttons">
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
