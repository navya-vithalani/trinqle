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

---

## Feature 1: Form Engine & Nightly Form

### Engine, Metrics & Face Stickers
- **5 Face Rating Stickers (`src/assets/stickers/face-1.svg`..`face-5.svg`, `src/core/stickers.ts`):**
  - Created 5 custom SVG rating faces matching the sticker art style (`Awful`, `Low`, `Okay`, `Good`, `Great`), exported as `RATING_FACE_STICKERS` for both Day Header ratings and `ScaleWidget` (`faces`).
- **Metrics Engine (`src/core/metrics/calculator.ts`):**
  - Deleted rules in `buildDailyMetricsTable` that converted unanswered `core` parts (`yesno`, `text`, `library`) into `0` on saved days — unanswered parts consistently stay `null` (`isMissing: true`).
- **Per-Date Cycle & Chapter Bounds Evaluation (`src/ui/form/useNightlyForm.ts`):**
  - Evaluates `cycleActive` strictly for the form's logical `date` across recorded cycles and passes active `chapterBounds` (`startDate` and `plannedEndDate` or `endDate`) to visibility and completeness checks.

### Modular Nightly Form & Bento Layout (`src/ui/form/`, `src/ui/widgets/`)
- Split monolithic `NightlyFormModal.tsx` (~1,160 lines) into focused modules:
  - `useNightlyForm.ts`: loading, ephemeral unsaved draft recovery, completeness + overlap checking, scroll-and-pulse missing core part validation on Save, and transactional persistence (`Day` including `wordItemId`/`colorKey`, `Answer[]`, `AnswerLink[]`).
  - `DayHeaderStep.tsx`: 1/4 sticker tile (image-only `StickerPickerModal` without captions) + 3/4 headline input, larger journal-styled Highlights box (5,000 chars), 5-face Day Rating row (selected face enlarges while others dim), optional **Word** chip (Words library search + inline `"Add new word"`) and **Colour** chip (12 named swatches) shown when enabled in Settings, and a single **Continue to form** button (removed duplicate step navigation tabs).
  - `FormPartTile.tsx`, `QuestionBox.tsx`, `FormBentoGrid.tsx`: 6-column CSS grid dense Bento layout (`timerange` tall vertical 24h bar anchored at `03:00` or earlier start hour rounded down; `yesno` & `number` small; `scale` medium with `stars`, `blocks`, `faces`, `slider` normalized `0..10`; `library` half width; `text` wide), nested sub-question boxes, and compact section dividers.
  - Core part glow & save guidance (`src/index.css`, widgets): Core part labels use accent color + semibold weight with subtle 3s pulsing glow (`text-shadow: 0 0 8px`, static under `prefers-reduced-motion`); removed `"Required"`, `"Tap to check"`, and red/amber required borders. Pressing Save with missing core parts scrolls to and pulses the first missing part label.
- **Dev Tools (`src/ui/screens/ProfileScreen.tsx`):** Added temporary dev toggles for `Word chip`, `Colour chip`, and `Cycle module` inside the Dev Tools card (until Feature 5 Settings UI).

- **Form Section Tabs (`src/ui/form/useNightlyForm.ts`, `src/ui/form/FormBentoGrid.tsx`, `src/ui/form/NightlyFormModal.tsx`):** Updated the form step to show tappable horizontal section tabs, `Next` across sections, `Complete` on the final section, and automatic tab switching + scroll/pulse to missing core fields across sections.

