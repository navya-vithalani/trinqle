# Trinqle Code Map (v2.2.0)

Folder-level overview of the project structure and enforced layering rules.

## Layering Rule
- UI modules (`src/ui/**`) never import `dexie` or `src/data/db` directly (enforced by ESLint `no-restricted-imports` in `eslint.config.js`). All persistence goes through `src/data/repositories/**`, `src/core/settings.ts`, or sandbox/tool helpers in `src/tools/**`.

## Source Folders (`src/`)

- **`src/data/`** — IndexedDB (`trinqle-v3`, Dexie v2), schema types, upgrades, and repositories:
  - `types.ts`: Canonical v3 entity interfaces (`Jar` with `layout: 'tiles' | 'form'`, `Trinket` inheriting jar colour with 16 `TrinketShape` silhouettes and `repeats` default `true`, `Qubit` including `TimeValue` and `choice` groups, `Entry` with `at` / `source` / `externalId`, `Capture`, `Span`, `Chapter`, `JarFormDraft`, `StudioImportFile` `formatVersion: 1 | 2`, `FactRow`) and `CURRENT_SCHEMA_VERSION = 4`.
  - `db.ts` & `migrateV1ToV2.ts`: `TrinqleDB` Dexie v2 schema (`jars.layout`, `entries.at`, `entries.[source+externalId]`), shared idempotent `migrateV1ToV2Records` upgrading `defaultView -> layout`, dropping `trinket.color`, converting all legacy time records (`startsOnDay` fallback when anchor unset), and recomputing `entries.at` alongside closed-chapter mutation hooks.
  - `reset.ts`: Wipes user data cleanly after saving a safety snapshot, preserving clean onboarding reset state and re-seeding default `Words` library.
  - `repositories/`: Data access layer (`ChapterRepository`, `DayRepository`, `FormRepository`, `LibraryRepository`, `CycleRepository`, `SettingsRepository`, `InsightRepository`, and `V2Repositories` for QOTD/SavedCharts/BookPicks), each injectable with a custom `TrinqleDB` instance for tests and dev sandboxes.
  - `formPack/`: Bundled/portable form-pack validation (`validator.ts`), import (`importer.ts`), and export (`exporter.ts`).

- **`src/core/`** — Pure domain logic, workers, exports, settings, and checks:
  - `settings.ts` & `iconRegistry.ts` & `pin.ts`: Single typed `AppSettings` schema, legacy migration, `isDeviceLocalSettingKey` filtering, live logical-date header formatting, PBKDF2 PIN & recovery helpers, and central `ICON_REGISTRY`.
  - `timeValue.ts`, `choiceGroup.ts`, `studioDefaults.ts`, `entryValidation.ts`, `inheritance.ts`, `showWhen.ts`, `appIconShape.ts`: Strict 3-shape `TimeValue` arithmetic/formatting (`resolvePicks`, `parseDuration`, `formatDuration` omitting zero parts, `migrateLegacyTimeValue`), grouped `yesno` Choice helpers, random Studio creation defaults, core validation, ancestor inheritance, conditional visibility, and 16 Trinket shapes with ID-derived deterministic fallback.
  - `backupV5.ts` & `snapshots.ts`: Backup ZIP (`BACKUP_FORMAT_VERSION = 6`, upgrading v5 archives on restore via `migrateV1ToV2Records`), rolling weekly & safety snapshots accepting both v5 and v6 without pruning valid versions.
  - `book.ts`, `bookPicks.ts`, `bookPagination.ts`, `bookStats.ts`, `bookChapterData.ts`, `bookHtmlExport.ts`, `freeze.ts`: Storybook picks/autofill, non-truncating multi-page pagination, TOC generation, Best/Worst/Target stats, versioned chapter freeze (`buildFrozenChapter` / `readChapterFrozen`), and standalone interactive HTML + Daily Forms carousel exporter.
  - `metrics/`, `tracking.ts`, `cycle.ts`, `calendar.ts`, `sessions.ts`: Metric calculator, target hit-rate & streak stats, irregular-safe cycle analytics, monthly calendar builder, and shared Day Line session derivation.
  - `engine/`: Deterministic Web Worker statistical insights engine (`generator.ts`, `stats.ts`, `phrasing.ts`, `sessionTests.ts`, `textAnalysis.ts`, `targetTests.ts`, `baseline.ts`).
  - `fullBackup.ts`, `export.ts`, `markdownExport.ts`, `snapshots.ts`, `healthCheck.ts`, `search.ts`, `greetings.ts`, `greetingPrefs.ts`, `qotd.ts`, `zip.ts`, `ids.ts`, `devFlag.ts`: Backup ZIP (`formatVersion: 4`), chapter ZIP (`formatVersion: 3`, importing v2 & v3), per-chapter Markdown writing export ZIP, rolling weekly (max 3) & safety (max 5) snapshots in `SnapshotsDB`, data health diagnostics, fuzzy search, customisable Piqsie greetings (`greetingPrefs.ts`), 424-prompt QOTD rotation, and PKZIP helpers.
  - `notifications/`: On-device reminder preferences and timed closing ceremony scheduler (`syncChapterCeremonySchedule`) delegating to native Android `LocalNotifications`.
  - `native/`: Capacitor Android platform/print bridge (`platform.ts`), status bar & splash chrome (`chrome.ts`), native haptics (`haptics.ts`), native cache/Share Sheet exports (`share.ts`), rotating `Documents/Trinqle/` automatic full backups (`autoBackup.ts`), local reminder scheduling (`notifications.ts`), `WidgetBridge` sync (`widget.ts`), and `trinqle://` deep link parser (`deepLink.ts`).
  - `voice/`: Cursor insertion helper (`textInsert.ts`), zero-download native Android/Web Device Speech (`providers/deviceSpeech.ts`), and minimal voice toggle types (`types.ts`).
  - `capture/`: Transient media capture & diagnostics (`permissions.ts`, `photo.ts`, `video.ts`, `storageTest.ts`) and pure companion waypoint/drag motion engine (`companionMotion.ts`).

