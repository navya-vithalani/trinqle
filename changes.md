# Trinqle — Changelog

Complete summary of changes delivered, maintained as a continuous record.

---

## 1. Database Schema v2, Migrations & Architectural Layering
- **IndexedDB Schema v2 ([`src/data/db.ts`](src/data/db.ts), [`src/data/types.ts`](src/data/types.ts)):**
  - Added v2 stores: `qotdEntries` (`&date`), `savedCharts`, `bookPicks`, `chapterPhotos`, and `chapterFrozen` (`schemaVersion: 2`, `rendererVersion: 1`), expanding closed-chapter Dexie mutation hooks across all chapter-scoped stores.
  - Dropped `chapterAnswers` store cleanly; replaced with `Chapter.reflections` (`ChapterReflections` blocks).
  - Enforced unique compound index `&[date+partId+instance]` on `answers` and added reserved `Words` library (`id: 'lib_words'`, guarded against rename/retire/deletion in [`LibraryRepository.ts`](src/data/repositories/LibraryRepository.ts)).
  - **Removed fields & standardized scales:** Replaced `Day` `oneliner`, `overallRating`, `memorability`, `mode`, and `expandedMore` with `highlights` (up to 5,000 chars), 1–5 `dayRating`, `wordItemId`, 12 fixed `colorKey` swatches ([`src/core/colors.ts`](src/core/colors.ts)), and `updatedAt`. Removed `Section.scope`, `Question.schedule`, `Question.special`, and variable scale bounds—standardizing scales on `0..10` internal storage with `display` (`stars` | `slider` | `blocks` | `faces`) and `divisions`, plus rich `ShowWhenRule` conditions (`weekdays`, `chapterDay`, month-end-clamped `monthDays`, leap-clamped `yearDate`, `date`, `cycleActive`, answer checks).
- **Lossless v1 → v2 Upgrade & Backward Reading ([`src/data/migrations.ts`](src/data/migrations.ts), [`src/core/freeze.ts`](src/core/freeze.ts)):**
  - `TrinqleDB.open()` captures a pre-upgrade backup snapshot (`before_schema_upgrade`) and deduplicates colliding answers before schema migration; `runV1ToV2Upgrade` rescales non-`0..10` scale values and moves embedded photos, frozen snapshots, and legacy reflections into v2 tables.
  - Added `readChapterFrozen()` to upgrade older `schemaVersion: 1` frozen records in memory without modifying stored data.
- **Typed Settings & Single-Look Themes ([`src/core/settings.ts`](src/core/settings.ts), [`src/themes/`](src/themes/registry.ts)):**
  - Centralized all app preferences into `AppSettings` in IndexedDB (`settings` store), migrating and clearing legacy `localStorage` keys cleanly.
  - Split dual-mode themes into 8 standalone single-look themes (`cutesy-light`, `cutesy-dark`, `clay-light`, `clay-dark`, `retro`, `royal`, `newspaper`, `cyberpunk`) with `BookSkin` specs, deleted the `sports` theme and Light/Dark UI toggle, and removed custom character SVG import.
- **Repository & Lint Guardrails ([`eslint.config.js`](eslint.config.js), [`docs/code-map.md`](docs/code-map.md)):**
  - Enforced ESLint `no-restricted-imports` preventing any direct `dexie` or `src/data/db` import under `src/ui/**`, promoted `@typescript-eslint/no-explicit-any` to `error` in production files, and added injectable `db` constructors across repositories.

---