### Feature 2: Reading View
- **Reading View Modules (`src/ui/reading/useReadingDay.ts`, `src/ui/reading/ReadingHeader.tsx`, `src/ui/reading/ReadingPartValue.tsx`, `src/ui/reading/ReadingView.tsx`):** Added a calm single-column journal reading screen reachable by date (`?date=YYYY-MM-DD`). Renders header (sticker, title, word chip, colour swatch, rating face, full highlights), effective-dated sections/questions/parts (so retired parts still show) filtered to answered values only, and read-only renderers for all 6 kinds (`yesno` words, `scale` in chosen display, `number` with units, `timeRange` horizontal 24h bar + duration, full `text`, `library` chips). Shows `Edit` only for editable days in open chapters and hides `Edit` on closed chapter days.
- **Navigation & Accessibility (`src/ui/App.tsx`, `src/core/settings.ts`, `src/ui/components/HeatmapCalendar.tsx`):** Replaced read-only `NightlyFormModal` inspection with full-screen `ReadingView` (no bottom nav), added `formatDateByPreset()`, synced `?date=` URL query state, and added `data-date` / `aria-label` to calendar day cells.
- **Verification (`src/test/readingViewF2.test.tsx`, `e2e/app.spec.ts`):** Added unit test covering all answered part kinds, retired parts, omitted blanks, and open vs closed chapter `Edit` visibility; updated mobile E2E to test section tabs (`Next` -> `Complete` + cross-tab validation jump), calendar -> ReadingView -> Edit -> Return flow, and closed-chapter read-only inspection.
- **Reading View Collapsible TOC (`src/ui/reading/ReadingView.tsx`, `src/test/readingViewF2.test.tsx`):** Added a collapsible `Jump to section (N)` table of contents when multiple sections are present; tapping any section scrolls smoothly to that section.

### Feature 3: Form Editor
- **Modular Editor Architecture (`src/ui/editor/`):** Split `FormEditorScreen` into focused components: `SectionTabBar.tsx` (sortable tabs, active-tab rename/delete sheet, question drop targets), `EditorQuestionBox.tsx` (Bento container, `+` part/sub-question menu, accessible `Move to...` menu, nested sub-question box), `EditorPartTile.tsx` (dotted Bento rectangle + 6-dot handle + static core glow), `OverlayBottomSheet.tsx` (`visualViewport` keyboard avoidance + `interactive-widget=resizes-content` in `index.html`), `PartSheet.tsx` (`Part X of question Y`, kind/core/gate/showWhen/tracking/cycle/calendar controls + type-change warning), `QuestionSheet.tsx` (label/icon/repeats/showWhen/bulk toggles), `ShowWhenControl.tsx` (all 10 condition types, cycle-gated), `ChangeSummaryModal.tsx` (plain diff summary & unsaved exit guard), `FormImportExportControls.tsx`, `draftEngine.ts`, and `useFormEditorDraft.ts`. Removed obsolete `ScopePromptModal.tsx` and `PartEditorModal.tsx`.
- **In-Memory Draft, Effective Dating & Import/Export (`src/data/formPack/importer.ts`, `src/ui/screens/ProfileScreen.tsx`):** Draft commits atomically from `effectiveDate` (today or tomorrow if today is saved), retires old part + allocates new ID on kind/library change, enforces single-level sub-question nesting and repeat-matching move rules, moves Form Pack Export/Import (`Merge` naive dedupe + `Override` effective-dated retirement with pre-import safety snapshot) out of `ProfileScreen` backup actions into the editor header.
- **Verification (`src/test/formEditorDraftF3.test.ts`, `e2e/app.spec.ts`):** Added unit coverage for effective dating, part move & sub-question rules, gate auto-core promotion, kind-change new ID + historical preservation, and Merge/Override import + safety snapshots; added mobile E2E test for editing, discard guard, save summary, export, and import override.
- **Editor Tray & Drag Refinement (`OverlayBottomSheet.tsx`, `PartSheet.tsx`, `QuestionSheet.tsx`, `SectionTabBar.tsx`, `FormEditorScreen.tsx`, `TextWidget.tsx`):** Converted the part/question sheets into compact ~1/3-height non-blocking floating trays with live draft sync (allowing free form scrolling and tab switching while open); changed Part Kind to a dropdown, added Short (500-char single-line) vs Long (5000-char multi-line) text toggle, made Core/Extra a single clickable pill, combined Show-in-Calendar & Show-on-Cycle on one row, replaced mixed `PointerSensor`/`TouchSensor` with `MouseSensor` + `TouchSensor` + typed `pointerWithin` collision detection + `DragOverlay` so section tab taps and drag-to-move work reliably.
- **Editor Tray Above Footer (`src/ui/editor/OverlayBottomSheet.tsx`):** Anchored the bottom tray cleanly above the Save/Exit bar (`bottom: 64px` when keyboard closed, sitting cleanly above the keyboard when open) so Save and Exit remain visible and clickable while editing.
- **PartSheet Type-Change Cleanup (`src/ui/editor/PartSheet.tsx`, `src/ui/editor/FormEditorScreen.tsx`):** Removed the inline type-change warning block and unused props (`isExistingBaselinePart`, `baselineKind`, `baselineLibraryId`, `showsTypeChangeWarning`), leaving the single warning inside Save change summary cleanly and eliminating `TS6133`.

