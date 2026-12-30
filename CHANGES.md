# Trinqle Changelog

Concise release log for Trinqle v3. Detailed product and technical specs live in [`docs/PRODUCT.md`](docs/PRODUCT.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## v3.0.1

### Data Model & Upgrades
- Replaced grouped `yesno` choice qubits with real **`kind: 'choice'`** qubits (`src/core/choice.ts`, `ChoiceWidget.tsx`) storing selected option IDs as `string[]`, supporting 2–50 options, inline `Buttons` / searchable `Drop-down` display (no create), comma-separated bulk option entry, drag-only reorder, and `showWhen.answer` / per-option fact emission preserving existing chart & insight IDs.
- Removed built-in trinket ratings (`Trinket.rating` / `Entry.rating`; day & tag/span ratings kept) and automatic qubit inheritance (`core/inheritance.ts`, `Qubit.inherit`; extracted `src/core/entryDisplay.ts`).
- Allowed **self-nesting** of trinkets in Studio and Entry nesting while keeping the 3-level depth limit.
- Added one-time v3.0.1 Studio upgrade (`src/core/studioUpgrade.ts`) with a `before_schema_upgrade` safety snapshot, also applied when restoring v3.0.0 backups or snapshots.

### Bug Fixes & Data Safety
- Added `android.permission.MODIFY_AUDIO_SETTINGS` and `android:windowSoftInputMode="adjustResize"` in `AndroidManifest.xml`.
- Protected media referenced by retained safety snapshots (`data/media.json`) during full backup restore.
- Preserved real `drafts` in `clearPracticeData` once any real chapter has existed.
- Made native `day_saved` auto-backup always overwrite that day's backup file regardless of schedule interval.
- Stopped `exportBackupV5Blob` from stamping `lastBackupAt` by default; UI only stamps and shows "saved" when share/save is not cancelled.
- Fixed compact `ScaleWidget` to show label, core glow, and pulse across all 4 appearances.
- Added Day Review title/highlight draft autosave & restore and caught save errors without losing typed text.
- Auto-generated and persisted `importKey` for hand-made jars, trinkets, qubits, choice options, and libraries so export → Update import never duplicates items.

### UI, Fonts, Starter Studio & Release Prep
- Updated Onboarding to hide opening line when scheduling a future start.
- Blank-by-default titles for new jars, trinkets, qubits, libraries, and choice options (filling `"Jar N"` / `"Trinket N"` / `"Qubit N"` / `"Library N"` / `"Option N"` only on save); swept remaining `"question"` labels to `"qubit"`; disabled backdrop-tap close on creation modals; removed Library Manager shortcut from library qubits and added `"+ new library"` on trinket library labels; switched duration targets to hours + minutes; removed big dashed `"Add media"` box after 1+ media in favor of a small header `+` button inside a 3col × 2-row media qubit.
- Added optional `fontSubtitle` theme token and bundled **Dancing Script** (headings), **Caveat** (subtitles), and **Kalam** (body) via `@fontsource` for Paper Journal.
- Updated `src/content/starter-studio.json`, all 6 presets (`studioPresets.ts`, fixing `mood-check-in` `'faces'` → `'triangles'`), and rewrote `src/content/STUDIO_SCHEMA_GUIDE.md` with a test-verified valid example (warning on deprecated `settings.capture.videoMaxSeconds`).
- Bumped version to `3.0.1` (`package.json`) and Android fallback defaults to `300010` / `"3.0.1"` (`android/app/build.gradle`).
- Unified qubit code & UI naming (`src/ui/widgets/` → `src/ui/qubits/`, `*Widget` → `*Qubit`), standardized Studio sheet titles (`sheetTitle.ts`, `"New Qubit"` instead of `"New Choice"`), extracted shared `QubitCardShell` (fixing missing border on compact triangles scales), set dropdown `choice` qubits to 3 columns, hid single-select `choice` dropdown input/arrow once selected, and portaled all choice menus.
- Replaced every native `<select>` app-wide with a shared portaled `InlineDropdown` (`src/ui/components/InlineDropdown.tsx` + `anchoredPanelPos.ts`).
- Removed Jar header prev/next arrows and per-trinket `History` buttons from Jars/Entries; added a unified **History** tab inside Archive (`TrinketHistoryPanel` with trinket selector, search, sort, AND qubit filters, and inline media playback).
- Extracted shared `AnswerMediaPreview` for inline photo/audio/video playback in Day Page, Entries modal, Day Review, Archive History, and Chart point detail.
- Upgraded Dashboard & Home charts with horizontal gridlines, Y-axis ticks, hover/drag crosshair readouts, clickable choice dots, per-card optimistic toggles (no full recompile on Bar/Line, Polar/Day lines, Star, or Pin), expandable daily Polar Clocks sharing the main clock's hide toggles, inline `ChartPointDetailModal` instead of jumping to Day Review, and matching Home section headings for Charts and Calendar.
- Removed deprecated `baseUrl` from `tsconfig.json` (using `./src/*` in `paths` directly).

### Pre-Release Audit Fixes (v3.0.1)
- Forced full `facts` & `searchIndex` rebuild when `runOneTimeStudioUpgradeV301()` upgrades existing data, and fixed deleted-first answer merging & `activeIntervals` open-interval preservation in `studioUpgrade.ts`.
- Excluded `day_review_draft_*` and `studio_upgrade_v301_done` from Backup ZIPs / Safety Snapshots via `isDeviceLocalSettingKey`.
- Fixed `validator.ts` to allow direct `choice` qubit keys in `showWhen.answer`, reject `'faces'` on scale qubits, and validate `choice.config.unansweredOnSavedDay`.
- Checked `downloadOrShareFile` outcome in `RecoveryModal.tsx`, hid Opening Line in `PracticeModeModal.tsx` when scheduling a future start, fixed stale `mood-check-in` preset subtitle & `iconRegistry.ts` copy, added `choice_dropdown_toggle` icon ID, removed unused `Encoding` import/retry in `autoBackup.ts`, and gated the `HomeScreen` Practice Mode banner until initial load completes.
- Removed unused `@fontsource/patrick-hand` imports from `main.tsx` and `exportFonts.ts`, stripped ~101 KB of C2PA metadata from 13 SVG assets, stabilized `nativeNotificationsHaptics.test.ts`, marked all temporary `v3.0.0 -> v3.0.1` upgrade/compatibility code with `TEMP(v3.0.0 -> v3.0.1)` comments, and synced `README.md`, `docs/PRODUCT.md`, and `docs/ARCHITECTURE.md` to v3.0.1.

---

## v3.0.0

### Core Architecture & Data Model
- Replaced fixed nightly forms with flexible **Jars (`Moments` | `Check-in`) -> Trinkets -> Qubits** (`trinqle-v3`, Dexie v2, `28` stores, `CURRENT_SCHEMA_VERSION = 4`), permanent UUIDv7 IDs, `activeIntervals` effective dating, and closed-chapter IndexedDB write guards.
- Out-of-DB media storage (`trinqle_media_blobs` on web, `Directory.Data/media/` on Android), soft-delete cascades, and rebuildable derived stores (`facts`, `searchIndex`, `baselines`, `runs`, `insights`).
- Unified 3-shape `TimeValue` (`{ start?, end?, durationMin? }`) with 24h clockwise 10-minute-snap SVG dial and manual Yesterday / Today / Tomorrow selector.
- Grouped `choice` qubits (2–8 options, single/multi select, balanced 1/2-row segmented bar, drag-to-reorder), Jar colour inheritance, and 16 Trinket SVG silhouettes.
- Optional partial **Since** dates (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`) on Library items with per-library toggles and earliest-date merge preservation.

### Journaling, Capture, Tagging & Day Review
- **Quick Capture (`Piqsie`)** radial launcher (**Type**, **Voice** 5m + waveform, **Media** photo/30s video with live retake/flip, up to 3 pinned Moments trinkets).
- **Inbox & Structuring** with cursorless two-tap inline text tagging, auto-tagging + `rejected` memory, Unicode whole-word matching, overlapping layer cycling, quote re-anchoring, **Make entry** / **Link entry**, and Check-in Jar **Save draft** support.
- **5-Step Day Review** (standalone Intro + Inbox/Drafts -> Entries -> Unlogged -> Overview & auto-highlights -> Save day) with independent **Day starts at** (`12 AM–5 AM`, default `03:00`) and **Day Review window** (+ 24/7 mode).
- **Studio Editor** with Read-only Form View, Edit Mode (50-step Undo/Redo, itemized Save diffs, meaning locks), unified atomic Library/Item staging, **Conditional display** pills, **Gallery** presets (including 424-prompt **QOTD**), and JSON Pack v2 Import/Export.
- **Pre-first-chapter Practice Mode** (auto-clearing past practice days on rollover and on Chapter 1 start).

### Analytics, Storybook, Backups & Security
- **Dashboard** (current chapter, Polar Clock & Day Lines, Start/Duration cards, Habits/Libraries/Numbers/Ratings), **Explore** (`Line`/`Scatter`, lag `0..3`, Factor overlay), and AND-filtered **Trinket History**.
- **All-History Insights Engine** (Web Worker, Mann-Whitney U, Spearman, weekday detrending, lag tests, CUSUM, outliers/stretches, Cycle phases, language-agnostic n-grams, BH FDR on inferential tests, rating & discard persistence).
- **Archive & Search** (`SearchIndex` NFKC + NFD diacritic folding, edit distance `<= 1`, Storybooks / Great / Tough / Photos carousels, swipeable `PhotoViewer`, read-only **Day Page**).
- **Closing Ceremony & Storybook v4** (`schemaVersion: 4` freeze, drag-and-drop TOC Builder, offline HTML & Print/PDF booklets, Chapter ZIP v3 export/import, forced Next Chapter or Practice break).
- **Backup v7** (Data & Full ZIP with binary `chapterPhotos/*` & custom `stickers/*`), rolling weekly & safety snapshots (`trinqle_snapshots_db`) with per-snapshot ZIP export, and `DataHealthModal`.
- **13 WCAG AA single-look themes** (including **Paper Journal** with `'Caveat'` + `'Patrick Hand'`), zero emojis, `iconRegistry.ts`, reduced-motion support, and visual-viewport keyboard handling.
- **Privacy & Native Android:** PBKDF2-salted PIN Lock with persistent IndexedDB failure throttling, opt-in `FLAG_SECURE`, immediate hide lock (`0 min`), current-PIN guard on recovery edits, Capacitor 9 Android (`compileSdk`/`targetSdk 35`, `allowBackup="false"`), 2×2 Kotlin Home Widget, on-device `DeviceSpeechPlugin`, local notifications, rotating `Documents/Trinqle/` auto-backups, and fail-closed boot error screen.

### Post-Audit Cleanup
- Replaced custom ZIP encoder/decoder with `fflate` (shrunk `src/core/zip.ts` from 521 → 165 lines, raised JSON zip-bomb ratio cap, added library-grade Deflate/Unzip).
- Removed all obsolete v1/v2 legacy code (`src/legacy/`, `metrics/`, `sessions.ts`, `tracking.ts`, `freeze.ts`, `book.ts`, `bookStats.ts`, `bookPicks.ts`, `bookPagination.ts`, `charts/compiler.ts`, `BookVisualSections.tsx`, `legacyCleanup.ts`, `OldDataNoticeModal.tsx`, `migrateV1ToV2.ts`, dead Case B/helper in `legacyChapterImport.ts`, and v2 functions in `cycle.ts` & `bookHtmlExport.ts`).
- Renamed `V2Repositories.ts` → `ChartAndPickRepositories.ts`, shrunk golden fixtures (`4.78 MB` → `61.9 KB`), split `v3FactsEngine.ts` into `v3FactsEngine.ts` + `v3Descriptors.ts` + `v3TextInsights.ts`, reused `isNonEmptyAnswer` & cached effective maps in `factsBuilder.ts`, and merged 5 small policy guard tests into `staticPolicyGuards.test.ts`.
- Deduplicated theme boilerplate (`src/themes/defaults.ts`), shared `formatBytes` (`src/core/binary.ts`), reused `usePrefersReducedMotion`, and extracted reusable `<Modal>` / `<ConfirmDialog>`, `<SegmentedToggle>`, and `<EmptyState>` primitives (migrating 6 dialog modules).
- Consolidated `docs/design.md` and `docs/parked.md` into `docs/PRODUCT.md`, renamed `docs/TRD.md` to `docs/ARCHITECTURE.md`, removed `docs/code-map.md`, condensed `CHANGES.md`, and added continuous-cleanup rule to `AGENTS.md`.

### v3.0.0 Release-Readiness Fixes (P0 & P1)
- **Practice Mode & Chapter Flow:** Preserved `practice: true` on updated `Answer` / `AnswerLink` rows (`AnswerRepository`, `DraftRepository`); made post-freeze Practice Break a true temporary Practice Mode (`openChapterIds.size === 0`) with unlocked `ChapterScheduleCard` (clamped after closed chapters) and rollover cleanup; fixed `ChapterGate` post-freeze stale summary fetch, `blockBack`, and Practice Break visibility; made Onboarding Skip revert previewed theme without silently scheduling Chapter 1.
- **Data & Media Safety:** Protected soft-deleted Trash media references in `MediaRepository.getReferencedMediaIds()` until `emptyTrash()` purges them (also fixed O(N×M) rescan); allowed cross-chapter Inbox `inbox <-> filed` status flips and scoped incoming `EntryLink` soft-delete cleanup while keeping closed-chapter content immutable; fixed `snapshots.ts` cross-pruning, `mediaService.ts` failed thumbnail `thumbPath`, `backupV5.ts` core table check & quota double-counting, and `autoBackup.ts` date sorting & double base64 encode.
- **Analytics, Storybook & UI Polish:** Excluded `legacy` facts from `insightsService.ts` min-day gate; capped unended Cycle active state at 10 days in `factsBuilder.ts`; updated `v3FactsEngine.ts` evidence recency, `cycleStats.isRegular`, `timeOfDay` wording, and language-agnostic `>70%` boilerplate n-gram filter; fixed `bookHtmlExport.ts` video/audio rendering, escaped `tp.underline`, and `avgDayRating` stat card; remapped `mediaRefs` & `starredEntries` on chapter `'copy'` import; stopped `HomeScreen` remounting on save (`refreshTick` prop); made `BookViewer` landscape spread height responsive to short mobile viewports.
