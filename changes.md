# Changes

Recent work completed across Trinqle v2:

## 1. Storybook Builder, Overview TOC, Target Completion, Day Lines & HTML Polish
- **Table of Contents (TOC) & Per-Section Overviews** (`src/core/book.ts`, `src/ui/book/StorybookBuilderModal.tsx`, `src/ui/book/BookPageContent.tsx`, `src/ui/book/BookViewer.tsx`, `src/core/bookHtmlExport.ts`):
  - Removed the 6-stat checkbox picker from Storybook Builder Step 1 and the stat-card tiles from the Overview page.
  - Added a drag-and-drop **Table of Contents** editor inside Builder Step 1 to reorder or delete sections and restore removed sections inline.
  - Rendered a compact **Contents** index at the bottom of the inner Overview page with clickable page jumps in both in-app Web mode and standalone exported HTML.
  - Surfaced each section's summary metric directly on its own page header badge (e.g., `X QOTDs answered across Y themes`, `X of Y days logged · Z%`, `X tracked targets`).
- **Target Completion Book Page** (`src/data/types.ts`, `src/core/book.ts`, `src/core/freeze.ts`, `src/ui/book/BookPageContent.tsx`, `src/core/bookHtmlExport.ts`):
  - Added `'targets'` section to `BookSectionKind`, frozen chapter snapshots (`targetStats`), builder, React book pages, and standalone HTML export displaying completion rates for all form parts with tracking targets.
- **Single-Line Question-Labeled Day Lines** (`src/core/book.ts`, `src/core/freeze.ts`, `src/core/bookChapterData.ts`, `src/ui/book/BookPageContent.tsx`, `src/ui/book/BookPrintModal.tsx`, `src/core/bookHtmlExport.ts`):
  - Consolidated each day's time-range blocks onto a single shared 24-hour horizontal bar with distinct palette colors keyed by Question Name (`questionLabel`, rather than part name) across the Storybook, HTML Daily Forms carousel, and Daily Forms Print/PDF sheets.
- **Standalone HTML Export Vibe & Flip Fix** (`src/core/bookHtmlExport.ts`):
  - Fixed page turning so only the centered half-width leaf (`#turnLeaf`) pivots cleanly along the spine (`50%` hinge) while keeping `#bookFrame` stationary.
  - Added ambient drifting backdrop orbs (`#bgFX`) with smooth cursor-reactive parallax (`pointermove`), honoring `prefers-reduced-motion`.

## 2. Feature 19: Archive Redesign & Removal of Archive Mode
- Removed global Archive Mode overrides (`applyArchiveTheme`, `restoreLiveTheme`, `buildGenericArchiveTokens`, and archive chrome banners) across `src/themes/registry.ts`, `src/ui/App.tsx`, `src/ui/screens/ProfileScreen.tsx`, `src/ui/settings/SettingsScreen.tsx`, and `src/ui/screens/InsightsScreen.tsx`.
- Replaced `src/ui/screens/ArchiveScreen.tsx` with a tabless layout featuring instant cross-field search (entries, highlights, QOTD, reflections, tags) and three horizontal carousels (themed Storybook covers, Great Days, and Tough Days with "See all" sheets).

## 3. Feature 21: Privacy PIN Keypad & Recovery Fix
- Fixed `src/ui/settings/PrivacySettingsCard.tsx` recovery configuration persistence using an atomic `updateAppSettings` write, visible validation alerts (`recoveryError`) outside toggles, saved confirmation badge, and show/hide answer toggle.
- Rebuilt `src/ui/security/PinLockScreen.tsx` with a tactile 3x4 numeric keypad (`Clear`, `0–9`, `Backspace`), masked PIN dots, hardware keyboard digit entry, and live lockout throttle countdown across both PIN and recovery flows.

## 4. Feature 22: Onboarding, Live Header Date, Icon Registry & Guide, Terms & Privacy, Starter Pack
- **Fresh-Install Onboarding Carousel & 5-Step Setup** (`src/ui/onboarding/OnboardingModal.tsx`, `src/ui/App.tsx`, `src/ui/screens/HomeScreen.tsx`):
  - Added 6 animated intro cards (`Previous`, `Next`, `Skip`, progress dots, platform PWA install hints for iOS Safari vs browser tabs, and links to Icon guide & Terms and Privacy) followed by 5 setup screens (`Your name`, `Day-change boundary`, `Optional modules`, `Sample starter form vs Empty form`, and `Begin Chapter 1` with theme, companion, planned end date bounds, and immutable opening line).
  - Kept a subtle **Restore backup** button visible on every onboarding card and setup step (reusing `ImportDialog`).
  - Silently sets `onboardingDone = true` when existing days or chapters are already present, while `deleteAllData` (`src/data/reset.ts`) leaves `onboardingDone` unset so resets launch freshly; never auto-creates Chapter 1 before setup completes.
- **Live Header Logical Date** (`src/core/settings.ts`, `src/core/logicalDay.ts`, `src/ui/App.tsx`):
  - Added `formatHeaderLogicalDate` (`e.g. "3 Dec · Thu"`, honoring `dateFormat`) synced with `msUntilNextLogicalDayBoundary` timers and visibility/focus listeners so the date updates live at the day-change boundary without reloading.
- **Icon Registry & Interactive Icon Guide** (`src/core/iconRegistry.ts`, `src/ui/settings/IconGuideModal.tsx`, `src/test/iconRegistryF22.test.ts`):
  - Centralized all icon-only controls across `src/ui/**` into `ICON_REGISTRY` (`data-icon-id` + registry metadata) with an interactive grouped Icon Guide page and a Vitest source guard failing if any icon-only `<button>` lacks a registered entry.
