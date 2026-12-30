# Trinqle: Product & Design Specification (v3.0.1)

Name: **Trinqle** (trinket + twinkle + q). Default companion name: **Piqsie** (customizable in Profile; never hardcoded in UI components). Technical architecture lives in [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md).

## 1. Summary
Trinqle is a personal, mobile-first offline PWA & Capacitor Android journal organized into **Jars (`Moments` | `Check-in`) -> Trinkets -> Qubits** and **20–45 day Chapters** that culminate in an interactive and printable **Storybook**. Users capture effortlessly in two taps (`Type`, `Voice`, `Photo`, `Video`, or up to 3 pinned trinkets), structure optionally via **Inbox**, complete Check-in or Moments entries (with explicit **Save draft** support), wrap up each day via **Day Review**, inspect any date on **Day Page** and **Trinket History**, explore chapter charts and all-history deterministic statistical insights on-device (zero cloud accounts, zero AI), and freeze completed chapters read-only in IndexedDB.

## 2. Product Principles
1. **Nothing hardcoded about the user's life.** Jars, trinkets, qubits, libraries, presets, and starter content come from versioned Studio JSON (`formatVersion: 2`) editable in-app without rewriting history.
2. **Missing is not zero.** Empty numbers/scales/times and unlogged trinkets stay absent (`null` / no entry). Standalone `yesno` and `choice` fields expose an explicit `unansweredOnSavedDay` selector (`Unanswered | No | Yes`; `Unanswered | No` for single-select Choice; default `No`) applying to visible unanswered fields on *existing* entries only when the day is saved (`savedAt`). Numbers become `0` on saved days only with `zeroOnSavedDay`.
3. **Calm, optional tracking pressure.** Save day is never blocked. Optional Cycle tracking lives under Settings; per-qubit targets sit in Qubit Advanced Settings; **Question of the Day** and starter templates live in Studio **Gallery**; **Getting good insights** tips live in Settings → About & Privacy.
4. **Past is frozen.** Closing a chapter computes an immutable `ChapterFrozen` snapshot (`schemaVersion: 4`; legacy v2 support was removed) and blocks mutations across closed chapters via Dexie hooks (allowing only cross-chapter Inbox `inbox <-> filed` status flips and open-entry incoming `EntryLink` soft-delete cleanup).
5. **Effective-dated structure protects history.** Every jar, trinket, and qubit keeps a permanent UUIDv7 ID with `activeIntervals` history. Retiring closes the open interval while restoring appends a new interval from the restore date so past gap days stay inactive. Meaning changes (`kind`, `libraryId`, or numeric `unit`) are blocked and offered **Retire & create new**.
6. **Local-first & backup-safe.** All journal data stays on-device (`trinqle-v3`, `trinqle_media_blobs`, `trinqle_snapshots_db`). PIN hashes, recovery answers, and auto-backup metadata never export in backups. Dev Tools / 90-day Demo Sandbox stay gated behind `isDevToolsEnabled()` (7 taps on version footer).
7. **Accessible & zero-emoji.** English UI chrome paired with language-agnostic text analysis; Lucide icons governed by `src/core/iconRegistry.ts`; bundled `@fontsource/*` fonts; `prefers-reduced-motion` support; WCAG AA (`>= 4.5:1`) contrast across all 13 themes; symbols/labels always paired alongside colour.

## 3. Functional Requirements

### 3.1 Chapters, Timing, Practice Mode & Closing Ceremony
- **Logical day boundary & Day Review window:** Controlled in Settings → Day & time:
  - **Day starts at** (`dayStartsAt`, default `03:00`; picker restricted to `12:00 AM–5:00 AM` in 5-min steps while displaying any imported value cleanly). Before `dayStartsAt`, entries and `timeWindow` rules belong to the previous calendar date.
  - **Day Review window** (`dayReviewStart` / `dayReviewEnd`, default `21:00–03:00`, never crossing `dayStartsAt`, plus optional **Always open (24/7)** mode). Nightly reminders fire inexact notifications at window open (skipped in 24/7 mode or while PIN-locked).
