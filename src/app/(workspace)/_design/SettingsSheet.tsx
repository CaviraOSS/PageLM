'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, ChevronRight, Focus, KeyRound, Monitor, Moon, SlidersHorizontal, X } from 'lucide-react';
import { emberColors, emberNames, layouts, useWorkspace, workspaceColors } from '../_components/WorkspaceProvider';
import { plates } from './art';
import Plate from './Plate';
import { Switch } from '../_components/ui-kit/components/motion/switch';
import './settings.css';

type ModelSummary = {
  activeProvider?: string;
  activeModel?: string;
  providers?: { id: string; label?: string; configured?: boolean; logo?: string }[];
};

export default function SettingsSheet({ open, showLayout, onClose }: { open: boolean; showLayout: boolean; onClose: () => void }) {
  const { prefs, setPreferences, setFocus, openDialog, lite } = useWorkspace();
  const [models, setModels] = useState<ModelSummary | null>(null);
  const [compactRail, setCompactRail] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('button, input')?.focus());
    try { setCompactRail(localStorage.getItem('pagelm-rail-compact') === '1'); } catch {}
    let cancelled = false;
    void fetch('/api/v1/models', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!cancelled && data?.data) setModels(data.data as ModelSummary); })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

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
  }, [open, showLayout]);

  if (!open) return null;

  const ember = emberColors[prefs.color];
  const provider = models?.providers?.find(item => item.id === models.activeProvider);

  function setCompact(next: boolean) {
    setCompactRail(next);
    try { localStorage.setItem('pagelm-rail-compact', next ? '1' : '0'); } catch {}
    window.dispatchEvent(new Event('pagelm-rail'));
  }

  return (
    <div className="lm-settings" role="dialog" aria-modal="true" aria-label="Settings">
      <button type="button" className="lm-settings__scrim" aria-label="Close settings" onClick={onClose} />
      <aside className="lm-settings__panel" ref={panel}>
        <header className="lm-settings__head">
          <h2>Settings</h2>
          <button type="button" className="lm-iconbtn" aria-label="Close settings" onClick={onClose}>
            <X size={17} strokeWidth={1.6} />
          </button>
        </header>

        <div className="lm-settings__scroll">
          <section className="lm-settings__group" aria-labelledby="lm-set-atmosphere">
            <h3 id="lm-set-atmosphere"><SlidersHorizontal size={13} strokeWidth={1.6} /> Atmosphere</h3>

            <div className="lm-settings__label-row">
              <span>Dither themes</span>
              <span className="lm-settings__value">{plates.find(plate => plate.id === prefs.art)?.name}</span>
            </div>
            <div className="lm-plates" role="radiogroup" aria-label="Background artwork">
              {plates.map(plate => (
                <button
                  key={plate.id}
                  type="button"
                  role="radio"
                  aria-checked={prefs.art === plate.id}
                  className="lm-platepick"
                  onClick={() => setPreferences({ art: plate.id })}
                >
                  <span className="lm-platepick__frame">
                    <Plate plate={plate.id} finish={prefs.material} accent={ember} intensity={prefs.intensity} thumb motion={false} lite />
                    {prefs.art === plate.id && <span className="lm-platepick__check"><Check size={11} strokeWidth={2.2} /></span>}
                  </span>
                  <span className="lm-platepick__name">{plate.name}</span>
                  <span className="lm-platepick__note">{plate.note}</span>
                </button>
              ))}
            </div>

            <div className="lm-toggle-row">
              <div><strong>Decorative pen</strong><span>Hide the pen without changing your dither scene.</span></div>
              <Switch ariaLabel="Decorative pen" checked={prefs.showPen} onCheckedChange={showPen => setPreferences({ showPen })} />
            </div>

            <div className="lm-settings__label-row">
              <span>Finish</span>
            </div>
            <div className="lm-segment" role="radiogroup" aria-label="Dither finish">
              <button type="button" role="radio" aria-checked={prefs.material === 'dither'} className="lm-segment__item" onClick={() => setPreferences({ material: 'dither' })}>
                <span className="lm-segment__swatch lm-segment__swatch--warm" aria-hidden="true" />
                Dither
              </button>
              <button type="button" role="radio" aria-checked={prefs.material === 'dither-amoled'} className="lm-segment__item" onClick={() => setPreferences({ material: 'dither-amoled' })}>
                <span className="lm-segment__swatch lm-segment__swatch--cool" aria-hidden="true" />
                Dither AMOLED
              </button>
            </div>

            <div className="lm-settings__label-row">
              <span>Ink</span>
              <span className="lm-settings__value">{emberNames[prefs.color]}</span>
            </div>
            <div className="lm-inks" role="radiogroup" aria-label="Accent ink">
              {(Object.keys(workspaceColors) as (keyof typeof workspaceColors)[]).map(key => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={prefs.color === key}
                  aria-label={emberNames[key]}
                  title={emberNames[key]}
                  className="lm-inkdot"
                  style={{ '--dot': emberColors[key] } as CSSProperties}
                  onClick={() => setPreferences({ color: key })}
                >
                  {prefs.color === key && <Check size={12} strokeWidth={2.4} />}
                </button>
              ))}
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

            <div className="lm-toggle-row">
              <div>
                <strong>Motion</strong>
                <span>A slow drift on the plate artwork</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.motion}
                aria-label="Motion"
                className="lm-switch"
                onClick={() => setPreferences({ motion: !prefs.motion })}
              >
                <span />
              </button>
            </div>
            {lite && <p className="lm-settings__hint">Lite rendering is active on this device, so plates draw with larger dots and hold still.</p>}
          </section>

          <section className="lm-settings__group" aria-labelledby="lm-set-workspace">
            <h3 id="lm-set-workspace"><Monitor size={13} strokeWidth={1.6} /> Workspace</h3>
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
                <button type="button" role="switch" aria-checked={compactRail} aria-label="Compact sidebar" className="lm-switch" onClick={() => setCompact(!compactRail)}>
                  <span />
                </button>
              </div>
            )}
            <div className="lm-toggle-row">
              <div>
                <strong>Focus mode</strong>
                <span>Hide the shell and read without chrome</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.focus}
                aria-label="Focus mode"
                className="lm-switch"
                onClick={() => setFocus(!prefs.focus)}
              >
                <span />
              </button>
            </div>
          </section>

          <section className="lm-settings__group" aria-labelledby="lm-set-ai">
            <h3 id="lm-set-ai"><KeyRound size={13} strokeWidth={1.6} /> AI providers</h3>
            <div className="lm-provider">
              {provider?.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={provider.logo} alt="" width={26} height={26} />
              )}
              <div>
                <strong>{provider?.label ?? models?.activeProvider ?? 'Not configured'}</strong>
                <span>{models?.activeModel ?? 'Choose a model'}</span>
              </div>
              <button type="button" className="lm-btn lm-btn--quiet" onClick={() => { onClose(); openDialog('model'); }}>
                Switch <ChevronRight size={13} strokeWidth={1.6} />
              </button>
            </div>
            <button type="button" className="lm-settings__link" onClick={() => { onClose(); openDialog('models'); }}>
              <Moon size={14} strokeWidth={1.6} />
              Manage providers, keys & models
              <ChevronRight size={14} strokeWidth={1.6} />
            </button>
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
      </aside>
    </div>
  );
}