## 2. Nightly Form, Reading View & Form Editor
- **Modular Nightly Bento Form ([`src/ui/form/`](src/ui/form/NightlyFormModal.tsx), [`src/ui/widgets/`](src/ui/widgets/TimeRangeWidget.tsx)):**
  - Replaced Quick/Full mode split and memorability badges with a unified segmented Bento grid (6-column layout across all 6 part kinds) and tappable horizontal section tabs (`Next` / `Complete` + cross-tab scroll-and-pulse validation for missing core parts).
  - Kept missing values strictly `null` (`isMissing: true`) rather than converting unanswered parts into `0` in [`calculator.ts`](src/core/metrics/calculator.ts).
  - Upgraded `DayHeaderStep.tsx` with 1/4 sticker tile (image-only [`StickerPickerModal`](src/ui/dialogs/StickerPickerModal.tsx)), Headline, 5,000-char Highlights, 5 custom SVG rating faces (`Awful`–`Great`), optional **Word** (`lib_words`) & **Colour** (`12` swatches) header chips matching Sticker hierarchy, and a header `<Droplets />` shortcut to `CyclePopupModal`.
- **Calm Journal Reading View ([`src/ui/reading/`](src/ui/reading/ReadingView.tsx)):**
  - Added dedicated single-column read-only day inspection synced via `?date=YYYY-MM-DD`, displaying sticker/word/colour/rating/highlights, answered parts across historical effective dates (including retired parts), horizontal 24h time-range bars, a collapsible section table of contents, inline **Add to reflections**, and `Edit` hidden on closed chapters.
- **Form Editor Overhaul ([`src/ui/editor/`](src/ui/editor/FormEditorScreen.tsx)):**
  - Built in-memory effective-dated draft editor with drag-and-drop section tabs (`MouseSensor` + `TouchSensor` + `DragOverlay`), single-level nested sub-questions, compact floating bottom edit trays (`OverlayBottomSheet.tsx` above the Save/Exit bar and mobile keyboard), Short (500-char) vs Long (5,000-char) text toggle, single-pill Core/Extra toggle, Today vs Tomorrow effective-date commit (`validFrom`/`validTo`), plain-English Change Summary guard, and inline JSON Form Pack Export / `Merge` / `Override` Import.

---

## 3. Home, Monthly Calendar, Tracking Extras & Settings
- **Profile & Settings Ecosystem ([`src/ui/screens/ProfileScreen.tsx`](src/ui/screens/ProfileScreen.tsx), [`src/ui/settings/`](src/ui/settings/SettingsScreen.tsx)):**
  - Separated Profile (Name, Form links, Theme & Companion dropdown preview modals, Backup & Markdown Export, Delete All) from full-screen Settings (`DayTimeSettingsCard`, `DaySetupCard` with preview popups & Heatmap Tile Marker selector, `PreferencesCard`, `ModulesSettingsCard`, `TrackingExtrasCard`, `StorybookSettingsCard`, `NotificationsSettingsCard`, `PrivacySettingsCard`, `AboutPrivacyCard`, `DevSandboxCard`, `DevToolsCard`).
- **Home Layout & Live Logical-Date Header ([`src/ui/screens/HomeScreen.tsx`](src/ui/screens/HomeScreen.tsx), [`src/ui/home/`](src/ui/home/HomeCarousel.tsx), [`src/ui/App.tsx`](src/ui/App.tsx)):**
  - Replaced legacy Home layout with a live day-boundary header date (`formatHeaderLogicalDate` via `msUntilNextLogicalDayBoundary`), Chapter Banner Carousel (Opening Quote / Countdown / Ceremony link), QOTD card, Tonight Form card, collapsible Pinned Charts & Time-Use **Home Carousel** (Chapter Heatmap + up to `MAX_HOME_CHARTS = 5` pinned charts), themed Piqsie stage wallpapers ([`CharacterStage.tsx`](src/ui/components/CharacterStage.tsx)), collapsible **Monthly Calendar** card, and overdue >14-day backup nudge banner ([`HomeBackupBar.tsx`](src/ui/home/HomeBackupBar.tsx)).
