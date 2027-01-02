'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';
import { Icon, Mark } from '../Icon';
import {
  emberColors,
  emberNames,
  layouts,
  normalizeHexColor,
  resolveAccentHex,
  resolveAccentLabel,
  workspaceColors,
  type Preferences,
} from '../WorkspaceProvider';
import type { BackgroundFinish } from '../background-mode';
import BackgroundStage from '../../_design/BackgroundStage';
import Plate from '../../_design/Plate';
import ColorDither from '../../_design/ColorDither';
import FullColorScene from '../../_design/FullColorScene';
import { colorScenes, plates } from '../../_design/art';
import {
  CUSTOM_BACKGROUND_ACCEPT,
  CUSTOM_BACKGROUND_MAX_MB,
  prepareCustomBackground,
  saveCustomBackground,
  useCustomBackground,
} from '../../_design/custom-background';
import { Switch } from '../ui-kit/components/motion/switch';
import { RangeSlider } from '../ui-kit/components/motion/range-slider';
import { Card } from '../ui-kit/components/motion/card';
import { RadioGroup, RadioGroupItem } from '../ui-kit/components/motion/radio';
import {
  ColorSelector,
  ColorSelectorItem,
  ColorSelectorLabel,
  ColorSelectorList,
} from '../ui-kit/components/motion/color-selector';
import ImageCompare from './ImageCompare';

const backdropPresets: readonly {
  id: BackgroundFinish;
  name: string;
  description: string;
}[] = [
  { id: 'dither', name: 'Dither', description: 'Warm ink finish (default)' },
  { id: 'dither-amoled', name: 'Dither AMOLED', description: 'Pure black, fine pattern' },
  { id: 'color-dither', name: 'Color Dither', description: 'Painted scenes into black' },
  { id: 'full-color', name: 'Full Color', description: 'Clean scenic art, no dither' },
];

const miniNav = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'chat', label: 'Chat', icon: 'learn' },
  { id: 'library', label: 'Sources', icon: 'library' },
  { id: 'notes', label: 'SmartNotes', icon: 'notes' },
  { id: 'studio', label: 'Studio', icon: 'studio' },
] as const;