### Features 5 & 6: Modular Profile & Settings Ecosystem
- **Profile Screen Refactor (`src/ui/screens/ProfileScreen.tsx`, `src/ui/profile/ProfileFormCard.tsx`, `src/ui/profile/AppearanceCard.tsx`, `src/ui/profile/BackupDataCard.tsx`):** Split `ProfileScreen` into modular cards holding Name, Your Form (Form Editor + Browse Chapter Forms), Appearance (live colour swatch previews across all 8 themes + character persona picker), Backup & Data Export (+ Delete-all Danger Zone), and a top-right **Settings** button.
- **Dedicated Settings Page (`src/ui/settings/SettingsScreen.tsx`, `src/ui/App.tsx`):** Added full-screen card-based Settings page (no tabs, no bottom nav) containing:
  - `DayTimeSettingsCard.tsx`: Form window (day boundary), 12/24-hour time, week start, `dmy`/`mdy`/`ymd` date format presets, and Vibration API haptic tick (`triggerHapticTick` in `src/core/settings.ts`).
  - `DaySetupCard.tsx`: Live switches for Day Sticker (wired to `showStickerTile` in `src/ui/form/DayHeaderStep.tsx` and `NightlyFormModal.tsx`), Word of the Day, and Day Colour, plus custom stickers upload/management.
  - `ModulesSettingsCard.tsx`: Working Cycle Tracking module toggle.
  - `NotificationsSettingsCard.tsx`, `AboutPrivacyCard.tsx`, and dev-gated `DevToolsCard.tsx`.
- **Verification (`src/test/profileSettingsF5F6.test.tsx`, `e2e/app.spec.ts`):** Added JSOM integration test for Settings persistence & live header toggles (`sticker`/`word`/`colour`), haptic tick, and Cycle module; updated mobile E2E to test Settings navigation, form window, and Word/Colour/Cycle switches.
- **Appearance Card, Settings & Day Header Hierarchy (`AppearanceCard.tsx`, `DaySetupCard.tsx`, `PreferencesCard.tsx`, `DayTimeSettingsCard.tsx`, `SettingsScreen.tsx`, `DayHeaderStep.tsx`):**
  - Replaced inline grids on Profile with one compact Appearance card showing active Theme (left) and active Companion (right); clicking either opens a modal with `Cancel` and `Save` confirmation.
  - Removed the inline Stickers gallery & upload controls from Settings; made `Day Sticker`, `Word of the Day`, and `Day Colour` rows open preview popups cleanly alongside their switches. Moved Haptic Tick into a dedicated **Preferences** section.
  - Promoted Word & Day Colour to match Sticker's hierarchy in `DayHeaderStep`: when 1 of the 3 is enabled it sits beside Headline; when 2 or all 3 are enabled they sit together in an equal top row above Headline, each opening a dedicated picker modal.

