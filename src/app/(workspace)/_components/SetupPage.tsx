'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { platform, type NativeSetupState } from '../../../modules/platform';
import { ProviderSettings } from './ProviderSettings';
import { Icon, Mark } from './Icon';
import { useWorkspace } from './WorkspaceProvider';
import { Button, MagneticButton, StatefulButton, type ButtonState } from './ui-kit/components/motion/button';
import { NumberTicker } from './ui-kit/components/motion/number-ticker';
import { Switch } from './ui-kit/components/motion/switch';
import { Loader } from './ui-kit/components/motion/loader';
import { TextReveal } from './ui-kit/components/motion/text-reveal';
import { EASE_OUT, SPRING_PANEL } from './ui-kit/lib/ease';

type NativeStatus = NativeSetupState | null | undefined;

const steps = [
  {
    id: 'welcome',
    kicker: 'First run',
    title: ['Your study', 'workspace.'],
    body: 'Chat with your sources, read SmartNotes, drill flashcards and run practice tools — set up on this device in a few moments.',
  },
  {
    id: 'local',
    kicker: 'How it works',
    title: ['Local by', 'default.'],
    body: 'PageLM writes its settings into your own app config folder. No account, no key, nothing uploaded.',
  },
  {
    id: 'taste',
    kicker: 'Feel at home',
    title: ['Make it', 'yours.'],
    body: 'Pick how the interface moves. Everything else — providers, models, layout and backgrounds — lives in Settings.',
  },
  {
    id: 'finish',
    kicker: 'Ready',
    title: ['You’re set.', 'Let’s begin.'],
    body: 'Local setup finishes now. Connect an AI provider whenever you want to start generating; PageLM opens either way.',
  },
] as const;

const facts = [
  { icon: 'bookmark', title: 'No account', detail: 'Nothing to sign up for, nothing to verify.' },
  { icon: 'focus', title: 'On this device', detail: 'Settings live in your OS app config folder.' },
  { icon: 'spark', title: 'Configure later', detail: 'Add a provider key in Settings when you’re ready.' },
] as const;

const checklist = [
  'App config folder located',
  'Settings written with owner-only permissions',
  'Workspace ready on this device',
] as const;

function SetupBackdrop({ reduce }: { reduce: boolean }) {
  return (
    <div className={`pui-setup-bg${reduce ? ' is-still' : ''}`} aria-hidden="true">
      <span className="pui-setup-bg-orb pui-setup-bg-orb-a" />
      <span className="pui-setup-bg-orb pui-setup-bg-orb-b" />
      <span className="pui-setup-bg-orb pui-setup-bg-orb-c" />
      <span className="pui-setup-bg-grid" />
    </div>
  );
}

function SetupOrb({ reduce }: { reduce: boolean }) {
  return (
    <div className={`pui-orb-stage${reduce ? ' is-still' : ''}`} aria-hidden="true">
      <span className="pui-orb-ring pui-orb-ring-a" />
      <span className="pui-orb-ring pui-orb-ring-b" />
      <span className="pui-orb-ring pui-orb-ring-c" />
      <span className="pui-orb-orbit pui-orb-orbit-a"><i /></span>
      <span className="pui-orb-orbit pui-orb-orbit-b"><i /></span>
      <span className="pui-orb-core" />
    </div>
  );
}

function StepHeader({ step }: { step: number }) {
  const current = steps[step];
  return (
    <div className="pui-step-head">
      <p className="pui-setup-kicker">{current.kicker}</p>
      <TextReveal
        as="h1"
        className="pui-setup-title"
        text={current.title}
        stagger={0.06}
        yOffset="34%"
        blur={10}
      />
      <p className="pui-setup-body">{current.body}</p>
    </div>
  );
}

function WelcomePanel({ onStart }: { onStart: () => void }) {
  return (
    <div className="pui-setup-panel pui-setup-panel-welcome">
      <dl className="pui-setup-stats">
        <div><dt>Devices</dt><dd><NumberTicker value={1} /></dd></div>
        <div><dt>Accounts</dt><dd><NumberTicker value={0} /></dd></div>
        <div><dt>API keys needed</dt><dd><NumberTicker value={0} /></dd></div>
      </dl>
      <MagneticButton variant="primary" size="lg" onClick={onStart} className="pui-setup-cta">
        Begin setup
        <Icon name="right" size={16} />
      </MagneticButton>
    </div>
  );
}

function LocalPanel({ reduce }: { reduce: boolean }) {
  return (
    <ul className="pui-setup-facts">
      {facts.map((fact, index) => (
        <motion.li
          key={fact.title}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.07 * index, duration: 0.32, ease: EASE_OUT }}
          whileHover={reduce ? undefined : { y: -2 }}
        >
          <span className="pui-setup-fact-icon"><Icon name={fact.icon} size={18} /></span>
          <span>
            <strong>{fact.title}</strong>
            <small>{fact.detail}</small>
          </span>
        </motion.li>
      ))}
    </ul>
  );
}

function TastePanel() {
  const { prefs, setPreferences } = useWorkspace();
  return (
    <div className="pui-setup-taste">
      <div className="pui-setup-toggle-row">
        <div>
          <strong>Interface motion</strong>
          <small>Springs on navigation, dialogs and reveals. Turn it off any time.</small>
        </div>
        <Switch
          checked={prefs.motion}
          onCheckedChange={motion => setPreferences({ motion })}
          ariaLabel="Interface motion"
        />
      </div>
      <div className="pui-setup-toggle-row">
        <div>
          <strong>Dither backdrop</strong>
          <small>{prefs.material === 'dither-amoled' ? 'Dither AMOLED' : 'Dither'} is active — change the preset or add a wallpaper in Settings.</small>
        </div>
        <span className="pui-setup-chip">{prefs.material === 'dither-amoled' ? 'AMOLED' : 'Warm'}</span>
      </div>
    </div>
  );
}

