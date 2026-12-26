# Trinqle: Technical Requirements & Architecture (v3.0.0)

Companion technical spec to [`docs/PRD.md`](./PRD.md), [`docs/design.md`](./design.md), and [`docs/code-map.md`](./code-map.md). Deferred post-v3 designs are tracked in [`docs/parked.md`](./parked.md).

## 1. Stack, Layering & Quality Gates
- **Frontend:** TypeScript, React 19, Vite 6, Tailwind CSS 4, `@dnd-kit/*` drag-and-drop, `@fontsource/*` bundled offline typography, `lucide-react` icons wrapped by `src/core/iconRegistry.ts`, and `DOMPurify` SVG sanitization.
- **PWA & Capacitor Android:** `vite-plugin-pwa` (`registerType: 'prompt'`, Workbox routes in `src/sw/`) packaged in Capacitor 9 Android (`com.sqeptix.trinqle`, `android/`) using `@capacitor/app`, `filesystem`, `local-notifications`, `share`, `splash-screen`, `status-bar`, plus custom `MainActivity` bridges (`TrinqleAndroidPrint`, `WidgetBridgePlugin`, `DeviceSpeechPlugin`). Service worker registration is skipped inside the native Capacitor shell.
- **Strict Repository Layering (`eslint.config.js`):** UI components under `src/ui/**` are barred via `no-restricted-imports` from importing `dexie` or `src/data/db`. All persistence flows through injectable repositories (`src/data/repositories/`), `src/core/settings.ts`, or sandbox helpers (`src/tools/`).
- **Automated Guards (`src/test/`):** `zero-emoji.test.ts`, `noUtcDateSlice.test.ts`, `userDateFormatGuard.test.ts`, `iconRegistry.test.ts`, `themeColorGuard.test.ts`, `timeFormatGuard.test.ts`, `goldenFixtures.test.tsx`, plus Playwright mobile (`390x844`) E2E (`e2e/`).

## 2. Repository & Docs Structure
```
src/
  core/        Pure TS domain logic (settings, partialDate, timeValue, choiceGroup, logicalDay, showWhen, inheritance, entryValidation, studioPack/, factsBuilder, insightsService, dashboardCharts, trinketHistory, searchIndex, dayPage, archiveData, freeze, freezeV4, bookV4, book*, bookHtmlExport, bookHtmlStyles, bookHtmlCharts, chapterZipV3, legacyChapterImport, exportFonts, metrics/, engine/, cycle, cycleTrends, backupV5, snapshots, healthCheck, iconRegistry, pinLock, native/, notifications/, capture/, voice/)
  data/        Dexie v2 schema (trinqle-v3, CURRENT_SCHEMA_VERSION = 4), migrateV1ToV2.ts, reset.ts, types.ts, repositories/
  ui/          Screens (App, Home, Dashboard, Explore, Insights, Archive, Cycle, Profile, Settings, DayPageModal, DayReviewModal, EntriesModal, EntryModal, JarModal, JarFormView, ChapterGate), studio/, inbox/, tagging/, widgets/, charts/, book/, capture/, voice/, onboarding/, security/, profile/, home/, settings/, components/, hooks/
  themes/      13 single-look themes (registry.ts, semantic tokens including onSuccess/onWarn/onDanger, BookSkin)
  characters/  7 SVG companion sprites + synchronous rawSvgs + StagePatternBackdrop + animator
  tools/       demoData.ts, plantedEffects.ts, devSandbox.ts
  sw/          Workbox precache & offline fallback
android/       Capacitor Android project, native Kotlin plugins, MainActivity, Gradle, manifest
scripts/       generate-android-assets.mjs (sharp PWA/Android icons, splash, 256x256 widget PNGs)
docs/          PRD.md, TRD.md, design.md, code-map.md, parked.md
CHANGES.md     Consolidated release & change log
e2e/           Playwright mobile E2E suite (390x844)
```

## 3. Data Model (`trinqle-v3`, Dexie `version(2)`, `CURRENT_SCHEMA_VERSION: 4`)
Mutable rows extend `{ id: UUIDv7, createdAt, updatedAt, deletedAt? }`. Logical dates are local `YYYY-MM-DD` strings (never UTC `.toISOString().slice(0, 10)`). Old v2 DB `trinqle_db` is never migrated in-place; if present on startup, `OldDataNoticeModal` offers **Delete old data** (removing `trinqle_db` and pruning v2 snapshots only).

