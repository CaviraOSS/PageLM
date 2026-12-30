export const podcastRedesignCss = `
@layer utilities {
#main .podcast-redesign {
  --pod-line: #ffffff1c;
  max-width: 980px !important;
  margin: 0 auto !important;
  padding: 32px 40px !important;
  background: #000 !important;
  color: #f2f2f1 !important;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
}
#main .podcast-redesign * { box-sizing: border-box; }
#main .podcast-redesign .pod-titleblock { display: flex !important; align-items: center !important; gap: 10px !important; }
#main .podcast-redesign .pod-window-dots { display: none !important; }
#main .podcast-redesign .pod-header {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 16px !important;
  margin-bottom: 28px !important;
}
#main .podcast-redesign .pod-header h1 {
  margin: 0 !important;
  font-size: 25px !important;
  line-height: 1.1 !important;
  font-weight: 600 !important;
  letter-spacing: -.7px !important;
  color: #f2f2f1 !important;
}
#main .podcast-redesign .pod-header p { display: none !important; }
#main .podcast-redesign .pod-header-actions { display: flex !important; align-items: center !important; gap: 8px !important; }
#main .podcast-redesign .pod-lib-toggle,
#main .podcast-redesign .pod-new {
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
  min-height: 30px !important;
  padding: 0 8px !important;
  border: 0 !important;
  border-radius: 6px !important;
  background: transparent !important;
  color: #9a9a9a !important;
  font-size: 12px !important;
  font-weight: 500 !important;
}
#main .podcast-redesign .pod-lib-toggle:hover,
#main .podcast-redesign .pod-new:hover { color: #fff !important; background: #ffffff0f !important; }
#main .podcast-redesign .pod-lib-toggle small { color: var(--podcast-accent, #5b8cff) !important; font-size: 11px !important; }
#main .podcast-redesign .pod-layout { display: block !important; width: 100% !important; max-width: 100% !important; }
#main .podcast-redesign .pod-main { display: block !important; width: 100% !important; max-width: 100% !important; }
#main .podcast-redesign .pod-creator-view { display: block; }
#main .podcast-redesign .pod-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  min-height: 135px;
  margin-bottom: 8px;
}
#main .podcast-redesign .pod-hero h2 {
  margin: 0 0 9px;
  font-size: 36px;
  line-height: 1.05;
  font-weight: 600;
  letter-spacing: -1.6px;
  color: #f2f2f1;
}
#main .podcast-redesign .pod-hero p { margin: 0; color: #a7a7a7; font-size: 14px; line-height: 1.5; }
#main .podcast-redesign .pod-sculpture { width: 230px; height: 145px; flex: none; }
#main .podcast-redesign .pod-composer {
  display: block !important;
  margin: 12px 0 26px !important;
  padding: 16px !important;
  border: 1px solid #242424 !important;
  border-radius: 15px !important;
  background: #050505 !important;
}
#main .podcast-redesign .pod-composer textarea {
  display: block !important;
  width: 100% !important;
  min-height: 85px !important;
  margin: 0 !important;
  padding: 4px !important;
  border: 0 !important;
  border-radius: 0 !important;
  outline: none !important;
  background: transparent !important;
  color: #f2f2f1 !important;
  font: 16px/1.5 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
  resize: vertical !important;
}
#main .podcast-redesign .pod-composer textarea::placeholder { color: #7f7f7f !important; }
#main .podcast-redesign .pod-composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  color: #a7a7a7;
  font-size: 12px;
}
#main .podcast-redesign .pod-composer-foot small { color: #a7a7a7; font-size: 11.5px; }
#main .podcast-redesign .pod-learn-title { margin: 0 0 18px; color: #f2f2f1; font-size: 18px; font-weight: 600; }
#main .podcast-redesign .pod-style-row {
  display: grid !important;
  grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
  gap: 10px !important;
  background: transparent !important;
  border: 0 !important;
  padding: 0 !important;
}
#main .podcast-redesign .pod-style {
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  gap: 10px !important;
  min-height: 0 !important;
  padding: 4px !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  color: #a7a7a7 !important;
  font-size: 12.5px !important;
  font-weight: 500 !important;
  text-align: center !important;
}
#main .podcast-redesign .pod-style-tile {
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 16px;
  border: 1px solid #242424;
  background: linear-gradient(145deg, #181818, #080808);
  box-shadow: inset 0 1px #ffffff10;
  color: var(--tile-tint, #7ca0ff);
  transition: border-color .18s ease, background .18s ease, transform .18s ease;
}
#main .podcast-redesign .pod-style:hover .pod-style-tile { transform: translateY(-1px); }
#main .podcast-redesign .pod-style-dot { width: 14px; height: 3px; border-radius: 4px; background: transparent; }
#main .podcast-redesign .pod-style.selected { color: #fff !important; }
#main .podcast-redesign .pod-style.selected .pod-style-tile {
  border-color: var(--podcast-accent, #5b8cff);
  background: color-mix(in srgb, var(--podcast-accent, #5b8cff) 14%, #050505);
}
#main .podcast-redesign .pod-style.selected .pod-style-dot { background: var(--podcast-accent, #5b8cff); }
#main .podcast-redesign .pod-style-description {
  margin: 12px 0 24px;
  color: #a7a7a7;
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
}
#main .podcast-redesign .pod-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 0 !important;
  padding: 17px 0 !important;
  border-top: 1px solid #262626 !important;
  background: transparent !important;
  color: #f2f2f1;
}
#main .podcast-redesign .pod-length-row strong { display: block; color: #f2f2f1; font-size: 14px; font-weight: 600; }
#main .podcast-redesign .pod-line p { margin: 4px 0 0; color: #a7a7a7; font-size: 12.5px; line-height: 1.5; }
#main .podcast-redesign .pod-seg {
  display: flex !important;
  align-items: center !important;
  gap: 2px !important;
  width: auto !important;
  margin: 0 !important;
  padding: 3px !important;
  border-radius: 8px !important;
  background: #111111 !important;
}
#main .podcast-redesign .pod-seg .pod-length {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  min-height: 0 !important;
  padding: 7px 14px !important;
  border: 0 !important;
  border-radius: 6px !important;
  background: transparent !important;
  color: #a7a7a7 !important;
  font-size: 12.5px !important;
  font-weight: 500 !important;
  text-align: center !important;
  box-shadow: none !important;
}
#main .podcast-redesign .pod-seg .pod-length strong { color: inherit !important; font-size: 12.5px !important; font-weight: inherit !important; }
#main .podcast-redesign .pod-seg .pod-length small { display: none !important; }
#main .podcast-redesign .pod-seg .pod-length.selected { background: #2a2a33 !important; color: #fff !important; box-shadow: 0 1px 3px #0006 !important; }
#main .podcast-redesign .pod-generate-row > div:first-child { min-width: 0; }
#main .podcast-redesign .pod-transcript-included { color: color-mix(in srgb, var(--podcast-accent, #5b8cff) 55%, #fff); font-size: 13px; }
#main .podcast-redesign .pod-generate {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex: none;
  min-height: 0 !important;
  padding: 11px 20px !important;
  border: 0 !important;
  border-radius: 8px !important;
  background: #e8e8e5 !important;
  color: #0a0a0a !important;
  font-size: 13.5px !important;
  font-weight: 600 !important;
  box-shadow: none !important;
}
#main .podcast-redesign .pod-generate svg { display: none !important; }
#main .podcast-redesign .pod-generate:hover:not(:disabled) { background: #f4f4f4 !important; box-shadow: none !important; }
#main .podcast-redesign .pod-generate:disabled { opacity: .45 !important; cursor: default !important; background: #e8e8e8 !important; color: #171717 !important; border: 0 !important; }

/* Continue listening */
#main .podcast-redesign .pod-library {
  display: block !important;
  width: 100% !important;
  max-width: 100% !important;
  margin-top: 26px !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  overflow: visible !important;
}
#main .podcast-redesign .pod-continue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
#main .podcast-redesign .pod-continue-head h3 { margin: 0; font-size: 18px; font-weight: 600; color: #f2f2f1; }
#main .podcast-redesign .pod-continue-tools { display: flex; align-items: center; gap: 6px; }
#main .podcast-redesign .pod-archive-search {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  min-height: 32px !important;
  width: 190px !important;
  padding: 0 9px !important;
  border: 1px solid #242424 !important;
  border-radius: 8px !important;
  background: #050505 !important;
  color: #a7a7a7 !important;
}
#main .podcast-redesign .pod-archive-search input {
  width: 100%;
  min-width: 0;
  border: 0 !important;
  outline: none !important;
  background: transparent !important;
  color: #f2f2f1 !important;
  font-size: 12px !important;
}
#main .podcast-redesign .pod-archive-search input::placeholder { color: #777 !important; }
#main .podcast-redesign .pod-library-list {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 22px !important;
  align-items: start !important;
}
#main .podcast-redesign .pod-library-item {
  display: block !important;
  min-width: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  overflow: visible !important;
}
#main .podcast-redesign .pod-episode-card-main {
  display: block !important;
  width: 100% !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  text-align: left !important;
  cursor: pointer !important;
}
#main .podcast-redesign .pod-art {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 155px;
  padding: 16px;
  overflow: hidden;
  border-radius: 9px;
  background: linear-gradient(120deg, color-mix(in srgb, var(--podcast-accent, #5b8cff) 38%, #050505), #050505);
  color: #f2f2f1;
}
#main .podcast-redesign .pod-art.purple { background: linear-gradient(120deg, #24123a, #090512); }
#main .podcast-redesign .pod-art small { position: relative; z-index: 1; color: color-mix(in srgb, var(--podcast-accent, #5b8cff) 35%, #fff); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; opacity: .85; }
#main .podcast-redesign .pod-art svg { position: absolute; top: 0; right: 0; width: 70%; height: 100%; opacity: .5; pointer-events: none; }
#main .podcast-redesign .pod-art strong { position: relative; z-index: 1; max-width: 80%; font-size: 34px; line-height: 1; letter-spacing: -1.5px; color: #f2f2f1; }
#main .podcast-redesign .pod-art-play {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #f2f2f1;
  color: #0a0a0a;
  font-size: 11px;
}
#main .podcast-redesign .pod-library-item h4 {
  margin: 12px 0 8px !important;
  color: #f2f2f1 !important;
  font-size: 14px !important;
  font-weight: 600 !important;
  line-height: 1.35 !important;
}
#main .podcast-redesign .pod-library-progress { height: 3px; margin: 8px 0; border-radius: 3px; background: #1a1a1a; overflow: hidden; }
#main .podcast-redesign .pod-library-progress i { display: block; width: 0; height: 100%; border-radius: 3px; background: var(--podcast-accent, #5b8cff); }
#main .podcast-redesign .pod-library-progress i.is-current { width: 38%; }
#main .podcast-redesign .pod-library-meta { display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important; color: #a7a7a7 !important; font-size: 12px !important; }
#main .podcast-redesign .pod-library-meta-actions { display: flex; align-items: center; gap: 4px; }
#main .podcast-redesign .pod-library-meta-actions a,
#main .podcast-redesign .pod-library-meta-actions button { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 5px; background: transparent; color: #a7a7a7; opacity: .75; }
#main .podcast-redesign .pod-library-meta-actions a:hover,
#main .podcast-redesign .pod-library-meta-actions button:hover { color: #fff; opacity: 1; background: #1e1e1e; }
#main .podcast-redesign .pod-library-empty { padding: 26px 10px !important; color: #a7a7a7 !important; text-align: center; }
#main .podcast-redesign .pod-library-empty svg { color: var(--podcast-accent, #5b8cff) !important; }

/* Player view */
#main .podcast-redesign .pod-deck {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
  gap: 45px !important;
  align-items: start !important;
  padding-top: 30px !important;
}
#main .podcast-redesign .pod-player {
  position: static !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  overflow: visible !important;
}
#main .podcast-redesign .pod-player .pod-stage-aura { display: none !important; }
#main .podcast-redesign .pod-player .pod-episode-top { display: block !important; text-align: center !important; }
#main .podcast-redesign .pod-player .pod-cover:not(.pod-cover-small) {
  width: 100% !important;
  max-width: 320px !important;
  height: auto !important;
  aspect-ratio: 1;
  margin: 0 auto 22px !important;
  border: 1px solid #343434 !important;
  border-radius: 9px !important;
  background: linear-gradient(120deg, color-mix(in srgb, var(--podcast-accent, #5b8cff) 38%, #050505), #050505) !important;
  overflow: hidden !important;
}
#main .podcast-redesign .pod-player .pod-cover-ring { display: none !important; }
#main .podcast-redesign .pod-player .pod-cover { position: relative !important; }
#main .podcast-redesign .pod-player .pod-cover-bars { position: absolute !important; inset: 24% 18% !important; width: auto !important; height: auto !important; gap: 2.4% !important; }
#main .podcast-redesign .pod-player .pod-cover-bars > i {
  width: auto !important;
  flex: 1 1 0 !important;
  min-width: 0 !important;
  background: linear-gradient(180deg, #eef3ff 0%, var(--podcast-accent, #5b8cff) 100%) !important;
}
#main .podcast-redesign .pod-player .pod-episode-copy { text-align: center !important; }
#main .podcast-redesign .pod-player .pod-episode-meta { justify-content: center !important; color: #a7a7a7 !important; font-size: 12px !important; }
#main .podcast-redesign .pod-player .pod-episode-copy h2 {
  margin: 22px 0 8px !important;
  font-size: 27px !important;
  line-height: 1.1 !important;
  font-weight: 600 !important;
  letter-spacing: -1.3px !important;
  color: #f2f2f1 !important;
  text-align: center !important;
}
#main .podcast-redesign .pod-player .pod-episode-copy p { margin: 0 auto !important; max-width: 420px; color: #a7a7a7 !important; font-size: 12.5px !important; line-height: 1.5 !important; text-align: center !important; }
#main .podcast-redesign .pod-player .pod-live-bar { justify-content: center !important; margin-top: 10px !important; }
#main .podcast-redesign .pod-player .pod-live-speaker { background: #050505 !important; border-color: #242424 !important; color: #e6e6e6 !important; }
#main .podcast-redesign .pod-player .pod-live-dot { background: var(--podcast-accent, #5b8cff) !important; }
#main .podcast-redesign .pod-player .pod-live-turn { color: #a7a7a7 !important; }
#main .podcast-redesign .pod-player .pod-stage-caption { display: none !important; }
#main .podcast-redesign .pod-player .pod-wave {
  width: 100% !important;
  min-height: 45px !important;
  height: 45px !important;
  margin-top: 20px !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
}
#main .podcast-redesign .pod-player .pod-eq-ribbon { display: none !important; }
#main .podcast-redesign .pod-player .pod-wave-status { color: #777 !important; font-size: 11px !important; }
#main .podcast-redesign .pod-player .pod-seek-row { color: #a7a7a7 !important; font-size: 12px !important; gap: 12px !important; margin-top: 8px !important; }
#main .podcast-redesign .pod-player .pod-seek-track-wrap { height: 20px !important; }
#main .podcast-redesign .pod-player .pod-seek-track-wrap input[type='range'] {
  height: 3px !important;
  background: linear-gradient(90deg, var(--podcast-accent, #5b8cff) var(--played, 0%), #1a1a1a var(--played, 0%)) !important;
}
#main .podcast-redesign .pod-player .pod-seek-track-wrap input[type='range']::-webkit-slider-thumb {
  width: 12px !important;
  height: 12px !important;
  background: var(--podcast-accent, #5b8cff) !important;
  border: 2px solid #000 !important;
}
#main .podcast-redesign .pod-player .pod-seek-ticks button { background: #4b5675 !important; }
#main .podcast-redesign .pod-player .pod-control-row { display: flex !important; flex-direction: column !important; align-items: center !important; gap: 0 !important; }
#main .podcast-redesign .pod-player .pod-play-buttons { justify-content: center !important; gap: 22px !important; margin: 18px 0 6px !important; }
#main .podcast-redesign .pod-player .pod-play {
  width: auto !important;
  height: auto !important;
  padding: 6px !important;
  background: transparent !important;
  color: #f2f2f1 !important;
  box-shadow: none !important;
}
#main .podcast-redesign .pod-player .pod-play svg { width: 25px !important; height: 25px !important; }
#main .podcast-redesign .pod-player .pod-play svg { color: inherit !important; }
#main .podcast-redesign .pod-player .pod-play:hover { background: transparent !important; color: #fff !important; }
#main .podcast-redesign .pod-player .pod-skip { background: transparent !important; border: 0 !important; color: #a7a7a7 !important; font-size: 11px !important; padding: 4px !important; }
#main .podcast-redesign .pod-player .pod-skip:hover { color: #fff !important; }
#main .podcast-redesign .pod-player .pod-skip svg { width: 23px !important; height: 23px !important; }
#main .podcast-redesign .pod-player .pod-play-actions { justify-content: center !important; gap: 10px !important; margin-top: 8px !important; color: #a7a7a7 !important; }
#main .podcast-redesign .pod-player .pod-pin-btn { background: transparent !important; border: 0 !important; color: #a7a7a7 !important; font-size: 11px !important; padding: 4px 6px !important; }
#main .podcast-redesign .pod-player .pod-speed select { padding: 4px 6px !important; border: 1px solid #2a2a2a !important; border-radius: 6px !important; background: #0b0b0b !important; color: #f2f2f1 !important; font-size: 11px !important; }
#main .podcast-redesign .pod-player .pod-icon-action { background: transparent !important; border: 0 !important; color: #a7a7a7 !important; }
#main .podcast-redesign .pod-player .pod-volume input { accent-color: var(--podcast-accent, #5b8cff) !important; }
#main .podcast-redesign .pod-player .pod-error { color: #e8a0a0 !important; }

/* Transcript / lyrics */
#main .podcast-redesign .pod-deck .pod-transcript {
  display: flex !important;
  flex-direction: column !important;
  justify-content: center !important;
  gap: 14px !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
}
#main .podcast-redesign .pod-deck .pod-stage-tabs-bar { display: flex !important; align-items: center !important; justify-content: flex-start !important; margin: 0 !important; }
#main .podcast-redesign .pod-deck .pod-tabs { display: inline-flex !important; gap: 0 !important; padding: 0 !important; border: 0 !important; background: transparent !important; }
#main .podcast-redesign .pod-deck .pod-tab {
  min-height: 24px !important;
  padding: 0 8px !important;
  border: 0 !important;
  border-radius: 4px !important;
  background: transparent !important;
  color: #808080 !important;
  font-size: 10.5px !important;
  font-weight: 600 !important;
  letter-spacing: .09em !important;
  text-transform: uppercase !important;
}
#main .podcast-redesign .pod-deck .pod-tab small { display: none !important; }
#main .podcast-redesign .pod-deck .pod-tab.is-active { color: var(--podcast-accent, #5b8cff) !important; background: transparent !important; }
#main .podcast-redesign .pod-deck .pod-section-actions { display: none !important; }
#main .podcast-redesign .pod-deck .pod-chapter-strip,
#main .podcast-redesign .pod-deck .pod-lyrics-toolbar,
#main .podcast-redesign .pod-deck .pod-lyrics-meta-row { display: none !important; }
#main .podcast-redesign .pod-deck .pod-lyrics-shell { display: block !important; position: relative !important; }
#main .podcast-redesign .pod-deck .pod-transcript-list { display: none !important; }
#main .podcast-redesign .pod-deck .amll-lyrics-host {
  width: 100% !important;
  height: clamp(360px, 68vh, 620px) !important;
  overflow: hidden !important;
}
#main .podcast-redesign .pod-deck .amll-lyrics-host > div {
  width: 100% !important;
  height: 100% !important;
}
#main .podcast-redesign .pod-deck .amll-lyrics-host .amll-lyric-player {
  --amll-lp-color: #f2f2f1;
  --amll-lp-font-size: 29px;
  --amll-lp-hover-bg-color: transparent;
  width: 100% !important;
  height: 100% !important;
  mix-blend-mode: normal !important;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
}
#main .podcast-redesign .pod-deck .amll-lyrics-host .amll-lyric-player * {
  font-family: inherit !important;
}
#main .podcast-redesign .pod-deck .pod-turn {
  position: relative !important;
  display: block !important;
  margin: 0 !important;
  padding: 0 24px 0 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  color: #565656 !important;
  font-size: 23px !important;
  font-weight: 600 !important;
  line-height: 1.35 !important;
  opacity: 1 !important;
  transition: color .22s ease, font-size .35s cubic-bezier(.22, 1, .36, 1), line-height .35s ease !important;
}
#main .podcast-redesign .pod-deck .pod-turn p { margin: 0 !important; color: inherit !important; font: inherit !important; }
#main .podcast-redesign .pod-deck .pod-turn:hover { color: #8a8a8a !important; }
#main .podcast-redesign .pod-deck .pod-turn .pod-word {
  display: inline-block !important;
  cursor: pointer !important;
  border-radius: 4px !important;
  -webkit-tap-highlight-color: transparent !important;
  transition: color .18s ease, background-color .18s ease !important;
}
#main .podcast-redesign .pod-deck .pod-turn .pod-word:hover { background: #ffffff12 !important; }
#main .podcast-redesign .pod-deck .pod-turn.is-active .pod-word { color: #747474 !important; }
#main .podcast-redesign .pod-deck .pod-turn.is-active .pod-word.is-spoken { color: #f2f2f1 !important; }
#main .podcast-redesign .pod-deck .pod-turn.is-active .pod-word.is-current {
  color: transparent !important;
  -webkit-text-fill-color: transparent !important;
  background-image: linear-gradient(90deg, #ffffff 0%, #ffffff var(--word-progress, 0%), #747474 var(--word-progress, 0%), #747474 100%) !important;
  -webkit-background-clip: text !important;
  background-clip: text !important;
  text-shadow: none !important;
}
#main .podcast-redesign .pod-deck .pod-turn.is-past { color: #7f8aa3 !important; opacity: 1 !important; }
#main .podcast-redesign .pod-deck .pod-turn.is-upcoming { color: #565656 !important; opacity: 1 !important; }
#main .podcast-redesign .pod-deck .pod-turn.is-active {
  color: #f4f4f4 !important;
  font-size: 30px !important;
  line-height: 1.22 !important;
  text-shadow: none !important;
  opacity: 1 !important;
}
#main .podcast-redesign .pod-deck .pod-turn-speaker {
  display: block !important;
  margin: 0 0 6px !important;
  color: #7f8aa3 !important;
  font-size: 10px !important;
  font-weight: 600 !important;
  letter-spacing: .1em !important;
  text-transform: uppercase !important;
}
#main .podcast-redesign .pod-deck .pod-turn.is-active .pod-turn-speaker { color: var(--podcast-accent, #5b8cff) !important; }
#main .podcast-redesign .pod-deck .pod-turn-pin { display: none !important; }
#main .podcast-redesign .pod-deck .pod-cue {
  display: inline-block !important;
  margin-right: 6px !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  color: #7480a0 !important;
  font-size: .58em !important;
  font-weight: 600 !important;
  letter-spacing: .08em !important;
  text-transform: uppercase !important;
  vertical-align: middle !important;
}
#main .podcast-redesign .pod-deck .pod-resync-pill {
  align-self: center !important;
  border: 1px solid var(--podcast-accent, #5b8cff) !important;
  background: #0b1220 !important;
  color: #eaf0ff !important;
}
#main .podcast-redesign .pod-deck .pod-keypoints-panel,
#main .podcast-redesign .pod-deck .pod-pinned-panel { color: #f2f2f1; }
#main .podcast-redesign .pod-deck .pod-keypoints-intro h2 { color: #f2f2f1 !important; }
#main .podcast-redesign .pod-deck .pod-keypoints-intro p { color: #a7a7a7 !important; }
#main .podcast-redesign .pod-deck .pod-keypoint-card { border-color: #262626 !important; background: #111 !important; color: #f2f2f1 !important; }
#main .podcast-redesign .pod-deck .pod-keypoint-card p { color: #a7a7a7 !important; }
#main .podcast-redesign .pod-deck .pod-keypoint-card h3 { color: #f2f2f1 !important; }
#main .podcast-redesign .pod-deck .pod-study-action,
#main .podcast-redesign .pod-deck .pod-study-pill { border-color: #303030 !important; background: #151515 !important; color: #eee !important; }

#main .podcast-redesign .pod-progress { border-color: #262626 !important; background: #111 !important; color: #a7a7a7 !important; }
#main .podcast-redesign .pod-error { color: #e8a0a0 !important; }

@media (max-width: 900px) {
  #main .podcast-redesign { padding: 24px 22px !important; }
  #main .podcast-redesign .pod-deck { grid-template-columns: minmax(0, 1fr) !important; gap: 28px !important; padding-top: 22px !important; }
}
@media (max-width: 650px) {
  #main .podcast-redesign { padding: 20px !important; }
  #main .podcast-redesign .pod-hero h2 { font-size: 29px; }
  #main .podcast-redesign .pod-sculpture { width: 120px; height: 110px; }
  #main .podcast-redesign .pod-style-row { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
  #main .podcast-redesign .pod-line { flex-wrap: wrap; gap: 10px; }
  #main .podcast-redesign .pod-length-row { flex-direction: column; align-items: flex-start !important; }
  #main .podcast-redesign .pod-generate-row { flex-direction: column; align-items: stretch !important; }
  #main .podcast-redesign .pod-generate { width: 100% !important; }
  #main .podcast-redesign .pod-seg .pod-length { padding: 6px 8px !important; }
  #main .podcast-redesign .pod-library-list { gap: 12px !important; }
  #main .podcast-redesign .pod-art { height: 130px; padding: 12px; }
  #main .podcast-redesign .pod-art strong { font-size: 27px; }
  #main .podcast-redesign .pod-deck .pod-turn { font-size: 19px !important; }
  #main .podcast-redesign .pod-deck .pod-turn.is-active { font-size: 24px !important; }
  #main .podcast-redesign .pod-deck .amll-lyrics-host .amll-lyric-player { --amll-lp-font-size: 22px; }
}
@media (prefers-reduced-motion: reduce) {
  #main .podcast-redesign * { transition: none !important; animation: none !important; }
}
}
`;
