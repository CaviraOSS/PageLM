'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Check, ChevronRight, Command, Focus, ImagePlus, KeyRound, Monitor, Moon, Palette, RotateCcw, Sparkles, Volume2, X,
} from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import {
  emberColors, emberNames, layouts, normalizeHexColor, resolveAccentHex, resolveAccentLabel, useWorkspace, workspaceColors,
} from '../_components/WorkspaceProvider';
import { backgroundFinishes } from '../_components/background-mode';
import { sceneById, scenes } from './art';
import Plate from './Plate';
import ColorDither from './ColorDither';
import FullColorScene from './FullColorScene';
import {
  CUSTOM_BACKGROUND_ACCEPT,
  CUSTOM_BACKGROUND_MAX_MB,
  prepareCustomBackground,
  saveCustomBackground,
  useCustomBackground,
} from './custom-background';
import { Switch } from '../_components/ui-kit/components/motion/switch';
import { LiquidToggle } from '../_components/ui-kit/components/bencho/liquid-toggle';
import { Compare } from '../_components/ui-kit/components/bencho/image-compare';
import {
  AiButton,
  FollowCursorLabel,
  FollowCursorLabelTarget,
  GlowingBorder,
} from '@/components/pagelm';
import './settings.css';

type ModelSummary = {
  activeProvider?: string;
  activeModel?: string;
  providers?: { id: string; label?: string; configured?: boolean; logo?: string; accent?: string }[];
};
type SpeechProvider = { id: string; label?: string; logo?: string; configured?: boolean };
type ProviderModel = { id?: string; metadata?: { reasoning?: boolean } };

type TabId = 'appearance' | 'workspace' | 'ai' | 'keys';
const TABS: { id: TabId; label: string; icon: typeof Palette }[] = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'workspace', label: 'Workspace', icon: Monitor },
  { id: 'ai', label: 'AI', icon: Sparkles },
  { id: 'keys', label: 'Keys & sound', icon: Command },
];

const safeLogo = (logo?: string) => (logo && /^\/provider-logos\/[a-z0-9.-]+$/i.test(logo) ? logo : null);

function ProviderLogo({ logo, label, size = 24 }: { logo?: string; label?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const src = safeLogo(logo);
  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" width={size} height={size} onError={() => setFailed(true)} className="lm-provider__logo" />
    );
  }
  return <span className="lm-provider__mono" aria-hidden="true">{(label ?? 'AI').slice(0, 2).toUpperCase()}</span>;
}