### Features 9 & 10: Unified Dashboard & Time-Use Charts
- **Session Derivation Engine (`src/core/sessions.ts`):** Added `deriveSessions` (one session record per repeating question instance carrying duration, sibling part values, and linked items), logical day-boundary normalization (`getDayBoundaryMinutes`, `clockToMinutesSinceBoundary`, `minutesSinceBoundaryToClock`) so midnight-crossing entries such as 23:30 and 00:30 average around midnight, plus start-time regularity (`calculateStartRegularity`) and per-part / typical-day summaries.
- **Serialisable Chart Compiler & Shared Renderer (`src/core/charts/spec.ts`, `src/core/charts/compiler.ts`, `src/ui/charts/`):**
  - Built `compileChartSpec` / `buildChapterDashboardModels` supporting `yesno_heatmap`, `scale_number_series` (0–10 scales as lines, numbers as unit-labeled bars with 7-day rolling averages), `timerange_part` (start/end/midpoint trend lines + regularity), `polar_clock` (typical 24h clock + tappable per-day mini clocks grid), `day_lines` (24h horizontal rows anchored at day boundary), `text_heatmap` (tile density with inline tap-to-read entries), `library_part`, `library_item`, and custom `line`/`scatter`.
  - Built accessible shared SVG renderer (`ChartRenderer.tsx`, `PolarClockVisual.tsx`, `ChartCard.tsx`, `DaySessionsModal.tsx`, `ReplaceHomeChartModal.tsx`) pairing theme tokens with shapes/dashes/symbols so colour is never the only signal, plus upgraded `MetricDetailModal.tsx`.
  - Fixed `SavedChartRepository.saveChart` in `src/data/repositories/V2Repositories.ts` so unpinning clears `homeOrder` reliably.
- **Dashboard Overhaul (`src/ui/screens/DashboardScreen.tsx`, `src/ui/App.tsx`):** Scoped Dashboard strictly to the open chapter; replaced scope dropdown, `Questions | Libraries` tabs, `MemorabilityCard`, and all 7 legacy per-kind card files with multi-select chart-type filter chips, search, **Starred** filter + starred-first ordering, `Add to Home` with 5-chart cap replacement prompt, and a custom **Saved charts** section.
- **Verification (`src/test/sessionsF10.test.ts`, `src/test/dashboardF9.test.ts`, `e2e/app.spec.ts`):** Added unit tests for day-boundary midnight averaging, session derivation, regularity metrics, all chart spec-to-model compilers, and `savedCharts` star/Home-cap rules, plus mobile E2E test 5 covering filters, search, starring, pinning to Home, inline text heatmap reading, Day lines toggle, and mini-clock session inspection.
- **Time-Use & Chart Polish (`PolarClockVisual.tsx`, `ChartRenderer.tsx`, `ChartCard.tsx`):** Updated the 24h Typical Polar Clock and daily mini clocks to draw color-segmented arcs along one shared circular ring instead of concentric circles; styled per-part time-range charts with a bold solid Midpoint line and dotted Start/End lines; narrowed inline Day Lines to the last 7 active days with a tap-to-open scrollable popup for all chapter days; collapsed the Time-Use overview block into a single compact row by default; and added a Line / Bar view toggle to all line chart cards (`scale_number_series`, `timerange_part`, and custom `line` charts).
- **Home Pin Limit & Toast (`src/core/limits.ts`, `ReplaceHomeChartModal.tsx`, `DashboardScreen.tsx`):** Centralized `MAX_HOME_CHARTS = 5` in `src/core/limits.ts`, added toast feedback whenever adding or removing a chart on Home, and updated the limit modal into an error popup with per-chart Remove actions and live slot tracking before adding a new chart.

### Features 7, 8 & 11: Complete Home Page, Standalone Month Calendar, Carousel & Quantile Heatmap
- **Pure Calendar & Heatmap Engines (`src/core/calendar.ts`, `src/core/heatmap.ts`, `src/data/repositories/DayRepository.ts`):**
  - Implemented visible-month data queries (`getAnswersInDateRange`, `getAnswersForPart`, `getAnswerLinksInDateRange`), layer discovery (`rating`, `colour`, `sticker`, `cycle`, and `showInCalendar` parts), global 5-quantile bucketing for numeric calendar parts across all user history, cycle-phase cell mapping, and faint chapter-boundary edge detection.
  - Implemented Chapter Day 1 to today heatmap tile metrics excluding unreachable parts (via `isActiveOnDate`, `isQuestionVisible`, and `passesShowWhenRule`), 5-quantile fill shares across user days, unanswered reachable-part extraction, and `isDayAddedLater` majority logic against the logical day end.
