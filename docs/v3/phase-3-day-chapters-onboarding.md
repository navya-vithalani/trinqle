# Phase 3: Day, chapters and onboarding

**Goal.** A complete daily driver: Day Review and Save day with required trinkets, scheduled first chapter and practice mode, onboarding, the QOTD preset, the old-data notice, and importing a v2 chapter. This phase completes **v3.0.0**.

**Depends on.** Phases 1 and 2.

## Tasks

### 3.1 Chapters, scheduled start and practice mode (architecture section 15)
- Settings and onboarding: schedule the first chapter (start date and length 20 to 45 days), start today, or decide later.
- With no active chapter, practice jar is on: one central creating hook stamps `practice: true` on entries, answers, answerLinks, captures, captureLinks, media, spans and days; days have no chapter. A banner explains it.
- **Clear practice data** (banner and Settings): deletes practice records and their media files, leaves the Studio, libraries and settings.
- When the scheduled start arrives (checked on app open, logical day), create the chapter, offer to clear practice data (default clear), and leave practice mode. Reuse the existing chapter creation and the chapter gate where it fits.
- Tests: the hook stamps only when no chapter is active; clearing removes exactly the stamped records and files; activation on the scheduled date; legacy imports are never practice.

### 3.2 Day Review
- A card on Home. It **unlocks** in the window from Settings (default 21:00 to 03:00, logical day) and never locks the rest of the app. It can also be opened for past days (backfill).
- It walks through the day: all entries by jar (swipeable cards for repeating trinkets, nested entries indented), where the user can review, edit, discard or add anything; the trinkets left empty; then the day title, the day rating (1 to 5) and identifiers (sticker, word, colour).
- **Save day** sets `savedAt`; reopening clears it. Existing day-header components (stickers, words, colours) are reused.

### 3.3 Required trinkets (architecture section 14)
- Add the `required` toggle to the trinket editor (versioned like other trinket settings).
- Implement satisfaction rules, the `skipped` entry (**Nothing today**), the gated shortcut, and the rule that trinkets hidden on that date never block.
- Save day is disabled while a required, visible trinket is unsatisfied; the review lists what is missing with a button to fill each or tap Nothing today. Past days use the settings valid on that date.
- Tests for every rule, including a required trinket turned on mid-chapter, one hidden by `showWhen`, a gated trinket, and a skipped entry not counting in entry counts.

### 3.4 Onboarding
Steps (each skippable except where noted): name; logical day and Day Review window; modules (cycle); Studio (use the built-in **starter Studio**, import a Studio JSON file, add the QOTD preset, or start empty; the analytic Studio is offered as a sample on the Studio import screen); schedule the first chapter; a **restore backup** option stays. Never force structure on the user. Reuse the existing onboarding modal and character pieces.

### 3.5 Presets and QOTD
- A **Gallery** screen in the Studio listing the built-in presets (only `qotd`). Adding it asks for the themes and the target mode, and creates the trinket, its theme library and qubits (architecture section 19). Apply the `presets` section of a Studio import file here.
- The auto label: today's prompt from the built-in bank with a **re-roll** (increments `rerolls`, never repeats within the cycle, reuse the existing rotation logic). The theme qubit fills automatically. The answer is a normal text qubit.
- Test the label source, re-roll, theme autofill and that the day's prompt is remembered per entry.

### 3.5b Greetings
The companion's greetings keep their text, but their rules depend on the old model. Update `src/core/greetings.ts` and `greetings.json`: read the Studio's `aliases` (stored as a setting) instead of the old form aliases; `loggingStreak` counts consecutive saved days; `formOpen` becomes "the Day Review window is open"; adjust any wording that mentions a nightly form ("Tonight's page is saved") to match the Day Review and Save day. Rules whose aliases the Studio does not define are skipped, as today. Update the tests.

