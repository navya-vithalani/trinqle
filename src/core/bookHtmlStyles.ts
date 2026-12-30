import type { ChapterExportPayload } from './bookTypes'

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
}

export function buildStorybookCss(payload: ChapterExportPayload, fontCss: string): string {
  const { theme } = payload.assembled
  const c = theme.tokens.color
  const t = theme.tokens.type
  return `${fontCss}
:root {
  --bg: ${c.bg};
  --surface: ${c.surface};
  --ink: ${c.ink};
  --ink-soft: ${c.inkSoft};
  --line: ${c.line};
  --accent: ${c.accent};
  --accent2: ${c.accent2};
  --font-display: ${theme.book?.fontTitle || t.fontDisplay};
  --font-subtitle: ${theme.book?.fontSubtitle || t.fontSubtitle || theme.book?.fontTitle || t.fontDisplay};
  --font-body: ${theme.book?.fontBody || t.fontBody};
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: radial-gradient(circle at top, var(--surface), var(--bg));
  color: var(--ink);
  font-family: var(--font-body);
  display: flex;
  flex-direction: column;
  position: relative;
  overflow-x: hidden;
}
.bg-fx {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
  --mx: 0px;
  --my: 0px;
}
.bg-orb {
  position: absolute;
  border-radius: 999px;
  filter: blur(52px);
  opacity: 0.24;
  transition: transform 0.25s ease-out;
}
.bg-orb-1 {
  width: 380px;
  height: 380px;
  top: -90px;
  left: -60px;
  background: radial-gradient(circle, var(--accent), transparent 72%);
  transform: translate3d(var(--mx), var(--my), 0);
  animation: orbFloatA 16s ease-in-out infinite alternate;
}
.bg-orb-2 {
  width: 420px;
  height: 420px;
  bottom: -110px;
  right: -70px;
  background: radial-gradient(circle, var(--accent2), transparent 72%);
  transform: translate3d(calc(var(--mx) * -1), calc(var(--my) * -1), 0);
  animation: orbFloatB 19s ease-in-out infinite alternate;
}
@keyframes orbFloatA { 0% { margin-top: 0; margin-left: 0; } 100% { margin-top: 34px; margin-left: 44px; } }
@keyframes orbFloatB { 0% { margin-bottom: 0; margin-right: 0; } 100% { margin-bottom: 36px; margin-right: 40px; } }
.topbar {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 18px;
  background: var(--surface);
  border-bottom: 2px solid var(--line);
}
.brand-title { font-family: var(--font-display); font-weight: 700; font-size: 16px; margin: 0; }
.brand-sub { font-size: 11px; color: var(--ink-soft); margin: 2px 0 0; }
.view-toggle { display: inline-flex; gap: 6px; background: var(--bg); padding: 4px; border-radius: 999px; border: 1.5px solid var(--line); }
.view-btn {
  border: 0; border-radius: 999px; padding: 7px 14px; font-size: 12px; font-weight: 700;
  background: transparent; color: var(--ink-soft); cursor: pointer; font-family: inherit;
}
.view-btn.active { background: var(--accent); color: #fff; }
.stage { position: relative; z-index: 1; flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 18px 12px 26px; gap: 14px; }
.hidden { display: none !important; }
.spread-wrap { display: flex; align-items: center; justify-content: center; gap: 12px; width: 100%; max-width: 820px; perspective: 1800px; }
.nav-arrow {
  width: 38px; height: 38px; border-radius: 999px; border: 1.5px solid var(--line); background: var(--surface);
  color: var(--ink); font-weight: 800; font-size: 16px; cursor: pointer; flex-shrink: 0;
}
.nav-arrow:disabled { opacity: 0.3; cursor: default; }
.book-frame {
  position: relative;
  display: flex; border-radius: 18px; overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,0.28);
  border: 2px solid var(--line); background: var(--surface); transform-style: preserve-3d;
}
.turn-leaf {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  left: 50%;
  pointer-events: none;
  opacity: 0;
  z-index: 6;
  background: linear-gradient(90deg, rgba(0,0,0,0.16), var(--surface) 18%, var(--bg) 92%, rgba(0,0,0,0.08));
  box-shadow: 0 8px 24px rgba(0,0,0,0.18);
  backface-visibility: hidden;
  transform-origin: left center;
}
.turn-leaf.turn-next {
  left: 50%;
  width: 50%;
  transform-origin: left center;
  animation: pageTurnNext 0.38s cubic-bezier(0.22, 0.8, 0.32, 1);
}
.turn-leaf.turn-prev {
  left: 0;
  width: 50%;
  transform-origin: right center;
  background: linear-gradient(-90deg, rgba(0,0,0,0.16), var(--surface) 18%, var(--bg) 92%, rgba(0,0,0,0.08));
  animation: pageTurnPrev 0.38s cubic-bezier(0.22, 0.8, 0.32, 1);
}
.turn-leaf.single-slot { left: 0; width: 100%; transform-origin: left center; }
@keyframes pageTurnNext {
  0% { opacity: 0.92; transform: rotateY(0deg); }
  50% { opacity: 0.95; transform: rotateY(-90deg); }
  100% { opacity: 0; transform: rotateY(-180deg); }
}
@keyframes pageTurnPrev {
  0% { opacity: 0.92; transform: rotateY(0deg); }
  50% { opacity: 0.95; transform: rotateY(90deg); }
  100% { opacity: 0; transform: rotateY(180deg); }
}
@media (prefers-reduced-motion: reduce) {
  .bg-orb { animation: none; transform: none !important; }
  .turn-leaf { animation: none !important; display: none; }
}
.book-slot { width: 320px; height: 455px; overflow: hidden; position: relative; }
.book-slot + .book-slot { border-left: 2px solid rgba(0,0,0,0.16); }
.book-sheet { width: 100%; height: 100%; padding: 18px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
.book-cover, .book-back { justify-content: space-between; text-align: center; }
.book-cover h1 { font-family: var(--font-display); font-size: 22px; margin: 8px 0 4px; line-height: 1.2; }
.pill-badge { display: inline-block; font-size: 10px; font-weight: 800; letter-spacing: 0.1em; padding: 3px 10px; border-radius: 999px; border: 1px solid currentColor; opacity: 0.85; }
.date-span { font-size: 11px; opacity: 0.85; margin: 0; }
.cover-photo img { width: 100%; max-height: 150px; object-fit: cover; border-radius: 12px; border: 2px solid rgba(255,255,255,0.4); }
.cover-summary { font-size: 12px; line-height: 1.45; margin: 0; }
.mascot-stage { width: 108px; height: 108px; margin: 0 auto; cursor: pointer; transition: transform 0.25s cubic-bezier(0.34,1.56,0.64,1); }
.mascot-stage.mascot-small { width: 82px; height: 82px; }
.mascot-stage svg { width: 100%; height: 100%; animation: mascotFloat 3.4s ease-in-out infinite; }
.mascot-stage:hover, .mascot-stage.pop { transform: scale(1.1) translateY(-4px); }
@keyframes mascotFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
.sheet-head { display: flex; align-items: baseline; justify-content: space-between; border-bottom: 1.5px solid var(--line); padding-bottom: 6px; }
.sheet-head h2 { margin: 0; font-size: 14px; font-family: var(--font-subtitle, var(--font-display)); }
.page-num { font-size: 11px; color: var(--ink-soft); font-weight: 700; }
.sheet-body { flex: 1; display: flex; flex-direction: column; gap: 8px; }
.stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap: 6px; }
.stat-card { border: 1.5px solid var(--line); border-radius: 10px; padding: 7px 9px; background: var(--bg); }
.stat-val { display: block; font-size: 15px; font-weight: 800; color: var(--accent); }
.stat-lbl { display: block; font-size: 10px; color: var(--ink-soft); }
.panel-box, .entry-card, .chart-card, .target-card, .toc-box { border: 1.5px solid var(--line); border-radius: 12px; padding: 10px; background: rgba(255,255,255,0.45); }
.stat-note { margin: 0; padding: 5px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; color: var(--accent); border: 1px solid var(--line); background: var(--bg); align-self: flex-start; }
.toc-box { display: flex; flex-direction: column; gap: 3px; }
.toc-link {
  display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0;
  border-radius: 8px; padding: 5px 7px; font-size: 11px; font-weight: 700; text-align: left;
  background: transparent; color: var(--ink); cursor: pointer; font-family: inherit;
}
.toc-link:hover { background: var(--bg); color: var(--accent); }
.toc-page-num { font-size: 10px; color: var(--ink-soft); font-weight: 700; }
.targets-list { display: flex; flex-direction: column; gap: 7px; }
.target-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.target-title { font-size: 11px; font-weight: 800; }
.target-pct { font-size: 11px; font-weight: 800; color: var(--accent); }
.target-meta { font-size: 10px; color: var(--ink-soft); margin-top: 4px; }
.dayline-legend { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 4px; }
.legend-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 9.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); }
.panel-title { margin: 0 0 6px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; }
.rating-row { display: grid; grid-template-columns: 48px 1fr 28px; align-items: center; gap: 6px; font-size: 10px; margin: 4px 0; }
.rating-track { height: 7px; border-radius: 999px; background: rgba(0,0,0,0.1); overflow: hidden; }
.rating-fill { display: block; height: 100%; border-radius: 999px; }
.strip-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.strip-tile { border: 1px solid var(--line); border-radius: 8px; padding: 5px; font-size: 9px; background: var(--bg); min-height: 44px; }
.strip-top { display: flex; justify-content: space-between; align-items: center; color: var(--ink-soft); font-weight: 700; }
.swatch-dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; }
.strip-word { font-weight: 800; color: var(--accent); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.strip-title { opacity: 0.85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry-meta { font-size: 10px; font-weight: 800; color: var(--accent); margin-bottom: 3px; }
.entry-text { margin: 0; font-size: 12px; line-height: 1.45; white-space: pre-wrap; }
.small { font-size: 11px; line-height: 1.4; margin: 0; }
.tiny { font-size: 10px; margin: 4px 0 0; }
.muted { color: var(--ink-soft); }
.photo-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.photo-card { margin: 0; border-radius: 10px; overflow: hidden; border: 1.5px solid var(--line); background: var(--bg); }
.photo-card img { width: 100%; height: 110px; object-fit: cover; display: block; }
.photo-card figcaption { padding: 4px 6px; font-size: 10px; }
.chart-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 6px; }
.chart-title { font-size: 11px; font-weight: 800; }
.chart-expand-btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 999px; font-size: 10px; font-weight: 700; padding: 2px 8px; cursor: pointer; }
.chart-card.expanded .chart-svg { height: 145px; }
.chart-svg { width: 100%; height: 92px; display: block; }
.chart-tip { font-size: 10px; color: var(--ink-soft); margin-top: 4px; min-height: 14px; }
.hm-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
.hm-cell { height: 18px; border-radius: 4px; font-size: 9px; font-weight: 700; display: flex; align-items: center; justify-content: center; border: 1px solid var(--line); }
.hm-cell.yes { background: var(--accent); color: #fff; border-color: var(--accent); }
.bar-row { display: grid; grid-template-columns: 70px 1fr 24px; align-items: center; gap: 6px; font-size: 10px; margin: 4px 0; }
.bar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar-track { height: 8px; border-radius: 999px; background: rgba(0,0,0,0.08); overflow: hidden; }
.bar-fill { display: block; height: 100%; border-radius: 999px; }
.dayline-row { display: flex; align-items: center; gap: 8px; font-size: 10px; margin: 4px 0; }
.dayline-date { width: 52px; color: var(--ink-soft); font-weight: 700; flex-shrink: 0; }
.dayline-bar { flex: 1; height: 12px; border-radius: 999px; background: rgba(0,0,0,0.08); position: relative; overflow: hidden; }
.dayline-seg { position: absolute; top: 2px; bottom: 2px; border-radius: 999px; }
.bw-list { display: grid; gap: 6px; }
.bw-card { border-radius: 10px; padding: 7px 9px; border: 1.5px solid var(--line); background: var(--bg); text-align: left; width: 100%; font-family: inherit; color: var(--ink); }
.bw-clickable { cursor: pointer; transition: border-color .15s ease, transform .12s ease; }
.bw-clickable:hover { border-color: var(--accent); transform: translateY(-1px); }
.bw-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 2px; }
.bw-tag { font-size: 9px; font-weight: 800; color: var(--accent); }
.bw-hint { font-size: 8px; opacity: 0.72; font-weight: 700; }
.bw-hl { margin-top: 6px; padding-top: 5px; border-top: 1px dashed var(--line); font-size: 10px; line-height: 1.45; color: var(--ink-soft); }
.diff-row { display: flex; align-items: center; gap: 8px; font-size: 11px; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--line); }
.diff-kind { font-size: 9px; font-weight: 800; color: var(--accent); }
.quote-box { margin: 0 0 10px; padding: 12px; border-radius: 12px; background: rgba(0,0,0,0.16); border: 1px solid rgba(255,255,255,0.28); text-align: left; }
.quote-label { font-size: 9px; font-weight: 800; letter-spacing: 0.08em; opacity: 0.85; display: block; margin-bottom: 4px; }
.quote-box p { margin: 0; font-style: italic; font-size: 12px; }
.quote-box footer { font-size: 10px; margin-top: 5px; opacity: 0.85; }
.colophon { font-size: 10px; opacity: 0.72; margin: 0; }
.controls-bar { display: flex; align-items: center; gap: 10px; width: 100%; max-width: 440px; }
.controls-bar input[type="range"] { flex: 1; accent-color: var(--accent); }
.controls-label { font-size: 11px; font-weight: 700; color: var(--ink-soft); min-width: 72px; text-align: center; }
.daily-shell { width: 100%; max-width: 680px; display: flex; flex-direction: column; gap: 12px; }
.daily-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border-radius: 16px; background: var(--surface); border: 2px solid var(--line); }
.daily-pill-strip { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
.day-pill { border: 1.5px solid var(--line); background: var(--surface); color: var(--ink-soft); border-radius: 999px; padding: 5px 11px; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap; font-family: inherit; }
.day-pill.active { background: var(--accent); color: #fff; border-color: var(--accent); }
.daily-card { background: var(--surface); border: 2px solid var(--line); border-radius: 20px; padding: 20px; box-shadow: 0 18px 42px rgba(0,0,0,0.12); display: flex; flex-direction: column; gap: 14px; }
.daily-header { display: flex; align-items: flex-start; gap: 12px; border-bottom: 1.5px solid var(--line); padding-bottom: 12px; }
.sticker-frame { width: 52px; height: 52px; border-radius: 12px; border: 1.5px solid var(--line); background: var(--bg); display: flex; align-items: center; justify-content: center; padding: 6px; flex-shrink: 0; }
.sticker-frame img { width: 100%; height: 100%; object-fit: contain; }
.badge-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); }
.chip img { width: 14px; height: 14px; object-fit: contain; }
.rv-block { border: 1.5px solid var(--line); border-radius: 14px; padding: 12px 14px; background: var(--bg); }
.rv-block-title { margin: 0 0 8px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
.rv-q { padding: 8px 0; border-top: 1px solid var(--line); }
.rv-q:first-of-type { border-top: 0; padding-top: 0; }
.rv-q-prompt { margin: 0 0 4px; font-size: 13px; font-weight: 700; }
.rv-part { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; padding: 2px 0; }
.rv-part.long { flex-direction: column; gap: 3px; }
.rv-part-val { font-weight: 700; }
.qotd-box { border: 2px solid var(--accent); border-radius: 14px; padding: 12px 14px; background: var(--surface); }
@media (max-width: 720px) {
  .book-slot { width: min(92vw, 340px); height: 455px; }
  .book-slot.hide-mobile { display: none; }
}
`
}
