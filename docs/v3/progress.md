# Trinqle v3 Progress

## Phase 1: Core & Studio — Complete

### Delivered
- **Database & Repositories (`trinqle-v3`):**
  - Clean v3 Dexie schema in [`src/data/db.ts`](../../src/data/db.ts) and [`src/data/types.ts`](../../src/data/types.ts) (`jars`, `trinkets`, `qubits`, `libraries`, `items`, `entries`, `entryLinks`, `answers`, `answerLinks`, `captures`, `captureLinks`, `media`, `spans`, `days`, `chapters`, `cycles`, `stickers`, `insights`, `runs`, `baselines`, `savedCharts`, `bookPicks`, `chapterFrozen`, `chapterPhotos`, `settings`, `drafts`, `searchIndex`, `facts`).
  - Closed-chapter write protection enforced synchronously in Dexie hooks alongside `practice` mode stamping and persistent storage request checks on web.
  - Repositories under `src/data/repositories/` covering `StudioRepository` (with `QubitMeaningChangeError` + `retireAndCreateNewQubit`), `LibraryRepository` (`lib_words` guard + `mergeItems`), `EntryRepository` (nesting depth <= 3 + non-repeating guard + cascade soft-delete), `EntryLinkRepository` (non-nesting cross-references), `AnswerRepository`, `DraftRepository` (`saveJarFormDraftAtomic`), `DayRepository`, `ChapterRepository`, `CycleRepository`, `SettingsRepository`.
  - Preserved `src/legacy/types.ts` for reference and Phase 3/6 frozen v2 chapter rendering.
- **Core Logic:**
  - Logical day helpers in [`src/core/logicalDay.ts`](../../src/core/logicalDay.ts) (`dayStartsAt` independent of `dayReviewStart`/`dayReviewEnd`, preventing `dayReviewEnd` from crossing `dayStartsAt`, plus optional 24/7 `dayReviewAlwaysOpen`).
  - Flexible Time mechanics in [`src/core/timeValue.ts`](../../src/core/timeValue.ts) (two-most-recent field rule among `start`, `end`, `durationMin`; mutually exclusive `at` point time; `fillNow` quick fill; `startsOnDay` / `endsOnDay` anchoring).
  - Studio JSON validator, importer (`Add` & `Update`), and exporter in `src/core/studioPack/`, plus [`src/content/STUDIO_SCHEMA_GUIDE.md`](../../src/content/STUDIO_SCHEMA_GUIDE.md), starter placeholder [`src/content/starter-studio.json`](../../src/content/starter-studio.json), and [`src/content/analytic-studio.json`](../../src/content/analytic-studio.json).
  - `showWhen` visibility engine in [`src/core/showWhen.ts`](../../src/core/showWhen.ts) and read-time ancestor inheritance in [`src/core/inheritance.ts`](../../src/core/inheritance.ts).
- **UI & Screens:**
  - Empty-first Home Jar Grid (`HomeScreen.tsx`) with theme sphere/box shapes, inactive `showWhen` explanation prompt, and `"Placeholder until phase 2/3"` cards for Inbox/Quick Capture & Day Review/Heatmap.
  - Full-screen `JarScreen.tsx` (Icons view with horizontal jar swipe + entry count badges, Form view toggle, and dirty Save/Discard prompt), `JarFormView.tsx` (swipeable repeating cards, auto-saved crash recovery drafts, atomic **Save jar**), `EntriesScreen.tsx` (swipeable cards ordered by effective start time), and `EntryScreen.tsx` (all 10 qubit kinds, read-time inherited values, nested children `<= 3` with `children` suggested first, and non-nesting `Related entries` via `entryLinks`).
  - `TimeWidget.tsx`, `LinkWidget.tsx`, fixed `NumberWidget.tsx` (`undefined` on blank, never `0`), and `QubitField.tsx`.
  - Full `StudioScreen.tsx` (`JarEditorModal`, `TrinketEditorModal`, `QubitEditorModal`, `ShowWhenEditor`, `LibraryManagerView`, `StudioImportExportModal`, Retired restore tab).
  - Clear `"Placeholder until phase X"` views on `DashboardScreen`, `InsightsScreen`, `ExploreScreen`, `ArchiveScreen`, `ProfileScreen` backups, and `CycleScreen` trends while preserving period logging, stats, Settings, Profile, Companion quick capture shell, and PIN lock.

### Owner Manual Check Pending
- Visually verify empty starter -> Studio sample import -> Jar grid -> Form View draft recovery & atomic save -> Entry nesting & linking -> Time widget -> Mobile layout (`390x844`) across PWA & Android APK.
