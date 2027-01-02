'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { platform, type NativeSetupState } from '../../../../modules/platform';
import { Icon } from '../Icon';
import { resolveAccentHex, resolveAccentRgb, useWorkspace } from '../WorkspaceProvider';
import { Button, MagneticButton, type ButtonState } from '../ui-kit/components/motion/button';
import { EASE_OUT } from '../ui-kit/lib/ease';
import Opening from './Opening';
import ConnectAI from './ConnectAI';
import StickyWalkthrough from './StickyWalkthrough';
import OutputTabs from './OutputTabs';
import LocalShelf from './LocalShelf';
import StyleStudio from './StyleStudio';
import Completion from './Completion';
import './onboarding.css';

type NativeStatus = NativeSetupState | null | undefined;
type StepId = 'walkthrough' | 'connect' | 'outputs' | 'local' | 'style' | 'ready';

const steps: readonly { id: StepId; label: string }[] = [
  { id: 'walkthrough', label: 'Walkthrough' },
  { id: 'connect', label: 'Connect AI' },
  { id: 'outputs', label: 'Outputs' },
  { id: 'local', label: 'Local' },
  { id: 'style', label: 'Style' },
  { id: 'ready', label: 'Ready' },
];

let introSeen = false;



export default function OnboardingFlow({
  onComplete,
  reduce,
  lowResource,
}: {
  onComplete: (result: NativeStatus) => void;
  reduce: boolean;
  lowResource: boolean;
}) {
  const { prefs, setPreferences } = useWorkspace();
  const [intro, setIntro] = useState(() => !introSeen);
  const [step, setStep] = useState(0);
  const [attempt, setAttempt] = useState<ButtonState>('idle');
  const [failure, setFailure] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const completed = useRef(false);
  const connectCommit = useRef<(() => Promise<boolean>) | null>(null);

  const current = steps[step];
  const busy = attempt === 'loading' || attempt === 'success';
  const accent = resolveAccentRgb(prefs);
  const accentHex = resolveAccentHex(prefs);

  const closeIntro = useCallback(() => {
    introSeen = true;
    setIntro(false);
  }, []);

  useEffect(() => {
    if (!intro) return;
    rootRef.current?.closest('.pui-setup-scroll')?.scrollTo({ top: 0 });
  }, [intro]);

  useEffect(() => {
    const scroller = rootRef.current?.closest('.pui-setup-scroll') as HTMLElement | null;
    scroller?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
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

  const advance = async () => {
    if (current.id === 'connect' && connectCommit.current) {
      const ok = await connectCommit.current();
      if (!ok) return;
    }
    go(step + 1);
  };

  const finish = async () => {
    if (busy) return;
    setAttempt('loading');
    setFailure('');
    completed.current = false;
    try {
      const next = platform.runtime.isTauri() ? await platform.setup.complete() : null;
      if (next && next.state === 'storage-error') {
        setAttempt('error');
        setFailure(next.message || 'PageLM couldn’t save the setup. Try once more.');
        return;
      }
      try { localStorage.setItem('pagelm-onboarding-v2', 'done'); } catch {}
      setAttempt('success');
      completeNow(next ?? null);
    } catch (error) {
      setAttempt('error');
      setFailure(error instanceof Error ? error.message : 'PageLM couldn’t finish setup. Try once more.');
    }
  };

  const rail = useMemo(() => steps.map((entry, index) => ({ ...entry, index })), []);

  return (
    <>
      <div
        ref={rootRef}
        className="ob"
        data-step={current.id}
        data-reduced={reduce ? 'true' : undefined}
        style={{ '--optical-rgb': accent.join(',') } as CSSProperties}
        inert={intro || undefined}
      >
        <header className="ob-chrome">
          <span className="ob-brand">
            <span>PageLM</span>
            <em>Setup</em>
          </span>
          <nav className="ob-rail" aria-label="Setup progress">
            {rail.map(entry => {
              const state = entry.index === step ? 'current' : entry.index < step ? 'past' : 'future';
              return (
                <button
                  key={entry.id}
                  type="button"
                  className="ob-rail-step"
                  data-state={state}
                  aria-current={state === 'current' ? 'step' : undefined}
                  aria-label={`${entry.label}${state === 'past' ? ' (visited)' : ''}`}
                  disabled={state === 'future' || busy}
                  onClick={() => { if (state === 'past') go(entry.index); }}
                >
                  <i aria-hidden="true" />
                  <span>{entry.label}</span>
                </button>
              );
            })}
          </nav>
          <span className="ob-count" aria-hidden="true">{String(step + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</span>
        </header>

        <main className="ob-stage">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.id}
              className="ob-step"
              data-step={current.id}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
              transition={{ duration: reduce ? 0.12 : 0.34, ease: EASE_OUT }}
            >
              {current.id === 'walkthrough' && (
                <StickyWalkthrough reduce={reduce} onSkip={() => go(step + 1)} onContinue={() => go(step + 1)} />
              )}
              {current.id === 'connect' && <ConnectAI onSkip={() => go(step + 1)} registerCommit={commit => { connectCommit.current = commit; }} />}
              {current.id === 'outputs' && <OutputTabs />}
              {current.id === 'local' && <LocalShelf reduce={reduce} />}
              {current.id === 'style' && <StyleStudio prefs={prefs} setPreferences={setPreferences} reduce={reduce} />}
              {current.id === 'ready' && (
                <Completion
                  attempt={attempt}
                  failure={failure}
                  onConfirm={() => void finish()}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {current.id !== 'walkthrough' && (
          <footer className="ob-foot">
            <div className="ob-foot-side">
              {step > 0 ? (
                <Button variant="ghost" size="md" onClick={() => go(step - 1)} disabled={busy}>
                  <Icon name="left" size={15} />Back
                </Button>
              ) : null}
            </div>
            <p className="ob-foot-hint" aria-hidden="true">
              {current.id === 'connect' ? 'Optional · add keys later in Settings' : current.id === 'outputs' ? 'Local sample outputs' : current.id === 'local' ? 'Stored on this device' : current.id === 'style' ? 'Live preview' : ''}
            </p>
            <div className="ob-foot-side ob-foot-side--end">
              {step < steps.length - 1 && (
                <MagneticButton variant="primary" size="lg" onClick={() => void advance()} disabled={busy} className="ob-next">
                  Next
                  <Icon name="right" size={16} />
                </MagneticButton>
              )}
            </div>
          </footer>
        )}
      </div>

      <AnimatePresence>
        {intro && (
          <Opening
            finish={prefs.backdrop}
            accent={accentHex}
            reduce={reduce}
            lowResource={lowResource}
            onDone={closeIntro}
          />
        )}
      </AnimatePresence>
    </>
  );
}