### 3.1 Tables (`28` stores)
- **Structure (effective-dated `validFrom` / `validTo` + `activeIntervals`):**
  - `jars`: `{ id, title, description?, icon, color, order, layout ('tiles' | 'form'), showWhen?, importKey?, validFrom?, validTo?, activeIntervals? }`
  - `trinkets`: `{ id, jarId, title, icon?, shape?, order, repeats, label, rating, children, suggestOnTag, tagLabel?, pinToCapture?, showWhen?, importKey?, validFrom?, validTo?, activeIntervals? }` (inherits Jar colour; Check-in trinkets blocked from `pinToCapture` and `children`).
  - `qubits`: `{ id, trinketId, kind ('yesno'|'scale'|'number'|'text'|'time'|'library'|'media'|'voice'|'link'), title, order, level ('core'|'extra'), inherit, showInCalendar?, showOnCycle?, showWhen?, importKey?, validFrom?, validTo?, activeIntervals?, config }` (`yesno` / `choice` supports `unansweredOnSavedDay?: 'null' | 'no' | 'yes'`).
  - `libraries`: `{ id, name, color, underline, autoTag, sinceOnEntryCreate?, sinceOnManagerCreate?, retired?, importKey? }` (`lib_words` reserved & protected).
  - `items`: `{ id, libraryId, name, aliases, since? ('YYYY'|'YYYY-MM'|'YYYY-MM-DD'), retired?, mergedInto? }`.
- **Records:**
  - `days`: `{ date (PK), chapterId?, title?, highlight?, dayRating? (1..5), stickerId?, wordItemId?, colorKey?, backfilled?, savedAt?, editedAt?, updatedAt, tz, practice? }`
  - `entries`: `{ id, date, trinketId, instance, at?, source?, externalId?, parentEntryId?, label?, labelMeta?, rating?, starred?, practice? }` — indexed on `at` and `[source+externalId]`; nesting `depth <= 3`; `at` synced atomically in `'rw'` transactions via `entryAtSync.ts`.
  - `answers`: unique per `entryId + qubitId` (denormalized `date`, `trinketId`); `answerLinks`: `(answerId, date, libraryId, itemId)`.
  - `entryLinks`: cross-entry non-nesting links (optional text-span `{ sourceType, sourceId, range, quote }`).
  - `captures`, `captureLinks`, `media` (metadata only; binaries stored out-of-DB in `trinqle_media_blobs` on web or `Directory.Data/media/` on Android), `spans` (`auto?`, `rejected?`, `quote`), `drafts` (`EntryDraft` & `JarFormDraft` with `savedAsDraft?` & `loadedUpdatedAt`, device-local & excluded from backups).
- **Chapters, Books & Derived:**
  - `chapters` (`status: 'open' | 'closed'`, `legacy?`), `chapterPhotos`, `chapterFrozen` (`schemaVersion: 3 | 4`), `bookPicks`, `savedCharts`, `cycles`, `stickers`, `settings`.
  - **Rebuildable (never backed up):** `facts` (`FactRow` versioned via `FACTS_BUILDER_VERSION`), `searchIndex` (`SearchIndexDoc`), `baselines`, `runs`, `insights`.
- **Safety Snapshot DB (`trinqle_snapshots_db`):** Accepts v5/v6/v7 JSON payloads (`MAX_WEEKLY_SNAPSHOTS = 3`, `MAX_SAFETY_SNAPSHOTS = 5`, exporting individual snapshots as Backup v7 ZIPs via `exportSafetySnapshotZip`).

## 4. Domain Rules & Core Mechanics
- **TimeValue (`src/core/timeValue.ts`):** Strictly three shapes: Point (`{ start }`), Range (`{ start, end }` with `1 <= diff <= 1439` min), or Duration-only (`{ durationMin }` `1..1439`). Local wall-clock `YYYY-MM-DDTHH:mm` (no timezone; DST shift trade-off accepted). `resolvePicks` places dial picks (10-min snap, default `endsOnDay`); `applyDayToTimeValue` / `getAllowedTimeDates` restrict manual day edits strictly to `[yesterday, entryDate, tomorrow]` preserving range invariants. `normalizeDayClockSegments` splits cross-midnight offsets onto `[0, 1440]`.
- **Choice Groups (`src/core/choiceGroup.ts`):** Studio `kind: 'choice'` expands to `2..8` contiguous `yesno` qubits sharing `config.choice = { groupId, groupTitle, mode: 'single' | 'multi', display: 'row' }`. `splitChoiceOptionRows` formats `<= 5` options into 1 centered row and `> 5` options into 2 balanced centered rows. Single mode clears on re-tap (`undefined`); `importKey` uses `<choiceKey>__<optionKey>` (`<= 82` chars; exporter groups by `groupId` cleanly without blindly splitting on `__`).
- **Studio Pack (`src/core/studioPack/`, `formatVersion: 1 | 2`):** Non-destructive `Add` / `Update` preserving IDs and validating keys (`^[A-Za-z0-9_-]{1,40}$`), meaning locks, `showWhen`, `since`, Check-in invariants, and built-in presets; `applySettings` schedule imports default unchecked (`false`).
- **Facts & Insights (`src/core/factsBuilder.ts`, `src/core/engine/`):** Every mutation triggers full single-date `FactRow` rebuild (zero incremental field patching). `v3FactsEngine` runs off-thread in `insights.worker.ts` across non-legacy rows with canonical `mergedInto` resolution, Benjamini-Hochberg FDR applied strictly to inferential hypothesis tests (isolated from descriptive heuristics with balanced section budgets up to `maxTests: 50000`), and language-agnostic n-grams; UI displays `score`, `sureness`, `surprise`, and expandable `evidenceDays`.
- **Search (`src/core/searchIndex.ts`):** NFKC + NFD diacritic folding, multi-field weighted scoring (`entry.label`, `text`, `library`, `link`, `media.caption`, `capture`, `trinket`), bounded edit-distance <= 1.
- **Backups (`src/core/backupV5.ts`, `BACKUP_FORMAT_VERSION: 7`):** Pre-share dry-run validation; upgrades v5/v6 -> v7 on restore; stores binary `chapterPhotos/*` & custom `stickers/*` with raw-Deflate ZIP compression for text/JSON entries; commits IndexedDB writes in atomic `db.transaction` before mutating or pruning device media; caps ZIP reads at `MAX_ZIP_ENTRIES = 50000` with EOF guard; preserves `pin*` & `native_auto_backup_*` as device-local (`isDeviceLocalSettingKey`) while syncing `NotificationPrefs` in `db.settings.notifications`.