- **Modular Home Architecture (`src/ui/home/`, `src/ui/components/HeatmapCalendar.tsx`, `src/ui/screens/HomeScreen.tsx`):**
  - Split `HomeScreen` into `HomeBannerCarousel.tsx`, `TonightFormCard.tsx`, `HomeCarousel.tsx` (Chapter Heatmap slide + up to 5 Home-pinned `savedCharts` with dot pagination), `MonthCalendarCard.tsx` (swipe left/right across months & chapters, remembered layer chips, colour-blind-safe symbols + legend, and Day Strip with `Open` button), `DayPreviewStrip.tsx`, `HomeReflectionsCard.tsx`, and `HomeBackupBar.tsx`. Removed `UnifiedCalendarCard.tsx`.
  - Added `initialPartId` jumping in `NightlyFormModal.tsx` and `useNightlyForm.ts` so tapping any unanswered reachable part in the Heatmap Day Strip opens the nightly form directly on that part.
  - Added **Heatmap tile marker** selector (`Rating face | Sticker | Day colour`) in Settings → **Day setup** (`DaySetupCard.tsx`).
- **Verification (`src/test/homeF7F8F11.test.ts`, `e2e/app.spec.ts`):** Added unit tests covering `MAX_HOME_CHARTS`, calendar layer gating, global quantiles across chapters, cycle phases, unreachable-part exclusion, and added-later classification, plus mobile E2E coverage for Dashboard toasts, >5 Home error removal flow, Home carousel slides, and Month Calendar layers/navigation.
- **Home Polish, Character Stage Themes & Backup Threshold (`CharacterStage.tsx`, `registry.ts`, `HomeCarousel.tsx`, `MonthCalendarCard.tsx`, `HomeBackupBar.tsx`, `HomeScreen.tsx`):**
  - Added per-character stage themes (`bgColor`, `borderColor`, `borderStyle`, `patternColor`, `patternType`) in `src/characters/registry.ts` and a tiled repeating SVG `StagePatternBackdrop` in `CharacterStage.tsx`.
  - Added a clear **Monthly calendar** title, removed the 2-letter color symbol from Day Colour cells, collapsed both `HomeCarousel` and `MonthCalendarCard` to single compact bars by default (matching the Time-Use toggle), and wired combined Pointer + Touch horizontal swipe gestures (`touchAction: 'pan-y'`) on `[data-testid="month-calendar-grid"]`.
  - Removed the stale `HomeReflectionsCard` block from `HomeScreen`, and upgraded `HomeBackupBar` into an amber overdue warning banner displayed only when `lastBackupAt` is more than 14 days old (or when `lastBackupAt` is null with >14 days of history).

### Feature 20: Tracking Extras & Starter Form Targets
- **Tracking Engine & Settings (`src/core/tracking.ts`, `TrackingExtrasCard.tsx`, `SettingsScreen.tsx`):** Added `evaluatePartHitOnDate`, `computePartTrackingStats` (cross-chapter consecutive hit streaks ending on missing/unanswered days, chapter hit counts, and average window deviation minutes), and `formatTrackingTargetLabel`, plus the **Tracking extras** Settings card (`Streaks and counts`, `Targets`, `Added-later split` — all off by default).
- **Dashboard, Charts & Form Editor (`compiler.ts`, `ChartCard.tsx`, `ChartRenderer.tsx`, `PartSheet.tsx`, `useFormEditorDraft.ts`, `App.tsx`):** Wired live `trackingExtras` subscription into `App.tsx` and Dashboard/Home chart compilation; displayed calm streak/count/deviation/goal pills in `ChartCard`, horizontal target reference lines (`scale_number_series`) and target window bands (`timerange_part`) in `ChartRenderer`, and Form Editor target configuration for yes/no, compare (`scale` displayed in `0..divisions` units), duration, and window targets.
- **Starter Form Pack & Demo Auto-Enable (`starter-form-pack.json`, `demoData.ts`):** Added sensible targets across all 4 tracking modes in the starter pack (`p_fitness_did`, `p_water_glasses`, `p_screen_hours`, `p_studies_when`, `p_sleep_when`, `p_state_mood`), configured `seedFreshDemoExperience` to automatically turn on `dayIdentifiers`, `cycle`, `qotd`, and all `trackingExtras` toggles, and seeded realistic added-later day entries.
- **Verification (`src/test/trackingF20.test.ts`, `e2e/app.spec.ts`):** Added Vitest coverage for all 4 hit modes, cross-chapter streaks, and Feature 20 settings gating, and updated mobile E2E tests for collapsed Home panels, calendar swipe, overdue backup suppression, Feature 20 Settings switches, and Dashboard target/streak chips.