function FinishPanel({ state, onFinish, onBack, failure }: {
  state: ButtonState;
  onFinish: () => void;
  onBack: () => void;
  failure: string;
}) {
  const reduce = useReducedMotion() ?? false;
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
              <Icon name="check" size={12} />
            </motion.span>
            {item}
          </motion.li>
        ))}
      </ul>
      {failure && <p className="pui-setup-error" role="alert">{failure}</p>}
      <div className="pui-setup-finish-actions">
        <Button variant="ghost" size="md" onClick={onBack} disabled={state === 'loading'}>
          Back
        </Button>
        <StatefulButton
          variant="primary"
          size="lg"
          onClick={onFinish}
          state={state}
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

function SetupWizard({ onComplete, reduce }: {
  onComplete: (result: NativeStatus) => void;
  reduce: boolean;
}) {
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
    <div className="pui-setup pagelm-ui" data-setup-step={current.id}>
      <SetupBackdrop reduce={reduce} />
      <div className="pui-setup-shell">
        <header className="pui-setup-top">
          <span className="pui-setup-brand">
            <Mark size={22} />
            <span>PageLM</span>
          </span>
          <span className="pui-setup-progress-meta">
            <span>Step {step + 1} of {steps.length}</span>
            <span className="pui-setup-progress-value"><NumberTicker value={progress} suffix="%" /></span>
          </span>
        </header>

        <div className="pui-setup-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Setup progress">
          <motion.span
            className="pui-setup-progress-fill"
            initial={false}
            animate={{ width: `${progress}%` }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 22, mass: 0.9 }}
          />
        </div>

        <div className="pui-setup-body-scroll" ref={scroller}>
          <div className="pui-setup-grid">
            <div className="pui-setup-visual">
              <SetupOrb reduce={reduce} />
              <ol className="pui-setup-steps" aria-label="Setup steps">
                {steps.map((entry, index) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      className={index === step ? 'is-current' : index < step ? 'is-done' : ''}
                      aria-current={index === step ? 'step' : undefined}
                      onClick={() => index <= step && go(index)}
                      disabled={index > step}
                    >
                      <span className="pui-setup-step-dot">
                        {index < step ? <Icon name="check" size={11} /> : index + 1}
                      </span>
                      <span>{entry.kicker}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>

            <div className="pui-setup-content">
              <AnimatePresence mode="wait" initial={false}>
                <motion.section
                  key={current.id}
                  className="pui-setup-step"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.985, filter: 'blur(8px)' }}
                  animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.99, filter: 'blur(8px)' }}
                  transition={{ duration: 0.34, ease: EASE_OUT }}
                >
                  <StepHeader step={step} />
                  {step === 0 && <WelcomePanel onStart={() => go(1)} />}
                  {step === 1 && <LocalPanel reduce={reduce} />}
                  {step === 2 && <TastePanel />}
                  {step === 3 && <FinishPanel state={attempt} onFinish={() => void finish()} onBack={() => go(2)} failure={failure} />}
                </motion.section>
              </AnimatePresence>

              {step > 0 && step < steps.length - 1 && (
                <div className="pui-setup-nav">
                  <Button variant="ghost" size="md" onClick={() => go(step - 1)}>Back</Button>
                  <MagneticButton variant="primary" size="lg" onClick={() => go(step + 1)} className="pui-setup-cta">
                    Continue
                    <Icon name="right" size={16} />
                  </MagneticButton>
                </div>
              )}
            </div>
          </div>
        </div>

        <footer className="pui-setup-foot">
          <div className="pui-setup-dots" aria-hidden="true">
            {steps.map((entry, index) => (
              <motion.span
                key={entry.id}
                className={index === step ? 'is-current' : ''}
                animate={{ width: index === step ? 26 : 8 }}
                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 26 }}
              />
            ))}
          </div>
          <span className="pui-setup-foot-note">No account · No API key · Local first</span>
        </footer>
      </div>
    </div>
  );
}

function StorageError({ message, onRetry, reduce }: { message: string; onRetry: () => void; reduce: boolean }) {
  return (
    <div className="pui-setup pagelm-ui">
      <SetupBackdrop reduce={reduce} />
      <div className="pui-setup-shell pui-setup-shell-center">
        <motion.section
          className="pui-setup-error-card"
          role="alert"
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_PANEL}
        >
          <SetupOrb reduce={reduce} />
          <p className="pui-setup-kicker">Local setup</p>
          <h1 className="pui-setup-title">Local storage isn’t ready</h1>
          <p className="pui-setup-body">{message || 'PageLM couldn’t reach its app config folder.'}</p>
          <div className="pui-setup-buttons">
            <MagneticButton variant="primary" size="lg" onClick={onRetry}>Retry</MagneticButton>
          </div>
        </motion.section>
      </div>
    </div>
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

  if (status === undefined) {
    return (
      <div className="pui-setup pagelm-ui" role="status" aria-live="polite">
        <SetupBackdrop reduce={reduce} />
        <div className="pui-setup-loading">
          <Loader variant="dither" size={30} label="Checking this device" />
          <span>Checking this device…</span>
        </div>
      </div>
    );
  }

  if (status && status.state === 'storage-error') {
    return <StorageError reduce={reduce} message={status.message} onRetry={() => { setStatus(undefined); void refresh(); }} />;
  }

  if (status && status.state === 'required') {
    return <SetupWizard reduce={reduce} onComplete={result => { setStatus(result); onNativeComplete?.(); }} />;
  }

  return (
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
  );
}

export default SetupPage;
