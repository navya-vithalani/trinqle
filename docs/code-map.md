# Trinqle Code Map

Folder-level overview of the project structure and layering rules.

## Layering Rule
- UI modules (`src/ui/**`) never import `dexie` or `src/data/db` directly (enforced by ESLint `no-restricted-imports`). All persistence goes through `src/data/repositories/**` or typed settings/export helpers in `src/core/**`.

## Source Folders (`src/`)

- **`src/data/`** — IndexedDB (Dexie v2), schema types, upgrades, and repositories:
  - `types.ts`: Canonical v2 entity interfaces (`Section`, `Question`, `Part`, `Day`, `Chapter`, `QotdEntry`, `SavedChart`, `BookPick`, `ChapterPhoto`, `ChapterFrozen`, `FormPack`, etc.) and constants (`WORDS_LIBRARY_ID`, `CURRENT_SCHEMA_VERSION`).
  - `db.ts`: `TrinqleDB` Dexie v2 schema, closed-chapter write-protection hooks, and pre-upgrade snapshot hook.
  - `migrations.ts`: Full v1 -> v2 schema upgrade (`runV1ToV2Upgrade`) and legacy answer-link helpers.
  - `reset.ts`: Wipes user data cleanly after saving a safety snapshot and re-seeding default settings + reserved `Words` library.
  - `repositories/`: Data access layer (`ChapterRepository`, `DayRepository`, `FormRepository`, `LibraryRepository`, `CycleRepository`, `SettingsRepository`, `QotdRepository`, `SavedChartRepository`, `BookPickRepository`).
  - `formPack/`: Bundled/portable form-pack validation (`validator.ts`), import (`importer.ts`), and export (`exporter.ts`).

- **`src/core/`** — Pure domain logic, workers, exports, settings, and checks:
  - `settings.ts`: Single typed `AppSettings` schema, defaults, legacy `localStorage` migration, device-local key filtering (`isDeviceLocalSettingKey`), and listeners.
  - `formEngine.ts`: Question/part visibility (`showWhen`, gates, sub-questions, `cycleActive`, date rules), completeness checking, and time-range overlap detection.
  - `freeze.ts`: Builds immutable `ChapterFrozen` payloads (`schemaVersion: 2`) on chapter close plus `readChapterFrozen()` for version-aware v1 -> v2 in-memory reading.
  - `colors.ts`: 12 named `COLOR_SWATCHES`, 1–5 `DAY_RATING_LABELS`, and rating conversion helpers.
  - `logicalDay.ts`: Local calendar date calculation respecting form-window end boundary (`3:00 AM` default).
  - `limits.ts`: Character length caps and max collection bounds across entities.
  - `chapters.ts`: Chapter duration/progress bounds and end-date rules.
  - `metrics/`: Daily metric table builder, streaks, time-range stats, library frequencies, and 1–5 day rating stats.
  - `engine/`: Deterministic insights generator (`generator.ts`, `stats.ts`, `phrasing.ts`, Web Worker wrapper).
  - `fullBackup.ts` & `export.ts`: Verified Full Backup ZIP (`formatVersion: 3`), Chapter Archive/Backup ZIP (`formatVersion: 2`), CSV export, and browser persistence checks.
  - `snapshots.ts` & `healthCheck.ts`: Separate `SnapshotsDB` rolling 5-slot safety snapshots + pre-upgrade snapshots, and read-only DB integrity scanner.
  - `search.ts`, `greetings.ts`, `stickers.ts`, `zip.ts`, `ids.ts`, `devFlag.ts`: Search index with fuzzy matching, contextual greetings, SVG/image stickers, pure-TS PKZIP, UUIDv7, and dev tools toggle.
  - `notifications/`: Web Push client helpers, validation, and schedule calculators (zero journal content leaves device).

- **`src/themes/`** — Single-look theme tokens and CSS variable registry (`cutesy-light`, `cutesy-dark`, `clay-light`, `clay-dark`, `retro`, `royal`, `newspaper`, `cyberpunk`, plus `THEME_ALIASES` and `BookSkin` type).

- **`src/characters/`** — Built-in SVG characters (`registry.ts`), strict SVG sanitizer (`sanitizer.ts`), and animation controller (`animator.ts`).

- **`src/content/`** — Bundled v2 form packs (`starter-form-pack.json`, `analytic-form-pack.json`).

- **`src/tools/`** — Seeded demo data generator (`demoData.ts`) and synthetic insight-harness generators (`plantedEffects.ts`).

- **`src/ui/`** — React components and screens:
  - `App.tsx`, `types.ts`: Root tab router, theme application, and global Day Inspector modal.
  - `screens/`: Main tabs (`HomeScreen`, `DashboardScreen`, `InsightsScreen`, `ArchiveScreen`, `ProfileScreen`) and chapter closing (`ChapterGate`, `ReflectionsSheet`).
  - `form/` & `widgets/`: `NightlyFormModal` and part input widgets (`YesNoWidget`, `ScaleWidget`, `NumberWidget`, `TextWidget`, `TimeRangeWidget`, `LibraryWidget`).
  - `editor/`: Form Editor (`FormEditorScreen`, `PartEditorModal`, `LibraryManagerModal`, `ScopePromptModal`).
  - `archive/`: Chapter archive home and frozen dashboard viewer.
  - `dashboard/`: Dashboard charts and cards (`MetricChartCard`, `SleepClockCard`, `MemorabilityCard`, etc.).
  - `components/` & `dialogs/`: Shared UI (`Navbar`, `CharacterStage`, `UnifiedCalendarCard`, `HeatmapCalendar`, `DataHealthModal`, `RecoveryModal`, `ImportDialog`, `StickerPickerModal`, etc.).
  - `hooks/`: React hooks including `useSetting`.

- **`src/sw/`** — Service worker entry for Workbox PWA caching and push handlers.
- **`src/test/`** & **`e2e/`** — Vitest unit/integration tests (`src/test/*.test.ts(x)`) and Playwright mobile E2E tests (`e2e/app.spec.ts`).
- **`docs/`** — Project architecture, changelog (`changes.md`), v2 roadmap (`v2-plan.md`), and this map (`code-map.md`).
