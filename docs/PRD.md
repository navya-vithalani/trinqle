# Trinqle: Product Requirements (v3 — Phase 3)

Name: **Trinqle** (trinket + twinkle + q). Default persona name: **Piqsie** (customizable in Profile; never hardcoded in components).

## 1. Summary
A personal, mobile-first offline PWA journal organized into **Jars -> Trinkets -> Qubits** and **20 to 45 day Chapters** that culminate in an interactive and printable **Storybook**. Users capture effortlessly in two taps (`Type`, `Voice`, `Photo`, `Video`, or pinned Trinkets), structure optionally via **Inbox**, wrap up each day via a 5-step **Day Review**, explore live chapter visualizations and all-history deterministic statistical insights on-device (zero cloud accounts, zero LLMs), and archive completed chapters read-only in IndexedDB.

## 2. Product Principles
1. **Nothing hardcoded about the user's life.** Jars, trinkets, qubits, libraries, presets, and starter content come from versioned Studio JSON editable in-app without touching history.
2. **Missing is not zero.** Empty numbers/scales/times and unlogged trinkets stay absent (`null`/no entry). Yes/No qubits carry an explicit `noOnSavedDay` toggle (default `true`) affecting visible unanswered Yes/No fields only inside *existing* entries when a day is saved.
3. **Calm, optional tracking pressure.** Core capture focuses on honest self-reflection. Optional `Cycle` tracking lives under Settings, per-qubit tracking goals stay in Qubit Advanced Settings, **Question of the Day** and templates live inside Studio **Gallery**, and **Getting good insights** tips live in Settings → About & Privacy.
4. **Past is frozen.** Closing a chapter computes an immutable `ChapterFrozen` snapshot (`schemaVersion: 3` for imported v2 chapters, `schemaVersion: 4` for v3) and enforces write-protection on closed chapter records via Dexie hooks (bypassed cleanly only for Backup v5 / legacy Chapter ZIP restore without stamping `practice`).
5. **Local-first & backup-safe.** All journal data stays on-device (`trinqle-v3`, `trinqle_media_blobs`, `trinqle_snapshots_db`); device-local PIN and auto-backup metadata never leave the device in backups; Dev Tools/demo seeding stay gated behind `isDevToolsEnabled()`.
6. **Accessible & zero-emoji.** Semantic Lucide icon keys mapped through a central **Icon Registry**, bundled `@fontsource/*` typography, `prefers-reduced-motion` support, contrast safety across all themes, no text truncation (`truncate`/`line-clamp`), and symbols/labels alongside colour.

## 3. Functional Requirements

### 3.1 Chapters, Timing & Closing Ceremony
- **Chapter span:** 20–45 days (`MIN_CHAPTER_DAYS = 20`, `MAX_CHAPTER_DAYS = 45`, default `28`). Start date + immutable **Opening Quote** are captured when beginning a chapter.
- **Logical day boundary & Day Review window:** Controlled by Settings → Day & time (`dayStartsAt`, default `03:00`) independently of the Day Review window (`dayReviewStart` / `dayReviewEnd`, default `21:00` to `03:00`, plus optional 24/7 `dayReviewAlwaysOpen`). Before `dayStartsAt`, entries belong to the previous calendar date. The Home top header updates live when passing the boundary.
- **Pre-close window (T-2 & T-1):** Planned end date locks in the final 2 days; Home highlights closing readiness; Storybook Builder unlocks **Web/Print previews** (up to 3 live previews before closing ceremony).
- **Timed hard-lock Closing Ceremony (`ChapterGate`):** Locks the app after the chapter's final night passes the user's configured `ceremonyTime` (default `09:00`). Steps:
  1. **Intro & Final Night:** Optional logging/editing of the final night + trimming any over-limit picks.
  2. **Empty Pages:** Default leave-out or one-tap deterministic autofill for empty enabled sections.
  3. **Storybook Read-Through:** Page-by-page spread reader with **Web vs Print** layout toggle and jump links (`Edit this page`).
  4. **Closing Quote:** Enter author name & one-line closing thought (`closingQuote`) and freeze chapter safely after taking an automatic safety snapshot.
  5. **Exports:** Full Backup ZIP, Offline Interactive HTML Storybook, Print/PDF booklets (Storybook + Daily Forms booklet), or Chapter ZIP.
  6. **Next Chapter:** Configure title, theme, companion character, planned end date, and immutable Opening Quote.

### 3.2 Storybook Builder & Archive
- **Builder (`StorybookBuilderModal`):** Two-step form-styled modal: Step 1 edits Chapter Title, Summary, Book Theme & Companion dropdown previews, and interactive drag-and-drop **Table of Contents** (reorder, delete, or restore sections); Step 2 manages picks (`Highlights` max 10 with per-item text/title/identifier toggles, `QOTD` max 10, `Insights` max 8, `Charts` max 8, `Photos` max 10 with captions, dated `Reflections` max 10) plus descriptions for auto-generated pages (`Day Lines`, `Days at a glance`, `Target Completion`, `Best & worst days`, `Form Then vs Now`).
- **Storybook Viewer, HTML & PDF:**
  - Unnumbered Covers + numbered inner spreads; clickable Overview TOC jumps in Web/HTML; section stat pills in each section's header.
  - **Best & worst days:** Curved snake spread on Desktop / stacked mobile view showing formatted dates; Web mode reveals each card's highlight inline on click; Print/PDF renders unified Best Highlights at the top and Tough Highlights at the bottom.
  - **Single-line Day Lines:** Horizontal 24-hour bars color-coded and labeled by Question Name across Storybook and Daily Forms exports.
  - **HTML Export:** Stationary frame with half-width spine leaf flip animation, ambient cursor-reactive background orbs, and endless looping **Daily Forms** carousel beside the book.
  - **Print Export:** Printable Storybook sheet plus separate Daily Forms reading-view booklet with Day Lines and QOTD answers.
  - **Chapter Archive ZIP:** Versioned portable archive (`formatVersion: 3`, with `formatVersion: 2` import compatibility).
