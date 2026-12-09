# Trinqle (v2.2.0)

**Trinqle** is a local-first, offline-capable mobile PWA and Capacitor Android personal journal built for structured self-reflection and chapter storybooks. Nothing about your habits or routines is hardcoded: you design modular forms with reusable parts and tag libraries, capture each night with your companion **Piqsie**, run deterministic on-device statistical insights without AI or cloud accounts, and seal each 20–45 day chapter into a lasting Storybook.

---

## What's Included in v2.2.0

- **Device Speech Dictation:** Optional microphone dictation (`DictationButton`) in text fields, Day Highlights, and QOTD powered directly by Android's built-in `SpeechRecognizer` (with Web `SpeechRecognition` fallback on desktop browsers) — zero extra model downloads or API keys required.
- **Transient Capture Diagnostics & Interactive Camera Screen:** Non-persisting **Check voice and capture** diagnostics suite in Settings (device speech test, live camera screen with double-tap selfie toggle, click-to-snap photo, 30s hold-to-record video countdown, gallery picker, storage checks, and plain-text **Copy report**) plus a draggable **Companion Quick Capture** button (`Resting` / `Roaming` / `Plain button`) with periodic greeting speech bubbles, double-tap animations, and a streamlined `Voice` / `Camera` / `Text` quick menu.
- **Customisable Greetings & Layer-Aware Calendar Preview:** Customisable Piqsie greetings in Settings (`Warm`, `Playful`, `Calm`, `Direct` tones, `Quiet`/`Normal`/`Chatty` frequency, topic toggles, built-in motivational quotes, and personal conditional lines) plus layer-aware Monthly Calendar day previews tailored to `Part`, `Cycle`, and identifier layers.
- **Android 2x2 Home Widget, PWA Widget Preview & Native App:** Fixed 2x2 Kotlin home-screen widget (with in-app Settings preview on PWA and toggle + Home screen pin shortcut on Android) using character-stage pattern & surface styling, stylized top-left `Trinqle` branding, companion sprite, and time-of-day greeting with your name where tapping anywhere opens Quick Capture via `trinqle://capture`, plus signed Capacitor 9 Android shell (`com.sqeptix.trinqle`), Capacitor Haptics feedback, `Documents/Trinqle/` auto-backups, `PrintManager` PDF export, and heads-up local reminders (`@capacitor/local-notifications`).
- **Archive Photos Carousel & Full-Screen Viewer:** Tabless Archive displaying instant cross-field search alongside four horizontal carousels (**Storybooks**, **Great Days**, **Tough Days**, and newest-first **Photos** opening the swipeable **PhotoViewer**).

- **Single-Look Themes & Companion Stage:** Thirteen distinct themes (`cutesy-light`, `cutesy-dark`, `clay-light`, `clay-dark`, `retro`, `royal`, `newspaper`, `cyberpunk`, `minimal-pro`, `comic`, `pixel`, `paper-journal`, `midnight`) with bundled `@fontsource/*` fonts, matching Storybook cover/page skins, and SVG companion sprites (`Piqsie`) rendered with themed stage patterns.
- **Calm Bento Nightly Form:** Segmented form sections (`0..10` scales with `stars`, `slider`, `blocks`, or `faces`; yes/no gates & toggles; numbers with units/targets; midnight-crossing circular dial time ranges; shared libraries + reserved `Words` library), optional **Day Identifiers** (`Sticker`, `Word`, `Colour`), and **1–5 Day Rating faces** (`Awful`–`Great`). No Quick/Full split; drafts autosave seamlessly and `Day.highlights` spans up to 5,000 characters.
- **20–45 Day Chapters, Builder & Timed Closing Ceremony:**
  - Every chapter opens with a one-line immutable **Opening Quote** (`openingQuote`) and ends at a configurable daily **Closing ceremony time** (`ceremonyTime`, default `09:00`).
  - Tap the Home chapter banner anytime for Chapter Overview + **Storybook Builder** (drag-and-drop **Table of Contents** reorder/delete/restore, section pickers with live previews, Web/Print live previews up to 3 in the final 2 days, **Targets** page, single-line question-colored **Day Lines**, **Best & Worst days** curved timeline with click-to-expand highlights in Web view and top/bottom highlight blocks in Print PDF, **Form Then vs Now**, and dated **Reflections**).
  - Hard-lock **Closing Ceremony** (`ChapterGate`) guides you through empty-slot choices, Web/Print Storybook read-through with per-page jumps, **Closing Quote**, exports (standalone offline HTML Storybook with ambient drifting orbs + endless Daily Forms carousel, PDF print booklets, Chapter Archive ZIP), and starting the next chapter.