### Chart Hover Legend, Calendar Swipe + Adjacent Month Blocks, and Features 12 & 13
- **Interactive Chart Hover & Grid Lines (`ChartRenderer.tsx`):** Added vertical & horizontal grid lines, interactive pointer hover / touch inspection crosshairs, and an exact date & value readout bar (including 7d avg, session start/end window & duration, and scatter X/Y coordinates) on `scale_number_series`, `timerange_part`, and `custom_xy`.
- **Monthly Calendar Adjacent Blocks & Full-Card Swipe (`calendar.ts`, `MonthCalendarCard.tsx`):** Added adjacent previous/next month leading and trailing cells (`isAdjacentMonth: true`, dulled styling, tap-to-switch month) and moved separated pointer/touch swipe tracking across the whole calendar card container (`pan-y` without `pointercancel` drops).
- **Feature 12: Insights Engine & Unified UI (`src/core/engine/`, `InsightsScreen.tsx`, `types.ts`):**
  - Modularized `generator.ts` with `sessionTests.ts` (repeating time-range day-clustered sessions, start/end/midpoint/longest metrics, within-session item links reporting session & day counts), `textAnalysis.ts` (language-agnostic 2–4 word recurring phrases, top ~20 phrase drivers, same-label `days_alike` excluding QOTD), and `targetTests.ts` (3rd `target` insight category checking target meet rate vs weekdays, outcomes & habits without biasing normal findings), plus irregular cycle phase alignment via `calculateAdaptiveBaseline`.
  - Overhauled `InsightsScreen` into one searchable list with type chips (`Numbers`, `Writing`, `Targets`), compact status filter (`Active`, `Rated`, `Discarded`), distinctly bordered cards with highlighted evidence phrases, short non-overflowing run labels, **New** badges, **See as chart** preview sheet with Save to Dashboard, and zero `analysisWindow` / sub-tabs.
- **Feature 13: Standalone Explore Page (`ExploreScreen.tsx`, `compiler.ts`, `DashboardScreen.tsx`, `App.tsx`):**
  - Built standalone `ExploreScreen` opened from the small fixed floating Explore button on Dashboard & Insights and `+ New chart` in Saved charts, featuring single-series Outcome (`dayRating`, scale, number, timerange duration), optional Factor (yes/no, scale, number, timerange, library item), Lag `0..3`, `Line | Scatter`, `All data | Current chapter | Custom` date range, correlation/trend line with sample size `n`, and **Save** / **Pin to Home** (with 5-chart cap).
- **Verification (`src/test/insightsF12F13.test.ts`, `e2e/app.spec.ts`):** Added unit tests covering session insights, phrase + same-label `days_alike`, `target` category gating, `custom_xy` lag/correlation compilation, and Nov 2026 calendar padding (`Oct 26-31` & `Dec 1-6`), plus E2E Test 7 for Insights & Explore flows.