export default function StyleStudio({
  prefs,
  setPreferences,
  reduce,
}: {
  prefs: Preferences;
  setPreferences: (patch: Partial<Preferences>) => void;
  reduce: boolean;
}) {
  const customBg = useCustomBackground();
  const [nav, setNav] = useState<string>('home');
  const [bgBusy, setBgBusy] = useState(false);
  const [bgStatus, setBgStatus] = useState('');
  const [hexDraft, setHexDraft] = useState(() => resolveAccentHex(prefs).toUpperCase());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  const activePreset: BackgroundFinish = prefs.backdrop;
  const fullColorMode = activePreset === 'full-color';
  const colorDitherMode = activePreset === 'color-dither';
  const scenicMode = fullColorMode || colorDitherMode;
  const presetMeta = backdropPresets.find(entry => entry.id === activePreset) ?? backdropPresets[0];

  const palette = Object.keys(workspaceColors) as (keyof typeof workspaceColors)[];
  const accentHex = resolveAccentHex(prefs);
  const accentLabel = resolveAccentLabel(prefs);

  useEffect(() => {
    setHexDraft(accentHex.toUpperCase());
  }, [accentHex]);

  useEffect(() => () => uploadAbortRef.current?.abort(), []);

  const applyPreset = (value: string) => {
    setPreferences({ backdrop: value as BackgroundFinish });
  };

  const handleUpload = async (file: File) => {
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setBgBusy(true);
    setBgStatus('');
    try {
      const prepared = await prepareCustomBackground(file, controller.signal);
      if (!controller.signal.aborted) {
        saveCustomBackground(prepared);
        setBgStatus(`Custom image saved (${prepared.name}).`);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setBgStatus(error instanceof Error ? error.message : 'Could not prepare this image.');
      }
    } finally {
      if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
      if (!controller.signal.aborted) setBgBusy(false);
    }
  };

  const handleResetImage = () => {
    uploadAbortRef.current?.abort();
    try {
      saveCustomBackground(null);
      setBgStatus('Restored built-in scene artwork.');
    } catch (error) {
      setBgStatus(error instanceof Error ? error.message : 'Could not reset custom image.');
    }
  };

  const commitHex = (raw: string) => {
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      setPreferences({ customColor: normalized });
      setHexDraft(normalized.toUpperCase());
    }
  };

  return (
    <section className="ob-style" aria-label="Personalise PageLM">
      <header className="ob-style-head">
        <p className="ob-kicker">Make it yours</p>
        <h1 className="ob-title">Set the light.</h1>
        <p className="ob-lede">Every change lands in the live miniature workspace immediately and stays adjustable in Settings → Appearance.</p>
      </header>

      <div className="ob-style-grid">
        <div
          className="ob-mini"
          data-backdrop={activePreset}
          data-motion={prefs.motion ? 'on' : 'off'}
        >
          <div className="ob-mini-bg" data-finish={activePreset} aria-hidden="true">
            <BackgroundStage
              backdrop={activePreset}
              art={prefs.art}
              colorScene={prefs.colorScene}
              accentHex={accentHex}
              intensity={prefs.intensity}
              ditherStrength={prefs.ditherStrength}
              drift={prefs.drift}
              motion={prefs.motion && !reduce}
              lite={reduce}
              showPen={prefs.showPen && !scenicMode}
              quiet={!fullColorMode && !colorDitherMode}
              customSrc={customBg?.src ?? null}
            />
          </div>
          <div className="ob-mini-window">
            <header className="ob-mini-bar">
              <span className="ob-mini-dots" aria-hidden="true"><i /><i /><i /></span>
              <span className="ob-mini-brand"><Mark size={13} />PageLM</span>
              <span className="ob-mini-live" style={{ background: accentHex }} aria-hidden="true" />
            </header>
            <aside className="ob-mini-rail" aria-label="Workspace navigation">
              <nav>
                {miniNav.map(entry => {
                  const selected = nav === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className="ob-mini-nav"
                      data-active={selected ? 'true' : 'false'}
                      aria-label={entry.label}
                      aria-pressed={selected}
                      onClick={() => setNav(entry.id)}
                    >
                      {selected && (prefs.motion && !reduce
                        ? <motion.span layoutId="ob-mini-pill" className="ob-mini-pill" transition={{ type: 'spring', stiffness: 300, damping: 28 }} />
                        : <span className="ob-mini-pill" />)}
                      <Icon name={entry.icon} size={15} />
                      <em>{entry.label}</em>
                    </button>
                  );
                })}
              </nav>
            </aside>
            <div className="ob-mini-main">
              <p className="ob-mini-greet">Biology notes · Lecture 4</p>
              <h3>Why does the Calvin cycle need ATP?</h3>
              <p className="ob-mini-answer">The light reactions produce ATP and NADPH. The Calvin cycle spends both to build sugars in the stroma.</p>
              <div className="ob-mini-composer">
                <Icon name="plus" size={13} />
                <span>Ask your notes…</span>
                <span className="ob-mini-send"><Icon name="send" size={12} /></span>
              </div>
              <div className="ob-mini-chips" aria-hidden="true">
                <span><Icon name="notes" size={12} />SmartNotes</span>
                <span><Icon name="card" size={12} />Flashcards</span>
                <span><Icon name="audio" size={12} />Podcast</span>
              </div>
            </div>
          </div>
          <div className="ob-mini-caption">
            <b><i className="ob-mini-dot" style={{ background: accentHex }} aria-hidden="true" />{accentLabel} ink</b>
            <span>·</span>
            <b>{presetMeta.name}</b>
            {customBg && <><span>·</span><b>Custom photo</b></>}
            <span>·</span>
            <b>Motion {prefs.motion ? 'on' : 'reduced'}</b>
          </div>
        </div>

        <div className="ob-prefs">
          <section className="ob-pref" aria-label="Backdrop">
            <div className="ob-pref-head">
              <strong>Backdrop</strong>
              <small>Choose Dither (default), pure-black Dither AMOLED, Color Dither, or Full Color with zero dither overlay.</small>
            </div>
            <RadioGroup
              value={activePreset}
              onValueChange={applyPreset}
              orientation="horizontal"
              aria-label="Backdrop"
              className="ob-theme-grid"
            >
              {backdropPresets.map(entry => (
                <Card
                  key={entry.id}
                  interactive
                  selected={activePreset === entry.id}
                  className="ob-theme-card"
                  onClick={() => applyPreset(entry.id)}
                >
                  <span
                    className="ob-theme-swatch"
                    data-preset={entry.id}
                    aria-hidden="true"
                  >
                    {entry.id === 'full-color' ? (
                      <FullColorScene scene={prefs.colorScene} customSrc={customBg?.src ?? null} thumb motion={false} />
                    ) : entry.id === 'color-dither' ? (
                      <ColorDither scene={prefs.colorScene} customSrc={customBg?.src ?? null} strength={prefs.ditherStrength} thumb lite motion={false} />
                    ) : (
                      <Plate plate={prefs.art} finish={entry.id} accent={accentHex} customSrc={customBg?.src ?? null} intensity={prefs.intensity} motion={false} thumb lite />
                    )}
                  </span>
                  <RadioGroupItem value={entry.id} label={entry.name} description={entry.description} />
                </Card>
              ))}
            </RadioGroup>
          </section>

          <section className="ob-pref" aria-label="Background ink">
            <div className="ob-pref-head">
              <strong>Background ink</strong>
              <small>Colors the background layer only — cards, sidebar, and active chats stay pure AMOLED dark.</small>
            </div>
            <ColorSelector
              value={prefs.customColor ? '' : prefs.color}
              onValueChange={value => setPreferences({ color: value as keyof typeof workspaceColors, customColor: null })}
              name="ob-accent"
            >
              <ColorSelectorLabel className="sr-only">Background ink colour</ColorSelectorLabel>
              <ColorSelectorList>
                {palette.map(id => (
                  <ColorSelectorItem
                    key={id}
                    value={id}
                    color={emberColors[id]}
                    label={emberNames[id]}
                    className="size-8"
                  />
                ))}
              </ColorSelectorList>
            </ColorSelector>
            <div className="ob-hex-row">
              <label className="ob-hex-swatch" title="Pick any custom hex color">
                <input
                  type="color"
                  aria-label="Custom accent color picker"
                  value={accentHex}
                  onChange={event => setPreferences({ customColor: event.currentTarget.value })}
                />
                <span style={{ background: accentHex }} aria-hidden="true" />
              </label>
              <input
                type="text"
                className="ob-hex-input"
                aria-label="Custom accent hex"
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
                onBlur={() => commitHex(hexDraft)}
                onKeyDown={event => {
                  if (event.key === 'Enter') commitHex(hexDraft);
                }}
              />
              <span className="ob-hex-note">{prefs.customColor ? 'Custom hex' : emberNames[prefs.color]}</span>
              {prefs.customColor && (
                <button
                  type="button"
                  className="ob-inline-btn"
                  onClick={() => setPreferences({ customColor: null })}
                >
                  Reset
                </button>
              )}
            </div>
          </section>

          <section className="ob-pref" aria-label="Custom background image">
            <div className="ob-pref-head">
              <strong>Custom background image</strong>
              <small>Upload a JPG, PNG, or WebP (up to {CUSTOM_BACKGROUND_MAX_MB} MB). Stored locally and works in Full Color, Color Dither, and Dither.</small>
            </div>
            <div className="ob-upload-box">
              <div className="ob-upload-preview" aria-hidden="true">
                {customBg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={customBg.src} alt="" />
                ) : (
                  <ImagePlus size={18} strokeWidth={1.5} />
                )}
              </div>
              <div className="ob-upload-body">
                <strong>{customBg ? customBg.name : 'Using built-in scene artwork'}</strong>
                <div className="ob-upload-actions">
                  <button
                    type="button"
                    className="ob-inline-btn ob-inline-btn--primary"
                    disabled={bgBusy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus size={13} strokeWidth={1.7} />
                    {bgBusy ? 'Preparing…' : customBg ? 'Replace image' : 'Upload image'}
                  </button>
                  {customBg && (
                    <button
                      type="button"
                      className="ob-inline-btn"
                      disabled={bgBusy}
                      onClick={handleResetImage}
                    >
                      <RotateCcw size={13} strokeWidth={1.7} />
                      Reset
                    </button>
                  )}
                </div>
                {bgStatus && <p className="ob-upload-status" role="status">{bgStatus}</p>}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={CUSTOM_BACKGROUND_ACCEPT}
                hidden
                aria-label="Upload custom background image"
                onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void handleUpload(file);
                }}
              />
            </div>
          </section>

          <section className="ob-pref" aria-label="Scene">
            <div className="ob-pref-head">
              <strong>Background scene</strong>
              <small>
                {scenicMode
                  ? 'Pick one of four full-color painted scenes.'
                  : 'Pick the engraved artwork behind the dither.'}
              </small>
            </div>
            {scenicMode ? (
              <RadioGroup
                value={prefs.colorScene}
                onValueChange={value => setPreferences({ colorScene: value as Preferences['colorScene'] })}
                orientation="horizontal"
                aria-label="Scenic background"
                className="ob-scene-grid ob-scene-grid--two"
              >
                {colorScenes.map(scene => (
                  <Card
                    key={scene.id}
                    interactive
                    selected={!customBg && prefs.colorScene === scene.id}
                    className="ob-scene-card"
                    onClick={() => setPreferences({ colorScene: scene.id })}
                  >
                    <span className="relative block h-14 overflow-hidden rounded-lg border border-white/10" aria-hidden="true">
                      {fullColorMode ? (
                        <FullColorScene scene={scene.id} thumb motion={false} />
                      ) : (
                        <ColorDither scene={scene.id} strength={prefs.ditherStrength} thumb motion={false} lite />
                      )}
                    </span>
                    <RadioGroupItem value={scene.id} label={scene.name} description={scene.note} />
                  </Card>
                ))}
              </RadioGroup>
            ) : (
              <RadioGroup
                value={prefs.art}
                onValueChange={value => setPreferences({ art: value as Preferences['art'] })}
                orientation="horizontal"
                aria-label="Scene"
                className="ob-scene-grid"
              >
                {plates.map(plate => (
                  <Card
                    key={plate.id}
                    interactive
                    selected={!customBg && prefs.art === plate.id}
                    className="ob-scene-card"
                    onClick={() => setPreferences({ art: plate.id })}
                  >
                    <span className="relative block h-12 overflow-hidden rounded-lg border border-white/10" aria-hidden="true">
                      <Plate plate={plate.id} finish={prefs.material} accent={accentHex} intensity={prefs.intensity} thumb motion={false} lite />
                    </span>
                    <RadioGroupItem value={plate.id} label={plate.name} description={plate.note} />
                  </Card>
                ))}
              </RadioGroup>
            )}
          </section>

          <section className="ob-pref ob-pref--row" aria-label="Motion">
            <div className="ob-pref-head">
              <strong>Interface motion</strong>
              <small>Springs on navigation, dialogs, and slow background drift.</small>
            </div>
            <Switch checked={prefs.motion} onCheckedChange={motion => setPreferences({ motion })} ariaLabel="Interface motion" />
          </section>

          <details className="ob-pref ob-more">
            <summary>
              <span>More options</span>
              <small>Intensity, pen, layout and rendering</small>
            </summary>
            <div className="ob-more-body">
              {colorDitherMode ? (
                <section aria-label="Dither strength">
                  <span className="ob-pref-row">
                    <strong>Dither strength</strong>
                    <output className="tabular-nums">{prefs.ditherStrength}%</output>
                  </span>
                  <RangeSlider
                    value={prefs.ditherStrength}
                    min={10}
                    max={100}
                    step={1}
                    showTicks={false}
                    aria-label="Dither strength"
                    formatValueText={value => `${value}%`}
                    onValueChange={ditherStrength => setPreferences({ ditherStrength })}
                    className="!h-7 !rounded-md !bg-white/5"
                  />
                </section>
              ) : !fullColorMode ? (
                <>
                  <section aria-label="Lamplight intensity">
                    <span className="ob-pref-row">
                      <strong>Lamplight intensity</strong>
                      <output className="tabular-nums">{prefs.intensity}%</output>
                    </span>
                    <RangeSlider
                      value={prefs.intensity}
                      min={10}
                      max={100}
                      step={1}
                      showTicks={false}
                      aria-label="Lamplight intensity"
                      formatValueText={value => `${value}%`}
                      onValueChange={intensity => setPreferences({ intensity })}
                      className="!h-7 !rounded-md !bg-white/5"
                    />
                  </section>
                  <section className="ob-pref ob-pref--row" aria-label="Decorative pen">
                    <div className="ob-pref-head">
                      <strong>Decorative pen</strong>
                      <small>Hide the pen without changing the scene.</small>
                    </div>
                    <Switch ariaLabel="Decorative pen" checked={prefs.showPen} onCheckedChange={showPen => setPreferences({ showPen })} />
                  </section>
                </>
              ) : null}
              <section aria-label="Workspace layout">
                <div className="ob-pref-head"><strong>Workspace layout</strong><small>Choose the navigation shape to start with.</small></div>
                <RadioGroup
                  value={prefs.layout}
                  onValueChange={value => setPreferences({ layout: value as Preferences['layout'] })}
                  orientation="horizontal"
                  aria-label="Workspace layout"
                  className="grid grid-cols-2 gap-x-3 gap-y-2"
                >
                  {layouts.map(([id, label, description]) => (
                    <RadioGroupItem key={id} value={id} label={label} description={description} className="rounded-md px-2 py-2 hover:bg-white/5" />
                  ))}
                </RadioGroup>
              </section>
              <section aria-label="Rendering preference">
                <div className="ob-pref-head"><strong>Rendering</strong><small>Automatic adapts to this device.</small></div>
                <RadioGroup
                  value={prefs.performance}
                  onValueChange={value => setPreferences({ performance: value as Preferences['performance'] })}
                  orientation="horizontal"
                  aria-label="Rendering preference"
                  className="grid grid-cols-1 gap-1 sm:grid-cols-3"
                >
                  {(['auto', 'full', 'lite'] as const).map(value => (
                    <RadioGroupItem
                      key={value}
                      value={value}
                      label={value === 'auto' ? 'Automatic' : value === 'full' ? 'Full detail' : 'Lite'}
                      description={value === 'auto' ? 'Device-aware' : value === 'full' ? 'Fine grain' : 'Lower GPU use'}
                      className="rounded-md px-2 py-2 hover:bg-white/5"
                    />
                  ))}
                </RadioGroup>
              </section>
            </div>
          </details>
        </div>
      </div>

      <ImageCompare
        plate={prefs.art}
        colorScene={prefs.colorScene}
        finish={activePreset}
        finishLabel={presetMeta.name}
        accent={accentHex}
        intensity={prefs.intensity}
        ditherStrength={prefs.ditherStrength}
        customSrc={customBg?.src ?? null}
        showPen={false}
        reduce={reduce}
      />
    </section>
  );
}
