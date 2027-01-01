'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, BookOpen, Check, FileText, Layers, RotateCcw, Sparkles, X } from 'lucide-react';
import { emberColors, emberNames, useWorkspace, workspaceColors } from '../_components/WorkspaceProvider';
import { plates } from './art';
import Plate from './Plate';
import { Mark } from './Mark';
import './onboarding.css';

const storageKey = 'pagelm-onboarding-v2';
const DEMO_STEPS = [260, 1900, 2500, 4300, 5200, 7400, 8300] as const;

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
    setTimeout(() => setState('hidden'), reduced.current ? 0 : 620);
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

  return (
    <div className={`lm-onboard${leaving ? ' lm-onboard--leaving' : ''}`} role="dialog" aria-modal="true" aria-label="Welcome to PageLM">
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
        <span className="lm-onboard__brand"><Mark size={20} /> PageLM</span>
        <div className="lm-onboard__steps" aria-hidden="true">
          {['Welcome', 'A look inside', 'Make it yours'].map((label, index) => (
            <span key={label} className={index === Math.min(step, 2) ? 'is-current' : index < step ? 'is-past' : ''}>{label}</span>
          ))}
        </div>
        <button type="button" className="lm-onboard__skip" onClick={finish}>
          Skip intro <X size={14} strokeWidth={1.6} />
        </button>
      </header>

      {step === 0 && (
        <section className="lm-onboard__stage lm-onboard__welcome" key="welcome">
          <div className="lm-onboard__column">
            <p className="lm-onboard__kicker"><span className="lm-pulse" aria-hidden="true" /> A study workspace for deep reading</p>
            <h1 className="lm-onboard__title">
              <span>Read deeply.</span>
              <span>Ask freely.</span>
              <span className="lm-onboard__title-soft">Keep what you learn.</span>
            </h1>
            <p className="lm-onboard__lede">
              PageLM answers from the sources you bring, cites the page it found it on, then shapes the answer into notes, cards and practice.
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
              <div className="lm-demo__bar">
                <span className="lm-demo__dot" aria-hidden="true" />
                <span className="lm-demo__bar-title">Photosynthesis · Biology notes</span>
                <span className="lm-demo__bar-meta">Session</span>
              </div>

              <div className="lm-demo__body">
                <div className="lm-demo__thread">
                  <div className="lm-demo__question">
                    Why does the Calvin cycle need ATP from the light reactions?
                  </div>

                  {phase === 3 && (
                    <div className="lm-demo__wait">
                      <span className="lm-demo__type"><i /><i /><i /></span>
                      <span>Reading “Photosynthesis — Lecture 4”</span>
                    </div>
                  )}

                  <article className="lm-demo__answer">
                    <header><Layers size={14} strokeWidth={1.6} /> How the two halves connect</header>
                    <p>
                      The light reactions convert photon energy into two portable currencies — <strong>ATP</strong> and <strong>NADPH</strong> — on the
                      thylakoid membrane. The Calvin cycle spends both in the stroma to fix carbon dioxide into sugar.
                    </p>
                    <p>
                      ATP is required for two energy-expensive steps: the phosphorylation of 3-phosphoglycerate, and the regeneration of
                      ribulose-1,5-bisphosphate so the cycle can run again.
                    </p>
                    <div className="lm-demo__cite-row">
                      <button type="button" className="lm-demo__cite" tabIndex={-1}>1 · Lecture 4 · p.12</button>
                      <button type="button" className="lm-demo__cite lm-demo__cite--soft" tabIndex={-1}>2 · Chapter 8</button>
                    </div>
                  </article>

                  <div className="lm-demo__excerpt">
                    <span className="lm-demo__excerpt-tag">Source excerpt</span>
                    <p>“Each turn of the Calvin cycle consumes three ATP and two NADPH per CO₂ fixed.”</p>
                    <cite>Photosynthesis — Lecture 4, page 12</cite>
                  </div>
                </div>

                <aside className="lm-demo__side">
                  <div className="lm-demo__doc">
                    <span className="lm-demo__doc-icon"><FileText size={16} strokeWidth={1.5} /></span>
                    <div>
                      <strong>Photosynthesis — Lecture 4</strong>
                      <span>PDF · 6 pages · 4,120 words</span>
                    </div>
                    <p>“Within the thylakoid membrane, photosystems II and I drive the production of ATP and NADPH…”</p>
                  </div>

                  <div className="lm-demo__outputs">
                    <div className="lm-demo__notes">
                      <BookOpen size={13} strokeWidth={1.6} />
                      <strong>SmartNotes</strong>
                      <span>Light-dependent reactions</span>
                      <span>Where ATP is spent</span>
                      <span>Summary of the cycle</span>
                    </div>
                    <div className="lm-demo__cards" aria-hidden="true">
                      <div className="lm-demo__card lm-demo__card--back">Why does the cycle need RuBP regenerated?</div>
                      <div className="lm-demo__card lm-demo__card--front">
                        <small>Card 2 of 8</small>
                        <p>Where does the Calvin cycle take place?</p>
                      </div>
                    </div>
                  </div>
                </aside>
              </div>

              <div className="lm-demo__composer">
                <span className="lm-demo__chip"><FileText size={12} strokeWidth={1.6} /> Lecture 4.pdf</span>
                <span className="lm-demo__typed">Why does the Calvin cycle need ATP from the light reactions?</span>
                <span className="lm-demo__send"><ArrowRight size={13} strokeWidth={1.9} /></span>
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
                <Plate plate={prefs.art} finish={prefs.material} accent={ember} intensity={prefs.intensity} motion={prefs.motion && !lite} lite={lite} thumb />
                <div className="lm-personal__mockrail">
                  <Mark size={15} />
                  <span className="is-on" /><span /><span /><span />
                  <i />
                  <span className="lm-personal__mockdot" />
                </div>
                <div className="lm-personal__mockbody">
                  <p>What do you want to understand?</p>
                  <div className="lm-personal__mockcomposer">
                    <span />
                    <i />
                  </div>
                </div>
              </div>

              <div className="lm-personal__controls">
                <div>
                  <p className="lm-personal__label">Plate</p>
                  <div className="lm-personal__plates" role="radiogroup" aria-label="Plate">
                    {plates.map(plate => (
                      <button
                        key={plate.id}
                        type="button"
                        role="radio"
                        aria-checked={prefs.art === plate.id}
                        aria-label={plate.name}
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
                        className="lm-inkdot"
                        style={{ '--dot': emberColors[key] } as CSSProperties}
                        onClick={() => setPreferences({ color: key })}
                      >
                        {prefs.color === key && <Check size={12} strokeWidth={2.4} />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lm-toggle-row">
                  <div>
                    <strong>Motion</strong>
                    <span>Mist drift and cursor parallax</span>
                  </div>
                  <button type="button" role="switch" aria-checked={prefs.motion} aria-label="Motion" className="lm-switch" onClick={() => setPreferences({ motion: !prefs.motion })}>
                    <span />
                  </button>
                </div>
              </div>
            </div>

            <div className="lm-onboard__actions lm-onboard__actions--row">
              <button type="button" className="lm-cta" onClick={() => setStep(3)}>
                <Sparkles size={15} strokeWidth={1.7} /> Enter PageLM
              </button>
              <button type="button" className="lm-ghost" onClick={() => setStep(1)}>Back</button>
            </div>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="lm-onboard__stage lm-onboard__final" key="final">
          <div className="lm-onboard__column">
            <p className="lm-onboard__kicker"><span className="lm-pulse" aria-hidden="true" /> Your workspace is ready</p>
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