### Feature 15: Question of the Day (QOTD)
- **Bank Validator & Deterministic Selector (`src/core/qotd.ts`, `src/content/qotd_prompts.json`):** Validated the owner-supplied 424-prompt / 12-theme bank against Appendix A; built deterministic date/re-roll picking that skips chapter repeats cleanly, applies selected theme slugs dynamically, and updates unanswered prompts if selected themes change.
- **Home QOTD Card & Post-Save Prompt (`QotdCard.tsx`, `HomeScreen.tsx`):** Placed QOTD card above the Carousel when enabled; supports inline Answer, Save, Edit, Re-roll, and auto-expands as a skippable prompt after saving tonight's open-chapter form (hidden completely when `modules.qotd` is off).
- **Settings & Push Reminder (`ModulesSettingsCard.tsx`, `NotificationsSettingsCard.tsx`, `settings.ts`, `src/core/notifications/*`, `api/kv.ts`):** Added QOTD on/off toggle, dynamic theme multi-select pills, and generic push `qotd_reminder` scheduling with synced reminder time.
- **Verification (`src/test/qotdF15.test.ts`, `e2e/app.spec.ts`):** Added unit + component tests for bank validation, determinism, chapter repeat avoidance, day-boundary rollover, generic push reminder scheduling, and QotdCard persistence, plus mobile E2E Test 8.

### QOTD Add-to-Book, Dynamic Demo Target Planting, and Feature 14 (Cycle Tracking)
- **QOTD Add to Book (`QotdCard.tsx`, `HomeScreen.tsx`):** Added an interactive **Add to book / Added to book** pill button on saved QOTD answers backed by `BookPickRepository` (`type: 'qotd', ref: entry.id`).
- **Dynamic Demo Target Planting (`src/tools/demoData.ts`):** Confirmed demo generation dynamically reads the active form (`sections`, `questions`, `parts`, `libraries`, `items`, gates, and `showWhen`), updated `fillPartForInstance` to plant correlated target hit/miss signals for any part configured with `config.tracking`, passed `trackingExtras` into `generateInsights`, and persisted `headline`, `highlightPhrase`, and `chartSpec`.
- **Cycle Maths, Irregularity & Calendar (`src/core/cycle.ts`, `src/core/calendar.ts`, `starter-form-pack.json`):** Loosened outlier cap to `15..90` days (PCOS / irregular support), added `isRegular` regularity checks, suppressed phase guesses and next-period predictions on irregular cycles or when `cyclePredictions` is off, and implemented `getCycleBannerSummary`, `buildCycleRows`, `calculateCycleDayPatterns`, and `evaluateCycleTargetedInsights` (`showOnCycle`-only `k-of-n` observations). Flagged starter pack mood, energy, stress, and sleep quality with `showOnCycle: true`.
- **Cycle UI, Home Slot, Disclaimer & PWA Shortcut (`ModulesSettingsCard.tsx`, `HomeBannerCarousel.tsx`, `CyclePopupModal.tsx`, `CycleScreen.tsx`, `vite.config.ts`, `App.tsx`, `HomeScreen.tsx`):** Added one-time observational disclaimer (`cycleDisclaimerSeen`) + `Cycle predictions` toggle in Settings, swipeable Banner Slot 2 on Home, instant-action `CyclePopupModal` (`Start period`, `End period`, `Started earlier?`, `Ended earlier?`, Open Cycle page), full `CycleScreen` narrative view (pastel Cycle Ring SVG, continuous `Day 1..N` rows with bottom-up scale curve & Cycle Detail matrix + delete, Day patterns bar view, `showOnCycle`-only `k-of-n` observations), `/?action=period` PWA shortcut handling, and deleted obsolete `CycleHealthView.tsx`.
- **Verification (`src/test/cycle.test.ts`, `src/test/qotdF15.test.tsx`, `src/test/profileSettingsF5F6.test.tsx`, `e2e/app.spec.ts`):** Added unit, component, and mobile E2E Test 9 covering QOTD Add-to-book, dynamic demo `kind: 'target'` insights, loosened irregular cycle suppression, cycle rows/patterns/`k-of-n` insights, one-time disclaimer, popup instant actions, and `/?action=period`.
