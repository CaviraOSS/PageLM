'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight, BookOpen, Check, ChevronRight, Clock3, FileText, Home as HomeIcon, Layers, RotateCcw, Search, Settings2, Sparkles, X,
} from 'lucide-react';
import { workspace_asset_version } from '../_runtime/assets.generated';
import { emberColors, emberNames, layouts, useWorkspace, workspaceColors } from '../_components/WorkspaceProvider';
import { RangeSlider } from '../_components/ui-kit/components/motion/range-slider';
import { Select } from '../_components/ui-kit/components/wensity/select';
import { plates } from './art';
import Plate from './Plate';
import { Mark } from './Mark';
import './onboarding.css';

const storageKey = 'pagelm-onboarding-v2';
// Phase 0 idle → 1 source attached → 2 question typed → 3 sent → 4 answer → 5 citation → 6 outputs.
const DEMO_STEPS = [700, 1600, 3000, 4000, 4600, 6300, 7500] as const;

const DEMO_SOURCES = [
  { name: 'Photosynthesis — Lecture 4', meta: 'PDF · 6 pages', active: true },
  { name: 'Campbell — Chapter 8', meta: 'PDF · 42 pages', active: false },
  { name: 'Lab notes — chloroplasts', meta: 'Markdown · 640 words', active: false },
] as const;

function useOnboardingFlag() {
  const [state, setState] = useState<'hidden' | 'shown'>('hidden');
  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(storageKey) === 'done'; } catch {}
    if (!seen) setState('shown');
  }, []);
  return [state, setState] as const;
}

export function shouldOfferOnboarding() {
  try { return localStorage.getItem(storageKey) !== 'done'; } catch { return false; }
}

