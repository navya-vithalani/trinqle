# Trinqle (v3.0.0)

**Trinqle** is a local-first, offline-capable mobile PWA and Capacitor Android personal journal built for effortless two-tap capture and calm structured reflection. Organize your day with customizable **Jars -> Trinkets -> Qubits** and tag libraries, capture freely in Text/Voice/Photo/Video through **Piqsie**, wrap up cleanly in **Day Review**, inspect every day on **Day Page**, explore chapter charts and all-history statistical insights on-device, and seal each 20–45 day chapter into a lasting Storybook — all strictly on-device with zero AI or cloud accounts.

---

## Capabilities (v3.0.0)

- **Inline Text Tagging, Libraries & Span-Linked Entries:** Punctuation-aware word/phrase tagging across captures, text qubits, and text entry labels; library-colored underline styles (`solid | dotted | dashed | wavy | double`), configurable Tag Rating Display (`triangles | stars | blocks | slider`), shortest/longest alias matching without minimum-length or English-word blocks, optional **"Add as alias"** creation on mismatches, auto-tag rejection memory, `Make entry` / `Link entry` text-span `EntryLink`s with trinket-colored background tints and overlapping layer cycling, **"Add to [qubit]"** / **"Replace [current] with [tag]"** and **Tag-to-entry shortcuts**, and open-chapter item merging with preserved canonical frozen closed-chapter mappings.

- **Studio, Preset Gallery & Question of the Day:** Flexible **Jars -> Trinkets -> Qubits** with effective-dated changes (`validFrom`/`validTo`), conditional `showWhen` rules, Yes/No defaults (`noOnSavedDay`), depth-3 nested entries with read-time inheritance, non-nesting `entryLinks`, shared Libraries + protected `Words`, **Gallery** presets (including auto-prompt **Question of the Day** with chapter-unique re-rolls and `QOTD themes` autofill, plus 5 editable templates), and Starter Studio JSON import/export.
- **Quick Capture, Out-of-DB Media & Inbox:** Companion radial Quick Capture (`Type`, `Voice` 5m Opus cap, `Photo`, `Video` 30s cap, plus up to 3 pinned trinkets), media stored cleanly outside Dexie (`trinqle_media_blobs` / Android `Directory.Data/media/`), cursorless two-tap `WordRangeSelector` capture structuring, **File as** / **Make entry** / **Attach**, and **Save draft** resumption.
- **Onboarding, Practice Mode & Multi-Step Day Review:** 6-step onboarding (`Welcome`, `Theme & Companion`, `Day boundary & Day Review`, `Cycle module`, `Starter Studio / JSON / Gallery / Backup Restore`, `Start or Schedule Chapter 1 with Opening line`); auto-wiping daily Practice Mode whenever Chapter 1 starts in the future; and **Day Review** featuring a separate Intro (Day Header, 1–5 face ratings, v2 Sticker/Word/Colour identifier tiles) followed by the 4-step progress bar (`Inbox & Drafts`, `Saved Entries & Captures`, `Unlogged Trinkets`, and `Reading Overview` with editable highlight sentence).
- **Home Heatmap, Layered Calendar, Voice Decibel Wave, Pinned Charts, Day Page & Archive:** Quantile entry-count Chapter Heatmap alongside a swipeable Week-Start-aware **Basic Calendar** with `Completion`, `Rating`, and `Cycle` layers + Day preview strip; Home **Pinned Charts & Time-Use Carousel** (`HomeChartCarousel`, up to 5 charts from Dashboard/Explore plus Polar Clock & Day Lines); live & playback decibel waveform animation for voice notes; full-history **Facts Engine Insights** (`v3FactsEngine`), current-chapter **Dashboard** (`Overview`, `Time Use`, `Ratings`, `Numbers`, `Habits`, `Libraries` + **Trinket History** with AND-combined filters), and standalone **Explore** sandbox; instant `SearchIndex`-backed Archive search + **Day Page** chronological viewer; Great/Tough Day & Photo carousels; v2 & v3 Chapter ZIP import (`skip` / `overwrite` / `copy`); **Backup v7** Data + Full archives (restoring v5/v6); 7-tap developer-gated 90-day isolated **Dev Sandbox Previews**; and Android notifications & 2x2 Home Widget.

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
- **Backups, Rolling Weekly Snapshots & Markdown Export:** Full Backup ZIP (`BACKUP_FORMAT_VERSION: 7`, storing binary `chapterPhotos/*` and custom `stickers/*`, restoring v5 and v6 backups cleanly, and preserving device-local PIN/recovery credentials) across all 28 `trinqle-v3` IndexedDB stores + non-device-local settings, configurable `backupSchedule` (`daily` | `weekly` | `monthly` | `off`), Android `Documents/Trinqle/` auto-backups retaining the latest 5 ZIPs, rolling weekly + pre-destructive snapshots in `trinqle_snapshots_db`, Data Health Check, and one-tap **Export my writing (Markdown ZIP)**.

---

## Database Schema (IndexedDB via Dexie v2)

All mutable entities carry UUIDv7 IDs, timestamps (`createdAt`, `updatedAt`), and soft-delete flags (`deletedAt?`).

### Main Database: `trinqle-v3`

| Store | Purpose |
|---|---|
| `jars`, `trinkets`, `qubits` | Effective-dated (`validFrom`/`validTo`) Studio structure, conditional `showWhen` rules, `inherit` flags, `tracking`, `showOnCycle`, and `showInCalendar` |
| `libraries`, `items` | Shared reusable tag lists (with aliases and item merge) plus reserved `Words` library (`lib_words`) |
| `entries`, `entryLinks`, `answers`, `answerLinks`, `drafts` | Calm nested entries (depth <= 3), non-nesting cross-references (`entryLinks`), typed `AnswerValue`s, `lib_words`/tag links, and auto-saved jar Form drafts |
| `cycles`, `chapters`, `days`, `stickers`, `settings` | Optional period spans, 20–45 day chapter records, day ratings/identifiers, stickers, and typed `AppSettings` (`dayStartsAt`, `dayReview*`) |
| `captures`, `captureLinks`, `media`, `spans`, `chapterPhotos`, `chapterFrozen`, `bookPicks`, `savedCharts`, `baselines`, `runs`, `insights`, `searchIndex`, `facts` | Supporting capture, media, archive, insight, search, and storybook tables populated across phases |

### Safety Snapshot Database: `trinqle_snapshots_db`

Isolated Dexie database storing rolling weekly automatic snapshots (`MAX_WEEKLY_SNAPSHOTS = 3`) alongside pre-destructive snapshots (`before_delete_all`, `before_import_replace`, `before_chapter_close`, `before_health_fix`, `before_schema_upgrade`, `manual`, up to `MAX_SAFETY_SNAPSHOTS = 5`).

---

## Local Development

```bash
npm install
npm run dev
```

Use **Dev Sandbox** in **Profile → Settings** (`Preview 3-Month Demo` or `Preview Onboarding`) to explore closed Storybooks, 90 days of synthetic open/closed chapter history, Cycle spans, Dashboard charts, Insights, and Onboarding in an isolated sandbox database without affecting real entries.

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
