# Trinqle: Changelog (v2.0.0)

This file tracks major implementation milestones after v1.0.0.

---


## Step 1: Database & Schema v2 Overhaul

### Schema & Types (`schemaVersion: 2`)
- **IndexedDB v2 (`src/data/db.ts`, `src/data/types.ts`):**
  - Replaced `ChapterAnswer` (`chapterAnswers` store dropped) with `Chapter.reflections` (`ChapterReflections` blocks).
  - Moved embedded `Chapter.photos` and `Chapter.frozen` into dedicated stores: `chapterPhotos` and `chapterFrozen` (`schemaVersion: 2` on new freezes, `rendererVersion: 1`). Added version-aware `readChapterFrozen()` (`src/core/freeze.ts`) so legacy v1 frozen payloads upgrade cleanly in memory without mutating stored records.
  - Added v2 stores: `qotdEntries` (`&date`), `savedCharts`, `bookPicks`, `chapterPhotos`, and `chapterFrozen`; extended closed-chapter Dexie hooks to cover all chapter-scoped stores.
  - Enforced unique compound index `&[date+partId+instance]` on `answers`.
  - Updated `Day`: removed `oneliner`, `overallRating`, `memorability`, `mode`, `expandedMore`; added `highlights` (5,000 chars in `src/core/limits.ts`), `dayRating` (1..5), `wordItemId`, `colorKey` (`src/core/colors.ts` — 12 fixed swatches), and `updatedAt`.
  - Updated `Section` / `Question` / `Part`: removed `Section.scope`, `Question.schedule`, `Question.special`, and `ScaleConfig` `min`/`max`/`step`. Standardized scale config on `display` (`stars` | `slider` | `blocks` | `faces`) and `divisions`, with internal values normalized to `0..10`. Added `part.showWhen`, `part.showOnCycle`, `part.showInCalendar`, `PartTracking`, and expanded `ShowWhenRule` (`weekdays`, `chapterDay`, `monthDays` with month-end clamping, `yearDate` with Feb 29 non-leap clamping, `date`, `cycleActive`, answer rules) in `src/core/formEngine.ts`.
  - Added reserved `Words` library (`id: 'lib_words'`, `name: 'Words'`) guarded against rename/retire/deletion in `src/data/repositories/LibraryRepository.ts`.
  - Updated `starter-form-pack.json` and `analytic-form-pack.json` to `formatVersion: 2` (removed `q_period` `special: 'cycle'` question, converted `scope`/`schedule` to `showWhen`, converted scales to `display`/`divisions`).

### v1 -> v2 Upgrade & Backup Policy
- **Full `upgrade(tx)` (`src/data/migrations.ts`, `src/core/snapshots.ts`):**
  - Before Dexie applies v2 index changes, `TrinqleDB.open()` invokes `snapshotBeforeSchemaUpgrade()` to save a raw ZIP snapshot (`reason: 'before_schema_upgrade'`) into `SnapshotsDB` and deduplicates any colliding v1 `(date, partId, instance)` answer rows (keeping newest `updatedAt`).
  - `runV1ToV2Upgrade(tx)` migrates existing `sections`, `questions`, `parts`, `answers` (rescaling non-`0..10` scales to `0..10`), `days`, `libraries` (seeding `lib_words`), `chapters` (`photos` -> `chapterPhotos`, `frozen` -> `chapterFrozen` preserving `schemaVersion: 1`, `chapterAnswers` + `customPrompts` -> `reflections`), `runs`, and `insights`, and sets `settings.schemaVersion = 2`.
- **Pre-v2 Backups Refused:**
  - Full backup ZIP version bumped to `formatVersion: 3` (`src/core/fullBackup.ts`); chapter archive ZIP version bumped to `formatVersion: 2` (`src/core/export.ts`); form pack version bumped to `formatVersion: 2` (`src/data/formPack/validator.ts`).
  - Pre-v2 full backups (`formatVersion < 3`), v1 chapter ZIPs (`formatVersion !== 2`), and `pre_upgrade_backup` safety snapshots are explicitly refused with clear error messages.

