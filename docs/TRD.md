# Trinqle: Technical Requirements (v2.2.0)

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
  core/        Pure TS domain logic (settings, formEngine, logicalDay, book, bookPicks, bookPagination, bookStats, bookHtmlExport, freeze, metrics/, engine/, charts/compiler, cycle, tracking, fullBackup, export, markdownExport, snapshots, search, qotd, iconRegistry, pin, timeRange, native/, notifications/)
  data/        Dexie v2 schema (trinqle-v3), v1->v2 migration (migrateV1ToV2.ts), reset, studioPack/ (formatVersion 1 & 2), repositories/
  ui/          Screens (Home, Dashboard, Insights, Explore, Archive, Cycle, Profile, Settings), Storybook (book/), Nightly form (form/), Form editor (editor/), Onboarding (onboarding/), Pin lock (security/), Charts (charts/), Calendar/Stage (components/), Layer-history Back navigation (hooks/backStack.ts)
  themes/      13 single-look themes with BookSkin + CSS variable injector (registry.ts)
  characters/  Piqsie SVG sprites + declarative role/clip animation engine
  tools/       Demo data generator (demoData.ts), planted effect benchmarks (plantedEffects.ts), gated Dev Sandbox isolation (devSandbox.ts)
  sw/          Service worker precache & offline navigation handlers (disabled in native shell)
android/       Capacitor Android project, MainActivity print bridge, manifest, Gradle signing/versioning
docs/          PRD.md, TRD.md, design.md, code-map.md, native-decisions.md, backlog.md
CHANGES.md     Consolidated changelog at repository root
e2e/           Playwright mobile E2E suite (390x844)
```

## 3. Data Model (`trinqle_db`, `schemaVersion: 2`)
Mutable rows extend `{ id: UUIDv7, createdAt, updatedAt, deletedAt? }`. Logical dates are `YYYY-MM-DD` strings.

- **Form Structure:**
  - `sections`: `{ id, name, icon, order, validFrom?, validTo? }`
  - `questions`: `{ id, sectionId, parentId?, label, icon?, order, repeats, showWhen? }`
  - `parts`: `{ id, questionId, label, kind, order, level ('core'|'extra'), gate?, showWhen?, showOnCycle?, showInCalendar?, config }` (`ScaleConfig` normalizes all values to `0..10` with `{ display: 'stars'|'slider'|'blocks'|'faces', divisions }`, `PartConfig.tracking` defines targets).
- **Daily Capture & Libraries:**
  - `libraries`, `items`: shared tag lists plus guarded reserved `Words` (`id: 'lib_words'`).
  - `days`: `{ date (PK), chapterId, title?, highlights? (<=5000 chars), dayRating? (1..5), stickerId?, wordItemId?, colorKey?, backfilled, filledAt, editedAt?, tz }`
  - `answers` (`&[date+partId+instance]`), `answerLinks`, `cycles`.
- **Chapters & Storybooks:**
  - `chapters`: `{ id, status ('open'|'closed'), title?, summary?, startDate, plannedEndDate, endDate?, themeId, characterId, openingQuote?, closingQuote?, reflections? (ChapterReflections), bookThemeId?, bookPageList?, overviewStatKeys?, highlightDisplay?, bestWorstPicks?, previewCount?, formSnapshotStart?, closedAt? }`
  - `chapterPhotos`: `{ id, chapterId, blob, caption?, isCover, order }`
  - `chapterFrozen`: `{ chapterId (PK), schemaVersion (3), rendererVersion (1), title, summary?, startDate, endDate, themeId, bookThemeId?, characterId, overviewStats, daysPerRating, dayStrip, highlights, qotdEntries, reflections, charts, dayLines, targetStats?, insights, formDiff, formSnapshotStart, formSnapshotEnd, pageList?, openingQuote?, closingQuote?, backCoverText?, bestWorstPicks?, pickedPhotoIds? }`
  - `bookPicks`: per-chapter selections (`highlight`, `qotd`, `insight`, `chart`, `photo`).
  - `qotdEntries` (`&date`), `savedCharts`, `baselines`, `runs`, `insights`, `stickers`, `settings`.

## 4. Logical Day, Ceremony Lock & Effective Dating
- `logicalDate(now, tz, formWindowEnd, formWindowStart)`: rolls back one day when local time is before `formWindowEnd` (`03:00` default). Used uniformly across nightly forms, header date rollover timer (`msUntilNextLogicalDayBoundary`), QOTD prompt lookup, and backfill validation (`today-3 .. today-1`).
- **Closing Ceremony Gate:** Triggers automatically once logical time exceeds `plannedEndDate` at `ceremonyTime` (`ChapterRepository.closeChapterWithCeremony`). Dexie hooks reject mutations touching closed chapters unless wrapped in `runBypassingClosedGuard()`.
- **Effective Dating:** Structural edits apply cleanly using `validFrom`/`validTo` scoped to **Today** (from chapter start / tomorrow if today is saved) or **Tomorrow** (`tomorrow`) — historical answers and completions stay untouched.

## 5. Engines, Freezing, Backups & Security
- **Insights Worker (`core/engine/`):** Deterministic Mann-Whitney U, Cliff's delta, Spearman correlation, CUSUM change points, repeating-session clustering (`sessionTests.ts`), language-agnostic text n-grams + same-label matching (`textAnalysis.ts`), target hit-rate correlations (`targetTests.ts`), Benjamini-Hochberg FDR control, `sureness * surprise` scoring (`score >= bar`).
- **Freezing (`core/freeze.ts`):** `buildFrozenChapter` snapshots chart models, normalized Day Lines keyed by Question Label with distinct colors, target statistics, QOTD summary, highlights, best/worst selections, form diffs (suppressed for first chapters), and reflections; `readChapterFrozen()` upgrades v1 payloads in memory on read.
- **Book Assembly & Exports (`core/book*.ts`, `core/bookHtmlExport.ts`):** Shared `paginateLongTextBlocks()` + CSS page box splits text deterministically with zero truncation. HTML export bundles standalone interactive spread flipping (`#turnLeaf`), ambient parallax orbs, Daily Forms looping carousel, and inline clickable Best/Worst highlights. PDF printing reuses `BookPageContent` (`isPrintMode={true}`) alongside Daily Forms booklet formatting.
- **Backup ZIP (`BACKUP_FORMAT_VERSION: 6`):** Exports all 24 v3 tables + non-device-local settings (`isDeviceLocalSettingKey` excludes `pin*` and `native_auto_backup_*` keys), dry-run validates before share/download, upgrades `formatVersion: 5` backups atomically on restore via `migrateV1ToV2Records`, and preserves both v5 and v6 safety snapshots in `SnapshotsDB`.
- **Dev Sandbox (`src/tools/devSandbox.ts`):** Spawns isolated uniquely named `TrinqleDB` + `SnapshotsDB` seeded via `seedFreshDemoExperience`, then deletes both databases cleanly on exit (gated in Settings behind `isDevToolsEnabled()`).
