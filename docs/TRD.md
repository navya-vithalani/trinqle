# Trinqle: Technical Requirements & Architecture (v3.0.0)

Companion technical spec to [`docs/PRD.md`](./PRD.md). Deferred post-v3 designs are tracked in [`docs/parked.md`](./parked.md).

## 1. Stack, Layering & Quality Gates
- **Frontend:** TypeScript (strict), React 19, Vite 6, Tailwind CSS 4, `@dnd-kit/*`, `@fontsource/*` bundled offline typography, `lucide-react` governed by `src/core/iconRegistry.ts`, and `DOMPurify` SVG sanitization.
- **PWA & Capacitor Android:** `vite-plugin-pwa` (`registerType: 'prompt'`, Workbox in `src/sw/`) packaged in Capacitor 9 Android (`com.sqeptix.trinqle`, `android/`) with `@capacitor/app`, `filesystem`, `local-notifications`, `share`, `splash-screen`, `status-bar`, `haptics`, plus custom `MainActivity` bridges (`TrinqleAndroidPrint`, `TrinqleSecurityBridge`, `WidgetBridgePlugin`, `DeviceSpeechPlugin`). Service worker registration is skipped inside the native Capacitor shell.
- **Strict Repository Layering (`eslint.config.js`):** UI files under `src/ui/**` are barred via `no-restricted-imports` from importing `dexie` or `src/data/db`. All persistence flows through injectable repositories (`src/data/repositories/`), `src/core/settings.ts`, or sandbox helpers (`src/tools/`).
- **Automated Guards (`src/test/`):** `zero-emoji.test.ts`, `noUtcDateSlice.test.ts`, `userDateFormatGuard.test.ts`, `iconRegistry.test.ts`, `themeColorGuard.test.ts`, `timeFormatGuard.test.ts`, `goldenFixtures.test.tsx`, plus Playwright mobile (`390x844`) E2E (`e2e/`).

## 2. Data Model (`trinqle-v3`, Dexie `version(2)`, `CURRENT_SCHEMA_VERSION: 4`)
Mutable rows extend `{ id: UUIDv7, createdAt, updatedAt, deletedAt? }`. Logical dates are local `YYYY-MM-DD` strings (never UTC `.toISOString().slice(0, 10)`). Old v2 DB `trinqle_db` is never migrated in-place; if present on startup, `OldDataNoticeModal` offers **Delete old data** (removing `trinqle_db` and pruning v2 snapshots only).

### Stores (`28` total)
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
  - `chapters` (`status: 'open' | 'closed'`, `legacy?`, `imported?`), `chapterPhotos`, `chapterFrozen` (`schemaVersion: 3 | 4`), `bookPicks`, `savedCharts`, `cycles`, `stickers`, `settings`.
  - **Rebuildable (never backed up):** `facts` (`FactRow` versioned via `FACTS_BUILDER_VERSION`), `searchIndex` (`SearchIndexDoc`), `baselines`, `runs`, `insights`.
- **Safety Snapshot DB (`trinqle_snapshots_db`):** Stores v5/v6/v7 JSON payloads (`MAX_WEEKLY_SNAPSHOTS = 3`, `MAX_SAFETY_SNAPSHOTS = 5`), exportable as Backup v7 ZIPs via `exportSafetySnapshotZip`.

