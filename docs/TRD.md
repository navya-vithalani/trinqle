# Trinqle: Technical Requirements (v3.0.0)

Companion architecture doc to [`docs/PRD.md`](./PRD.md).

## 1. Stack & Architecture
- **Frontend:** TypeScript, React 19, Vite 6, Tailwind CSS 4, `@dnd-kit/*` drag-and-drop, `@fontsource/*` locally bundled typography, `lucide-react` icons wrapped by `src/core/iconRegistry.ts`, `DOMPurify` SVG sanitization.
- **PWA & Android:** `vite-plugin-pwa` (`registerType: 'prompt'`, offline app shell routing in `src/sw/`), wrapped in Capacitor 9 Android (`com.sqeptix.trinqle`, `android/`) with `@capacitor/app`, `filesystem`, `local-notifications`, `share`, `splash-screen`, `status-bar`, and `TrinqleAndroidPrint` `PrintManager` bridge.
- **Persistence:** Dexie (IndexedDB `trinqle-v3` v2 / `CURRENT_SCHEMA_VERSION: 4`, plus separate `trinqle_snapshots_db`) behind `src/data/repositories/`.
- **Enforced Layering (`eslint.config.js`):** UI components under `src/ui/**` are barred from importing `dexie` or `src/data/db` directly (`no-restricted-imports`). All reads/writes go through repositories, `src/core/settings.ts`, or `src/tools/` adapters.
- **Compliance & Consistency Guards (`src/test/`):** Automated Vitest static checks (`zero-emoji.test.ts`, `noUtcDateSlice.test.ts`, `userDateFormatGuard.test.ts`, `iconRegistry.test.ts`, `themeColorGuard.test.ts`, `timeFormatGuard.test.ts`) guard UI strings, semantic color tokens, `12h`/`24h` time preferences, date handling, and accessibility labels.

## 2. Repository Layout
```
src/
  core/        Pure TS domain logic (settings, timeValue, choiceGroup, logicalDay, showWhen, inheritance, entryValidation, studioPack, factsBuilder, insightsService, dashboardCharts, trinketHistory, searchIndex, dayPage, freeze, freezeV4, bookV4, book, bookPicks, bookPagination, bookStats, bookHtmlExport, chapterZipV3, legacyChapterImport, metrics/, engine/, cycle, cycleTrends, backupV5, export, markdownExport, snapshots, iconRegistry, pin, native/, notifications/)
  data/        Dexie v2 schema (trinqle-v3, CURRENT_SCHEMA_VERSION = 4), migrateV1ToV2.ts, reset, repositories/
  ui/          Screens (Home, Dashboard, Explore, Insights, Archive, Cycle, Profile, Settings, DayPageModal, DayReviewModal, EntriesModal, EntryModal, JarModal, JarFormView, ChapterGate), Studio (studio/), Inbox (inbox/), Book (book/), Capture (capture/), Tagging (tagging/), Onboarding (onboarding/), Pin lock (security/), Charts (charts/), Home widgets (home/), Hooks (hooks/)
  themes/      13 single-look themes with BookSkin + CSS variable injector (registry.ts)
  characters/  Piqsie SVG sprites + declarative role/clip animation engine
  tools/       Demo data generator (demoData.ts), planted effect benchmarks (plantedEffects.ts), gated Dev Sandbox isolation (devSandbox.ts)
  sw/          Service worker precache & offline navigation handlers (disabled in native shell)
android/       Capacitor Android project, MainActivity print bridge, manifest, Gradle signing/versioning
docs/          PRD.md, TRD.md, design.md, code-map.md, native-decisions.md, backlog.md
CHANGES.md     Consolidated changelog at repository root
e2e/           Playwright mobile E2E suite (390x844)
```

## 3. Data Model (`trinqle-v3`, Dexie `version(2)`, `CURRENT_SCHEMA_VERSION: 4`)
Mutable rows extend `{ id: UUIDv7, createdAt, updatedAt, deletedAt? }`. Logical dates are `YYYY-MM-DD` strings.

- **Studio Structure (`jars`, `trinkets`, `qubits`, `libraries`, `items`):**
  - `jars`: `{ id, title, description?, icon, color, order, layout ('tiles'|'form'), validFrom?, validTo? }`
  - `trinkets`: `{ id, jarId, title, shape?, icon, order, repeats, label, rating, children, suggestOnTag, tagLabel, pinToCapture, validFrom?, validTo?, showWhen? }` (inherits Jar colour).
  - `qubits`: `{ id, trinketId, kind ('yesno'|'scale'|'number'|'text'|'time'|'library'|'media'|'voice'|'link'), title, order, level ('core'|'extra'), inherit, showOnCycle?, showInCalendar?, showWhen?, validFrom?, validTo?, config }` (`choice` in Studio Pack v2 expands to grouped `yesno` qubits sharing `config.choice`).
  - `libraries`, `items`: shared tag lists (aliases, `mergedInto`) plus guarded reserved `Words` (`id: 'lib_words'`).
