export const podcastRedesignCss = `
@layer utilities {
#main .podcast-redesign {
  --pod-line: rgba(255, 255, 255, 0.09);
  --pod-line-strong: rgba(255, 255, 255, 0.2);
  --pod-ink: var(--lm-ink, #f2ede2);
  --pod-muted: var(--lm-ink-soft, #aba598);
  --pod-surface: #050506;
  --pod-surface-raised: #09090b;
  --pod-accent-live: var(--podcast-accent, var(--lm-ember, #eba048));
  --pod-font: var(--lm-font, 'PageLM OPSans', OPSans, 'OP Sans', 'OPPO Sans', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
  max-width: 1020px !important;
  margin: 0 auto !important;
  padding: 28px 36px 48px !important;
  background: #000 !important;
  color: var(--pod-ink) !important;
  font-family: var(--pod-font) !important;
}
#main .podcast-redesign * { box-sizing: border-box; font-family: inherit; }
#main .podcast-redesign .pod-titleblock { display: flex !important; align-items: center !important; gap: 10px !important; }
#main .podcast-redesign .pod-window-dots { display: none !important; }
#main .podcast-redesign .pod-header {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 16px !important;
  margin-bottom: 22px !important;
}
#main .podcast-redesign .pod-header h1 {
  margin: 0 !important;
  font-size: 24px !important;
  line-height: 1.15 !important;
  font-weight: 600 !important;
  letter-spacing: -0.025em !important;
  color: var(--pod-ink) !important;
}
#main .podcast-redesign .pod-header p { display: none !important; }
#main .podcast-redesign .pod-header-actions { display: flex !important; align-items: center !important; gap: 8px !important; }
#main .podcast-redesign .pod-lib-toggle,
#main .podcast-redesign .pod-new {
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
  min-height: 32px !important;
  padding: 0 10px !important;
  border: 1px solid rgba(255, 255, 255, 0.09) !important;
  border-radius: 8px !important;
  background: #050506 !important;
  color: var(--pod-muted) !important;
  font-size: 12px !important;
  font-weight: 500 !important;
}
#main .podcast-redesign .pod-lib-toggle:hover,
#main .podcast-redesign .pod-lib-toggle.is-open,
#main .podcast-redesign .pod-new:hover {
  color: #fff !important;
  border-color: rgba(255, 255, 255, 0.2) !important;
  background: #0c0c0e !important;
}
#main .podcast-redesign .pod-lib-toggle small { color: var(--pod-accent-live) !important; font-size: 11px !important; }
#main .podcast-redesign .pod-layout { display: block !important; width: 100% !important; max-width: 100% !important; }
#main .podcast-redesign .pod-main { display: block !important; width: 100% !important; max-width: 100% !important; }
#main .podcast-redesign .pod-creator-view { display: block; }
#main .podcast-redesign .pod-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  min-height: 112px;
  margin-bottom: 10px;
}
#main .podcast-redesign .pod-hero h2 {
  margin: 0 0 8px;
  font-size: 32px;
  line-height: 1.08;
  font-weight: 600;
  letter-spacing: -0.03em;
  color: var(--pod-ink);
}
#main .podcast-redesign .pod-hero p { margin: 0; color: var(--pod-muted); font-size: 14px; line-height: 1.5; }
#main .podcast-redesign .pod-sculpture { width: 196px; height: 124px; flex: none; opacity: 0.78; }
#main .podcast-redesign .pod-source-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}
#main .podcast-redesign .pod-composer {
  display: block !important;
  margin: 10px 0 22px !important;
  padding: 15px 16px !important;
  border: 1px solid rgba(255, 255, 255, 0.1) !important;
  border-radius: 14px !important;
  background: #050506 !important;
}
#main .podcast-redesign .pod-composer textarea {
  display: block !important;
  width: 100% !important;
  min-height: 74px !important;
  margin: 0 !important;
  padding: 4px !important;
  border: 0 !important;
  border-radius: 0 !important;
  outline: none !important;
  background: transparent !important;
  color: var(--pod-ink) !important;
  font-size: 15.5px !important;
  line-height: 1.5 !important;
  resize: vertical !important;
}
#main .podcast-redesign .pod-composer textarea::placeholder { color: #75726a !important; }
#main .podcast-redesign .pod-composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  color: var(--pod-muted);
  font-size: 12px;
}
#main .podcast-redesign .pod-composer-foot small { color: var(--pod-muted); font-size: 11.5px; }
#main .podcast-redesign .pod-learn-title { margin: 0 0 14px; color: var(--pod-ink); font-size: 16px; font-weight: 600; }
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
  gap: 8px !important;
  min-height: 0 !important;
  padding: 4px !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  color: var(--pod-muted) !important;
  font-size: 12.5px !important;
  font-weight: 500 !important;
  text-align: center !important;
}
#main .podcast-redesign .pod-style-tile {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: #080809;
  box-shadow: inset 0 1px rgba(255, 255, 255, 0.06);
  color: #cfcbc0;
  transition: border-color .18s ease, background .18s ease, transform .18s ease, color .18s ease;
}
#main .podcast-redesign .pod-style:hover .pod-style-tile {
  transform: translateY(-1px);
  border-color: rgba(255, 255, 255, 0.18);
  color: #fff;
}
#main .podcast-redesign .pod-style-dot { width: 14px; height: 2.5px; border-radius: 4px; background: transparent; }
#main .podcast-redesign .pod-style.selected { color: #fff !important; }
#main .podcast-redesign .pod-style.selected .pod-style-tile {
  border-color: rgba(255, 255, 255, 0.28);
  background: #0e0e10;
  color: #fff;
}
#main .podcast-redesign .pod-style.selected .pod-style-dot { background: var(--pod-accent-live); }
#main .podcast-redesign .pod-style-description {
  margin: 10px 0 18px;
  color: var(--pod-muted);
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
  padding: 15px 0 !important;
  border-top: 1px solid rgba(255, 255, 255, 0.08) !important;
  background: transparent !important;
  color: var(--pod-ink);
}
#main .podcast-redesign .pod-length-row strong { display: block; color: var(--pod-ink); font-size: 14px; font-weight: 600; }
#main .podcast-redesign .pod-line p { margin: 4px 0 0; color: var(--pod-muted); font-size: 12.5px; line-height: 1.5; }
#main .podcast-redesign .pod-seg {
  display: flex !important;
  align-items: center !important;
  gap: 2px !important;
  width: auto !important;
  margin: 0 !important;
  padding: 3px !important;
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  border-radius: 9px !important;
  background: #060607 !important;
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
  color: var(--pod-muted) !important;
  font-size: 12.5px !important;
  font-weight: 500 !important;
  text-align: center !important;
  box-shadow: none !important;
}
#main .podcast-redesign .pod-seg .pod-length strong { color: inherit !important; font-size: 12.5px !important; font-weight: inherit !important; }
#main .podcast-redesign .pod-seg .pod-length small { display: none !important; }
#main .podcast-redesign .pod-seg .pod-length.selected {
  background: #17171a !important;
  color: #fff !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08) !important;
}

/* Collapsible HostConfigPanel disclosure */
#main .podcast-redesign .pod-ext-config {
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding: 0;
  margin: 0;
}
#main .podcast-redesign .pod-ext-disclosure {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  padding: 15px 0;
  border: 0;
  background: transparent;
  color: var(--pod-ink);
  text-align: left;
  cursor: pointer;
}
#main .podcast-redesign .pod-ext-disclosure strong {
  display: block;
  font-size: 14px;
  font-weight: 600;
  color: var(--pod-ink);
}
#main .podcast-redesign .pod-ext-disclosure p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--pod-muted);
}
#main .podcast-redesign .pod-ext-disclosure-chev {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: #080809;
  color: var(--pod-muted);
  flex: none;
}
#main .podcast-redesign .pod-ext-config-body {
  padding-bottom: 16px;
}
#main .podcast-redesign .pod-host-card {
  border: 1px solid rgba(255, 255, 255, 0.09) !important;
  background: #060607 !important;
  border-radius: 12px !important;
}
#main .podcast-redesign .pod-ext-input {
  background: #09090b !important;
  border-color: rgba(255, 255, 255, 0.1) !important;
  color: var(--pod-ink) !important;
}

#main .podcast-redesign .pod-generate-row > div:first-child { min-width: 0; }
#main .podcast-redesign .pod-transcript-included { color: var(--pod-ink); font-size: 13px; font-weight: 500; }
#main .podcast-redesign .pod-generate-actions { display: flex; align-items: center; gap: 8px; flex: none; }
#main .podcast-redesign .pod-generate {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex: none;
  min-height: 0 !important;
  padding: 10px 18px !important;
  border: 0 !important;
  border-radius: 8px !important;
  background: #f2ede2 !important;
  color: #080808 !important;
  font-size: 13px !important;
  font-weight: 600 !important;
  box-shadow: none !important;
}
#main .podcast-redesign .pod-generate svg { display: none !important; }
#main .podcast-redesign .pod-generate:hover:not(:disabled) { background: #ffffff !important; box-shadow: none !important; }
#main .podcast-redesign .pod-generate:disabled { opacity: .45 !important; cursor: default !important; background: #e8e8e8 !important; color: #171717 !important; border: 0 !important; }

/* Continue listening: Cover Flow + Search/Sort List */
#main .podcast-redesign .pod-library {
  display: block !important;
  width: 100% !important;
  max-width: 100% !important;
  margin-top: 24px !important;
  padding: 20px 0 0 !important;
  border: 0 !important;
  border-top: 1px solid rgba(255, 255, 255, 0.08) !important;
  border-radius: 0 !important;
  background: transparent !important;
  overflow: visible !important;
}
#main .podcast-redesign .pod-library.is-shelf {
  margin-top: 0 !important;
  margin-bottom: 24px !important;
  padding: 14px 16px 16px !important;
  border: 1px solid rgba(255, 255, 255, 0.09) !important;
  border-radius: 16px !important;
  background: #040405 !important;
}
#main .podcast-redesign .pod-continue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}
#main .podcast-redesign .pod-continue-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
#main .podcast-redesign .pod-continue-head h3 { margin: 0; font-size: 17px; font-weight: 600; color: var(--pod-ink); }
#main .podcast-redesign .pod-continue-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: #080809;
  color: var(--pod-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
#main .podcast-redesign .pod-continue-tools {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
#main .podcast-redesign .pod-archive-search {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  min-height: 30px !important;
  width: 176px !important;
  padding: 0 9px !important;
  border: 1px solid rgba(255, 255, 255, 0.1) !important;
  border-radius: 8px !important;
  background: #060607 !important;
  color: var(--pod-muted) !important;
}
#main .podcast-redesign .pod-archive-search input {
  width: 100%;
  min-width: 0;
  border: 0 !important;
  outline: none !important;
  background: transparent !important;
  color: var(--pod-ink) !important;
  font-size: 12px !important;
}
#main .podcast-redesign .pod-archive-search input::placeholder { color: #75726a !important; }
#main .podcast-redesign .pod-sort-select {
  height: 30px;
  padding: 0 8px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  background: #060607;
  color: var(--pod-ink);
  font-size: 12px;
  cursor: pointer;
}
#main .podcast-redesign .pod-view-switch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: #060607;
}
#main .podcast-redesign .pod-view-btn {
  height: 24px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--pod-muted);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
}
#main .podcast-redesign .pod-view-btn.is-active {
  background: #17171a;
  color: #fff;
}
#main .podcast-redesign .pod-coverflow-wrap {
  width: 100%;
}

/* Bespoke AMOLED Episode Artwork */
.pod-ep-art {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--ep-deep, #080809);
  color: var(--lm-ink, #f2ede2);
}
.pod-ep-art__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
.pod-ep-art__overlay {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  width: 100%;
  height: 100%;
  padding: 13px;
  text-align: left;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.12) 0%, rgba(0, 0, 0, 0.56) 100%);
}
.pod-ep-art__tag {
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgba(242, 237, 226, 0.78);
}
.pod-ep-art__title {
  font-size: 17px;
  line-height: 1.12;
  font-weight: 600;
  letter-spacing: -0.025em;
  color: #f6f3eb;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.65);
  max-width: 94%;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Compact List View */
#main .podcast-redesign .pod-library-list--rows {
  display: flex !important;
  flex-direction: column !important;
  gap: 6px !important;
}
#main .podcast-redesign .pod-library-row {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 12px !important;
  padding: 8px 10px !important;
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  border-radius: 11px !important;
  background: #060607 !important;
  transition: border-color 150ms ease, background-color 150ms ease;
}
#main .podcast-redesign .pod-library-row:hover {
  border-color: rgba(255, 255, 255, 0.18) !important;
  background: #0b0b0d !important;
}
#main .podcast-redesign .pod-library-row.current {
  border-color: rgba(255, 255, 255, 0.24) !important;
  border-left: 2px solid var(--pod-accent-live) !important;
  background: #0a0a0c !important;
}
#main .podcast-redesign .pod-row-main {
  display: flex !important;
  align-items: center !important;
  gap: 12px !important;
  flex: 1 1 auto !important;
  min-width: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  text-align: left !important;
  cursor: pointer !important;
}
#main .podcast-redesign .pod-row-thumb {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  overflow: hidden;
  flex: none;
  border: 1px solid rgba(255, 255, 255, 0.09);
}
#main .podcast-redesign .pod-row-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}
#main .podcast-redesign .pod-library-row h4 {
  margin: 0 !important;
  font-size: 13.5px !important;
  font-weight: 600 !important;
  color: var(--pod-ink) !important;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
#main .podcast-redesign .pod-row-sub {
  font-size: 11.5px;
  color: var(--pod-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
#main .podcast-redesign .pod-library-meta-actions { display: flex; align-items: center; gap: 4px; flex: none; }
#main .podcast-redesign .pod-library-meta-actions a,
#main .podcast-redesign .pod-library-meta-actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--pod-muted);
  cursor: pointer;
}
#main .podcast-redesign .pod-library-meta-actions a:hover,
#main .podcast-redesign .pod-library-meta-actions button:hover { color: #fff; background: #161619; }
#main .podcast-redesign .pod-library-empty { padding: 26px 10px !important; color: var(--pod-muted) !important; text-align: center; }
#main .podcast-redesign .pod-library-empty svg { color: var(--pod-accent-live) !important; }

/* Immersive Pure-Black Player Stage */
#main .podcast-redesign .pod-deck {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
  gap: 44px !important;
  align-items: start !important;
  padding-top: 18px !important;
}
#main .podcast-redesign .pod-deck-wide {
  grid-column: 1 / -1;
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
  position: relative !important;
  width: 100% !important;
  max-width: 288px !important;
  height: auto !important;
  aspect-ratio: 1;
  margin: 0 auto 20px !important;
  border: 1px solid rgba(255, 255, 255, 0.12) !important;
  border-radius: 16px !important;
  background: #080809 !important;
  overflow: hidden !important;
}
#main .podcast-redesign .pod-player .pod-cover.is-playing {
  border-color: rgba(255, 255, 255, 0.24) !important;
}
#main .podcast-redesign .pod-player .pod-cover-ring { display: none !important; }
#main .podcast-redesign .pod-player .pod-cover-artwork {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
}
#main .podcast-redesign .pod-player .pod-cover-bars {
  position: absolute !important;
  left: 16% !important;
  right: 16% !important;
  bottom: 14px !important;
  top: auto !important;
  height: 24px !important;
  width: auto !important;
  gap: 3px !important;
  z-index: 2 !important;
  opacity: 0.72 !important;
  pointer-events: none !important;
}
#main .podcast-redesign .pod-player .pod-cover-bars > i {
  width: auto !important;
  flex: 1 1 0 !important;
  min-width: 0 !important;
  border-radius: 99px !important;
  background: linear-gradient(180deg, #f2ede2 0%, var(--pod-accent-live) 100%) !important;
}
#main .podcast-redesign .pod-player .pod-episode-copy { text-align: center !important; }
#main .podcast-redesign .pod-player .pod-episode-meta { justify-content: center !important; color: var(--pod-muted) !important; font-size: 12px !important; }
#main .podcast-redesign .pod-player .pod-episode-copy h2 {
  margin: 14px 0 8px !important;
  font-size: 25px !important;
  line-height: 1.12 !important;
  font-weight: 600 !important;
  letter-spacing: -0.025em !important;
  color: var(--pod-ink) !important;
  text-align: center !important;
}
#main .podcast-redesign .pod-player .pod-episode-copy p {
  margin: 0 auto !important;
  max-width: 420px;
  color: var(--pod-muted) !important;
  font-size: 12.5px !important;
  line-height: 1.5 !important;
  text-align: center !important;
}
#main .podcast-redesign .pod-player .pod-live-bar { justify-content: center !important; margin-top: 10px !important; flex-wrap: wrap !important; }
#main .podcast-redesign .pod-player .pod-live-speaker {
  background: #060607 !important;
  border-color: rgba(255, 255, 255, 0.1) !important;
  color: var(--pod-ink) !important;
}
#main .podcast-redesign .pod-player .pod-live-dot { background: var(--pod-accent-live) !important; }
#main .podcast-redesign .pod-player .pod-live-turn { color: var(--pod-muted) !important; }
#main .podcast-redesign .pod-player .pod-stage-caption { display: none !important; }

/* AudioWaveform + ChapterScrubber slots */
#main .podcast-redesign .pod-player .pod-wave {
  width: 100% !important;
  min-height: 52px !important;
  height: auto !important;
  margin-top: 18px !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
}
#main .podcast-redesign .pod-player .pod-legacy-wave { display: none !important; }
#main .podcast-redesign .pod-player .pod-scrubber-block {
  width: 100%;
  margin-top: 14px;
}

#main .podcast-redesign .pod-player .pod-control-row { display: flex !important; flex-direction: column !important; align-items: center !important; gap: 0 !important; }
#main .podcast-redesign .pod-player .pod-play-buttons { justify-content: center !important; gap: 22px !important; margin: 16px 0 6px !important; }
#main .podcast-redesign .pod-player .pod-play {
  width: 44px !important;
  height: 44px !important;
  padding: 0 !important;
  border: 1px solid rgba(255, 255, 255, 0.16) !important;
  border-radius: 50% !important;
  background: #0c0c0e !important;
  color: #f2ede2 !important;
  box-shadow: none !important;
}
#main .podcast-redesign .pod-player .pod-play svg { width: 20px !important; height: 20px !important; color: inherit !important; }
#main .podcast-redesign .pod-player .pod-play:hover { background: #161619 !important; border-color: rgba(255, 255, 255, 0.28) !important; color: #fff !important; }
#main .podcast-redesign .pod-player .pod-skip { background: transparent !important; border: 0 !important; color: var(--pod-muted) !important; font-size: 11px !important; padding: 4px !important; }
#main .podcast-redesign .pod-player .pod-skip:hover { color: #fff !important; }
#main .podcast-redesign .pod-player .pod-skip svg { width: 21px !important; height: 21px !important; }
#main .podcast-redesign .pod-player .pod-play-actions { justify-content: center !important; gap: 10px !important; margin-top: 8px !important; color: var(--pod-muted) !important; }
#main .podcast-redesign .pod-player .pod-pin-btn { background: transparent !important; border: 0 !important; color: var(--pod-muted) !important; font-size: 11px !important; padding: 4px 6px !important; }
#main .podcast-redesign .pod-player .pod-pin-btn.is-pinned { color: var(--pod-accent-live) !important; }
#main .podcast-redesign .pod-player .pod-speed select { padding: 4px 7px !important; border: 1px solid rgba(255, 255, 255, 0.12) !important; border-radius: 6px !important; background: #080809 !important; color: var(--pod-ink) !important; font-size: 11px !important; }
#main .podcast-redesign .pod-player .pod-icon-action { background: transparent !important; border: 0 !important; color: var(--pod-muted) !important; }
#main .podcast-redesign .pod-player .pod-volume input { accent-color: var(--pod-accent-live) !important; }
#main .podcast-redesign .pod-player .pod-error { color: #e8a0a0 !important; }
#main .podcast-redesign .pod-feature-row {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}
#main .podcast-redesign .pod-raise-hand,
#main .podcast-redesign .pod-study-pill,
#main .podcast-redesign .pod-study-action {
  border: 1px solid rgba(255, 255, 255, 0.11) !important;
  background: #080809 !important;
  color: var(--pod-ink) !important;
}
#main .podcast-redesign .pod-raise-hand:hover:not(:disabled),
#main .podcast-redesign .pod-study-pill:hover:not(:disabled),
#main .podcast-redesign .pod-study-action:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.24) !important;
  background: #101012 !important;
}
#main .podcast-redesign .pod-study-pill.is-active {
  border-color: rgba(255, 255, 255, 0.28) !important;
  background: #141417 !important;
  color: #fff !important;
}

/* Raise-Hand Voice Q&A Panel + OrbDither */
#main .podcast-redesign .pod-ask-panel,
#main .podcast-redesign .pod-quiz-panel {
  border: 1px solid rgba(255, 255, 255, 0.11) !important;
  border-radius: 14px !important;
  background: #060607 !important;
  color: var(--pod-ink) !important;
}
#main .podcast-redesign .pod-ask-head-main {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
#main .podcast-redesign .pod-ask-orb {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: #000;
  border: 1px solid rgba(255, 255, 255, 0.1);
  overflow: hidden;
}
#main .podcast-redesign .pod-ask-kicker {
  color: var(--pod-muted) !important;
}

/* Pure-Black AMLL Synchronized Transcript Stage */
#main .podcast-redesign .pod-deck .pod-transcript {
  display: flex !important;
  flex-direction: column !important;
  justify-content: flex-start !important;
  gap: 14px !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: #000 !important;
}
#main .podcast-redesign .pod-deck .pod-stage-tabs-bar {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  flex-wrap: wrap !important;
  gap: 8px !important;
  margin: 0 !important;
}
#main .podcast-redesign .pod-deck .pod-tabs { display: inline-flex !important; gap: 2px !important; padding: 0 !important; border: 0 !important; background: transparent !important; }
#main .podcast-redesign .pod-deck .pod-tab {
  min-height: 28px !important;
  padding: 0 9px !important;
  border: 0 !important;
  border-radius: 6px !important;
  background: transparent !important;
  color: #848078 !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  letter-spacing: 0.08em !important;
  text-transform: uppercase !important;
}
#main .podcast-redesign .pod-deck .pod-tab small { display: none !important; }
#main .podcast-redesign .pod-deck .pod-tab.is-active { color: var(--pod-accent-live) !important; background: transparent !important; }
#main .podcast-redesign .pod-deck .pod-section-actions {
  display: inline-flex !important;
  align-items: center !important;
  gap: 4px !important;
}
#main .podcast-redesign .pod-deck .pod-chapter-bar,
#main .podcast-redesign .pod-deck .pod-lyrics-toolbar,
#main .podcast-redesign .pod-deck .pod-lyrics-meta-row { display: none !important; }
#main .podcast-redesign .pod-deck .pod-lyrics-shell { display: block !important; position: relative !important; background: #000 !important; }
#main .podcast-redesign .pod-deck .pod-transcript-list { display: none !important; }
#main .podcast-redesign .pod-deck .amll-lyrics-host {
  width: 100% !important;
  height: clamp(380px, 68vh, 620px) !important;
  overflow: hidden !important;
  background: #000 !important;
}
#main .podcast-redesign .pod-deck .amll-lyrics-host > div {
  width: 100% !important;
  height: 100% !important;
}
#main .podcast-redesign .pod-deck .amll-lyrics-host .amll-lyric-player {
  --amll-lp-color: #f2ede2;
  --amll-lp-font-size: 28px;
  --amll-lp-hover-bg-color: transparent;
  width: 100% !important;
  height: 100% !important;
  mix-blend-mode: normal !important;
  font-family: var(--pod-font) !important;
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
#main .podcast-redesign .pod-deck .pod-turn.is-active .pod-word.is-spoken { color: #f2ede2 !important; }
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
  font-size: 29px !important;
  line-height: 1.22 !important;
  text-shadow: none !important;
  opacity: 1 !important;
}
#main .podcast-redesign .pod-deck .pod-turn-speaker {
  display: block !important;
  margin: 0 0 6px !important;
  color: var(--pod-muted) !important;
  font-size: 10px !important;
  font-weight: 600 !important;
  letter-spacing: .1em !important;
  text-transform: uppercase !important;
}
#main .podcast-redesign .pod-deck .pod-turn.is-active .pod-turn-speaker { color: var(--pod-accent-live) !important; }
#main .podcast-redesign .pod-deck .pod-turn-pin { display: none !important; }
#main .podcast-redesign .pod-deck .pod-cue {
  display: inline-block !important;
  margin-right: 6px !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  color: var(--pod-muted) !important;
  font-size: .58em !important;
  font-weight: 600 !important;
  letter-spacing: .08em !important;
  text-transform: uppercase !important;
  vertical-align: middle !important;
}
#main .podcast-redesign .pod-deck .pod-resync-pill {
  align-self: center !important;
  border: 1px solid rgba(255, 255, 255, 0.22) !important;
  background: #0a0a0c !important;
  color: var(--pod-ink) !important;
}
#main .podcast-redesign .pod-deck .pod-keypoints-panel,
#main .podcast-redesign .pod-deck .pod-pinned-panel { color: var(--pod-ink); }
#main .podcast-redesign .pod-deck .pod-keypoints-intro h2 { color: var(--pod-ink) !important; }
#main .podcast-redesign .pod-deck .pod-keypoints-intro p { color: var(--pod-muted) !important; }
#main .podcast-redesign .pod-deck .pod-keypoint-card {
  border-color: rgba(255, 255, 255, 0.09) !important;
  background: #070708 !important;
  color: var(--pod-ink) !important;
}
#main .podcast-redesign .pod-deck .pod-keypoint-card p { color: var(--pod-muted) !important; }
#main .podcast-redesign .pod-deck .pod-keypoint-card h3 { color: var(--pod-ink) !important; }

#main .podcast-redesign .pod-progress { border-color: rgba(255, 255, 255, 0.1) !important; background: #080809 !important; color: var(--pod-muted) !important; }
#main .podcast-redesign .pod-error { color: #e8a0a0 !important; }

@media (max-width: 900px) {
  #main .podcast-redesign { padding: 22px 20px 40px !important; }
  #main .podcast-redesign .pod-deck { grid-template-columns: minmax(0, 1fr) !important; gap: 28px !important; padding-top: 16px !important; }
}
@media (max-width: 650px) {
  #main .podcast-redesign { padding: 18px 16px 36px !important; }
  #main .podcast-redesign .pod-hero h2 { font-size: 27px; }
  #main .podcast-redesign .pod-sculpture { width: 112px; height: 100px; }
  #main .podcast-redesign .pod-style-row { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
  #main .podcast-redesign .pod-line { flex-wrap: wrap; gap: 10px; }
  #main .podcast-redesign .pod-length-row { flex-direction: column; align-items: flex-start !important; }
  #main .podcast-redesign .pod-generate-row { flex-direction: column; align-items: stretch !important; }
  #main .podcast-redesign .pod-generate-actions { width: 100%; flex-direction: column; }
  #main .podcast-redesign .pod-generate { width: 100% !important; }
  #main .podcast-redesign .pod-seg .pod-length { padding: 6px 8px !important; }
  #main .podcast-redesign .pod-archive-search { width: 100% !important; }
  #main .podcast-redesign .pod-continue-tools { width: 100%; }
  #main .podcast-redesign .pod-deck .pod-turn { font-size: 19px !important; }
  #main .podcast-redesign .pod-deck .pod-turn.is-active { font-size: 24px !important; }
  #main .podcast-redesign .pod-deck .amll-lyrics-host .amll-lyric-player { --amll-lp-font-size: 22px; }
}
@media (prefers-reduced-motion: reduce) {
  #main .podcast-redesign * { transition: none !important; animation: none !important; }
}
}
`;