### 3.6 Old-data notice and Delete all data
- On launch, if the old `trinqle` database exists, show a notice with **Delete old data** (explain it cannot be undone and that chapter ZIPs from the old app are the way to keep old chapters).
- Settings: **Delete all data** clears the new database, the media files, and the old database.

### 3.7 Legacy chapter import (architecture section 16)
- Extend the existing chapter import dialog to read v2 chapter ZIPs (`formatVersion 2`) and create a closed, archive-only chapter (`legacy: true`) with its frozen snapshot, photos, day summaries, stickers and cycles. No answers or structure are imported.
- Keep the v2 Storybook renderer and snapshot schema 3 working for these chapters (open the book, export it).
- The Archive shows the chapter's Storybook; the calendar and heatmap show its days; insights and search ignore its days.
- Tests with a real v2 chapter ZIP fixture (generate one from the v2.2 app's export and commit it).

### 3.8 Home for daily use
Order: Inbox banner (when waiting), Day Review card, greeting and companion character, jar grid, a basic calendar card (days saved or not, practice days marked), chapter progress, backup warning. The charts carousel and the full calendar layers return in later phases.

### 3.9 Basic search and a minimal Archive
- **Basic search:** a simple in-memory scan (no index) over entry labels, text answers, capture text and labels, transcripts and link titles, with substring and small-typo matching. Results show the day, jar and trinket and open the entry or capture. Phase 5 replaces it with the indexed search. This exists so the user is never logging blind.
- **Minimal Archive:** the Storybooks carousel (legacy chapters), the Great and Tough days carousels from day ratings, the Photos carousel (chapter photos), and the search box. QOTD carousel, On this day and history come later.

### 3.10 No closing ceremony yet
Closing a chapter and building its new-model Storybook arrive in phase 6. In v3.0.0 a chapter whose planned end has passed **stays open**: show a calm notice that closing comes in an update, never lock the app, and keep all logging working.

## Out of scope
Tags, charts, insights, the indexed search, the new-chapter Storybook and closing ceremony, the trinket history screen, On this day.

## What the user can and cannot do at the end of this phase (v3.0.0)

**Can:** install and onboard; import a Studio JSON or build one in the app (jars, trinkets, all qubit kinds, basic libraries); schedule the first chapter and practise before it starts; capture text, voice, photo and 20-second video in two taps through the companion button or the widget; review the Inbox (file, attach, split, keep, delete); transcribe voice in the background online or offline; fill entries by hand with nesting up to three levels, inheritance and the flexible time qubit; use required trinkets and Nothing today; run the Day Review, Save day and backfill past days; use the QOTD preset with re-roll; search by words; browse great and tough days and photos; back up and restore with media; import an old v2 chapter and read its Storybook.

**Cannot yet:** tag words or phrases, see tag colours, aliases or underlines (the colour and underline fields exist but are not shown) (3.1); see the Dashboard, Insights, Explore, indexed search, history screen or On this day (3.2); close a chapter or build a new-model Storybook (3.3); use Android notification and launcher shortcuts (3.4). Old v2 data is not migrated, and a v2 Full Backup cannot be restored (use chapter ZIPs).

## Tests and acceptance
- Full daily loop in the PWA: capture, file, fill entries, Day Review, Save day (blocked and unblocked by required trinkets).
- Practice mode: log, clear, schedule start, activation.
- Legacy chapter import with a real archive; the old Storybook opens.
- QOTD preset works end to end.
- Lint, typecheck, unit and smoke tests green.

## Manual checks (APK, release candidate for v3.0.0)
1. Fresh install: onboarding with a Studio file, scheduled start, practice logging, clear.
2. Install over a v2 install: the old-data notice, Delete old data, then onboarding.
3. Import the real chapter ZIP; read the Storybook.
4. A full day for real: widget-less capture all day, Day Review at night, Save day.
5. Backup and restore with media.

## Release
Merge to `main` and tag **v3.0.0** with release notes covering the new model, capture, Studio, and the migration steps in `README.md`.