- **Monthly Calendar & Quantile Heatmaps ([`src/core/calendar.ts`](src/core/calendar.ts), [`src/core/heatmap.ts`](src/core/heatmap.ts), [`MonthCalendarCard.tsx`](src/ui/home/MonthCalendarCard.tsx)):**
  - Added multi-month / adjacent-day cell padding, horizontal touch/pointer swipe across months, global 5-quantile layer shading (Rating, Colour, Sticker, Cycle phase, or any `showInCalendar` part) paired with colour-blind-safe symbols, chapter boundary markers, unreachable-part exclusion in open-chapter heatmaps, and direct `initialPartId` jump-to-form from unanswered Day Strip items.
- **Optional Tracking Extras ([`src/core/tracking.ts`](src/core/tracking.ts), [`TrackingExtrasCard.tsx`](src/ui/settings/TrackingExtrasCard.tsx)):**
  - Added three off-by-default tracking layers—**Streaks and counts** (cross-chapter consecutive hit streaks bridging missing days), **Targets** (yes/no, scale, duration, and window targets with chart target lines/bands), and **Added-later split**—paired with starter targets in [`starter-form-pack.json`](src/content/starter-form-pack.json).

---

## 4. Dashboard, Insights Engine, Explore, QOTD & Cycle
- **Current-Chapter Dashboard & Time-Use Charts ([`src/core/charts/compiler.ts`](src/core/charts/compiler.ts), [`src/ui/charts/`](src/ui/charts/ChartRenderer.tsx), [`DashboardScreen.tsx`](src/ui/screens/DashboardScreen.tsx)):**
  - Scoped Dashboard strictly to the active open chapter; replaced old question/library tabs and per-kind widgets with multi-select chart-type filters, Starred priority, Add-to-Home limit management, unified SVG charts (`yesno_heatmap`, `scale_number_series` with `Line | Bar` switch, `timerange_part` midpoint/start/end, single-ring segmented `polar_clock`, scrolling `day_lines`, inline expandable `text_heatmap`, `library_part`, `library_item`), and interactive pointer/touch hover crosshair readouts.
- **All-Data Insights Engine & Standalone Explore ([`src/core/engine/`](src/core/engine/generator.ts), [`InsightsScreen.tsx`](src/ui/screens/InsightsScreen.tsx), [`ExploreScreen.tsx`](src/ui/screens/ExploreScreen.tsx)):**
  - Modularized deterministic insights with repeating-session analysis (`sessionTests.ts`), language-agnostic 2–4 word text n-grams + same-label matching (`textAnalysis.ts`), and `Targets` correlation insights (`targetTests.ts`).
  - Rebuilt Insights into one searchable all-history feed (`Numbers` | `Writing` | `Targets`, `Active` | `Rated` | `Discarded`), highlighted evidence chips, and `See as chart` previews; built standalone **Explore** screen (`Outcome`, optional `Factor`, `Lag 0..3`, `Line | Scatter`, date range, Star / Pin to Home).
- **Question of the Day (`QOTD`) ([`src/core/qotd.ts`](src/core/qotd.ts), [`qotd_prompts.json`](src/content/qotd_prompts.json), [`QotdCard.tsx`](src/ui/home/QotdCard.tsx)):**
  - Added deterministic 424-prompt / 12-theme QOTD selector synced to the logical day boundary (skipping chapter repeats cleanly), inline Home answering + re-roll, theme filtering in Settings, post-save prompt after completing a night, Add-to-Book toggle, and optional push reminder (`qotd_reminder`).
- **Irregular-Safe Cycle Tracking ([`src/core/cycle.ts`](src/core/cycle.ts), [`CycleScreen.tsx`](src/ui/screens/CycleScreen.tsx), [`CyclePopupModal.tsx`](src/ui/components/CyclePopupModal.tsx)):**
  - Tolerates 15–90 day irregular spans and suppresses predictions cleanly when irregular or disabled; added Home banner + instant-action `CyclePopupModal` + PWA `/?action=period` shortcut; rebuilt Cycle screen with pastel ring, current-cycle date editor, continuous `Day 1..N` Past Periods matrix (`Whole cycle` vs `Period days`), period-conditional trends, cycle day patterns, and `showOnCycle`-only `k-of-n` observations.