- **Entries, Answers, Spans, Captures & Derived Tables:**
  - `days`: `{ date (PK), chapterId?, title?, highlight?, dayRating? (1..5), stickerId?, wordItemId?, colorKey?, backfilled?, savedAt?, updatedAt, tz, practice? }`
  - `entries`, `entryLinks`, `answers`, `answerLinks`, `captures`, `captureLinks`, `spans`, `media`, `drafts`, `cycles`, `stickers`, `settings`.
  - `facts`: Derived per-day/chapter `FactRow` store (`factsBuilder.ts`) indexing typed qubit answers, item/tag IDs, merged time-of-day intervals, and inherited values, tagged with `builderVersion` for background startup rebuilds.
  - `searchIndex`: Pre-tokenized per-date `SearchIndexDoc` rows powering fast Archive search and Day Page jumps.
- **Chapters & Storybooks:**
  - `chapters`: `{ id, status ('open'|'closed'), title?, summary?, startDate, plannedEndDate, endDate?, themeId, bookThemeId?, bookPageList?, overviewStatKeys?, bestWorstPicks?, characterId, openingQuote?, closingQuote?, backCoverText?, legacy?, closedAt? }`
  - `chapterPhotos`: `{ id, chapterId, mediaId, caption?, isCover, order }`
  - `chapterFrozen`: `{ chapterId (PK), schemaVersion (3 for imported v2, 4 for native v3), rendererVersion, ... }` (`ChapterFrozenV4` snapshots Studio, entries/answers/links/spans/captures/facts, mediaRefs, dayLines, chartSnapshots, jarCounts, starredEntries, best/tough days).
  - `bookPicks`: per-chapter selections (`entry`, `moment`, `photo`, `span`, `day`, `chart`, `insight`), plus `savedCharts`, `baselines`, `runs`, `insights`.

## 4. Logical Day, Ceremony Lock & Effective Dating
- `logicalDateFromBoundary(now, dayStartsAt)`: rolls back one day when local time is before `dayStartsAt` (`03:00` default; UI picker restricted to `12 AM–5 AM` in 5-min steps). Used uniformly across forms, header date rollover timer (`msUntilNextLogicalDayBoundary`), QOTD prompt lookup, and chapter backfill (`targetDate >= chapterStartDate && targetDate < todayLogicalDate`).
- **Closing Ceremony Gate (`ChapterGate`):** Triggers automatically once logical time passes `plannedEndDate` at `ceremonyTime` (`ChapterRepository.closeChapterV4`). Writes `chapterFrozen` (`schemaVersion: 4`) before closing inside a `'rw'` transaction. Dexie hooks reject mutations touching closed chapters unless wrapped in `runBypassingClosedGuard()`.
- **Effective Dating:** Structural edits apply cleanly using `validFrom`/`validTo` (`Valid Today` vs `Valid Tomorrow`) — historical answers stay untouched.

## 5. Engines, Freezing, Backups & Security
- **Insights Worker (`core/engine/v3FactsEngine.ts`, `insights.worker.ts`):** Reads B1 `FactRow[]` across all non-legacy chapters; evaluates binary (choice options, yesno, items, text), continuous (scale, number, time-of-day), weekday, cycle-phase, lag `0..3`, and language-agnostic n-gram correlations with Benjamini-Hochberg FDR control.
- **Freezing (`core/freezeV4.ts` & `core/freeze.ts`):** `buildFrozenSnapshotV4` captures full schema-4 chapter snapshots; `readChapterFrozen()` preserves schema 4 and upgrades schema 1/2 v2 payloads to schema 3 in memory.
- **Book Assembly & Exports (`core/bookV4.ts`, `core/book*.ts`, `core/bookHtmlExport.ts`, `core/chapterZipV3.ts`):** Shared `paginateLongTextBlocks()` splits text deterministically; HTML export bundles interactive spread flipping, embedded `@fontsource/*` data-URI fonts (`exportFonts.ts`), ambient parallax orbs, and `v4_*` sections; Print PDF reuses `BookPageContent`; `chapterZipV3.ts` writes `formatVersion: 3` ZIPs while `legacyChapterImport.ts` imports both v2 (`schemaVersion: 3`) and v3 (`schemaVersion: 4`) archives.
- **Backup ZIP (`BACKUP_FORMAT_VERSION: 6`):** Exports all 28 `trinqle-v3` tables + non-device-local settings (`isDeviceLocalSettingKey` excludes `pin*` and `native_auto_backup_*` keys), dry-run validates before share/download, upgrades `formatVersion: 5` backups atomically on restore via `migrateV1ToV2Records`, and preserves both v5 and v6 safety snapshots in `SnapshotsDB`.
- **Dev Sandbox (`src/tools/devSandbox.ts`):** Spawns isolated uniquely named `TrinqleDB` + `SnapshotsDB` seeded via `seedDemoDataV3`, then deletes both databases cleanly on exit.
