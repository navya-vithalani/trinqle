# Trinqle (v3.0.1)

**Calm, two-tap journaling & self-reflection — completely offline, local-first, and zero-AI.**

Trinqle is a personal mobile-first PWA and Capacitor Android journal designed around a simple rhythm: capture a thought, voice note, photo, or short video in two taps whenever life happens, reflect calmly in **Day Review**, discover patterns on-device, and seal each **20–45 day Chapter** into an interactive, printable **Storybook**.

- **Zero accounts, zero cloud, zero AI:** Everything lives on your device (`IndexedDB` on web/PWA; local app storage + `Directory.Data/media/` + optional `Documents/Trinqle/` auto-backups on Android). Nothing leaves your phone unless you explicitly export a file.
- **No tracking pressure:** Missing answers stay empty (`null`, never silently treated as `0`), with configurable defaults for Yes/No & Choice fields when a day is saved.
- **Yours forever:** Completed chapters freeze permanently (`schemaVersion: 4`) into self-contained Storybooks exportable as interactive **Offline HTML**, **Print/PDF**, or **Chapter ZIP**.

---

## At a Glance (For Readers & Everyday Users)

| Part of the App | What It Does |
| --- | --- |
| **Quick Capture (`Piqsie`)** | Roaming companion launcher for instant **Type**, **Voice** (up to 5m, live decibel waveform, on-device speech dictation), **Photo**, **Video** (30s cap), or up to 3 **Pinned Moments**, saved immediately to **Inbox**. |
| **Your Studio** | Customizable **Jars** (`Moments` tiles or `Check-in` stacked forms) → **Trinkets** (16 shapes, optional labels, depth-3 nesting including self-nesting) → **Qubits** (`yesno`, `choice` with `Buttons`/`Drop-down` & 2–50 options, `scale`, `number`, `time`, `library`, `media`, `voice`, `link`) with conditional `showWhen` rules and **Retire** support that keeps all past history intact. |
| **Libraries & Inline Tagging** | Shared reusable tag lists + reserved `Words` library (`lib_words`), optional item **Since** dates (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`), 5 underline styles, cursorless two-tap text tagging, inline `Make entry` / `Link entry` text spans, and non-destructive item merging. |
| **Day Review & Day Page** | Configurable logical day start (**Day starts at**, `12 AM–5 AM`, default `03:00`) and **Day Review window** (plus 24/7 mode). Five-step Day Review covers Inbox & Drafts, saved entries, unlogged trinkets, and editable auto-highlights; **Day Page** lets you read any past date cleanly. |
| **Dashboard, Insights & Explore** | **Dashboard** charts your active chapter (*Overview Polar Clock & Day Lines, Time Use, Ratings, Numbers, Habits, Libraries* + expandable daily Polar Clocks and inline point detail). **Insights** runs offline statistics across your whole non-legacy history, scoring each finding on **Sureness**, **Surprise**, and overall **Score** with inspectable **Evidence** days. **Explore** lets you test custom `Line`/`Scatter` factor relationships and pin up to 5 charts to Home. |
| **Storybook & Archive** | Build each chapter's book with custom drag-and-drop **Table of Contents**, cover theme, opening/closing lines, photos, and highlights. Freeze completed chapters read-only, export to **HTML / PDF / ZIP**, search all history via instant cross-field **Archive** search, and filter entries across dates in the Archive **History** tab. |
| **13 Themes & Privacy Lock** | Thirteen single-look accessible themes (`>= 4.5:1` contrast, WCAG AA checked, zero emojis; Paper Journal pairing `'Dancing Script'`, `'Caveat'`, and `'Kalam'`), optional **PIN Lock** (PBKDF2-salted on-device PIN with persistent throttling, opt-in Android `FLAG_SECURE` screenshot blocking, security question & immediate lock on background), **Data Health**, and rolling **Safety Snapshots**. |

---

## How the Lifecycle Works

1. **Onboarding & Pre-Chapter Practice Mode:** A 6-step walkthrough configures your name, theme & companion, logical day boundary & Day Review window, optional Cycle module, Starter Studio / JSON import / Gallery presets / Backup restore (including Android device auto-backups and system `.zip` file restore after Android reinstalls), and your first chapter start date. Scheduling a start date in the future runs earlier days in **Practice Mode** (auto-wiping practice data on day rollover and when the chapter begins).
2. **Active Chapter (`20–45` days):** Journal freely across Jars, Quick Capture, Inbox, Day Review, Dashboard, and Storybook Builder. In the final 2 days (`T-2`), the planned end date locks while you polish your Storybook.
3. **Closing Ceremony & Next Chapter:** When a chapter wraps up, Closing Ceremony checks unsaved days, lets you open Storybook Builder or write an optional **Closing Thought**, takes an automatic pre-close safety snapshot, freezes the chapter (`schemaVersion: 4`), offers direct **Open Storybook**, **HTML**, **PDF**, and **ZIP** exports, and steps right into starting your **Next Chapter** (default name `"New Chapter"`, never numbered in the UI, or taking an explicit **Practice Mode** break).

---

## Architecture & Tech Stack (For Developers & Reviewers)

- **Frontend:** TypeScript (strict), React 19, Vite 6, Tailwind CSS 4, `@dnd-kit/*`, `@fontsource/*` bundled fonts, `lucide-react` governed by [`src/core/iconRegistry.ts`](src/core/iconRegistry.ts), and `DOMPurify` SVG sanitization.
- **PWA & Native Android:** `vite-plugin-pwa` (Workbox in `src/sw/`) + Capacitor 9 Android (`com.sqeptix.trinqle`, `compileSdk 37` / `targetSdk 35`, `Java 21`, `adjustResize`, `MODIFY_AUDIO_SETTINGS`, Kotlin `RemoteViews` 2×2 home widget via [`WidgetBridgePlugin.kt`](android/app/src/main/java/com/sqeptix/trinqle/widget/WidgetBridgePlugin.kt), on-device Android `SpeechRecognizer` via [`DeviceSpeechPlugin.kt`](android/app/src/main/java/com/sqeptix/trinqle/speech/DeviceSpeechPlugin.kt), offline `@capacitor/local-notifications`, `android:allowBackup="false"`, and WebView PDF print bridge).
- **Strict Layering (`eslint.config.js`):** UI files under `src/ui/**` are barred via `no-restricted-imports` from importing `dexie` or `src/data/db`. All persistence goes through repository classes in [`src/data/repositories/`](src/data/repositories/) and domain modules in [`src/core/`](src/core/).
- **Effective-Dated Schema & Freeze Guards ([`src/data/db.ts`](src/data/db.ts)):**
  - `trinqle-v3` (Dexie `version(2)`, `CURRENT_SCHEMA_VERSION = 4`, `28` stores): structure rows keep permanent UUIDv7 IDs with `validFrom`/`validTo` bounds and meaning locks (`kind`/`libraryId`/`unit`).
  - Dexie hooks enforce closed-chapter immutability across chapter-scoped tables and stamp `practice: true` only before the first real chapter begins.
  - Media binaries live out-of-DB (`trinqle_media_blobs` on web, `Directory.Data/media/` on Android).
  - Derived stores (`facts`, `searchIndex`, `baselines`, `runs`, `insights`) are deterministically rebuildable from primary data.
- **Backups & Safety Snapshots ([`src/core/backupV5.ts`](src/core/backupV5.ts), [`src/core/snapshots.ts`](src/core/snapshots.ts), [`src/core/zip.ts`](src/core/zip.ts)):**
  - **Backup v7** (`formatVersion: 7`, supporting v6/v7) uses `fflate` Deflate/Unzip archives for Data-only or Full (with media) backups; full restore commits the IndexedDB transaction *before* writing or pruning device media, while keeping device-local `pin*` & auto-backup metadata separate.
  - **Safety Snapshots (`trinqle_snapshots_db`)** store up to `3` rolling weekly snapshots and `5` pre-destructive snapshots (`before_delete_all`, `before_import_replace`, `before_chapter_close`, `before_health_fix`, `before_schema_upgrade`, `manual`) with per-snapshot ZIP export.
  - Exported ZIPs are unencrypted (`pinHash`/`pinSalt` only protect app unlock and never export); optional backup encryption is tracked in [`docs/PRODUCT.md`](docs/PRODUCT.md).
- **Analytics Worker ([`src/core/engine/v3FactsEngine.ts`](src/core/engine/v3FactsEngine.ts)):** Off-thread Web Worker evaluates weekday-detrended Mann-Whitney U, Spearman correlation, weekday effects, item lag sequences, CUSUM changepoints, robust-z outliers/stretches, Cycle phases, optional targets/streaks, and language-agnostic n-gram/Jaccard writing patterns—applying Benjamini-Hochberg FDR across inferential hypothesis tests separately from descriptive detectors.

---

## Project Layout

```text
src/
  core/        Domain logic (chapters, logicalDay, timeValue, choice, studioUpgrade, factsBuilder,
               engine/, dashboardCharts, freezeV4, bookV4, bookHtmlExport, backupV5, zip,
               snapshots, healthCheck, searchIndex, pinLock, native/, notifications/, media/)
  data/        Dexie v2 schema (trinqle-v3), types.ts, reset.ts, repositories/
  ui/          Mobile-first screens, Studio editor, Inbox/tagging, 24h dial, Charts, Book viewer
  themes/      13 single-look WCAG AA themes + Storybook skins
  characters/  7 SVG companion sprites + themed stages
  tools/       90-day Demo Data & isolated Dev Sandbox Proxy (gated behind 7-tap dev mode)
android/       Capacitor Android project, native Kotlin bridges & release Gradle setup
e2e/           Playwright mobile viewport (390x844) end-to-end tests
docs/        PRODUCT.md (product, design system & backlog), ARCHITECTURE.md
```

---

## Local Development & Quality Gates

```bash
npm install
npm run dev
```

To explore with realistic 90-day history (closed Storybooks, cycles, charts, insights, and onboarding preview) without touching live data: open **Profile → Settings → About & Privacy**, tap the version footer **7 times**, and open **Dev Sandbox Previews**.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Regenerate PWA/Android icons and start Vite dev server |
| `npm run lint` | Run ESLint across all `.ts` / `.tsx` files (`0` errors & `0` warnings, UI→DB isolation) |
| `npx tsc --noEmit` | Run strict TypeScript typecheck |
| `npm test` | Run Vitest unit & integration suites |
| `npm run test:e2e` | Run Playwright mobile viewport (`390x844`) end-to-end tests |
| `npm run build` | Typecheck and build production PWA bundle (`dist/`) |
| `npm run cap:sync` | Build bundle, regenerate Android assets, and sync `android/` |