---

## 5. Chapters, Storybook Builder, Exports, Closing Ceremony & Archive Vault
- **Storybook Core & Theme Skins ([`src/core/book.ts`](src/core/book.ts), [`bookPicks.ts`](src/core/bookPicks.ts), [`bookPagination.ts`](src/core/bookPagination.ts), [`src/themes/`](src/themes/types.ts)):**
  - Built non-truncating multi-page pagination (`paginateLongTextBlocks`, `buildNumberedBookPages`) across covers (unnumbered) and inner spreads (numbered `1..M`), per-theme `BookSkin` patterns, Add-to-Book / Add-to-Reflections icon controls across Dashboard/Explore/Insights/Calendar/ReadingView/Form, and deterministic `computeAutofillBookPicks()`.
- **2-Step Storybook Builder ([`src/ui/book/StorybookBuilderModal.tsx`](src/ui/book/StorybookBuilderModal.tsx), [`StorybookPickModal.tsx`](src/ui/book/StorybookPickModal.tsx)):**
  - Replaced overview stat-card pickers with a drag-and-drop **Table of Contents** editor (reorder/delete/restore pages), Chapter Title/Summary + Theme/Companion dropdown previews (Step 1), section pickers with live limits & modal previews (Highlights `10` with per-item text/title/identifier toggles, QOTD `10`, Insights `8`, Charts `8`, Photos `10` with captions, dated Reflections `10`), plus Web & Print preview capped at 3 previews during the chapter's final 2 days.
- **Book Pages, TOC, Targets, Single-Line Day Lines & Best/Worst ([`BookPageContent.tsx`](src/ui/book/BookPageContent.tsx), [`BookVisualSections.tsx`](src/ui/book/BookVisualSections.tsx), [`BookViewer.tsx`](src/ui/book/BookViewer.tsx)):**
  - Added clickable TOC jump links at the bottom of Overview, section summary stat badges per page, **Target Completion** page, consolidated horizontal **Day Lines** bars color-coded and labeled by Question Name (`questionLabel`), **Form Then vs Now** diff (suppressed on first chapters), and curved **Best & worst days** spread showing formatted dates with **click-to-expand inline highlights in Web/HTML mode** and **grouped Good-top / Tough-bottom highlight blocks in Print/PDF mode**.
- **Timed Closing Ceremony ([`src/ui/screens/ChapterGate.tsx`](src/ui/screens/ChapterGate.tsx), [`notifications/`](src/core/notifications/client.ts)):**
  - Added configurable `ceremonyTime` (default `09:00`), optional opening quote capture at chapter start (removed missing opening-line prompt from seal step), optional final-night entry/edit, empty-page leave/autofill step, interactive **Web | Print** read-through toggle, closing quote seal + auto safety snapshot + frozen write-lock, export actions, and Next Chapter setup.
- **Storybook HTML, Print/PDF & Archive ZIP Exports ([`bookHtmlExport.ts`](src/core/bookHtmlExport.ts), [`BookPrintModal.tsx`](src/ui/book/BookPrintModal.tsx), [`src/core/export.ts`](src/core/export.ts)):**
  - Offline single-file HTML export with stationary book frame (`#turnLeaf` spine-hinged page curl), cursor-reactive ambient orbs (`#bgFX`), clickable TOC jumps, chart hover details, clickable Best/Worst highlights, and endless looping **Daily Forms** carousel (including Day Lines & QOTD).
  - Separate Print/PDF sheets for Storybook (`BookPageContent` `isPrintMode`) and Daily Forms reading view; updated Chapter Archive ZIP to `formatVersion: 3` (preserving `formatVersion: 2` import compatibility).