export default function Onboarding() {
  const { prefs, setPreferences, lite } = useWorkspace();
  const [state, setState] = useOnboardingFlag();
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [phase, setPhase] = useState(-1);
  const [replay, setReplay] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const finish = useCallback(() => {
    try { localStorage.setItem(storageKey, 'done'); } catch {}
    setLeaving(true);
    setTimeout(() => setState('hidden'), reduced.current ? 0 : 520);
  }, [setState]);

  useEffect(() => {
    if (state !== 'shown') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); finish(); }
      else if (event.key === 'ArrowRight' && step < 3) { event.preventDefault(); setStep(value => value + 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, step, finish]);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (state !== 'shown' || step !== 1) { setPhase(-1); return; }
    if (reduced.current) { setPhase(DEMO_STEPS.length - 1); return; }
    DEMO_STEPS.forEach((delay, index) => {
      timers.current.push(setTimeout(() => setPhase(index), delay));
    });
    return () => { timers.current.forEach(clearTimeout); timers.current = []; };
  }, [state, step, replay]);

  if (state !== 'shown') return null;

  const ember = emberColors[prefs.color];
  const reached = (value: number) => phase >= value;
  const stepClass = (value: number) => (value === phase ? ' is-in' : '');

  return (
    <div className={`lm-onboard${leaving ? ' lm-onboard--leaving' : ''}`} role="dialog" aria-modal="true" aria-label="Welcome to PageLM">
      <link rel="stylesheet" href={`/assets/workspace/vendor/studio-ui.css?v=${workspace_asset_version}`} />
      <div className="lm-onboard__art" aria-hidden="true">
        <Plate
          plate={prefs.art}
          finish={prefs.material}
          accent={ember}
          intensity={Math.max(prefs.intensity, 72)}
          motion={prefs.motion && !lite && !leaving}
          lite={lite}
        />
        <div className="lm-onboard__fade" />
      </div>

      <header className="lm-onboard__chrome">
        <span className="lm-onboard__brand"><Mark size={18} /> PageLM</span>
        <nav className="lm-onboard__steps" aria-label="Introduction">
          {['Welcome', 'A look inside', 'Make it yours', 'Begin'].map((label, index) => (
            <button
              key={label}
              type="button"
              className={index === step ? 'is-current' : index < step ? 'is-past' : ''}
              aria-current={index === step ? 'step' : undefined}
              onClick={() => setStep(index)}
            >
              {label}
            </button>
          ))}
        </nav>
        <button type="button" className="lm-onboard__skip" onClick={finish}>
          Skip <X size={13} strokeWidth={1.6} />
        </button>
      </header>

      {step === 0 && (
        <section className="lm-onboard__stage lm-onboard__welcome" key="welcome">
          <div className="lm-onboard__column">
            <h1 className="lm-onboard__title">
              <span>Read deeply.</span>
              <span>Ask freely.</span>
              <span className="lm-onboard__title-soft">Keep what you learn.</span>
            </h1>
            <p className="lm-onboard__lede">
              PageLM answers from the sources you bring, cites the page it found it on, then shapes the answer into notes,
              cards and practice — all inside one workspace.
            </p>
            <div className="lm-onboard__actions">
              <button type="button" className="lm-cta" onClick={() => setStep(1)}>
                See it work <ArrowRight size={15} strokeWidth={1.8} />
              </button>
              <button type="button" className="lm-ghost" onClick={finish}>Go straight to the workspace</button>
            </div>
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="lm-onboard__stage lm-onboard__demo" key="demo">
          <div className="lm-onboard__column lm-onboard__column--wide">
            <div className="lm-onboard__heading">
              <h2>One question, grounded in your material.</h2>
              <p>A sample session — your own sources replace the document.</p>
            </div>

            <div className="lm-demo" data-phase={phase}>
              <div className="lm-demo__chrome">
                <span className="lm-demo__crumbs">
                  <Mark size={13} />
                  <span>Biology notes</span>
                  <ChevronRight size={12} strokeWidth={1.6} />
                  <strong>Photosynthesis</strong>
                </span>
                <span className="lm-demo__tabs" aria-hidden="true">
                  <em className="is-on">Session</em>
                  <em>Sources</em>
                  <em>Studio</em>
                </span>
                <span className={`lm-demo__status${phase === 3 ? ' is-reading' : ''}`}>
                  {phase === 3 ? (
                    <><span className="lm-demo__type" aria-hidden="true"><i /><i /><i /></span> Reading page 12 of Lecture 4</>
                  ) : (
                    '3 sources · 1 notebook'
                  )}
                </span>
              </div>

              <div className="lm-demo__body">
                <aside className="lm-demo__sources" aria-hidden="true">
                  <p className="lm-demo__col-label">Sources</p>
                  <ul className="lm-demo__sourcelist">
                    {DEMO_SOURCES.map(source => (
                      <li key={source.name} className={source.active ? 'is-active' : ''}>
                        <FileText size={13} strokeWidth={1.6} />
                        <span>
                          <strong>{source.name}</strong>
                          <em>{source.meta}</em>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="lm-demo__page">
                    <div className="lm-demo__page-head">
                      <span>Lecture 4</span>
                      <span>p. 12</span>
                    </div>
                    <p>Within the thylakoid membrane, photosystems II and I drive a chain of electron transfers.</p>
                    <p className={`lm-demo__page-hit${reached(5) ? ' is-cited' : ''}`}>
                      Each turn of the Calvin cycle consumes three ATP and two NADPH per CO₂ fixed, so the stroma
                      depends on the light reactions twice over.
                    </p>
                    <p>RuBP is regenerated in the final step, readying the cycle for another turn.</p>
                  </div>
                </aside>

                <div className="lm-demo__thread" aria-hidden="true">
                  <div className={`lm-demo__question${reached(3) ? ' is-in' : ''}`}>
                    Why does the Calvin cycle need ATP from the light reactions?
                  </div>

                  <article className={`lm-demo__answer${reached(4) ? ' is-in' : ''}`}>
                    <header><Mark size={13} /> PageLM</header>
                    <p className="lm-demo__a1">
                      The light reactions convert photon energy into two portable currencies — <strong>ATP</strong> and{' '}
                      <strong>NADPH</strong> — on the thylakoid membrane. The Calvin cycle spends both in the stroma to fix
                      carbon dioxide into sugar.
                    </p>
                    <p className="lm-demo__a2">
                      ATP is required where energy has to be pushed uphill:
                    </p>
                    <ul className="lm-demo__a3">
                      <li>Phosphorylation of 3-phosphoglycerate into 1,3-bisphosphoglycerate <cite>1</cite></li>
                      <li>Regeneration of ribulose-1,5-bisphosphate so the cycle can run again <cite>1</cite></li>
                    </ul>
                    <div className={`lm-demo__cites${reached(5) ? ' is-in' : ''}`}>
                      <span><em>1</em> Lecture 4 · p.12</span>
                      <span><em>2</em> Campbell · Chapter 8</span>
                    </div>
                    <div className={`lm-demo__actions${reached(5) ? ' is-in' : ''}`}>
                      <span>Copy</span>
                      <span>Listen</span>
                      <span><Layers size={12} strokeWidth={1.6} /> SmartNotes</span>
                      <span><BookOpen size={12} strokeWidth={1.6} /> Flashcards</span>
                    </div>
                  </article>
                </div>

                <aside className="lm-demo__out" aria-hidden="true">
                  <p className="lm-demo__col-label">Made from this answer</p>
                  <div className={`lm-demo__note${stepClass(6)}`}>
                    <header><BookOpen size={13} strokeWidth={1.6} /> SmartNotes</header>
                    <ol>
                      <li>Light reactions produce ATP and NADPH</li>
                      <li>Where the Calvin cycle spends ATP</li>
                      <li>RuBP regeneration closes the loop</li>
                    </ol>
                  </div>
                  <div className={`lm-demo__deck${stepClass(6)}`}>
                    <div className="lm-demo__card lm-demo__card--back">Where does the Calvin cycle take place?</div>
                    <div className="lm-demo__card lm-demo__card--front">
                      <small>Card 2 of 8</small>
                      <p>How many ATP does each turn of the cycle consume?</p>
                    </div>
                  </div>
                  <div className={`lm-demo__quiz${stepClass(6)}`}>
                    <header><Sparkles size={13} strokeWidth={1.6} /> Quiz</header>
                    <p>Which step directly spends ATP?</p>
                    <span className="is-right"><Check size={11} strokeWidth={2.2} /> RuBP regeneration</span>
                    <span>Carbon dioxide fixation</span>
                  </div>
                </aside>
              </div>

              <div className="lm-demo__composer">
                <span className={`lm-demo__chip${reached(1) ? ' is-in' : ''}`}>
                  <FileText size={12} strokeWidth={1.6} /> Lecture 4.pdf
                </span>
                {phase === 2 ? (
                  <span className="lm-demo__typed is-typing">Why does the Calvin cycle need ATP from the light reactions?</span>
                ) : !reached(2) ? (
                  <span className="lm-demo__hint">Ask about a source, or drop in a new one…</span>
                ) : (
                  <span className="lm-demo__hint">Ask a follow-up about the answer…</span>
                )}
                <span className={`lm-demo__send${phase === 2 ? ' is-ready' : ''}`}><ArrowRight size={13} strokeWidth={1.9} /></span>
              </div>
            </div>

            <div className="lm-onboard__actions lm-onboard__actions--row">
              <button type="button" className="lm-cta" onClick={() => setStep(2)}>
                Make it yours <ArrowRight size={15} strokeWidth={1.8} />
              </button>
              <button type="button" className="lm-ghost lm-ghost--icon" onClick={() => setReplay(value => value + 1)}>
                <RotateCcw size={13} strokeWidth={1.6} /> Replay
              </button>
            </div>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="lm-onboard__stage lm-onboard__personal" key="personal">
          <div className="lm-onboard__column lm-onboard__column--wide">
            <div className="lm-onboard__heading">
              <h2>Set your light.</h2>
              <p>Every change is live — this is the real workspace behind the preview.</p>
            </div>

            <div className="lm-personal">
              <div className="lm-personal__preview" aria-hidden="true">
                <Plate plate={prefs.art} finish={prefs.material} accent={ember} intensity={prefs.intensity} motion={false} lite thumb />
                <div className="lm-mock">
                  <div className="lm-mock__rail">
                    <span className="lm-mock__brand"><Mark size={13} /></span>
                    <span className="lm-mock__nav is-on"><HomeIcon size={12} strokeWidth={1.6} /> Home</span>
                    <span className="lm-mock__nav"><Clock3 size={12} strokeWidth={1.6} /> Sessions</span>
                    <span className="lm-mock__nav"><BookOpen size={12} strokeWidth={1.6} /> Notebooks</span>
                    <span className="lm-mock__nav"><Layers size={12} strokeWidth={1.6} /> Sources</span>
                    <span className="lm-mock__nav"><Sparkles size={12} strokeWidth={1.6} /> Studio</span>
                    <span className="lm-mock__spacer" />
                    <span className="lm-mock__nav"><Settings2 size={12} strokeWidth={1.6} /> Settings</span>
                  </div>
                  <div className="lm-mock__main">
                    <div className="lm-mock__top">
                      <span className="lm-mock__top-empty" />
                      <span className="lm-mock__search"><Search size={11} strokeWidth={1.6} /> Search <kbd>⌘K</kbd></span>
                    </div>
                    <div className="lm-mock__center">
                      <p className="lm-mock__title">What do you want to understand?</p>
                      <div className="lm-mock__composer">
                        <span className="lm-mock__ph">Ask about a topic, a source, or paste something confusing…</span>
                        <div className="lm-mock__tools">
                          <span className="lm-mock__tool" />
                          <span className="lm-mock__tool" />
                          <span className="lm-mock__tool" />
                          <em className="lm-mock__model">llama3.2</em>
                          <i className="lm-mock__send" />
                        </div>
                      </div>
                      <div className="lm-mock__starters">
                        <span>Explain a reading</span>
                        <span>Compare sources</span>
                        <span>Quiz me</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lm-personal__controls pagelm-ui">
                <div>
                  <p className="lm-personal__label">Dither themes <span>{plates.length} full-color scenes</span></p>
                  <div className="lm-personal__plates" role="radiogroup" aria-label="Dither themes">
                    {plates.map(plate => (
                      <button
                        key={plate.id}
                        type="button"
                        role="radio"
                        aria-checked={prefs.art === plate.id}
                        aria-label={`${plate.name} — ${plate.note}`}
                        title={`${plate.name} — ${plate.note}`}
                        className="lm-personal__plate"
                        onClick={() => setPreferences({ art: plate.id })}
                      >
                        <Plate plate={plate.id} finish={prefs.material} accent={ember} intensity={prefs.intensity} thumb motion={false} lite />
                        {prefs.art === plate.id && <span><Check size={11} strokeWidth={2.4} /></span>}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="lm-personal__label">Finish</p>
                  <div className="lm-segment" role="radiogroup" aria-label="Finish">
                    <button type="button" role="radio" aria-checked={prefs.material === 'dither'} className="lm-segment__item" onClick={() => setPreferences({ material: 'dither' })}>
                      <span className="lm-segment__swatch lm-segment__swatch--warm" aria-hidden="true" /> Dither
                    </button>
                    <button type="button" role="radio" aria-checked={prefs.material === 'dither-amoled'} className="lm-segment__item" onClick={() => setPreferences({ material: 'dither-amoled' })}>
                      <span className="lm-segment__swatch lm-segment__swatch--cool" aria-hidden="true" /> Dither AMOLED
                    </button>
                  </div>
                </div>

                <div>
                  <p className="lm-personal__label">Ink <span>{emberNames[prefs.color]}</span></p>
                  <div className="lm-inks" role="radiogroup" aria-label="Ink">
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
                </div>

                <div>
                  <p className="lm-personal__label">Lamplight <span>{prefs.intensity}%</span></p>
                  <RangeSlider
                    value={prefs.intensity}
                    min={10}
                    max={100}
                    step={1}
                    showTicks={false}
                    aria-label="Lamplight intensity"
                    formatValueText={value => `${value}%`}
                    onValueChange={intensity => setPreferences({ intensity })}
                    className="h-8 border border-[var(--lm-line)] bg-[var(--lm-hover)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Select
                    label="Workspace layout"
                    value={prefs.layout}
                    options={layouts.map(([value, label, description]) => ({ value, label, description }))}
                    onValueChange={layout => setPreferences({ layout: layout as typeof prefs.layout })}
                    selectSize="sm"
                    variant="filled"
                  />
                  <Select
                    label="Rendering"
                    value={prefs.performance}
                    options={[
                      { value: 'auto', label: 'Automatic', description: 'Device-aware' },
                      { value: 'full', label: 'Full detail', description: 'Fine grain' },
                      { value: 'lite', label: 'Lite', description: 'Lower GPU use' },
                    ]}
                    onValueChange={performance => setPreferences({ performance: performance as typeof prefs.performance })}
                    selectSize="sm"
                    variant="filled"
                  />
                </div>

                <div className="lm-toggle-row">
                  <div>
                    <strong>Motion</strong>
                    <span>Slow mist drift on the plate</span>
                  </div>
                  <button type="button" role="switch" aria-checked={prefs.motion} aria-label="Motion" className="lm-switch" onClick={() => setPreferences({ motion: !prefs.motion })}>
                    <span />
                  </button>
                </div>
              </div>
            </div>

            <div className="lm-onboard__actions lm-onboard__actions--row">
              <button type="button" className="lm-cta" onClick={() => setStep(3)}>
                Enter PageLM <ArrowRight size={15} strokeWidth={1.8} />
              </button>
              <button type="button" className="lm-ghost" onClick={() => setStep(1)}>Back</button>
            </div>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="lm-onboard__stage lm-onboard__final" key="final">
          <div className="lm-onboard__column">
            <h2 className="lm-onboard__title lm-onboard__title--final">
              <span>The lamp is lit.</span>
              <span className="lm-onboard__title-soft">Ask your first question.</span>
            </h2>
            <p className="lm-onboard__lede">
              Drop in a PDF, a lecture note or a reading list. Everything you ask and create stays in your own PageLM workspace.
            </p>
            <div className="lm-onboard__actions">
              <button type="button" className="lm-cta" onClick={finish}>
                Open the workspace <ArrowRight size={15} strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
