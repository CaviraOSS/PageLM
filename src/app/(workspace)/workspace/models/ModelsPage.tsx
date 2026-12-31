'use client';

import { ProviderSettings, settingsNote } from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';

export default function ModelsPage() {
  const { ready } = useWorkspace();
  return <section className="page-scroll [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0]">
    <div className="[&:where(*,#tw-sheet-style)]:[width:min(100%,980px)] [&:where(*,#tw-sheet-style)]:[margin-inline:auto] [&:where(*,#tw-sheet-style)]:[box-sizing:border-box] [&:where(*,#tw-sheet-style)]:[padding:clamp(16px,4vw,32px)_clamp(16px,4vw,32px)_48px]">
      <header className="[&:where(*,#tw-sheet-style)]:[margin-bottom:18px]">
        <h1 className="[&:where(*,#tw-sheet-style)]:[margin:0_0_6px] [&:where(*,#tw-sheet-style)]:[font-size:clamp(26px,4vw,36px)] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.04em]">AI Models</h1>
        <p className={settingsNote}>Manage providers, switch the chat model, and choose which models handle study tools.</p>
      </header>
      {ready && <ProviderSettings catalogId="modelsProviderCatalog" />}
    </div>
  </section>;
}