- **Terms & Privacy and About Card** (`src/ui/settings/TermsPrivacyModal.tsx`, `src/ui/settings/AboutPrivacyCard.tsx`, `src/ui/settings/SettingsScreen.tsx`):
  - Added plain-language Terms & Privacy page covering device-local IndexedDB storage, Web Push relay scope, lack of cloud warranty/medical advice, and user backup responsibility, alongside Settings **Guide** (replaying carousel cards without setup), **Icon guide**, and **Terms and Privacy** controls.
- **Starter Pack Verification** (`src/content/starter-form-pack.json`, `src/test/onboardingF22.test.ts`):
  - Verified `formatVersion: 2`, `display` and `divisions` on all scale parts, and clean validation via `validateFormPack`.

## 5. Feature 23: Backup Coverage, Schedule, Rolling Snapshots & Markdown Export
- **Full Backup Coverage & v3 Compatibility** (`src/core/fullBackup.ts`, `src/test/backupMarkdownF23.test.ts`):
  - Raised `FULL_BACKUP_FORMAT_VERSION` to `4` covering all 20 Dexie tables and all non-device-local settings (`userName`, `backupSchedule`, `dateFormat`, `characterId`, `ceremonyTime`, `ceremonyReminder`, `onboardingDone`, chapters' page lists/quotes/stats/best-worst/photos), while excluding device-local PIN/push keys and keeping `formatVersion: 3` backups restorable with safe defaults.
  - Added a unit test asserting every `TrinqleDB` table and non-device-local setting key is covered by export and restore, plus re-scheduling device-local ceremony reminders on restore in `src/ui/dialogs/ImportDialog.tsx`.
- **Backup Schedule, Back Up Now Share/Download & Persistent Storage** (`src/core/fullBackup.ts`, `src/ui/home/HomeBackupBar.tsx`, `src/ui/profile/BackupDataCard.tsx`):
  - Wired `backupSchedule` (`daily` | `weekly` | `monthly` | `off`, default `weekly`) into `getBackupStatus`, Home backup nudge visibility, and Backup & Data Export card selector alongside prominent `"Back up now"` (Web Share API + download fallback) and persistent storage badge.
- **Rolling Weekly Safety Snapshots** (`src/core/snapshots.ts`, `src/ui/App.tsx`, `src/ui/profile/BackupDataCard.tsx`, `src/ui/components/RecoveryModal.tsx`):
  - Added `maybeCreateWeeklySnapshot` rotating up to `MAX_WEEKLY_SNAPSHOTS` (3) automatic weekly snapshots cleanly alongside pre-destructive safety snapshots, triggered on boot and surfaced in `BackupDataCard`.
- **Markdown Export ("Export my writing")** (`src/core/markdownExport.ts`, `src/ui/profile/BackupDataCard.tsx`):
  - Generates a `.zip` archive containing one `.md` file per chapter (title, summary, opening/closing lines, reflections, chronological entries, ratings, highlights, readable form answers, and QOTDs).

## 6. Feature 24 & Final Polish (v2.0.0)
- **Closing Ceremony Refinements (`src/ui/screens/ChapterGate.tsx`):**
  - Removed the legacy missing opening-line input from the Closing Ceremony final seal step (`closing_quote`) while retaining the new chapter's opening-line setup in the final step.
  - Added an interactive **Web vs Print** layout toggle directly inside the Closing Ceremony Storybook read-through spread bar.
- **Best & Worst Days Date + Highlight Reveal (`src/data/types.ts`, `src/core/freeze.ts`, `src/core/book.ts`, `src/ui/book/BookVisualSections.tsx`, `src/core/bookHtmlExport.ts`):**
  - Included formatted dates on all Best/Worst timeline cards across React viewer, Print/PDF sheets, and standalone HTML export.
  - Enabled clicking Best/Worst cards in **Web mode** and offline HTML export to expand their full highlight inline.
  - Configured **Print / PDF mode** to display selected Best days' highlights grouped at the top of the page and Tough days' highlights grouped at the bottom.
- **Temporary Dev Sandbox Previews (`src/tools/devSandbox.ts`, `src/ui/settings/DevSandboxCard.tsx`, `src/ui/onboarding/OnboardingModal.tsx`, `src/ui/screens/SettingsScreen.tsx`):**
  - Added a temporary **Dev Sandbox Previews** section at the bottom of Settings to launch dry-run **Preview Onboarding** and demo-backed **Preview Closing Ceremony** inside an isolated temporary IndexedDB (`destroy`ed on exit) without modifying live user data.
- **Code Cleanup, Lint Zero-Warning Pass, File Splits & Demo Enrichment:**
  - Deleted unused `STOPGAP` archive views (`ArchiveHomeScreen.tsx`, `FrozenDashboardView.tsx`), split pure `TimeRange` helpers (`src/core/timeRange.ts`), and resolved all 22 ESLint warnings (0 errors, 0 warnings).
  - Split oversized modules (`src/core/book.ts` -> `bookPicks.ts` + `bookPagination.ts`; `src/ui/book/BookPageContent.tsx` -> `BookVisualSections.tsx`; `src/ui/screens/CycleScreen.tsx` -> `CyclePastPeriodsCard.tsx` + `CycleModals.tsx`).
  - Enriched `src/tools/demoData.ts` with non-cover labeled chapter photos, multiple charts per chapter, and distinct `chapter2` vs `chapter1` form snapshots so every Storybook page renders rich real content.
  - Rewrote `README.md`, `docs/PRD.md`, `docs/TRD.md`, `docs/design.md`, and `docs/code-map.md` for `2.0.0` (`package.json` bumped to `2.0.0`), and marked `docs/v2-plan.md` archived/superseded.