## 3. Core Mechanics
- **TimeValue (`src/core/timeValue.ts`):** Strictly three shapes: Point (`{ start }`), Range (`{ start, end }` with `1 <= diff <= 1439` min), or Duration-only (`{ durationMin }` `1..1439`). Local wall-clock `YYYY-MM-DDTHH:mm` (no timezone; DST shift trade-off accepted). `resolvePicks` applies 10-min snap with default `endsOnDay` anchor; `applyDayToTimeValue` / `getAllowedTimeDates` clamp manual day edits to `[yesterday, entryDate, tomorrow]`; `normalizeDayClockSegments` splits cross-midnight segments onto `[0, 1440]`.
- **Choice Groups (`src/core/choiceGroup.ts`):** Studio `kind: 'choice'` expands to `2..8` contiguous `yesno` qubits sharing `config.choice = { groupId, groupTitle, mode: 'single' | 'multi', display: 'row' }`. `splitChoiceOptionRows` renders `<= 5` options on 1 row and `> 5` on 2 balanced rows. `importKey` uses `<choiceKey>__<optionKey>`.
- **Studio Pack (`src/core/studioPack/`, `formatVersion: 1 | 2`):** Non-destructive `Add` / `Update` preserving IDs and validating keys (`^[A-Za-z0-9_-]{1,40}$`), meaning locks, `showWhen`, `since`, Check-in invariants, and presets; `applySettings` defaults unchecked (`false`).
- **Facts & Insights (`src/core/factsBuilder.ts`, `src/core/engine/`):** Every mutation triggers full single-date `FactRow` rebuild. `v3FactsEngine` runs off-thread in `insights.worker.ts` across non-legacy rows with canonical `mergedInto` resolution, Benjamini-Hochberg FDR across inferential hypothesis tests, and language-agnostic n-grams.
- **Search (`src/core/searchIndex.ts`):** NFKC + NFD diacritic folding, multi-field weighted scoring, bounded edit-distance `<= 1`.
- **Backups (`src/core/backupV5.ts`, `BACKUP_FORMAT_VERSION: 7`):** Upgrades v5/v6 -> v7 on restore; stores binary `chapterPhotos/*` & custom `stickers/*` with raw-Deflate ZIP compression for text/JSON entries; caps ZIP reads at `MAX_ZIP_ENTRIES = 50000` with EOF guard; preserves `pin*`, `native_notifications_enabled`, and `native_auto_backup_*` as device-local (`isDeviceLocalSettingKey`) while syncing `NotificationPrefs` in `db.settings.notifications`.

## 4. Native Android & Security Configuration
- **Gradle & SDK (`android/app/build.gradle`):** AGP `9.4.1`, Gradle `9.8.2`, built-in Kotlin (`JavaVersion.VERSION_21`), `compileSdk`/`targetSdk 35`, version `3.0.0` (`300000`), `android:allowBackup="false"` in `AndroidManifest.xml`, ProGuard keeps in `android/app/proguard-rules.pro`.
- **2x2 Home Widget & Deep Link (`TrinqleWidgetProvider.kt`, `WidgetBridgePlugin.kt`, `deepLink.ts`):** Kotlin `RemoteViews` XML syncing theme/character prefs via `trinqle_widget_prefs`. Tapping launches `trinqle://capture`, clears launch intent extras via `TrinqleSecurityBridge.clearLaunchIntent`, and holds `pendingCaptureRoute` until PIN unlock completes.
- **Device Speech (`DeviceSpeechPlugin.kt`, `providers/deviceSpeech.ts`):** Wraps Android `SpeechRecognizer` (`createOnDeviceSpeechRecognizer` on API 33+ + `<queries>` `RecognitionService`), falling back cleanly on Web.
- **Local Reminders & Auto-Backups (`native/notifications.ts`, `native/autoBackup.ts`):** Inexact `LocalNotifications` schedules (`trinqle_reminders_v2`, `IMPORTANCE_HIGH`); native `Documents/Trinqle/` rotating `trinqle-auto-*.zip` DATA backups (latest 5) + system `.zip` picker restore.
- **Fail-Closed Security & CSP (`App.tsx`, `pinLock.ts`, `MainActivity.java`, `vercel.json`):** PBKDF2-salted device PIN (`210k` iterations) with persistent IndexedDB failure throttling, lock-screen RESET wiping `trinqle_snapshots_db` and `trinqle_dev_mode`, opt-in `FLAG_SECURE`, current-PIN guard on recovery edits, immediate hide lock (`pinLockMinutes === 0`), fail-closed boot error screen, and strict CSP in `vercel.json`.