- **Archive Vault Redesign ([`src/ui/screens/ArchiveScreen.tsx`](src/ui/screens/ArchiveScreen.tsx)):**
  - Eliminated global monochrome Archive Mode overrides; rebuilt Archive as one tabless view with instant fuzzy/exact cross-field search (`entries`, `highlights`, `qotd`, `reflections`, `tags`) and horizontal **Storybooks**, **Great Days**, and **Tough Days** carousels with "See all" sheets.

---

## 6. Onboarding, Accessibility, Security, Backups & Dev Sandbox
- **Onboarding & Live Guide ([`src/ui/onboarding/OnboardingModal.tsx`](src/ui/onboarding/OnboardingModal.tsx)):**
  - 6 animated intro cards (with platform PWA install hints and links to Icon Guide & Terms/Privacy) + 5 setup screens (name, day-change boundary, optional modules, starter vs empty form, Chapter 1 setup with bounds & immutable opening line) and persistent **Restore backup** shortcut across every step. Clears cleanly on `deleteAllData()` without auto-creating empty chapters prematurely.
- **Icon Registry & Compliance Guards ([`src/core/iconRegistry.ts`](src/core/iconRegistry.ts), [`IconGuideModal.tsx`](src/ui/settings/IconGuideModal.tsx), [`TermsPrivacyModal.tsx`](src/ui/settings/TermsPrivacyModal.tsx)):**
  - Centralized every icon-only button into `ICON_REGISTRY` (`data-icon-id` + descriptive labels), built interactive Icon Guide & plain-language Terms & Privacy dialogs, and added Vitest guards enforcing zero emojis, local logical date safety, and icon-registry coverage.
- **Keypad PIN Lock & Fixed Recovery ([`src/ui/security/PinLockScreen.tsx`](src/ui/security/PinLockScreen.tsx), [`PrivacySettingsCard.tsx`](src/ui/settings/PrivacySettingsCard.tsx)):**
  - Fixed atomic recovery-question saving (`updateAppSettings`) with visible validation errors and show/hide toggle; replaced basic PIN input with a tactile 3x4 numeric keypad (`Clear`, `0–9`, `Backspace`), masked dots, physical keyboard input, and lockout countdowns across both PIN and recovery screens.
- **Full Backup ZIP v4, Rolling Snapshots & Markdown Export ([`fullBackup.ts`](src/core/fullBackup.ts), [`snapshots.ts`](src/core/snapshots.ts), [`markdownExport.ts`](src/core/markdownExport.ts)):**
  - Expanded Full Backup ZIP to `formatVersion: 4` covering all 20 stores and all non-device-local settings (retaining `formatVersion: 3` backward compatibility), added `backupSchedule` (`daily` | `weekly` | `monthly` | `off`), prominent **Back up now** (Share API + download) + persistent storage indicator, rolling `MAX_WEEKLY_SNAPSHOTS = 3` automatic snapshots alongside 5 safety snapshots, and one-tap **Export my writing** (`.zip` of chapter Markdown files).
- **Temporary Dev Sandbox Previews ([`src/tools/devSandbox.ts`](src/tools/devSandbox.ts), [`DevSandboxCard.tsx`](src/ui/settings/DevSandboxCard.tsx)):**
  - Added temporary Settings card launching dry-run **Preview Onboarding** and demo-backed **Preview Closing Ceremony** in an isolated temporary `TrinqleDB` + `SnapshotsDB` (deleted automatically on close) so live user data is never touched.

---

## 7. v2.0.0 Final Release Cleanup & Documentation Pass
- Deleted legacy `STOPGAP` archive views (`ArchiveHomeScreen.tsx`, `FrozenDashboardView.tsx`), split oversized modules (`book.ts`, `BookPageContent.tsx`, `CycleScreen.tsx`, `TimeRangeWidget.tsx` helpers), resolved all 22 ESLint warnings (`0 errors, 0 warnings`), enriched [`demoData.ts`](src/tools/demoData.ts) with non-cover labeled photos, multiple charts, and Chapter 2 form diffs, bumped [`package.json`](package.json) to `2.0.0`, and updated [`README.md`](README.md), [`docs/PRD.md`](docs/PRD.md), [`docs/TRD.md`](docs/TRD.md), [`docs/design.md`](docs/design.md), and [`docs/code-map.md`](docs/code-map.md) (archiving [`docs/v2-plan.md`](docs/v2-plan.md)).