- **Archive & Instant Cross-Field Search:** Tabless Archive displaying instant cross-field fuzzy/exact search plus four horizontal carousels (**Storybooks**, **Great Days**, **Tough Days**, and newest-first **Photos** opening the swipeable **PhotoViewer**) with "See all" sheets and click-to-open readers.
- **Question of the Day (QOTD) & Narrative Cycle Tracking:** Optional **424-prompt / 12-theme** QOTD bank (compact Home launcher opening a dialog popup with re-roll, Add-to-Book, and **Done** completion state rotating at the logical day boundary) and optional irregular-safe Cycle screen (`15–90` day outlier tolerance, <20d start confirmation safeguard, continuous `Day 1..N` curves, `Period days` vs `Whole cycle` filter, period-only trends, and `k-of-n` cycle observations).
- **Dashboard, Tracking Extras, Insights & Explore:** Current-chapter Dashboard with Chart & Library tabs and interactive hover tooltips; optional **Tracking Extras** (`Streaks and counts`, `Targets`, `Added-later split`); all-data deterministic Web Worker **Insights Engine** (`Numbers`, `Writing` n-grams, `Targets`); and standalone **Explore** builder (`Line` / `Scatter`, factor/outcome lag `0..3`, home pin up to 5).
- **Onboarding, Live Header Date & Privacy Keypad:** 6-card intro walkthrough + 5-step setup (with Backup Restore shortcut at every step), automatic logical day rollover in the top header (`formatHeaderLogicalDate`), numeric 3x4 keypad PIN Lock screen with working security recovery question, Interactive Icon Guide, Terms & Privacy sheet, and developer-gated **Dev Sandbox Previews** in Settings (unlocked via 7 taps on the version footer).
- **Backups, Rolling Weekly Snapshots & Markdown Export:** Full Backup ZIP (`formatVersion: 4`, restoring v3 backups and preserving current device PIN/recovery credentials cleanly) across all 20 IndexedDB stores + non-device-local settings, configurable `backupSchedule` (`daily` | `weekly` | `monthly` | `off`), rolling weekly + pre-destructive snapshots in `trinqle_snapshots_db`, Data Health Check, and one-tap **Export my writing (Markdown ZIP)**.

---

## Database Schema (IndexedDB via Dexie v2)

All mutable entities carry UUIDv7 IDs, timestamps (`createdAt`, `updatedAt`), and soft-delete flags (`deletedAt?`).

### Main Database: `trinqle_db` (v2)

| Store | Purpose |
|---|---|
| `sections`, `questions`, `parts` | Effective-dated (`validFrom`/`validTo`) form structure, conditional `showWhen` rules, `tracking` targets, `showOnCycle`, and `showInCalendar` |
| `libraries`, `items` | Shared reusable tag lists plus reserved `Words` library (`lib_words`) |
| `days`, `answers`, `answerLinks` | Nightly entries (1–5 `dayRating`, `highlights`, sticker/word/colour identifiers) and per-instance normalized answers (`&[date+partId+instance]`) |
| `cycles` | Optional menstrual period spans (`startDate`, `endDate?`) across chapters |
| `chapters` | 20–45 day chapter spans, `openingQuote`/`closingQuote`, `reflections`, `bookPageList`, `bookThemeId`, `bestWorstPicks`, `formSnapshotStart` |
| `chapterPhotos`, `chapterFrozen` | Compressed cover/inner chapter photos with captions and versioned frozen Storybook snapshots (`schemaVersion: 3`) |
| `bookPicks` | Per-chapter selected highlights, QOTDs, insights, charts, and photos |
| `qotdEntries`, `savedCharts` | Daily QOTD prompts/answers (`&date`) and saved/pinned Dashboard or Explore chart specs |
| `baselines`, `runs`, `insights` | Rolling per-weekday baselines, deterministic engine runs, and user-rated/discarded insights |
| `stickers`, `settings` | Built-in/imported stickers and typed `AppSettings` (device-local PIN/push keys excluded from backups) |

### Safety Snapshot Database: `trinqle_snapshots_db`

Isolated Dexie database storing rolling weekly automatic snapshots (`MAX_WEEKLY_SNAPSHOTS = 3`) alongside pre-destructive snapshots (`before_delete_all`, `before_import_replace`, `before_chapter_close`, `before_health_fix`, `before_schema_upgrade`, `manual`, up to `MAX_SAFETY_SNAPSHOTS = 5`).

---

## Local Development

```bash
npm install
npm run dev
```

Use **Start using fresh demo data** in Onboarding (or enable developer options by tapping the version label 7 times in Profile → Settings → About & Privacy to open **Dev Sandbox Previews**) to explore multiple closed chapters, open chapter tracking, charts, targets, QOTDs, cycle tracking, and Closing Ceremony safely without affecting real entries.

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server (regenerates PWA icons first) |
| `npm run build` | Run TypeScript check (`tsc`) + production PWA build |
| `npm run lint` | Run ESLint across all `.ts` / `.tsx` files (enforces zero UI->DB leaks, 0 errors & 0 warnings) |
| `npm test` | Run Vitest unit & integration suite (`vitest run`) |
| `npm run test:e2e` | Run Playwright mobile viewport (`390x844`) end-to-end suite |
| `npm run preview` | Preview production `dist/` bundle |
| `npm run cap:sync` | Build production bundle, regenerate PWA/Android assets, and sync `android/` |

---

## Zero-Server Local Architecture

Core journaling, dashboards, insights, backups, offline PWA mode, and native Android reminder notifications require **zero environment variables**, zero databases, and zero external APIs. On Android, reminders are scheduled completely locally via `@capacitor/local-notifications`.