export default function SettingsSheet({ open, showLayout, onClose }: { open: boolean; showLayout: boolean; onClose: () => void }) {
  const { prefs, setPreferences, setFocus, openDialog, lite } = useWorkspace();
  const [models, setModels] = useState<ModelSummary | null>(null);
  const [speech, setSpeech] = useState<SpeechProvider[]>([]);
  const [activeModels, setActiveModels] = useState<ProviderModel[]>([]);
  const [syncNote, setSyncNote] = useState('');
  const customBg = useCustomBackground();
  const [compactRail, setCompactRail] = useState(false);
  const [tab, setTab] = useState<TabId>(showLayout ? 'workspace' : 'appearance');
  const [bgBusy, setBgBusy] = useState(false);
  const [bgStatus, setBgStatus] = useState('');
  const [hexDraft, setHexDraft] = useState(() => resolveAccentHex(prefs).toUpperCase());
  const bgInputRef = useRef<HTMLInputElement>(null);
  const bgUploadAbort = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const tabList = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHexDraft(resolveAccentHex(prefs).toUpperCase());
  }, [prefs.color, prefs.customColor]);

  useEffect(() => () => bgUploadAbort.current?.abort(), []);

  useEffect(() => {
    if (!open) return;
    setTab(showLayout ? 'workspace' : 'appearance');
    setSyncNote('');
    const previous = document.activeElement;
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], input')?.focus());
    try { setCompactRail(localStorage.getItem('pagelm-rail-compact') === '1'); } catch {}
    const controller = new AbortController();
    void fetch('/api/v1/models', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted && data?.data) setModels(data.data as ModelSummary); })
      .catch(() => {});
    void fetch('/api/v1/tts', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (controller.signal.aborted) return;
        const providers = (data?.data?.providers ?? []) as SpeechProvider[];
        setSpeech(Array.isArray(providers) ? providers : []);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, showLayout]);

  useEffect(() => {
    if (!open || !models?.activeProvider) return;
    const controller = new AbortController();
    void fetch(`/api/v1/models?provider=${encodeURIComponent(models.activeProvider)}`, { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (controller.signal.aborted) return;
        const list = (data?.data?.models ?? []) as ProviderModel[];
        setActiveModels(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open, models?.activeProvider]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !showLayout) return;
    const frame = requestAnimationFrame(() => {
      const choice = panel.current?.querySelector<HTMLInputElement>('input[name="navigation-layout"]:checked');
      choice?.closest('fieldset')?.scrollIntoView({ block: 'start' });
      choice?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, showLayout, tab]);

  const handleSyncModels = useCallback(
    async (_event: React.MouseEvent<HTMLButtonElement>, { signal }: { signal: AbortSignal }) => {
      setSyncNote('');
      const targetProvider = models?.activeProvider;
      const url = targetProvider
        ? `/api/v1/models?provider=${encodeURIComponent(targetProvider)}`
        : '/api/v1/models';
      const response = await fetch(url, { cache: 'no-store', signal });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) {
        throw new Error(typeof payload?.message === 'string' ? payload.message : 'Model refresh failed');
      }
      if (targetProvider) {
        const list = (payload.data?.models ?? []) as ProviderModel[];
        setActiveModels(Array.isArray(list) ? list : []);
        setSyncNote(`${list.length} ${list.length === 1 ? 'model' : 'models'} available`);
      } else if (payload.data) {
        const summary = payload.data as ModelSummary;
        setModels(summary);
        const count = summary.providers?.filter(item => item.configured).length ?? 0;
        setSyncNote(`${count} configured ${count === 1 ? 'provider' : 'providers'}`);
      }
    },
    [models?.activeProvider],
  );

  if (!open) return null;

  const ember = resolveAccentHex(prefs);
  const accentLabel = resolveAccentLabel(prefs);
  const provider = models?.providers?.find(item => item.id === models.activeProvider);
  const speechProviders = speech.slice(0, 7);
  const activeModelMeta = activeModels.find(model => model.id === models?.activeModel);
  const supportsEffort = Boolean(
    models?.activeProvider === 'groq' || activeModelMeta?.metadata?.reasoning === true,
  );
  const effortDefault = models?.activeProvider === 'groq' && models.activeModel?.includes('gpt-oss') ? 'low' : 'default';
  const scene = sceneById[prefs.art] ?? scenes[0];
  const activePlate = scene;
  const activeBackdrop = prefs.backdrop;
  const fullColorMode = activeBackdrop === 'full-color';
  const colorMode = activeBackdrop === 'color-dither';

  const handleUploadCustomBg = async (file: File) => {
    bgUploadAbort.current?.abort();
    const controller = new AbortController();
    bgUploadAbort.current = controller;
    setBgBusy(true);
    setBgStatus('');
    try {
      const prepared = await prepareCustomBackground(file, controller.signal);
      if (!controller.signal.aborted) {
        saveCustomBackground(prepared);
        setBgStatus(`Saved ${prepared.name}`);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setBgStatus(error instanceof Error ? error.message : 'Could not prepare this image.');
      }
    } finally {
      if (bgUploadAbort.current === controller) bgUploadAbort.current = null;
      if (!controller.signal.aborted) setBgBusy(false);
    }
  };

  const handleResetCustomBg = () => {
    bgUploadAbort.current?.abort();
    try {
      saveCustomBackground(null);
      setBgStatus('Restored built-in scene artwork.');
    } catch (error) {
      setBgStatus(error instanceof Error ? error.message : 'Could not reset custom image.');
    }
  };

  const commitHexDraft = (raw: string) => {
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      setPreferences({ customColor: normalized });
      setHexDraft(normalized.toUpperCase());
    }
  };

  function setCompact(next: boolean) {
    setCompactRail(next);
    try { localStorage.setItem('pagelm-rail-compact', next ? '1' : '0'); } catch {}
    window.dispatchEvent(new Event('pagelm-rail'));
  }

  const onTabKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const index = TABS.findIndex(item => item.id === tab);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? TABS.length - 1
      : event.key === 'ArrowRight' ? (index + 1) % TABS.length
      : (index - 1 + TABS.length) % TABS.length;
    setTab(TABS[next].id);
    tabList.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div className="lm-settings" role="dialog" aria-modal="true" aria-label="Settings">
      <button type="button" className="lm-settings__scrim" aria-label="Close settings" onClick={onClose} />
      <MotionConfig reducedMotion={!prefs.motion ? 'always' : 'user'}>
        <aside className="lm-settings__panel" ref={panel}>
          <header className="lm-settings__head">
            <h2>Settings</h2>
            <button type="button" className="lm-iconbtn" aria-label="Close settings" onClick={onClose}>
              <X size={17} strokeWidth={1.6} />
            </button>
          </header>

          <div className="lm-settings__tabs" role="tablist" aria-label="Settings sections" ref={tabList} onKeyDown={onTabKey}>
            {TABS.map(item => {
              const TabIcon = item.icon;
              const selected = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`lm-set-tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls={`lm-set-panel-${item.id}`}
                  tabIndex={selected ? 0 : -1}
                  className="lm-settings__tab"
                  onClick={() => setTab(item.id)}
                >
                  {selected && (
                    <motion.span
                      layoutId="lm-settings-tab-indicator"
                      className="lm-settings__tab-pill"
                      transition={{ type: 'spring', stiffness: 440, damping: 38, mass: 0.6 }}
                    />
                  )}
                  <TabIcon size={13} strokeWidth={1.7} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="lm-settings__scroll">
            {tab === 'appearance' && (
              <div role="tabpanel" id="lm-set-panel-appearance" aria-labelledby="lm-set-tab-appearance">
                <section className="lm-settings__group" aria-labelledby="lm-set-atmosphere">
                  <h3 id="lm-set-atmosphere">Finish</h3>
                  <div className="lm-segment lm-segment--grid" role="radiogroup" aria-label="Background finish">
                    {backgroundFinishes.map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={activeBackdrop === id}
                        className="lm-segment__item"
                        onClick={() => setPreferences({ backdrop: id })}
                      >
                        <span className={`lm-segment__swatch lm-segment__swatch--${id}`} aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </div>

                  {fullColorMode ? (
                    <>
                      <div className="lm-settings__label-row">
                        <span>Full Color scenes</span>
                        <span className="lm-settings__value">{customBg ? 'Custom image' : scene.name}</span>
                      </div>
                      <FollowCursorLabel>
                        <div className="lm-plates" role="radiogroup" aria-label="Full Color scene">
                          {scenes.map(item => (
                            <FollowCursorLabelTarget key={item.id} label={item.name} className="lm-pick">
                              <button
                                type="button"
                                role="radio"
                                aria-checked={!customBg && prefs.art === item.id}
                                className="lm-platepick"
                                onClick={() => setPreferences({ art: item.id })}
                              >
                                <span className="lm-platepick__frame">
                                  <FullColorScene scene={item.id} strength={prefs.ditherStrength} thumb motion={false} />
                                  {!customBg && prefs.art === item.id && <span className="lm-platepick__check"><Check size={11} strokeWidth={2.2} /></span>}
                                </span>
                                <span className="lm-platepick__name">{item.name}</span>
                                <span className="lm-platepick__note">{item.note}</span>
                              </button>
                            </FollowCursorLabelTarget>
                          ))}
                        </div>
                      </FollowCursorLabel>

                      <label className="lm-range">
                        <span className="lm-settings__label-row">
                          <span>Dither strength</span>
                          <span className="lm-settings__value">{prefs.ditherStrength}%</span>
                        </span>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          step={1}
                          value={prefs.ditherStrength}
                          onChange={event => setPreferences({ ditherStrength: Number(event.target.value) })}
                        />
                      </label>

                      <div className="lm-toggle-row">
                        <div>
                          <strong>Slow drift</strong>
                          <span>Subtle scene movement; paused when hidden or reduced.</span>
                        </div>
                        <Switch ariaLabel="Slow drift" checked={prefs.drift} onCheckedChange={drift => setPreferences({ drift })} />
                      </div>
                    </>
                  ) : colorMode ? (
                    <>
                      <div className="lm-settings__label-row">
                        <span>Color Dither scenes</span>
                        <span className="lm-settings__value">{customBg ? 'Custom image' : scene.name}</span>
                      </div>
                      <FollowCursorLabel>
                        <div className="lm-plates" role="radiogroup" aria-label="Color Dither scene">
                          {scenes.map(item => (
                            <FollowCursorLabelTarget key={item.id} label={item.name} className="lm-pick">
                              <button
                                type="button"
                                role="radio"
                                aria-checked={!customBg && prefs.art === item.id}
                                className="lm-platepick"
                                onClick={() => setPreferences({ art: item.id })}
                              >
                                <span className="lm-platepick__frame">
                                  <ColorDither scene={item.id} strength={prefs.ditherStrength} thumb lite motion={false} />
                                  {!customBg && prefs.art === item.id && <span className="lm-platepick__check"><Check size={11} strokeWidth={2.2} /></span>}
                                </span>
                                <span className="lm-platepick__name">{item.name}</span>
                                <span className="lm-platepick__note">{item.note}</span>
                              </button>
                            </FollowCursorLabelTarget>
                          ))}
                        </div>
                      </FollowCursorLabel>

                      <label className="lm-range">
                        <span className="lm-settings__label-row">
                          <span>Dither strength</span>
                          <span className="lm-settings__value">{prefs.ditherStrength}%</span>
                        </span>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          step={1}
                          value={prefs.ditherStrength}
                          onChange={event => setPreferences({ ditherStrength: Number(event.target.value) })}
                        />
                      </label>

                      <div className="lm-compare">
                        <div className="lm-settings__label-row">
                          <span>Compare</span>
                          <span className="lm-settings__value">Exact crop · original vs dithered</span>
                        </div>
                        <div className="lm-compare__frame">
                          <Compare
                            reducedMotion={!prefs.motion}
                            corner={12}
                            tags={['Original', 'Color Dither']}
                            ariaLabel={`Compare ${customBg ? customBg.name : scene.name} with and without Color Dither`}
                            before={
                              // eslint-disable-next-line @next/next/no-img-element
                              <img className="cmp-img" src={customBg?.src ?? scene.src} alt="" draggable={false} />
                            }
                            after={<ColorDither scene={scene.id} customSrc={customBg?.src ?? null} strength={prefs.ditherStrength} full motion={false} />}
                          />
                        </div>
                      </div>

                      <div className="lm-toggle-row">
                        <div>
                          <strong>Drift &amp; parallax</strong>
                          <span>A slow drift and 4px pointer parallax; paused when hidden.</span>
                        </div>
                        <Switch ariaLabel="Drift and parallax" checked={prefs.drift} onCheckedChange={drift => setPreferences({ drift })} />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="lm-settings__label-row">
                        <span>Dither themes</span>
                        <span className="lm-settings__value">{customBg ? 'Custom image' : activePlate.name}</span>
                      </div>
                      <FollowCursorLabel>
                        <div className="lm-plates" role="radiogroup" aria-label="Background artwork">
                          {scenes.map(plate => (
                            <FollowCursorLabelTarget key={plate.id} label={plate.name} className="lm-pick">
                              <button
                                type="button"
                                role="radio"
                                aria-checked={!customBg && prefs.art === plate.id}
                                className="lm-platepick"
                                onClick={() => setPreferences({ art: plate.id })}
                              >
                                <span className="lm-platepick__frame">
                                  <Plate plate={plate.id} finish={prefs.material} accent={ember} intensity={prefs.intensity} thumb motion={false} lite />
                                  {!customBg && prefs.art === plate.id && <span className="lm-platepick__check"><Check size={11} strokeWidth={2.2} /></span>}
                                </span>
                                <span className="lm-platepick__name">{plate.name}</span>
                                <span className="lm-platepick__note">{plate.note}</span>
                              </button>
                            </FollowCursorLabelTarget>
                          ))}
                        </div>
                      </FollowCursorLabel>

                      <div className="lm-compare">
                        <div className="lm-settings__label-row">
                          <span>Compare</span>
                          <span className="lm-settings__value">Exact crop · original vs dithered</span>
                        </div>
                        <div className="lm-compare__frame">
                          <Compare
                            reducedMotion={!prefs.motion}
                            corner={12}
                            tags={['Original', prefs.material === 'dither-amoled' ? 'Dither AMOLED' : 'Dither']}
                            ariaLabel={`Compare ${customBg ? customBg.name : activePlate.name} with and without dithering`}
                            before={
                              // eslint-disable-next-line @next/next/no-img-element
                              <img className="cmp-img" src={customBg?.src ?? activePlate.src} alt="" draggable={false} />
                            }
                            after={
                              <Plate
                                plate={activePlate.id}
                                finish={prefs.material}
                                accent={ember}
                                intensity={prefs.intensity}
                                customSrc={customBg?.src ?? null}
                                exact
                                motion={false}
                              />
                            }
                          />
                        </div>
                      </div>

                      <div className="lm-toggle-row">
                        <div><strong>Decorative pen</strong><span>Hide the pen without changing your dither scene.</span></div>
                        <Switch ariaLabel="Decorative pen" checked={prefs.showPen} onCheckedChange={showPen => setPreferences({ showPen })} />
                      </div>

                      <label className="lm-range">
                        <span className="lm-settings__label-row">
                          <span>Lamplight</span>
                          <span className="lm-settings__value">{prefs.intensity}%</span>
                        </span>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          step={1}
                          value={prefs.intensity}
                          onChange={event => setPreferences({ intensity: Number(event.target.value) })}
                        />
                      </label>
                    </>
                  )}

                  <div className="lm-custom-bg">
                    <div className="lm-settings__label-row">
                      <span>Custom background image</span>
                      <span className="lm-settings__value">{customBg ? 'Active' : 'Optional'}</span>
                    </div>
                    <div className="lm-custom-bg__box">
                      <div className="lm-custom-bg__preview" aria-hidden="true">
                        {customBg ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={customBg.src} alt="" />
                        ) : (
                          <ImagePlus size={18} strokeWidth={1.5} />
                        )}
                      </div>
                      <div className="lm-custom-bg__body">
                        <strong>{customBg ? customBg.name : 'Use your own artwork'}</strong>
                        <span>JPG, PNG or WebP up to {CUSTOM_BACKGROUND_MAX_MB} MB · works in Full Color, Color Dither and Dither.</span>
                        <div className="lm-custom-bg__actions">
                          <button
                            type="button"
                            className="lm-btn"
                            disabled={bgBusy}
                            onClick={() => bgInputRef.current?.click()}
                          >
                            <ImagePlus size={13} strokeWidth={1.7} />
                            {bgBusy ? 'Preparing…' : customBg ? 'Replace image' : 'Upload image'}
                          </button>
                          {customBg && (
                            <button
                              type="button"
                              className="lm-btn lm-btn--quiet"
                              disabled={bgBusy}
                              onClick={handleResetCustomBg}
                            >
                              <RotateCcw size={13} strokeWidth={1.7} />
                              Reset
                            </button>
                          )}
                        </div>
                        {bgStatus && <p className="lm-custom-bg__status" role="status">{bgStatus}</p>}
                      </div>
                      <input
                        ref={bgInputRef}
                        type="file"
                        accept={CUSTOM_BACKGROUND_ACCEPT}
                        hidden
                        aria-label="Upload custom background image"
                        onChange={event => {
                          const file = event.currentTarget.files?.[0];
                          event.currentTarget.value = '';
                          if (file) void handleUploadCustomBg(file);
                        }}
                      />
                    </div>
                  </div>

                  <div className="lm-settings__label-row">
                    <span>Background ink</span>
                    <span className="lm-settings__value">{accentLabel}</span>
                  </div>
                  <div className="lm-inks" role="radiogroup" aria-label="Background ink">
                    {(Object.keys(workspaceColors) as (keyof typeof workspaceColors)[]).map(key => (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={!prefs.customColor && prefs.color === key}
                        aria-label={emberNames[key]}
                        title={emberNames[key]}
                        className="lm-inkdot"
                        style={{ '--dot': emberColors[key] } as CSSProperties}
                        onClick={() => setPreferences({ color: key, customColor: null })}
                      >
                        {!prefs.customColor && prefs.color === key && <Check size={12} strokeWidth={2.4} />}
                      </button>
                    ))}
                  </div>
                  <div className="lm-custom-hex">
                    <label className="lm-custom-hex__swatch" title="Pick any custom background ink color">
                      <input
                        type="color"
                        aria-label="Custom background ink color picker"
                        value={ember}
                        onChange={event => setPreferences({ customColor: event.currentTarget.value })}
                      />
                      <span style={{ background: ember }} aria-hidden="true" />
                    </label>
                    <input
                      type="text"
                      className="lm-custom-hex__input"
                      aria-label="Custom hex color"
                      value={hexDraft}
                      maxLength={7}
                      spellCheck={false}
                      placeholder="#E8A646"
                      onChange={event => {
                        const next = event.currentTarget.value;
                        setHexDraft(next);
                        const normalized = normalizeHexColor(next);
                        if (normalized) setPreferences({ customColor: normalized });
                      }}
                      onBlur={() => commitHexDraft(hexDraft)}
                      onKeyDown={event => {
                        if (event.key === 'Enter') commitHexDraft(hexDraft);
                      }}
                    />
                    {prefs.customColor && (
                      <button
                        type="button"
                        className="lm-btn lm-btn--quiet"
                        onClick={() => setPreferences({ customColor: null })}
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="lm-toggle-row">
                    <div>
                      <strong>Motion</strong>
                      <span>A slow drift on the artwork and spring transitions.</span>
                    </div>
                    <LiquidToggle
                      label="Motion"
                      checked={prefs.motion}
                      onCheckedChange={motionValue => setPreferences({ motion: motionValue })}
                    />
                  </div>
                  {lite && <p className="lm-settings__hint">Lite rendering is active on this device, so artwork draws with larger dots and holds still.</p>}
                </section>
              </div>
            )}

            {tab === 'workspace' && (
              <div role="tabpanel" id="lm-set-panel-workspace" aria-labelledby="lm-set-tab-workspace">
                <section className="lm-settings__group" aria-labelledby="lm-set-workspace">
                  <h3 id="lm-set-workspace">Navigation</h3>
                  <fieldset className="lm-layouts">
                    <legend>Navigation layout</legend>
                    <div className="lm-layouts__grid">
                      {layouts.map(([id, label, description]) => (
                        <label key={id} className="lm-layout-choice">
                          <input className="lm-sr" type="radio" name="navigation-layout" value={id} checked={prefs.layout === id} onChange={() => setPreferences({ layout: id })} aria-labelledby={`lm-layout-${id}`} aria-describedby={`lm-layout-description-${id}`} />
                          <span className="lm-layout-choice__preview" data-layout-preview={id} aria-hidden="true"><i /><i /><i /></span>
                          <strong id={`lm-layout-${id}`} className="lm-layout-choice__title">{label}</strong>
                          <span id={`lm-layout-description-${id}`} className="lm-layout-choice__description">{description}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {prefs.layout === 'library' && (
                    <div className="lm-toggle-row">
                      <div>
                        <strong>Compact sidebar</strong>
                        <span>Collapse the desktop sidebar to icons</span>
                      </div>
                      <Switch ariaLabel="Compact sidebar" checked={compactRail} onCheckedChange={setCompact} />
                    </div>
                  )}
                  <div className="lm-toggle-row">
                    <div>
                      <strong>Focus mode</strong>
                      <span>Hide the shell and read without chrome</span>
                    </div>
                    <Switch ariaLabel="Focus mode" checked={prefs.focus} onCheckedChange={setFocus} />
                  </div>
                </section>
              </div>
            )}

            {tab === 'ai' && (
              <div role="tabpanel" id="lm-set-panel-ai" aria-labelledby="lm-set-tab-ai">
                <section className="lm-settings__group" aria-labelledby="lm-set-ai">
                  <h3 id="lm-set-ai"><KeyRound size={13} strokeWidth={1.6} /> AI provider</h3>
                  <GlowingBorder
                    active={Boolean(provider?.configured)}
                    radius={14}
                    thickness={1.5}
                    reach={160}
                    innerGlow={0.28}
                    contentClassName="lm-gb-card"
                  >
                    <div className="lm-provider">
                      <ProviderLogo logo={provider?.logo} label={provider?.label ?? models?.activeProvider} size={26} />
                      <div>
                        <strong>{provider?.label ?? models?.activeProvider ?? 'Not configured'}</strong>
                        <span>{models?.activeModel ?? 'Choose a model'}</span>
                      </div>
                      <button type="button" className="lm-btn lm-btn--quiet" onClick={() => { onClose(); openDialog('model'); }}>
                        Switch <ChevronRight size={13} strokeWidth={1.6} />
                      </button>
                    </div>
                  </GlowingBorder>

                  <div className="lm-ai-actions">
                    <AiButton
                      variant="soft"
                      loadingLabel={['Connecting', 'Syncing catalog']}
                      doneLabel="Catalog synced"
                      errorLabel="Retry sync"
                      onClick={handleSyncModels}
                      onError={() => setSyncNote('Could not reach provider catalog')}
                    >
                      Sync models
                    </AiButton>
                    {syncNote && <span className="lm-ai-actions__note">{syncNote}</span>}
                  </div>

                  {supportsEffort ? (
                    <div className="lm-effort">
                      <div>
                        <strong>Reasoning effort</strong>
                        <span>This model supports a reasoning-effort hint. It is applied from the provider environment.</span>
                      </div>
                      <div className="lm-effort__pills" aria-label="Reasoning effort supported values">
                        {['low', 'medium', 'high'].map(level => (
                          <span key={level} className="lm-effort__pill" data-active={level === effortDefault || (effortDefault === 'default' && level === 'medium') || undefined}>{level}</span>
                        ))}
                      </div>
                      <code className="lm-effort__key">GROQ_REASONING_EFFORT={effortDefault === 'default' ? 'medium' : effortDefault}</code>
                    </div>
                  ) : null}

                  <button type="button" className="lm-settings__link" onClick={() => { onClose(); openDialog('models'); }}>
                    <Moon size={14} strokeWidth={1.6} />
                    Manage providers, keys &amp; models
                    <ChevronRight size={14} strokeWidth={1.6} />
                  </button>
                </section>

                {speechProviders.length > 0 && (
                  <section className="lm-settings__group" aria-labelledby="lm-set-speech">
                    <h3 id="lm-set-speech"><Sparkles size={13} strokeWidth={1.6} /> Speech providers</h3>
                    <ul className="lm-speech">
                      {speechProviders.map(item => (
                        <li key={item.id} className="lm-speech__item" data-configured={item.configured || undefined} title={item.label}>
                          <ProviderLogo logo={item.logo} label={item.label} size={22} />
                          <span>{item.label}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="lm-settings__hint">Official provider marks are served locally from /provider-logos.</p>
                  </section>
                )}
              </div>
            )}

            {tab === 'keys' && (
              <div role="tabpanel" id="lm-set-panel-keys" aria-labelledby="lm-set-tab-keys">
                <section className="lm-settings__group" aria-labelledby="lm-set-sound">
                  <h3 id="lm-set-sound"><Volume2 size={13} strokeWidth={1.6} /> Sound</h3>
                  <div className="lm-toggle-row">
                    <div>
                      <strong>Interface sounds</strong>
                      <span>Soft presses and ticks. Silent by default; turn on only if you want them.</span>
                    </div>
                    <Switch ariaLabel="Interface sounds" checked={prefs.sound} onCheckedChange={sound => setPreferences({ sound })} />
                  </div>
                </section>
                <section className="lm-settings__group" aria-labelledby="lm-set-keys">
                  <h3 id="lm-set-keys"><Focus size={13} strokeWidth={1.6} /> Keys</h3>
                  <dl className="lm-keys">
                    <div><dt>Search</dt><dd><kbd>⌘</kbd><kbd>K</kbd></dd></div>
                    <div><dt>Toggle sidebar</dt><dd><kbd>⌘</kbd><kbd>B</kbd></dd></div>
                    <div><dt>Send message</dt><dd><kbd>↵</kbd></dd></div>
                    <div><dt>New line</dt><dd><kbd>⇧</kbd><kbd>↵</kbd></dd></div>
                    <div><dt>Close panel</dt><dd><kbd>esc</kbd></dd></div>
                  </dl>
                </section>
              </div>
            )}
          </div>
        </aside>
      </MotionConfig>
    </div>
  );
}