- **Archive Screen:** Tabless discovery combining instant fuzzy/exact cross-field Search (`entries`, `highlights`, `qotd`, `reflections`, `tags`) with four carousels (**Storybooks**, **Great Days**, **Tough Days**, and newest-first **Photos** opening the full-screen swipeable **PhotoViewer**) and See-all sheets.

### 3.3 Studio, Gallery Presets, Day Review & Modules
- **Studio (`Jars -> Trinkets -> Qubits`):** Read-only Form View by default with compact icon-only header controls (`Import/Export`, `Retired`, `Gallery`, `Edit Mode` rightmost -> swapped in Edit Mode for `Undo`, `Redo`, `Discard` with confirmation modal, `Save`), bottom trays (`TrinketSheet`, `QubitSheet`, `JarEditorModal`), 50-step Undo/Redo, `showWhen` conditional display rules, `inherit` read-time propagation, nested entries (depth <= 3), non-nesting `entryLinks`, single-select Library pickers hiding search/arrow once chosen, **Gallery** presets (`qotd` auto prompt with re-roll & `QOTD themes` autofill, plus editable `gratitude`, `sleep-log`, `mood-check-in`, `photo-moment`, `weekly-review`), merged Starter Studio JSON, and dynamic `studio_aliases` feeding greetings.
- **Day Review & Practice Mode:** Scheduling a future Chapter start automatically runs earlier days in Practice Mode (auto-wiping past practice days on rollover and clearing all practice data when Chapter 1 begins). **Day Review** sits dimmed on Home when its window is closed (prompting to adjust Settings on tap) and runs a separate Intro (`Title`, `Rating`, v2 `Sticker`/`Word`/`Colour` tiles) outside the 4-step progress bar (`Waiting Inbox & Drafts` -> `Saved Entries & Captures` -> `Unlogged Trinkets` -> `Reading Overview & Editable Highlight -> Save day`), paired with a quantile entry-count Chapter Heatmap and swipeable Basic Calendar on Home, plus legacy v2 Chapter ZIP import (`skip` / `overwrite` / `copy`) in Archive.
- **Cycle Tracking:** Optional non-judgmental tracker tolerating 15–90 day cycles, confirming <20-day starts, suppressing predictions when irregular or disabled, continuous Day `1..N` curves, `Period days` vs `Whole cycle` switch, period-only conditional trends, and `k-of-n` observations on `showOnCycle` parts.

### 3.4 Dashboard, Explore, Insights, Backups & Security
- **Dashboard & Explore:** Current-chapter Dashboard with Chart & Library views, interactive pointer hover tooltips, pin-to-Home (cap 5), and **Explore** sandbox (`Outcome`, optional `Factor`, `Lag 0..3`, `Line`/`Scatter`, date scope).
- **Insights Engine:** Web Worker statistical analysis across all chapters (`Numbers`, `Writing` n-grams + same-label `days_alike`, `Targets`), FDR correction, 0–10 `sureness`/`surprise`/`score`, user 1–5 rating + discard memory, and **See as chart**.
- **Privacy, Security & Dev Sandbox:** Optional device-local **PIN Lock** (`PinLockScreen`) with 3x4 numeric keypad, PBKDF2 hashing, escalating lockout, and configured security recovery question/answer; plain-language **Terms & Privacy**, **Icon Guide**, **Getting good insights** tips, and open **Dev Sandbox** previews (6-step Onboarding + isolated 90-day Demo Data session with Storybooks and Cycle spans leaving live journal data untouched until removed after Phase 8).
- **Backup, Android App, Voice & Quick Capture:** Full Backup ZIP (`formatVersion: 4`, restoring `formatVersion: 3` cleanly), automatic daily/weekly Android backups to `Documents/Trinqle/` with in-app & file-picker restore, offline local Android reminders (`@capacitor/local-notifications`), hardware Back layer navigation with unsaved-draft guards, native Android 2x2 Home Widget (`trinqle://capture`) with in-app preview, draggable animated **Companion Quick Capture** button (`Voice` via Android/Web Device Speech, interactive `Camera` screen, transient `Text`), customisable companion greetings, layer-aware Monthly Calendar previews, Markdown chapter journal ZIP (`Export my writing`), Chapter Archive ZIP (`formatVersion: 3`, importing v2 & v3), CSV wide+long exports, `trinqle_snapshots_db` rolling 3 weekly + 5 safety snapshots, Data Health Check, and Delete All Data with safety snapshot first.
