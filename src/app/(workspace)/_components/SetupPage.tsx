'use client';

import { useCallback, useEffect, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { workspace_asset_version } from '../_runtime/assets.generated';
import { platform, type NativeSetupState } from '../../../modules/platform';
import { ProviderSettings } from './ProviderSettings';
import { Icon, Mark } from './Icon';
import { resolveAccentHex, useWorkspace } from './WorkspaceProvider';
import { type BackgroundFinish } from './background-mode';
import { plates, type ColorSceneId, type PlateId } from '../_design/art';
import BackgroundStage from '../_design/BackgroundStage';
import { useCustomBackground } from '../_design/custom-background';
import { Switch } from './ui-kit/components/motion/switch';
import { Loader } from './ui-kit/components/motion/loader';
import { MagneticButton } from './ui-kit/components/motion/button';
import { BorderBeam } from './ui-kit/components/magicui/border-beam';
import { SPRING_PANEL } from './ui-kit/lib/ease';
import OnboardingFlow from './onboarding/OnboardingFlow';
import '../_design/setup-window.css';

type NativeStatus = NativeSetupState | null | undefined;

/* ── Frame and background ───────────────────────────────────────────────── */

function SetupFrame({
  backdrop, accentHex, intensity, ditherStrength, art, colorScene, drift, lite, showPen, customSrc, className = '', children, ref, ...rest
}: {
  backdrop: BackgroundFinish;
  accentHex: string;
  art: PlateId;
  colorScene: ColorSceneId;
  intensity: number;
  ditherStrength: number;
  drift: boolean;
  lite: boolean;
  showPen?: boolean;
  customSrc?: string | null;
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
        data-background={backdrop}
        {...rest}
      >
        <div className="pui-setup-bg" data-background={backdrop} aria-hidden="true">
          <BackgroundStage
            backdrop={backdrop}
            art={art}
            colorScene={colorScene}
            accentHex={accentHex}
            intensity={intensity}
            ditherStrength={ditherStrength}
            drift={drift}
            motion={!lite}
            lite={lite}
            showPen={showPen && (backdrop === 'dither' || backdrop === 'dither-amoled')}
            customSrc={customSrc}
            quiet
          />
        </div>
        <div ref={ref} className="pui-setup-scroll">{children}</div>
      </div>
    </div>
  );
}

/* ── Storage error ──────────────────────────────────────────────────────── */

function StorageError({ message, onRetry, reduce }: { message: string; onRetry: () => void; reduce: boolean }) {
  const { prefs, lite } = useWorkspace();
  const customBg = useCustomBackground();
  const accentHex = resolveAccentHex(prefs);
  return (
    <SetupFrame
      backdrop={prefs.backdrop}
      accentHex={accentHex}
      intensity={prefs.intensity}
      ditherStrength={prefs.ditherStrength}
      art={prefs.art}
      colorScene={prefs.art}
      drift={prefs.drift}
      lite={lite}
      customSrc={customBg?.src ?? null}
      className="lm-setup-desktop"
    >
      <div className="pui-onboard pui-wiz-center">
        <motion.section
          className="pui-error-card"
          aria-label="Local storage error"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_PANEL}
        >
          {!reduce && <BorderBeam size={140} duration={11} colorFrom={accentHex} colorTo="#F5F5F5" />}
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

/* ── Web / PWA server gate ──────────────────────────────────────────────── */

function SetupTitleBar() {
  return <header className="lm-setup-titlebar">
    <span className="lm-setup-lights" aria-hidden="true"><i /><i /><i /></span>
    <span><Mark size={15} /> PageLM Setup Assistant</span>
  </header>;
}

function WebSetup({ onComplete, reduce }: { onComplete: () => void; reduce: boolean }) {
  const { prefs, setPreferences } = useWorkspace();
  const customBg = useCustomBackground();
  const scene = plates.find(entry => entry.id === prefs.art) ?? plates[0];
  const accentHex = resolveAccentHex(prefs);
  return (
    <SetupFrame
      className="lm-setup-web"
      backdrop={prefs.backdrop}
      accentHex={accentHex}
      art={prefs.art}
      colorScene={prefs.art}
      intensity={prefs.intensity}
      ditherStrength={prefs.ditherStrength}
      drift={prefs.drift}
      lite={reduce}
      customSrc={customBg?.src ?? null}
    >
      <article className="lm-setup-window lm-setup-window--web" aria-labelledby="lm-web-setup-title">
        <SetupTitleBar />
        <div className="lm-setup-split">
          <aside className="lm-setup-scene" aria-label="Workspace appearance preview">
            <div className="lm-setup-scene__image">
              <BackgroundStage
                backdrop={prefs.backdrop}
                art={prefs.art}
                colorScene={prefs.art}
                accentHex={accentHex}
                intensity={Math.max(65, prefs.intensity)}
                ditherStrength={prefs.ditherStrength}
                drift={prefs.drift}
                showPen={prefs.showPen && (prefs.backdrop === 'dither' || prefs.backdrop === 'dither-amoled')}
                motion={!reduce}
                lite={reduce}
                customSrc={customBg?.src ?? null}
              />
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

/* ── Entry ──────────────────────────────────────────────────────────────── */

export function SetupPage({ onComplete, onNativeComplete }: {
  onComplete: () => void;
  onNativeComplete?: () => void;
}) {
  const [status, setStatus] = useState<NativeStatus>(undefined);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const { lite, prefs } = useWorkspace();
  const customBg = useCustomBackground();
  const osReduced = useReducedMotion() ?? false;
  const reduce = osReduced || !prefs.motion || prefs.performance === 'lite';
  const accentHex = resolveAccentHex(prefs);

  const refresh = useCallback(async () => {
    const next = await platform.setup.status();
    setStatus(next);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    try { setOnboarded(localStorage.getItem('pagelm-onboarding-v2') === 'done'); } catch { setOnboarded(true); }
  }, []);

  const onboardingFrame = (onDone: (result: NativeStatus) => void) => (
    <SetupFrame
      className="ob-frame"
      backdrop={prefs.backdrop}
      accentHex={accentHex}
      intensity={prefs.intensity}
      ditherStrength={prefs.ditherStrength}
      art={prefs.art}
      colorScene={prefs.art}
      drift={prefs.drift}
      lite={reduce || lite}
      showPen={prefs.showPen}
      customSrc={customBg?.src ?? null}
      data-reduced={reduce ? 'true' : undefined}
    >
      <OnboardingFlow reduce={reduce} lowResource={lite} onComplete={onDone} />
    </SetupFrame>
  );

  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>
      {status === undefined || onboarded === null ? (
        <SetupFrame
          backdrop={prefs.backdrop}
          accentHex={accentHex}
          intensity={prefs.intensity}
          ditherStrength={prefs.ditherStrength}
          art={prefs.art}
          colorScene={prefs.art}
          drift={prefs.drift}
          lite={lite}
          customSrc={customBg?.src ?? null}
          role="status"
          aria-live="polite"
        >
          <div className="pui-setup-loading">
            <Loader variant="dither" size={30} label="Checking this device" />
            <span>Checking this device…</span>
          </div>
        </SetupFrame>
      ) : status && status.state === 'storage-error' ? (
        <StorageError reduce={reduce} message={status.message} onRetry={() => { setStatus(undefined); void refresh(); }} />
      ) : status && status.state === 'required' ? (
        onboardingFrame(result => { setStatus(result); onNativeComplete?.(); })
      ) : onboarded === false ? (
        onboardingFrame(() => { setOnboarded(true); onComplete(); })
      ) : (
        <WebSetup reduce={reduce || lite} onComplete={onComplete} />
      )}
    </MotionConfig>
  );
}

export default SetupPage;
