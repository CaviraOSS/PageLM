'use client';

import { ProviderSettings } from './ProviderSettings';

export function SetupPage({ onComplete }: { onComplete: () => void }) {
  return (
    <div className="page-scroll setup-page-scroll [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0]">
      <article className="setup-page [&:where(*,#tw-sheet-style)]:[width:min(100%,1016px)] [&:where(*,#tw-sheet-style)]:[margin-inline:auto] [&:where(*,#tw-sheet-style)]:[box-sizing:border-box] [&:where(*,#tw-sheet-style)]:[padding:clamp(20px,4vw,48px)_clamp(16px,4vw,32px)_48px]">
        <header className="setup-header [&:where(*,#tw-sheet-style)]:[max-width:62ch] [&:where(*,#tw-sheet-style)]:[margin-bottom:22px]">
          <p className="[&:where(*,#tw-sheet-style)]:[margin:0] [&:where(*,#tw-sheet-style)]:[color:#aebbe0]">First-run setup</p>
          <h1 className="[&:where(*,#tw-sheet-style)]:[margin:8px_0] [&:where(*,#tw-sheet-style)]:[font-size:clamp(28px,4vw,42px)] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.04em]">Connect your AI provider</h1>
          <p className="[&:where(*,#tw-sheet-style)]:[color:#aaa]">Choose the model PageLM uses for lessons, notes, and study tools. You can change it later in Settings.</p>
        </header>
        <div className="setup-layout [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[align-items:start] [&:where(*,#tw-sheet-style)]:[gap:16px] [@media(min-width:960px)]:[&:where(*,#tw-sheet-style)]:[grid-template-columns:minmax(0,1fr)_232px]">
          <ProviderSettings setup onComplete={onComplete} />
          <aside aria-label="Setup overview" className="[&:where(*,#tw-sheet-style)]:[border:1px_solid_#232326] [&:where(*,#tw-sheet-style)]:[border-radius:16px] [&:where(*,#tw-sheet-style)]:[background:#101012] [&:where(*,#tw-sheet-style)]:[padding:16px] [&:where(*,#tw-sheet-style)]:[color:#aaa] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[line-height:1.55]">
            <h2 className="[&:where(*,#tw-sheet-style)]:[margin:0] [&:where(*,#tw-sheet-style)]:[color:#eee] [&:where(*,#tw-sheet-style)]:[font-size:15px]">Kept on this machine</h2>
            <p className="[&:where(*,#tw-sheet-style)]:[margin:8px_0_0]">PageLM saves your key to the server’s <code>.env</code> file with owner-only permissions. It isn’t stored in your browser or displayed again.</p>
          </aside>
        </div>
      </article>
    </div>
  );
}

export default SetupPage;