- **`src/themes/`** — Thirteen single-look themes (`cutesy-light`, `cutesy-dark`, `clay-light`, `clay-dark`, `retro`, `royal`, `newspaper`, `cyberpunk`, `minimal-pro`, `comic`, `pixel`, `paper-journal`, `midnight`) with `BookSkin` specs (`registry.ts`).
- **`src/characters/`** — Built-in SVG characters (`registry.ts`, synchronous Vite raw SVGs in `rawSvgs.ts`, per-character pattern wallpapers), strict SVG sanitizer (`sanitizer.ts`), and shared animation controller (`animator.ts`).
- **`src/content/`** — Bundled v2 starter/analytic form packs, 424-prompt QOTD bank (`qotd_prompts.json`), and greeting rules (`greetings.json`).
- **`src/tools/`** — Seeded demo generator (`demoData.ts`), synthetic planted-effect benchmarks (`plantedEffects.ts`), and isolated Dev Sandbox helper (`devSandbox.ts`).
- **`src/ui/`** — React screens and modular components:
  - `App.tsx`: Root shell, live logical-date header, PIN lock gate, Onboarding gate, Closing Ceremony gate, tab navigation (`Archive`, `Dashboard`, `Home`, `Insights`, `Profile`).
  - `screens/` & `cycle/` & `archive/` (removed) & `book/`: `HomeScreen`, `DashboardScreen`, `InsightsScreen`, `ExploreScreen`, `ArchiveScreen`, `CycleScreen` (+ `CyclePastPeriodsCard`, `CycleModals`), `ProfileScreen`, `ChapterGate`, `BookViewer`, `BookPageContent`, `BookVisualSections`, `StorybookBuilderModal`, `StorybookPickModal`, `BookPrintModal`, `BookExportActions`, `DailyFormsReader`.
  - `form/` & `widgets/` & `editor/` & `onboarding/` & `security/` & `settings/` & `profile/` & `home/` & `charts/` & `capture/` & `voice/` & `components/` & `dialogs/` & `hooks/`: Full Nightly Form bento flow, Form Editor, 6-card + 5-step Onboarding, 3x4 numeric PIN keypad, Voice dictation button, Quick Capture (`CompanionCaptureButton`, `QuickCaptureSheet`, `CameraCaptureModal`, `CaptureDiagnosticsModal`), Settings cards (`VoiceCaptureSettingsCard`, developer-gated `DevSandboxCard`/`DevToolsCard`), generic swipeable `PhotoViewer`, Recovery, Data Health, Import dialogs, and unified layer-history Back navigation (`backStack.ts`, `useBackLayer.ts`).
- **`src/sw/`** — Workbox PWA precache & offline navigation handlers (skipped inside native Android shell).
- **`scripts/`** — Build helper regenerating Android 108dp adaptive icons, splash screens, `ic_stat_trinqle`, and 256×256 companion PNGs from `public/icons/logo.svg` (`generate-android-assets.mjs`).
- **`android/`** — Capacitor Android project (`com.sqeptix.trinqle`), `MainActivity` (`EdgeToEdge` + `TrinqleAndroidPrint` + `WidgetBridge` + `DeviceSpeechPlugin`), Kotlin 2x2 Home Widget (`com.sqeptix.trinqle.widget`), Gradle signing/versioning, and manifest permissions.
- **`src/test/`** & **`e2e/`** — Vitest unit/integration tests and Playwright mobile (`390x844`) E2E specs.