---

## 8. Pre-2.0.0 Backlog & Audit Hardening
- **Theme Tokenization & Contrast (`F1` · [`src/themes/`](src/themes/registry.ts), [`themeColorGuard.test.ts`](src/test/themeColorGuard.test.ts)):** Added `onAccent`, `onInk`, and `muted` semantic tokens with automated WCAG AA verification (`>= 4.5:1` / `>= 7.0:1`) and Distinct `warn`/`danger` tokens across all 8 themes; replaced raw Tailwind palette colors and raw hexes across `src/ui/**`, fixed Clay CSS `[data-theme^="clay"]` rules + reduced-motion keyframe overrides, and added Navbar gradient + CharacterStage backdrop support.
- **24h / 12h Time Preference Uniformity (`F2` · [`timeFormatGuard.test.ts`](src/test/timeFormatGuard.test.ts)):** Wired `timeFormat` across `PolarClockVisual`, `DaySessionsModal`, `TimeRangeWidget`, Settings notification/day-time/ceremony cards, `HomeBannerCarousel`, and `OnboardingModal`.
- **Home, QOTD, Dashboard & Explore:** Streamlined [`TonightFormCard.tsx`](src/ui/home/TonightFormCard.tsx) (initial skeleton, yesterday quick-fill/edit row, draft `Continue (X of Y)` progress, removed Preview button); redesigned [`QotdCard.tsx`](src/ui/home/QotdCard.tsx) as a compact launcher opening a popup dialog with persistent **Done** state (`QotdEntry.doneAt`); filtered empty charts via `isChartModelEmpty` on Dashboard/Home/Insights; plotted multi-session slots cleanly in [`ChartRenderer.tsx`](src/ui/charts/ChartRenderer.tsx) using a 10-series color-blind-safe palette.
- **Form Editor, Cycle & Calendar:** Snapped scale divisions cleanly (`Slider`/`Blocks` 10, `Stars`/`Faces` 5) without mutating existing answers; added Single/Multi toggle, inline `+ Add new library...`, visual icon grid picker (`ICON_REGISTRY`), 50-step Undo/Redo, and outside-click/Escape menu dismissal; added <20d confirmation modal in [`CycleScreen.tsx`](src/ui/screens/CycleScreen.tsx) & [`CyclePopupModal.tsx`](src/ui/cycle/CyclePopupModal.tsx); blocked interactive actions on future dates in calendar views; standardized iOS-safe body scroll locking across all 48 overlays ([`useScrollLock.ts`](src/ui/hooks/useScrollLock.ts)).
- **Reliability, Security, Offline SW & API Hardening:** Preserved device PIN & recovery settings on Full Backup `'replace'` restore; debounced [`ProfileScreen.tsx`](src/ui/screens/ProfileScreen.tsx) name persistence and synced `characterName`; added `RESET` typed confirmation + WebCrypto guard on [`PinLockScreen.tsx`](src/ui/security/PinLockScreen.tsx); wrapped tab screens, charts, and book viewers with compact [`ErrorBoundary`](src/ui/components/ErrorBoundary.tsx) isolation; eliminated N+1 queries in [`ArchiveScreen.tsx`](src/ui/screens/ArchiveScreen.tsx); registered offline `NavigationRoute` + `pushsubscriptionchange` sync in [`src/sw/sw.ts`](src/sw/sw.ts); and added atomic Lua `updatePrefs`, KV timeouts, multi-alert cron support, masked 500 errors, and rate limiting in `api/`. (Temporary [`DevSandboxCard.tsx`](src/ui/settings/DevSandboxCard.tsx) remains visible in Settings for pre-release testing and is marked for removal before public launch.)
