# Trinqle Changelog

Concise release log for Trinqle v3. Detailed product and technical specs live in [`docs/PRODUCT.md`](docs/PRODUCT.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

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