### Temporary UI `STOPGAP` Implementations (to be replaced in later steps)
- `src/ui/form/NightlyFormModal.tsx`: Removed Quick/Full mode toggle and old memorability controls; added a temporary 5-block `Day Rating` selector (`STOPGAP`) until Feature 1 introduces sticker face ratings.
- `src/ui/widgets/ScaleWidget.tsx`: Added temporary support for `blocks` and `faces` display styles alongside `stars` and `slider` (`STOPGAP`) until Feature 1.
- `src/ui/components/HeatmapCalendar.tsx`: Replaced Quick/Full/memorability styling with single logged/backfilled coloring and `dayRating === 5` marker (`STOPGAP`) until Feature 11.
- `src/ui/dashboard/MemorabilityCard.tsx` & `src/ui/screens/DashboardScreen.tsx`: Adapted card to display `DayRatingStats` (`STOPGAP`) until Feature 9 removes/redesigns it.
- `src/ui/screens/ArchiveScreen.tsx`, `src/ui/archive/ArchiveHomeScreen.tsx`, `src/ui/archive/FrozenDashboardView.tsx`, `src/ui/App.tsx`: Updated filters/views for `dayRating` and `chapterFrozen` (`STOPGAP`) until Feature 19.
- `src/ui/screens/ChapterGate.tsx`, `src/ui/screens/ReflectionsSheet.tsx`, `src/ui/screens/HomeScreen.tsx`: Switched to `Chapter.reflections`, `getChapterPhotos()`, and `getChapterFrozen()` (`STOPGAP`) until Feature 17.
- `src/ui/editor/FormEditorScreen.tsx` & `src/ui/editor/PartEditorModal.tsx`: Adapted scale editor (`display`/`divisions`) and temporary form time-cost estimate (`STOPGAP`) until Feature 3/F1.

---

## Foundations (F1–F3)

### F1: Typed Settings & Module Toggles
- **Typed Schema & Hook (`src/core/settings.ts`, `src/ui/hooks/useSetting.ts`):**
  - Replaced partial `AppSettings` with the complete v2 typed settings schema (`DEFAULT_APP_SETTINGS`, `SETTING_DB_KEYS`), moving `themeId`, `characterId`, `characterName`, `firstNightPromptShown`, `dayIdentifiers`, `modules`, `dateFormat`, `haptics`, `heatmapMarker`, `calendarLayer`, `backupSchedule`, `qotdThemes`, `qotdReminderTime`, `onboardingDone`, and device-local PIN fields into `db.settings`.
  - Automatically migrates legacy `localStorage` preferences (`trinqle_theme_id`, `trinqle_dark_mode`, `trinqle_character_id`, `trinqle_custom_characters`, `trinqle_first_night_prompt_shown`) into IndexedDB and clears the legacy keys.
  - Marked all device-local PIN and push/token keys (`DEVICE_LOCAL_SETTING_KEYS`, `isDeviceLocalSettingKey`) and excluded them from full backups (`src/core/fullBackup.ts`).
  - Removed out-of-scope custom character import (`CharacterImportDialog.tsx`, `custom_characters` storage).
  - Confirmed defaults applied: `dayIdentifiers` (`sticker: true`, `word: false`, `colour: false`) and `modules` (`cycle: false`, `qotd: true`, `trackingExtras` all `false`).

### F2: Single-Look Theme System
- **Eight Single-Look Themes (`src/themes/`):**
  - Split twins from shared bases (`cutesy-light`, `cutesy-dark`, `clay-light`, `clay-dark`), kept `retro`, `royal`, `newspaper` light-only, kept `cyberpunk` dark-only, and deleted `sports.ts` and all Sports references.
  - Added optional `BookSkin` type on `Theme` (`src/themes/types.ts`) ready for Feature 16.
  - Added `THEME_ALIASES` + `resolveThemeId()` in `src/themes/registry.ts` mapping legacy `cutesy` -> `cutesy-light`, `clay` -> `clay-light`, `sports` -> `cutesy-light` (preserving dark preference during migration).
  - Updated `applyArchiveTheme()` to derive monochrome tokens generically from each theme's base tokens without duplicated archive token objects.
  - Removed the Light/Dark toggle from `src/ui/screens/ProfileScreen.tsx` and removed `localStorage` theme reads from UI components (`App.tsx`, `Navbar.tsx`, `ProfileScreen.tsx`).

### F3: ESLint Layering Rules, Type Cleanups & Code Map
- **ESLint Rules (`eslint.config.js`):**
  - Added `no-restricted-imports` under `src/ui/**` blocking direct imports of `dexie` and `src/data/db`.
  - Switched `@typescript-eslint/no-explicit-any` to `'error'` for non-test files and replaced all ~42 `any` usages across `FrozenDashboardView.tsx`, `ChapterDetailsModal.tsx`, `EndDateModal.tsx`, `PartEditorModal.tsx`, and `NightlyFormModal.tsx`.
  - Added `getChaptersCount()` (`ChapterRepository.ts`) and `getTotalDaysCount()` (`DayRepository.ts`) so `HomeScreen.tsx`, `ImportDialog.tsx`, and `ProfileScreen.tsx` no longer import `db`.
- **Documentation (`docs/code-map.md`):**
  - Created folder-level codebase and layering map.