- **Chapter span & Practice Mode (20–45 days):** Scheduling a future first chapter start runs earlier days in **Practice Mode** (stamping `practice: true`, auto-wiping past practice days on rollover, clearing all practice data when a chapter starts, plus manual **Clear practice data**). Post-freeze **Practice Break** behaves as a true temporary Practice Mode when no chapter is open, with **Settings → Chapter & Practice Mode** unlocked to start or schedule the next chapter safely after closed chapters. Chapters are never numbered in UI copy and fall back to `"New Chapter"` when unnamed.
- **Pre-close window (T-2 & T-1):** Planned end date locks in the final 2 days; Home highlights closing readiness; Storybook Builder unlocks Web/Print live previews (cap 3).
- **Closing Ceremony (`ChapterGate`):** Hard-locks once planned end passes `ceremonyTime` (default `09:00`):
  1. **Intro & Final Night:** Optional logging/editing of the final night, warning on unsaved incomplete days, and trimming over-limit picks.
  2. **Empty Pages:** Default leave-out or deterministic fill for empty enabled sections.
  3. **Storybook Read-Through:** Spread reader with **Web | Print** toggle and `Edit this page` links.
  4. **Closing Quote:** Author name + one-line `closingQuote`, automatic safety snapshot, and transactional freeze (`schemaVersion: 4`).
  5. **Exports & Next Chapter:** Full Backup ZIP, Offline HTML Storybook, Print/PDF booklets, and Chapter ZIP (`formatVersion: 3`) alongside **Open Storybook**, leading directly into a non-dismissable **Start Next Chapter** form with immutable `openingQuote` (or **Take a break in Practice Mode**). ZIP-imported chapters are marked `imported: true` so they never trigger Closing Ceremony.

### 3.2 Studio, Jars, Trinkets, Qubits & Libraries
- **Read-only Form View & Edit Mode:** Studio defaults to Read-only Form View with scrollable Jar tabs and header actions (`Import/Export`, `Retired`, `Gallery`, `Edit Mode` -> `Undo`/`Redo` 50 steps, `Discard` confirm, `Save` with itemized diffs & meaning-conflict warnings). All Library and Item edits/merges stage inside the same undoable Studio draft & atomic Save transaction.
- **Permanent Jar Layouts (`Jar.layout`):**
  - **Moments (`tiles`):** 3-column shaped Trinket icon grid inheriting Jar colour (16 SVG shapes, deterministic ID fallback) with today's entry counts. Swiping moves between Moments jars.
  - **Check-in (`form`):** Inline stacked Form View (`repeats` allowed; 0–1 entry cards omit `"Entry n of m"` and show a subtle `+` button when 1 entry exists; 2+ cards swipe). Explicit footer **Save** + **Save draft** (`savedAsDraft: true`, surfaced on Home, Inbox, and Day Review Step 1) and Exit prompt (**Save as draft**, **Discard**, **Cancel**), plus crash-recovery drafts checking `loadedUpdatedAt`. Check-in trinkets are banned from `pinToCapture` and sub-entry `"Add inside"` menus.
