'use client';

import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Mark } from '../Icon';
import { StatefulButton, type ButtonState } from '../ui-kit/components/motion/button';
import { backgroundFinishes } from '../background-mode';
import { resolveAccentHex, resolveAccentLabel, type Preferences } from '../WorkspaceProvider';
import { useCustomBackground } from '../../_design/custom-background';
import { SPRING_PANEL } from '../ui-kit/lib/ease';

export default function Completion({
  prefs,
  attempt,
  failure,
  done,
  onConfirm,
  onRevealComplete,
  reduce,
}: {
  prefs: Preferences;
  attempt: ButtonState;
  failure: string;
  done: boolean;
  onConfirm: () => void;
  onRevealComplete: () => void;
  reduce: boolean;
}) {
  const customBg = useCustomBackground();
  const accentHex = resolveAccentHex(prefs);
  const accentName = resolveAccentLabel(prefs);
  const backdrop = backgroundFinishes.find(([mode]) => mode === prefs.backdrop);
  const busy = attempt === 'loading' || attempt === 'success';
  const revealed = useRef(false);

  useEffect(() => {
    if (!done || revealed.current) return;
    revealed.current = true;
    const id = window.setTimeout(onRevealComplete, reduce ? 300 : 1150);
    return () => window.clearTimeout(id);
  }, [done, onRevealComplete, reduce]);

  return (
    <section className="ob-ready" aria-label="Finish setup" data-done={done ? 'true' : 'false'}>
      <motion.div
        className="ob-ready-mark"
        initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.82 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={SPRING_PANEL}
        style={{ '--ob-accent': accentHex } as React.CSSProperties}
      >
        {!reduce && (
          <motion.span
            className="ob-ready-ring"
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={done ? { opacity: [0, 1, 0], scale: [0.8, 1.6, 2.4] } : { opacity: [0, 0.6, 0], scale: [0.85, 1.15, 1.35] }}
            transition={done ? { duration: 1.05, ease: 'easeOut' } : { duration: 3.4, repeat: Infinity, ease: 'easeOut' }}
          />
        )}
        <Mark size={34} />
      </motion.div>

      <h1 className="ob-ready-title">{done ? 'Opening your workspace…' : 'Ready when you are.'}</h1>
      <p className="ob-ready-sub">
        {done
          ? 'Taking you to your library with the look you just chose.'
          : 'Finish local setup to open the workspace. Connect an AI provider whenever you want to start generating.'}
      </p>

      {!done && (
        <p className="ob-ready-chips" aria-label="Selected appearance">
          <span><i style={{ background: accentHex }} aria-hidden="true" />{accentName} ink</span>
          <span>{backdrop?.[1] ?? 'Dither'}</span>
          {customBg && <span>Custom image</span>}
          <span>Motion {prefs.motion ? 'on' : 'reduced'}</span>
        </p>
      )}

      {failure && <p className="ob-ready-error" role="alert">{failure}</p>}

      {!done && (
        <div className="ob-ready-action">
          <StatefulButton
            variant="primary"
            size="lg"
            state={attempt}
            onClick={onConfirm}
            loadingText="Saving…"
            successText="Ready"
            errorText="Retry"
            disabled={busy}
            className="ob-ready-button"
          >
            {attempt === 'error' ? 'Retry' : 'Open PageLM'}
          </StatefulButton>
          <p className="ob-ready-hint" role="status">
            {attempt === 'loading'
              ? 'Saving local setup…'
              : attempt === 'error'
                ? 'Setup didn’t finish. Press Retry.'
                : 'No API key needed. Nothing is uploaded.'}
          </p>
        </div>
      )}
    </section>
  );
}