## 5. Native Android & Build Configuration
- **Gradle & SDK (`android/app/build.gradle`):** Built on AGP `9.4.1` & Gradle `9.8.2` using built-in Kotlin (`JavaVersion.VERSION_21`, `kotlin { jvmToolchain(21) }`), `compileSdk` / `targetSdk 35`, version `3.0.0` (`300000`), and `android:allowBackup="false"` in `AndroidManifest.xml` (preventing unencrypted Android cloud auto-backup leaks).
- **Release R8 / ProGuard (`android/app/proguard-rules.pro`):** Keeps `com.sqeptix.trinqle.widget.**`, `com.sqeptix.trinqle.speech.**`, and `MainActivity$Trinqle*Bridge` classes for minification.
- **2x2 Home Widget & Deep Link (`TrinqleWidgetProvider.kt`, `WidgetBridgePlugin.kt`, `deepLink.ts`):** Implemented in Kotlin `RemoteViews` XML (`trinqle_widget_2x2.xml`, `WidgetBridgePlugin` registered before `super.onCreate()`) avoiding Jetpack Compose/Glance overhead while syncing theme/character prefs via `trinqle_widget_prefs`. `scripts/generate-android-assets.mjs` pre-renders all SVG sprites to 256×256 PNGs and generates direct `sharp` adaptive launcher icons (`432x432` / `192x192`), `#faf5eb` splash screens, and `#9a3412` notification icons from `public/icons/logo.svg`. Tapping launches `trinqle://capture` (via `onNewIntent` on warm start, clearing intent extras afterward via `TrinqleSecurityBridge.clearLaunchIntent`, and holding `pendingCaptureRoute` until PIN unlock completes).
- **Device Speech (`DeviceSpeechPlugin.kt`, `providers/deviceSpeech.ts`):** Wraps Android `SpeechRecognizer` (`createOnDeviceSpeechRecognizer` on API 33+ + `<queries>` `RecognitionService` in manifest), safely rejecting superseded calls and mapping Android recognizer errors (`busy`, `network`, `permission_denied`), falling back cleanly on Web without third-party binaries or network APIs.
- **Local Reminders & Auto-Backups (`native/notifications.ts`, `native/autoBackup.ts`):** Inexact `LocalNotifications` schedules synced to logical day/window times (`syncChapterCeremonySchedule`, skipped when no open chapter exists, persisting enabled state in `db.settings.native_notifications_enabled`); native `Documents/Trinqle/` writes filter strictly for `trinqle-auto-*.zip`, request legacy `publicStorage` permission when needed, rotate `daily` / `weekly` / `monthly` DATA ZIPs keeping the latest 5 files, and provide system `.zip` file restore for Android Scoped Storage reinstalls.
- **Fail-Closed Security & CSP (`App.tsx`, `pinLock.ts`, `MainActivity.java`, `vercel.json`):** PBKDF2-salted device PIN with persistent IndexedDB failure throttling (`verifySecretWithThrottle`), lock-screen RESET wiping `trinqle_snapshots_db` and clearing `trinqle_dev_mode`, opt-in `Block screenshots while PIN is on` (`FLAG_SECURE` via `TrinqleSecurityBridge`), current-PIN guard on recovery edits, immediate lock option on background (`pinLockMinutes === 0`), locked notification deep-link guard, fail-closed boot error screen, `Cache-Control` rules + strict CSP in `vercel.json`, and visibility/periodic SW update checks.
