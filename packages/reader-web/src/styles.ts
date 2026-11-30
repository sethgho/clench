/**
 * The reader's stylesheet. Reader rules are scoped under `.clench-reader`
 * and settings rules under `.cr-settings`, so the sheet can be injected into
 * any page or shadow root without touching the host. Colours are the theme
 * tokens (`--cr-bg` and so on, see `theme.ts`), set on the reader root by
 * script; the values here are Ember's, for the moment before that runs.
 * `data-layout` (compact or wide) and `data-input` (touch or pointer) on the
 * root pick the phone or desktop sizes and hints.
 */
export const READER_CSS = `
.clench-reader, .cr-settings, .cr-theme {
  --cr-font-sans: "IBM Plex Sans", -apple-system, "Helvetica Neue", "Segoe UI", system-ui, sans-serif;
  --cr-font-mono: "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace;
}
.clench-reader {
  --cr-bg: #F3F2EE; --cr-sheet: #FFFFFF; --cr-ink: #1B1A18; --cr-mute: #6B6862;
  --cr-faint: #C9C6BE; --cr-accent: #D02519; --cr-on-accent: #FFFFFF;
  --cr-backdrop: rgba(30, 29, 27, 0.55);
  box-sizing: border-box;
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--cr-bg);
  color: var(--cr-ink);
  font: 400 16px/1.45 var(--cr-font-sans);
  -webkit-tap-highlight-color: transparent;
  -webkit-font-smoothing: antialiased;
  outline: none;
}
@media (prefers-color-scheme: dark) {
  .clench-reader:not([data-appearance]) {
    --cr-bg: #0F0F10; --cr-sheet: #1B1B1D; --cr-ink: #ECEAE5; --cr-mute: #9A978F;
    --cr-faint: #3A3936; --cr-accent: #FF5442; --cr-on-accent: #0F0F10;
  }
}
.clench-reader[data-backdrop="page"][data-view="ready"] { background: var(--cr-backdrop); }
.clench-reader *, .clench-reader *::before, .clench-reader *::after,
.cr-settings *, .cr-settings *::before, .cr-settings *::after { box-sizing: border-box; }
.clench-reader .cr-sr, .cr-settings .cr-sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.clench-reader button, .cr-settings button { font: inherit; color: inherit; margin: 0; }
.clench-reader :focus-visible, .cr-settings :focus-visible { outline: 2px solid var(--cr-accent); outline-offset: 2px; }
.clench-reader:focus-visible { outline: none; }
.clench-reader .cr-mono { font-family: var(--cr-font-mono); }

/* Shared pieces */
.clench-reader .cr-wordmark, .cr-settings .cr-wordmark, .cr-theme .cr-wordmark {
  font-family: var(--cr-font-mono); font-size: 15px; font-weight: 500; letter-spacing: 0.02em; color: var(--cr-ink);
}
.cr-wordmark .cr-e { color: var(--cr-accent); }
.clench-reader .cr-icon {
  width: 44px; height: 44px; flex: none; display: inline-flex; align-items: center; justify-content: center;
  padding: 0; border: 0; border-radius: 12px; background: transparent; color: var(--cr-mute); cursor: pointer;
}
.clench-reader .cr-icon:hover { color: var(--cr-ink); }
.clench-reader .cr-icon svg { width: 20px; height: 20px; }
.clench-reader .cr-keycap, .cr-settings .cr-keycap {
  display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 26px; padding: 0 7px;
  border-radius: 6px; border: 1px solid var(--cr-mute); font-family: var(--cr-font-mono); font-size: 12px; color: var(--cr-ink);
  line-height: 1; vertical-align: middle;
}
.clench-reader .cr-primary {
  min-height: 52px; padding: 0 20px; border: 0; border-radius: 14px; background: var(--cr-accent); color: var(--cr-on-accent);
  display: inline-flex; align-items: center; justify-content: center; gap: 10px; font-size: 16px; font-weight: 600; cursor: pointer;
}
.clench-reader .cr-secondary {
  min-height: 52px; padding: 0 20px; border: 1.5px solid var(--cr-mute); border-radius: 14px; background: transparent; color: var(--cr-ink);
  display: inline-flex; align-items: center; justify-content: center; gap: 10px; font-size: 16px; font-weight: 500; cursor: pointer;
}
.clench-reader .cr-primary .cr-mono { font-size: 12px; font-weight: 400; }
.clench-reader .cr-secondary .cr-mono { font-size: 12px; color: var(--cr-mute); }
.clench-reader .cr-barcode { display: flex; align-items: flex-end; justify-content: space-between; width: 100%; }
.clench-reader .cr-barcode > span { flex: none; display: block; }

/* Capture card (the ready screen) */
.clench-reader .cr-capture {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px 16px; overflow-y: auto;
}
.clench-reader .cr-card {
  width: 100%; max-width: 540px; margin: auto 0; padding: 28px 32px 24px; border-radius: 22px; background: var(--cr-sheet); color: var(--cr-ink);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.18); display: flex; flex-direction: column; gap: 22px;
}
.clench-reader[data-backdrop="page"] .cr-card { box-shadow: 0 30px 80px rgba(0, 0, 0, 0.35); }
.clench-reader[data-layout="compact"] .cr-card { padding: 24px 20px 20px; gap: 18px; }
.clench-reader .cr-card-head { display: flex; flex-direction: column; gap: 6px; }
.clench-reader .cr-title { margin: 0; font-size: 30px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.15; overflow-wrap: anywhere; }
.clench-reader[data-layout="compact"] .cr-title { font-size: 26px; }
.clench-reader .cr-byline { margin: 0; font-size: 14px; color: var(--cr-mute); overflow-wrap: anywhere; }
.clench-reader .cr-shape { display: flex; flex-direction: column; gap: 10px; }
.clench-reader .cr-facts {
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; font-family: var(--cr-font-mono); font-size: 12px; color: var(--cr-mute);
}
.clench-reader .cr-not-read { margin: 0; font-size: 13px; color: var(--cr-mute); }
.clench-reader .cr-warn {
  margin: 0; font-size: 13px; line-height: 1.45; color: var(--cr-ink); border-left: 3px solid var(--cr-accent); padding: 2px 0 2px 10px;
}
.clench-reader .cr-actions { display: flex; flex-wrap: wrap; gap: 12px; }
.clench-reader .cr-actions > button { flex: 1 1 200px; }
.clench-reader .cr-note { margin: 0; font-size: 13px; line-height: 1.45; color: var(--cr-mute); }

/* The reading screen */
.clench-reader .cr-screen { position: absolute; inset: 0; }
.clench-reader .cr-surface {
  position: absolute; inset: 0; width: 100%; height: 100%; border: 0; padding: 0; margin: 0; background: transparent;
  touch-action: none; user-select: none; -webkit-user-select: none; cursor: pointer; text-align: left; outline: none; color: inherit;
}
.clench-reader[data-embedded] .cr-surface { touch-action: pan-y; }
.clench-reader[data-input="pointer"] .cr-surface { cursor: default; }
.clench-reader[data-playing] .cr-surface { cursor: none; }
.clench-reader .cr-surface:focus-visible { outline: none; }
.clench-reader .cr-tick { position: absolute; left: calc(50% - 1px); width: 2px; background: var(--cr-faint); pointer-events: none; }
.clench-reader .cr-word {
  position: absolute; left: 0; width: 100%; display: flex; align-items: center; pointer-events: none;
  font-family: var(--cr-font-mono); font-weight: 400; white-space: pre; font-variant-ligatures: none; font-kerning: none; color: var(--cr-ink);
}
.clench-reader .cr-word > .cr-before { flex: 1 1 0; min-width: 0; text-align: right; overflow: hidden; }
.clench-reader .cr-word > .cr-after { flex: 1 1 0; min-width: 0; text-align: left; overflow: hidden; }
.clench-reader .cr-word > .cr-pivot { color: var(--cr-accent); font-weight: 500; }
.clench-reader .cr-word.cr-heading { font-weight: 600; }
.clench-reader .cr-word.cr-heading > .cr-pivot { font-weight: 600; }
.clench-reader .cr-word.cr-marker { color: var(--cr-mute); }
.clench-reader .cr-sentence {
  position: absolute; left: 50%; transform: translateX(-50%); width: min(302px, calc(100% - 88px)); margin: 0; overflow: hidden;
  text-align: center; font-size: 15px; line-height: 23px; color: var(--cr-mute); overflow-wrap: anywhere; pointer-events: none;
}
.clench-reader[data-layout="wide"] .cr-sentence { width: min(620px, calc(100% - 200px)); font-size: 18px; line-height: 28px; }
.clench-reader .cr-sentence .cr-current { color: var(--cr-ink); }
.clench-reader .cr-sentence.cr-code { font-family: var(--cr-font-mono); font-size: 13px; }
.clench-reader .cr-hints {
  position: absolute; left: 0; right: 0; bottom: 84px; padding: 0 44px; display: flex; flex-direction: column; align-items: center; gap: 8px;
  text-align: center; pointer-events: none;
}
.clench-reader[data-layout="wide"] .cr-hints { bottom: 64px; gap: 12px; }
.clench-reader[data-embedded] .cr-hints, .clench-reader[data-embedded][data-layout="wide"] .cr-hints { bottom: 28px; }
.clench-reader .cr-hint-main { font-size: 16px; font-weight: 500; color: var(--cr-ink); display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: center; }
.clench-reader[data-layout="wide"] .cr-hint-main { font-size: 17px; }
.clench-reader .cr-hint-sub { font-size: 13px; color: var(--cr-mute); display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px 18px; }
.clench-reader .cr-hint-sub > span { display: inline-flex; align-items: center; gap: 6px; }
.clench-reader .cr-speed-line { font-family: var(--cr-font-mono); font-size: 12px; color: var(--cr-mute); margin-top: 10px; }
.clench-reader[data-layout="wide"] .cr-speed-line { margin-top: 0; }
.clench-reader[data-strip] .cr-hints { opacity: 0; transition: opacity 120ms ease-out; }
.clench-reader .cr-top {
  position: absolute; left: 8px; right: 52px; top: max(12px, env(safe-area-inset-top)); display: flex; align-items: center; gap: 8px;
}
.clench-reader[data-layout="wide"] .cr-top { left: 24px; right: 88px; top: 20px; }
.clench-reader .cr-top-text { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.clench-reader .cr-top-title { font-size: 14px; font-weight: 600; color: var(--cr-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.clench-reader[data-layout="wide"] .cr-top-title { font-size: 15px; }
.clench-reader .cr-top-section { font-family: var(--cr-font-mono); font-size: 12px; color: var(--cr-mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Chrome fades out quickly when reading starts and back in after a wait when it stops. */
.clench-reader .cr-chrome { opacity: 1; visibility: visible; transition: opacity 200ms ease-out 250ms, visibility 0s linear 250ms; }
.clench-reader[data-playing] .cr-chrome { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity 120ms ease-out, visibility 0s linear 120ms; }

/* Speed tape */
.clench-reader .cr-dial {
  position: absolute; width: 150px; pointer-events: none; opacity: 0; transform: translateX(-24px);
  transition: opacity 160ms ease-out, transform 160ms ease-out;
}
.clench-reader .cr-dial[data-side="right"] { transform: translateX(24px); }
.clench-reader .cr-dial[data-shown] { opacity: 1; transform: none; }
.clench-reader .cr-dial-ticks { position: absolute; top: 0; bottom: 0; width: 30px; display: flex; flex-direction: column; }
.clench-reader .cr-dial[data-side="right"] .cr-dial-ticks { right: 0; align-items: flex-end; }
.clench-reader .cr-dial-ticks > span { flex: 1 1 0; display: flex; align-items: center; }
.clench-reader .cr-dial-ticks > span > span { display: block; }
.clench-reader .cr-dial-end { position: absolute; font-family: var(--cr-font-mono); font-size: 11px; color: var(--cr-mute); padding: 0 8px; }
.clench-reader .cr-dial[data-side="right"] .cr-dial-end { right: 0; }
.clench-reader .cr-dial-marker { position: absolute; left: 0; transform: translateY(-50%); display: flex; align-items: center; gap: 10px; }
.clench-reader .cr-dial[data-side="right"] .cr-dial-marker { left: auto; right: 0; flex-direction: row-reverse; }
.clench-reader .cr-dial-marker > span:first-child { display: block; background: var(--cr-accent); }
.clench-reader .cr-dial-value { display: flex; align-items: baseline; gap: 5px; font-family: var(--cr-font-mono); font-variant-numeric: tabular-nums; }
.clench-reader .cr-dial-value > b { font-weight: 500; color: var(--cr-ink); }
.clench-reader .cr-dial-value > span { font-size: 11px; color: var(--cr-mute); }

/* Sentence strip */
.clench-reader .cr-strip {
  position: absolute; left: 50%; bottom: 0; width: min(320px, calc(100% - 88px)); height: 64px; margin-left: calc(min(320px, calc(100% - 88px)) / -2);
  pointer-events: none; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 10px;
  opacity: 0; transform: translateY(0); transition: opacity 160ms ease-out, transform 160ms ease-out;
}
.clench-reader .cr-strip[data-shown] { opacity: 1; transform: translateY(-28px); }
.clench-reader .cr-strip-label { font-family: var(--cr-font-mono); font-size: 12px; color: var(--cr-ink); }
.clench-reader .cr-strip-bars { display: flex; align-items: flex-end; gap: 6px; height: 14px; max-width: 100%; }
.clench-reader .cr-strip-bars > span { display: block; flex: 0 1 auto; }

/* Document map */
.clench-reader .cr-map {
  position: absolute; right: 0; top: 64px; bottom: 44px; width: 44px; touch-action: none; cursor: ns-resize; outline: none;
}
.clench-reader[data-layout="wide"] .cr-map { top: 56px; bottom: 56px; width: 64px; cursor: pointer; }
.clench-reader .cr-map:focus-visible { outline: 2px solid var(--cr-accent); outline-offset: -2px; border-radius: 6px; }
.clench-reader .cr-map-rows { position: absolute; inset: 0; display: flex; flex-direction: column; pointer-events: none; }
.clench-reader .cr-map-rows > span { flex: 1 1 0; min-height: 0; display: flex; align-items: center; justify-content: flex-end; }
.clench-reader .cr-map-rows > span > span { display: block; }
.clench-reader .cr-map-current {
  position: absolute; right: 0; background: var(--cr-accent); pointer-events: none; transform: translateY(-50%);
  transition: top 200ms ease-out;
}
.clench-reader .cr-bubble {
  position: absolute; right: 50px; transform: translateY(-50%); white-space: nowrap; display: flex; align-items: baseline; gap: 8px;
  padding: 6px 10px; border-radius: 8px; border: 1px solid var(--cr-faint); background: var(--cr-bg); font-family: var(--cr-font-mono);
  font-size: 12px; pointer-events: none; max-width: calc(100% - 64px); overflow: hidden;
}
.clench-reader[data-layout="wide"] .cr-bubble { right: 72px; padding: 7px 12px; font-size: 13px; }
.clench-reader .cr-bubble > span:first-child { font-weight: 500; color: var(--cr-ink); overflow: hidden; text-overflow: ellipsis; }
.clench-reader .cr-bubble > span:last-child { color: var(--cr-mute); }

/* End of the item */
.clench-reader .cr-end { position: absolute; inset: 0; overflow-y: auto; display: flex; justify-content: center; padding: 0 24px; }
.clench-reader .cr-end-inner { width: 100%; max-width: 540px; display: flex; flex-direction: column; justify-content: space-between; padding: 120px 0 64px; gap: 48px; min-height: 100%; }
.clench-reader[data-layout="compact"] .cr-end-inner { padding-top: 96px; }
.clench-reader .cr-end-head { display: flex; flex-direction: column; gap: 8px; }
.clench-reader .cr-end-label { font-family: var(--cr-font-mono); font-size: 12px; color: var(--cr-mute); }
.clench-reader .cr-end-title { margin: 0; font-size: 18px; font-weight: 600; color: var(--cr-mute); overflow-wrap: anywhere; }
.clench-reader .cr-end-summary { margin: 10px 0 0; font-size: 15px; color: var(--cr-ink); }
.clench-reader .cr-end-actions { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.clench-reader .cr-link {
  min-height: 44px; padding: 0 24px; display: inline-flex; align-items: center; border: 0; background: transparent; cursor: pointer;
  font-size: 16px; font-weight: 500; color: var(--cr-ink);
}
.clench-reader .cr-link.cr-quiet { font-size: 14px; font-weight: 400; color: var(--cr-mute); text-decoration: underline; }

/* Overlays */
.clench-reader .cr-overlay {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; background: var(--cr-backdrop); z-index: 2;
}
.clench-reader .cr-dialog {
  width: 100%; max-width: 560px; max-height: 100%; overflow-y: auto; border-radius: 22px; background: var(--cr-bg); color: var(--cr-ink);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.35); outline: none;
}
.clench-reader .cr-help { padding: 28px 32px 24px; display: flex; flex-direction: column; gap: 16px; }
.clench-reader .cr-help h2 { margin: 0; font-size: 22px; font-weight: 600; }
.clench-reader .cr-keys { border-collapse: collapse; text-align: left; font-size: 14px; }
.clench-reader .cr-keys th, .clench-reader .cr-keys td { padding: 4px 12px 4px 0; vertical-align: top; }
.clench-reader .cr-keys th { font-family: var(--cr-font-mono); font-weight: 500; white-space: nowrap; font-size: 13px; }
.clench-reader .cr-keys td { color: var(--cr-mute); }
.clench-reader .cr-help .cr-note { margin-top: 4px; }

/* Settings, in the reader and on its own */
.cr-settings {
  display: flex; flex-direction: column; gap: 22px; padding: 28px 32px 28px; color: var(--cr-ink); font: 400 16px/1.45 var(--cr-font-sans);
}
.cr-settings-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cr-settings h2 { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: -0.01em; }
.cr-settings .cr-done {
  min-height: 44px; min-width: 44px; padding: 0 14px; border-radius: 11px; border: 1px solid var(--cr-mute); background: transparent; cursor: pointer;
  font-size: 14px; font-weight: 500; color: var(--cr-ink);
}
.cr-settings .cr-group { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; border: 0; min-width: 0; }
.cr-settings .cr-group-label { font-size: 14px; font-weight: 600; padding: 0; }
.cr-settings .cr-group-note { margin: 0; font-size: 13px; line-height: 1.45; color: var(--cr-mute); }
.cr-settings .cr-seg { display: flex; gap: 4px; padding: 3px; border-radius: 14px; border: 1px solid var(--cr-faint); }
.cr-settings .cr-seg > button {
  flex: 1 1 0; min-width: 0; min-height: 44px; padding: 0 8px; border: 0; border-radius: 11px; cursor: pointer; font-size: 15px; font-weight: 500;
  background: transparent; color: var(--cr-ink);
}
.cr-settings .cr-seg > button[aria-pressed="true"] { background: var(--cr-ink); color: var(--cr-bg); }
.cr-settings .cr-themes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.cr-settings .cr-swatch {
  height: 74px; padding: 0; border-radius: 14px; overflow: hidden; cursor: pointer; display: flex; flex-direction: column; border: 2px solid var(--cr-faint);
}
.cr-settings .cr-swatch[aria-pressed="true"] { border-color: var(--cr-ink); }
.cr-settings .cr-swatch-faces { flex: 1 1 0; width: 100%; display: flex; }
.cr-settings .cr-swatch-faces > span {
  flex: 1 1 0; display: flex; align-items: center; justify-content: center; font-family: var(--cr-font-mono); font-size: 13px; white-space: pre;
}
.cr-settings .cr-swatch-name { height: 24px; width: 100%; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 500; }
.cr-settings .cr-stepper { display: flex; align-items: center; gap: 4px; padding: 3px; border-radius: 14px; border: 1px solid var(--cr-faint); }
.cr-settings .cr-stepper > button {
  width: 44px; height: 44px; border: 0; border-radius: 11px; background: transparent; cursor: pointer; font-size: 20px; color: var(--cr-ink);
}
.cr-settings .cr-stepper > output { flex: 1 1 0; text-align: center; font-family: var(--cr-font-mono); font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums; }

.cr-settings .cr-keys-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cr-settings .cr-key-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; min-height: 44px; }
.cr-settings .cr-key-name { flex: 1 1 0; min-width: 0; font-size: 15px; }
.cr-settings .cr-key-bind {
  min-width: 96px; min-height: 44px; padding: 0 10px; border-radius: 11px; border: 1px solid var(--cr-faint); background: transparent; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; font-size: 14px; color: var(--cr-ink);
}
.cr-settings .cr-key-bind[data-capturing] { border-color: var(--cr-accent); color: var(--cr-accent); }
.cr-settings .cr-key-reset {
  min-height: 44px; min-width: 44px; padding: 0 10px; border: 0; border-radius: 11px; background: transparent; cursor: pointer; font-size: 13px; color: var(--cr-mute);
}
.cr-settings .cr-key-reset:disabled { opacity: 0.4; cursor: default; }
.cr-settings .cr-key-problem { flex: 1 0 100%; margin: 0; font-size: 13px; color: var(--cr-accent); }

/* Wide screens */
.clench-reader[data-layout="wide"] .cr-dial-marker > span:first-child { width: 44px; height: 4px; }

@media (prefers-reduced-motion: reduce) {
  .clench-reader .cr-dial, .clench-reader .cr-dial[data-side="right"], .clench-reader .cr-dial[data-shown] { transform: none; transition: opacity 150ms ease-out; }
  .clench-reader .cr-strip, .clench-reader .cr-strip[data-shown] { transform: none; transition: opacity 150ms ease-out; }
  .clench-reader .cr-map-current { transition: none; }
}
@media (prefers-reduced-motion: no-preference) {
  .clench-reader[data-crossfade] { transition: background-color 300ms ease-out, color 300ms ease-out; }
}
`