- **Qubit Kinds:** `yesno`, `choice` (real `kind: 'choice'` storing `string[]` option IDs; 2–50 options, drag-to-reorder, comma-separated bulk add, `Buttons` wrapping chips or searchable `Drop-down` with no inline create, `Pick one` / `Pick several`), `scale` (`0..10` internal; `triangles` 7-step, `stars` 5-step, `blocks` 10-step, `slider` 10-step; compact mode keeps label/border/core glow), `number` (`unit`, `min`/`max`, `step`, `sum`/`avg`/`last`, `zeroOnSavedDay`), `text` (plain text, `multiline`, optional `maxLength`, `tags` default `true`), `time` (3-shape `{ start?, end?, durationMin? }` wall-clock `YYYY-MM-DDTHH:mm` via 24h 10-min-snap dial, `Now` disabled on backfill, natural duration parsing, default `endsOnDay` anchor, manual Yesterday/Today/Tomorrow weekday-pill selector), `library` (`multi`, `creatable`, `max`), `media` (`photo`/`video`/`both`, 1600px JPEG, 30s video cap, 3col × 2-row grid with header `+`), `voice` (5m cap, live/playback waveform, device dictation only), `link` (URL + title, no network preview).
- **Nesting & Entry Links:** Depth `<= 3` nested entries (`parentEntryId`), including **self-nesting** (e.g., Dream inside Dream); non-repeating trinkets capped at 1 live entry per logical date. Built-in trinket ratings and automatic qubit inheritance were removed in v3.0.1 (use a `scale` qubit to rate an entry). Non-nesting `entryLinks` connect related entries.
- **Conditional visibility (`showWhen`):** `weekdays`, `monthDays`, `chapterDay`, `yearDate`, `date`, `cycleActive`, logical-day `timeWindow`, and same-trinket `answer` checks. Greyed-out tap-for-schedule cue on Jars; hidden on Trinkets/Qubits (`timeWindow` never hides entries in full-day backfill Day Review).
- **Libraries & `"since"` Dates:** Shared libraries + protected `Words` (`lib_words`); colour + 5 underline styles (`solid`, `dotted`, `dashed`, `wavy`, `double`); `autoTag` toggle; optional `Item.since` (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`, years `1900..2100`) with `sinceOnEntryCreate` / `sinceOnManagerCreate` toggles (default `true`, earliest date kept on merge).
- **Gallery Presets:** Built-in **Question of the Day (`qotd`)** (424 prompts / 12 themes, logical-day rotation, chapter-unique re-roll, `labelSource.theme` autofill) plus editable **Gratitude**, **Sleep Log**, **Quick Mood Check-in**, **Photo Moment**, and **Weekly Review** templates.

### 3.3 Quick Capture, Inbox, Inline Tagging & Day Review
- **Quick Capture:** Edge-safe roaming companion (`Piqsie`) radial menu with **Type**, **Voice**, **Media**, plus up to 3 `showWhen`-filtered pinned Moments trinkets (opening `<EntryModal>` with core validation or **Save draft**). Captures save immediately with an optional label popup (**Review now** / **Later**).
- **Inbox & Structuring:** File captures into trinkets, **Use text** / **Use media**, split excerpts via **Make entry** (transactional with EntryModal save), attach across dates, **Keep as is**, or resume Entry & Check-in Jar drafts.
- **Inline Text Tagging:** **Edit** vs cursorless two-tap / long-press **Tag mode** across captures, text answers, and text entry labels (`tagLabel`). Non-blocking action bar (`Mark as tag`, `Rate`, `Make entry`, `Link entry`), trinket-tinted entry links vs library-underlined tags with overlapping layer cycling, longest-match Unicode auto-tagging + `rejected` memory, opt-in **Add as alias**, quote re-anchoring, strict enclosed-span **Use text** copying, **Add to / Replace [qubit]**, and **Tag-to-entry shortcuts**.
- **5-Step Day Review:** Standalone Intro (**Title**, 1–5 **Rating faces**, **Sticker** / **Word** / **Colour**) + 4-step bar (**Inbox & Drafts** -> **Saved Entries & Captures** notifying default-No -> **Empty Trinkets** -> **Reading Overview & Highlights -> Save day**). Highlight sentences auto-build cleanly in second person from up to 5 deduplicated starred entries + user-labeled captures and remain editable. Past days open via Day Review; closed chapters open read-only via **Day Page**.

### 3.4 Dashboard, Insights, Explore, Storybook & Security
- **Dashboard, Archive History & Explore:** Current-chapter `FactRow`-fed Dashboard (`Overview` exclusive `'All'` chip, `Time Use`, `Ratings`, `Numbers`, `Habits`, `Libraries`, gridlines/Y-axis ticks/hover crosshairs, expandable daily Polar Clocks, inline `ChartPointDetailModal`), range Time qubits emitting Start Time + Duration cards, Polar Clock & Day Lines, unified **History** tab inside Archive (AND-filtered with inline media playback), Home Pinned Carousel (cap 5), and **Explore** (`Line` with optional Factor `X` dashed overlay / `Scatter`, lag `0..3`, Pin to Home).
- **All-Data Insights & Cycle:** Web Worker `v3FactsEngine` analyzing all non-legacy chapters (choice options, time-of-day, canonical merged items, language-agnostic writing n-grams filtering `>70%` boilerplate, weekday detrending, Benjamini-Hochberg FDR, rating & discard persistence). Optional Cycle module (`15–90d`, `<20d` confirmation, suppressed predictions when irregular, continuous `Day 1..N` charts, `showOnCycle` trends).
- **Storybook Builder, Exports & Archive:** Drag-and-drop TOC, picks (`Highlights`, `QOTD`, `Insights`, `Charts`, `Photos`, `Reflections`), offline HTML Storybook (half-spine flip, embedded fonts, drifting orbs, Daily Forms carousel, `<video>`/`<audio>` controls, `Avg Day Rating` overview card), PDF booklets (`TrinqleAndroidPrint`), Chapter ZIP `formatVersion: 3` (legacy v2 archives removed), tabless Archive (`SearchIndex` + carousels + swipeable `PhotoViewer`).
- **Backups, Health, Snapshots & Security:** Backup `formatVersion: 7` (**Full** ZIP with `media/`, binary `chapterPhotos/*`, custom `stickers/*` + **Data** ZIP restoring v6/v7), configurable Android `Documents/Trinqle/` auto-backups (`daily`/`weekly`/`monthly`/`off`, latest 5) + system `.zip` restore, rolling weekly & pre-destructive snapshots with per-snapshot ZIP export, `DataHealthModal` quota bar & cleanup, fail-closed settings boot, 3x4 PIN Lock with persistent failure throttling, opt-in `FLAG_SECURE`, immediate hide lock (`0 min`), current-PIN guard on recovery Q/A edits, and hardware Back-stack navigation.

---

## 4. Design System & UI Conventions

Mood: calm, tactile, uncluttered, local-first. Icons come strictly from `src/core/iconRegistry.ts` (`lucide-react`); zero emojis in UI or copy.

### 4.1 Themes & Tokens
Every component styles itself through CSS variables injected by `src/themes/registry.ts` (shared defaults in `src/themes/defaults.ts`). Thirteen **single-look themes** ship bundled with local `@fontsource/*` fonts (no runtime light/dark toggle or archive monochrome override):
`cutesy-light`, `cutesy-dark`, `clay-light`, `clay-dark`, `retro`, `royal`, `newspaper`, `cyberpunk`, `minimal-pro`, `comic`, `pixel`, `paper-journal` (`'Dancing Script'` display + `'Caveat'` subtitle + `'Kalam'` body with cotton-paper grain and ruled lines), `midnight`.

Each theme defines app tokens (`color` including `muted`, `onAccent`, `onInk`, `onSuccess`, `onWarn`, `onDanger`, plus `shape`, `depth`, `type` including optional `fontSubtitle`, `space`, `motion`) and a **`BookSkin`** (`coverGradients`, `coverInk`, `coverSubInk`, `spineColor`, `pageBg`, `accentBorder`, `coverPatternCss`, `pagePatternCss`, `fontTitle`, `fontSubtitle?`, `fontBody`).

### 4.2 Navigation & Screen Layout
Bottom 5-tab bar: **Archive | Dashboard | Home | Insights | Profile**.
- **Home:** Live logical-date header -> Chapter Countdown / Practice banner -> Waiting Inbox & Incomplete Past Days banners -> **Day Review Card** -> Companion Stage & **Basic Calendar Card** (`Completion | Rating | Cycle` layers) -> **Home Chart Carousel** (cap 5 pinned charts) -> **Jar App Icon Grid** (long-press reorderable) -> Overdue Backup Banner.
- **Archive:** Tabbed **Archive | History** view with `SearchIndex`-backed search bar (jumping to matched dates on **Day Page**, legacy filter toggle), horizontal **Storybooks**, **Great Days**, **Tough Days**, and **Photos** carousels, and unified **History** (`TrinketHistoryPanel` with trinket selector, search, sort, AND qubit filters, and inline media playback).
- **Dashboard / Explore / Insights / Cycle:** As described in Section 3.4; floating **Explore** launcher on Dashboard.
- **Profile & Settings:** Profile hosts theme/character previews, Studio Editor, Libraries, Stickers, PIN Lock status, Backup v7 export/restore, Snapshots, and Data Health. Settings groups Day & Time, Day Setup, Preferences, Cycle toggle, Storybook Ceremony Time, Local Notifications, Automatic Backups (Android), Privacy PIN, About & Guides, and developer-gated Dev Sandbox Previews.

### 4.3 Modal, Studio & Responsive UI Rules
- **Zero text truncation (`...`):** Never truncate titles, labels, badges, summaries, or option text with `truncate` / `text-ellipsis` / `line-clamp`. Use `break-words whitespace-normal min-w-0`.
- **Toggle vs Dropdown/Modal:**
  - **<= 3 fixed static options** MUST use an inline segmented toggle (`SegmentedToggle`: e.g. `Moments jar | Check-in jar`, `None | Text | Library`, `Pick one | Pick several`, `Core | Extra`, `Both | Photo | Video`, `Sum | Avg | Last`, `Active | Rated | Discarded`).
  - **> 3 fixed options** or **dynamic sets** use a compact trigger + dropdown panel or focused modal.
- **Shared primitives:** Reuse `<Modal>` / `<ConfirmDialog>`, `<SegmentedToggle>`, and `<EmptyState>` across dialogs instead of bespoke modal overlays.
- **Studio Read-Only vs Edit Mode & Trays:** Studio opens in **Read-only Form View** with **Jars | Libraries** top toggles and horizontal Jar tabs (no Icon View, no bottom navbar so `OverlayBottomSheet` sits flush at `bottom: 0`). Top bar holds `Import/Export`, `Retired`, `Gallery`, and `Edit Mode` (`Undo`/`Redo`/`Discard`/`Save`). Editing existing items opens compact bottom drawers; creating a new Jar, Trinket, or Qubit opens a centered blurred dialog with a bottom **Done** button (X/Back discards the draft item). Top-left back arrow exits to **Profile** (prompting on unsaved edits).
- **Conditional display UI (`ShowWhenEditor`):** Labeled **"Conditional display"** (never "Show when"), master-checkbox gated, with button-shaped condition pills filled with `--color-accent` when active and each rule's value printed directly beneath its pill.
- **Jar & Entry modals:** `h-[92dvh]` keyboard-safe modal (`useVisualViewportInset`) with optional description banner, no top `X` or header prev/next arrows. Moments shows a compact bottom-left **Exit**; Check-in shows 50/50 **Exit | Save**. Sub-entries (**Add inside**) render inline inside the parent Entry modal and validate/save together from the parent footer; missing core/required fields auto-scroll and pulse offending labels. All native `<select>` popups are replaced by portaled `InlineDropdown`.
- **Accessibility:** Honor `prefers-reduced-motion` via `usePrefersReducedMotion()` + CSS overrides; map every icon-only button to `src/core/iconRegistry.ts` (`data-icon-id` + `aria-label`); never rely on colour alone.
- **Storybook Viewer & Closing Ceremony:** Unnumbered covers + numbered inner spreads (landscape height clamped to `min(430px, 100dvh - 132px)` on compact phones); clickable Overview TOC links in Web/HTML; Best & worst days timeline (inline expandable highlights in Web/HTML, top/bottom highlight blocks in Print/PDF); non-skippable `ChapterGate` overlay when ceremony time passes.

---

## 5. Parked Ideas & Post-v3 Backlog

Items deliberately left out of v3.0.0 so no idea is lost. None is required for the core daily journaling loop. **Do not build any item here without an approved spec.**

Data-impact tags:
- **Additive:** adds optional fields, tables, or screens without changing existing history.
- **Schema:** requires a new IndexedDB version and data migration when built.
- **None:** presentation or read-time logic only.

### 5.1 Future Product & UX Backlog
- **Threads — Phase 8 (Additive, design undecided):** Long-running side quests and projects collecting related captures and entries across days/weeks/months with milestones, timeline view, `"Add to thread"`, thread-based insight drivers, and Archive search support. Existing `entryLinks` and capture IDs stay stable for future linking.
- **Adaptive cycle model (None):** Continuous blended model (`weight = min(1, validCompletedCycles / 8)`) with an `"Adapted to you: X%"` badge and expected phase ranges for irregular cycles.
- **Motion setting (None):** Independent `Full | Reduced | Off` motion preference alongside OS `prefers-reduced-motion`.
- **More fun onboarding (None, depends on Motion setting):** Staggered card entrances, parallax/floating shapes, reactive companion poses, and completion micro-interactions degrading cleanly under reduced motion.
- **Custom chart colours (Additive):** Explicit per-qubit (and optionally per-item) colour override with contrast warning and `Automatic` reset, preserved in Studio JSON, Backups, and closed chapters.
- **Optional Day Review mode (Additive / None):** Toggle to turn off nightly Day Review prompts for lightweight ad-hoc logging.
- **Optional / open-ended Chapters mode (Additive / Schema):** Continuous journaling without fixed 20–45 day Chapters or forced Closing Ceremonies, with on-demand Storybooks for any date range.

### 5.2 Data Model, Libraries & Capture Enhancements
- **Richer libraries (Additive):** Per-library custom properties stored on `Item` values.
- **Undated life-database items (Additive / Design):** Long-lived undated spaces (idea banks, brainstorming boards, vision boards).
- **Library trees (Additive):** Nested hierarchical items (`parentItemId`, e.g., `Food -> Dinner -> Pasta`).
- **Voice transcription & dictation formatting (Additive):** Device dictation only in v3.0.0; revisit cloud/on-device transcription or Android 13+ `EXTRA_ENABLE_FORMATTING` only with explicit opt-in and privacy copy.
- **Quick-capture workflows (Additive / None):** Optional tap-to-repeat last capture type, live start/stop timer moments, video trimming/compression beyond the 30s cap.
- **Apply auto-tags to existing text (None):** On-demand `"Apply to open chapter"` action in Library Manager.
- **Optional "expected shape" on time qubits (Additive):** Per-qubit `Either | Point | Range` so Day Review can flag open-ended Ranges missing an end time.
- **Choice qubit extensions (Additive / None):** Circular segmented dial layout, per-option tracking targets, group share charts, raising the 8-option ceiling if needed.
- **Custom prompt-bank trinkets & importable presets (Additive):** User-managed rotating `auto` prompt banks and shareable Gallery preset packs.
- **Required trinkets soft nudge (Additive):** Optional `required` flag ordering trinkets first in Day Review's Empty Trinkets step (never blocking Save day).
- **Piqsie companion & stage redesign (None):** Fresh art pass for the 7 companion sprites and textured stages.
- **Themed built-in keyboard (None):** Optional in-app styled keyboard overlay.

### 5.3 Analytics, Insights & Time Zones
- **Tag & item context insights (Additive):** Per-entry comparisons for rated tags/items across co-occurring tags, sibling answers, parent entries, and trinkets.
- **Entry-level insight tests (Additive):** Drivers behind per-day entry counts and individual entry ratings.
- **Curious tier (Additive):** Lower-sureness surprising associations surfaced in a dedicated, clearly separated section (`tier: 'curious'`).
- **Rolling windows for insights (Additive):** 7-day rolling averages/totals as lag drivers.
- **Gap-based & continuity insights (None):** Inter-entry elapsed gap metrics from `TimeValue` and `entries.at`.
- **Dashboard & Archive extras (None):** Standalone Average-by-Weekday metric chart, unified Library-item history view, `On this day` yearly resurfacing, `Photos of the month` Storybook section, dedicated QOTD Archive carousel, and optional QOTD Storybook pages.
- **Custom Calendar dot layers (None):** Quick-toggle layer highlighting entries of a chosen trinket directly on Calendar cells.
- **Movable day break in HTML Storybook (None):** Interactive reader control shifting the Day Lines break.
- **Time zones (Additive):** Optional `tz` per entry/capture for cross-timezone travel continuity.

### 5.4 Storage, Native Android & Integrations
- **Password-encrypted backups (Additive):** Optional passphrase encryption for exported Full/Data Backup ZIPs with versioned container format and key-loss warnings.
- **Meaning-based semantic search (Additive):** On-device embedding search.
- **Android capture shortcuts & overlay — Phase 7 follow-ups (Additive, native Kotlin):** Direct deep links (`trinqle://capture/text`, `/voice`, `/media`), ongoing shade notification, App Shortcuts, Quick Settings tile, Widget Inbox badge count, and optional system overlay button.
- **External app modules (Additive):** Importer pipeline reusing `Entry.source` + `[source+externalId]` indexes.

### 5.5 Rejected Decisions for v3.0.0 (Recorded Rationale)
- **Jar-level repeating form submissions & Check-in trinkets in pins / "Add inside":** Rejected to preserve clean `entryId` ownership and nesting invariants.
- **Per-trinket custom colour picker:** Replaced by inheriting the parent Jar colour paired with 16 distinct Trinket SVG shapes.
- **Per-visit `Tiles | Form` layout toggle inside Jars:** Replaced by permanent per-jar `layout` (`'tiles'` Moments vs `'form'` Check-in).
- **Auto-transcribing recorded Voice captures via bundled Whisper/cloud:** Removed in v2.2; device dictation and editable transcripts cover voice text cleanly without large weights or network dependencies.
