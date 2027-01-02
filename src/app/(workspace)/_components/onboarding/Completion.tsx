'use client';

import { StatefulButton, type ButtonState } from '../ui-kit/components/motion/button';

export default function Completion({
  attempt,
  failure,
  onConfirm,
}: {
  attempt: ButtonState;
  failure: string;
  onConfirm: () => void;
}) {
  const busy = attempt === 'loading' || attempt === 'success';

  return (
    <section className="ob-ready" aria-label="Finish setup">
      <p className="ob-ready-wordmark">PageLM</p>
      <h1 className="ob-ready-title">Ready when you are.</h1>

      {failure && <p className="ob-ready-error" role="alert">{failure}</p>}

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
      </div>
    </section>
  );
}
