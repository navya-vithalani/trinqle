# Phase 3: Day, chapters and onboarding

**Goal.** A complete daily driver: Day Review and Save day, backfill, the chapter heatmap, scheduled first chapter and practice mode, onboarding, the QOTD preset, reminders, the old-data notice, and importing a v2 chapter. This phase completes **v3.0.0** (together with phases 1 and 2, and phase 4 if it is ready; see `README.md`).

**Depends on.** Phases 1 and 2.

## Tasks

### 3.1 Chapters, scheduled start and practice mode (architecture section 15)
- Settings and onboarding: schedule the first chapter (start date and length 20 to 45 days), start today, or decide later.
- With no active chapter, practice mode is on: one central creating hook stamps `practice: true` on entries, answers, answerLinks, captures, captureLinks, media, spans and days; days have no chapter. The Home chapter strip displays **Practice Mode** (tapping opens Practice Mode details and chapter scheduling). Backfill and the unsaved badge are not offered in practice mode (practice days carry a practice mark instead).
- **Auto-wipe & Clear practice data:** past practice data (`date < todayLogicalDate`) automatically wipes on logical day rollover, and all remaining practice data wipes automatically when the scheduled start date arrives (no option to persist practice data into the chapter). **Clear practice data** (Practice Mode sheet and Settings) deletes practice records immediately, leaving the Studio, libraries and settings intact.
- When the scheduled start arrives (checked on app open and logical day rollover), clear practice data, create the chapter, and leave practice mode.
- Tests: the hook stamps only when no chapter is active; past practice data wipes on day change; clearing removes exactly the stamped records and files; activation on the scheduled date; legacy imports are never practice.

### 3.2 Day Review (architecture section 14)
- A card on Home. It is **open** during the Day Review window from Settings (or 24/7 if the user enables "Always open") and never locks the rest of the app. Outside the window the card is not offered for today. `dayReview.to` cannot cross `Day starts at`.
- It uses a 5-step nightly-form-style flow with a top progress bar, letting the user jump, add, or edit anything on the way:
  0. **Intro (Day summary):** day **title**, **day rating** (1 to 5), and activated **identifiers** (sticker, word, colour).
  1. **Remaining Inbox & Drafts:** waiting Inbox captures, saved Entry drafts, and unsaved Jar form drafts for the day.
  2. **Saved Entries & Captures:** all saved entries (grouped by jar, swipeable/browsable with edit option and star) and captures of the day, noting that visible unanswered `yesno` qubits (with default-No enabled) on existing entries will be marked `No`.
  3. **Empty Trinkets:** every visible trinket with zero entries that day, explaining they will be marked as not done / no entry for that day, with an Add button on each (no `No` message here).
  4. **Reading Overview & Save:** full reading-mode day overview + auto-generated **highlight sentence** preview (architecture 14.3, deduplicated and varied phrasing) with quick edit jumps before final **Save day**.
- **Save day** sets `savedAt`; reopening clears `savedAt`. It is never blocked. Existing day-header components (stickers, words, colours) are reused.

### 3.3 Backfill and editing past days (architecture 14.5)
- A past day of the open chapter with no `savedAt` is an **incomplete day**. Home shows a backfill banner for such days; the same banner idea applies to the calendar and heatmap (3.8). Opening a backfill or choosing to edit a past day opens **only the Day Review** for that date; there is no jar grid for past days. Adding and editing entries and captures happens inside the Day Review through the shared entry screen.
- Any past day from the open chapter's start up to yesterday can be backfilled or edited (v2 allowed only three days back). Days in closed chapters are read-only. The qubits shown for a past day are those that applied on that date (architecture 3.7).
- **Nothing is ever lost:** every entry and capture is written when it is saved. An incomplete day keeps all of them and simply has no `savedAt`. Tests: log entries and captures, never save the day, restart, and confirm everything is still there and the day is still incomplete.

### 3.4 Onboarding
Steps (each skippable except where noted): name; **Day starts at** and the **Day Review window** (two separate settings, architecture 14.4); modules (cycle); Studio (use the built-in **starter Studio**, import a Studio JSON file, add presets from the Gallery, or start empty); schedule the first chapter; a **restore backup** option stays. Never force structure on the user. Reuse the existing onboarding modal and character pieces. The same two settings live in Settings. The Studio screen also shows a short **Getting good insights** note (a few daily, non-repeating trinkets such as mood, energy and sleep give trends the most to work with); the app does not hard-code any of them.

### 3.5 Presets and QOTD
- Remove the QOTD toggle/module from Settings (`ModulesSettingsCard`).
- Add a **Gallery** button in Studio (same top row beside **Edit Mode**) listing the built-in presets (`qotd` plus editable starter trinkets: Gratitude, Sleep Log, Quick Mood Check-in, Photo Moment, Weekly Review). Adding a preset asks for options (for QOTD, which themes) and the target jar, and creates the trinket (and `QOTD themes` library for QOTD). Apply the `presets` section of a Studio import file here.
- The auto label: today's prompt from the built-in bank with a **re-roll** (increments `rerolls`, never repeats within the cycle, reuse the existing rotation logic). The theme qubit fills automatically. The answer is a normal text qubit.
- Test the label source, re-roll, theme autofill and that the day's prompt is remembered per entry.

### 3.5b Greetings
The companion's greetings keep their text, but their rules depend on the old model. Update `src/core/greetings.ts` and `greetings.json`: read the Studio's `aliases` (stored as a setting) instead of the old form aliases; `loggingStreak` counts consecutive saved days; `formOpen` becomes "the Day Review window is open"; adjust any wording that mentions a nightly form ("Tonight's page is saved") to match the Day Review and Save day. Rules whose aliases the Studio does not define are skipped, as today. Update the tests.

### 3.6 Old-data notice and Delete all data
- On launch, if the old v2 database `trinqle_db` exists, show a notice with **Delete old data** (explain it cannot be undone and that chapter ZIPs from the old app are the way to keep old chapters). Deleting removes `trinqle_db` and prunes only v2-format snapshots from `trinqle_snapshots_db` (keeping v3 snapshots intact).
- Settings: **Delete all data** takes a snapshot first (architecture/phase 2.8), then clears the new database, the media files, and the old databases.

### 3.7 Legacy chapter import (architecture section 16)
- Extend the existing chapter import dialog to read v2 chapter ZIPs (`formatVersion 2`) and create a closed, archive-only chapter (`legacy: true`) with its frozen snapshot, photos, day summaries, stickers and cycles. No answers or structure are imported.
- Keep the v2 Storybook renderer and snapshot schema 3 working for these chapters (open the book, export it). Their highlights stay as the old text.
- The Archive shows the chapter's Storybook; the calendar and heatmap show its days (shaded by day rating, since no entries exist); insights and search ignore its days.
- Tests use a synthetic v2 chapter ZIP fixture built from demo data (never an export of a real journal).

### 3.8 Home for daily use and the chapter heatmap
Order: Inbox banner (when waiting), Day Review card, greeting and companion character, jar grid, the **chapter heatmap** and a basic calendar card, chapter progress, backup warning. The charts carousel and the full calendar layers return in later phases.

**Chapter heatmap (replaces the old "parts answered" heatmap).**
- One tile per day of the chapter. Intensity is the number of **entries** that day (all non-deleted entries, nested ones included). A day with zero entries is the lightest shade; the day with the most entries in the chapter is the darkest; dark themes invert through theme tokens. Use five steps based on quantiles of the days that have entries, so one very busy day does not wash out the rest.
- **Unsaved badge:** a small round badge at the top-right corner of the tile, slightly outside the edge, marks past days of the open chapter without `savedAt`. It has an accessible label ("Not saved") and is never the only cue. Tapping the tile or badge opens the backfill Day Review. Today shows no badge until its day is over.
- Practice days show the practice mark instead of the badge. Legacy chapter days shade by day rating.
- Tests: intensity from entry counts, the empty and the maximum day, badge only on unsaved past days, no badge on saved days.

### 3.9 Basic search and a minimal Archive
- **Basic search:** a simple in-memory scan (no index) over entry labels, text answers, capture text and labels, transcripts (user-written) and link titles, with substring and small-typo matching. Results show the day, jar and trinket and open the entry or capture. Phase 5 replaces it with the indexed search. This exists so the user is never logging blind.
- **Minimal Archive:** the Storybooks carousel (legacy chapters), the Great and Tough days carousels from day ratings, the Photos carousel (chapter photos), and the search box. QOTD carousel, On this day and history come later.

### 3.10 No closing ceremony yet
Closing a chapter and building its new-model Storybook arrive in phase 6. In v3.0.0 a chapter whose planned end has passed **stays open**: show a calm notice that closing comes in an update, never lock the app, and keep all logging working.

### 3.11 Reminders
Reuse the existing local-notification settings (ceremony and backup reminders; QOTD reminder lives with QOTD or notification settings). The nightly reminder is tied directly to `dayReviewStart` (fires when the **Day Review window** opens, if enabled) and is disabled when **Always open (24/7)** is toggled on. No reminder ever blocks anything.

## Out of scope
Tags, charts, insights, the indexed search, the new-chapter Storybook and closing ceremony, the trinket history screen, On this day, threads.

## What the user can and cannot do at the end of this phase (v3.0.0)

**Can:** install and onboard; import a Studio JSON or build one in the app (jars, trinkets, all qubit kinds, basic libraries); schedule the first chapter and practise before it starts; capture text, voice, photo and 30-second video in two taps through the radial companion button or the widget; review the Inbox and turn a ramble into nested entries on the structuring screen; fill entries by hand through the jar grid with nesting up to three levels, inheritance and the flexible time qubit; star entries for the day highlight; run the Day Review, Save day and backfill past days; see the chapter heatmap with unsaved days; use the QOTD preset with re-roll; search by words; browse great and tough days and photos; back up and restore with media; import an old v2 chapter and read its Storybook.

**Cannot yet:** tag words or phrases, see auto-tags, tag colours, aliases or underlines (the fields exist but are not shown) (phase 4); see the Dashboard, Insights, Explore, indexed search, history screen or On this day (phase 5); close a chapter or build a new-model Storybook (phase 6); use Android notification and launcher shortcuts (phase 7). Recorded voice captures are not transcribed. Old v2 data is not migrated, and a v2 Full Backup cannot be restored (use chapter ZIPs).

## Tests and acceptance
- Full daily loop in the PWA: capture, structure, fill entries, Day Review, Save day, backfill of an incomplete day.
- Practice mode: log, clear, schedule start, activation.
- Legacy chapter import with a synthetic archive; the old Storybook opens.
- QOTD preset works end to end.
- Unsaved days keep all data across a restart (test).
- Lint, typecheck, unit and smoke tests green.

## Manual checks (APK, release candidate for v3.0.0)
1. Fresh install: onboarding with a Studio file, scheduled start, practice logging, clear.
2. Install over a v2 install: the old-data notice, Delete old data, then onboarding.
3. Import a v2 chapter ZIP exported from the v2.2 app (kept outside the repository); read the Storybook.
4. A full day for real: capture all day, Day Review at night, Save day. Skip Save day on another day and backfill it the next morning.
5. Check the heatmap shading and the unsaved badge on the phone in light and dark themes.
6. Backup and restore with media.

## Release
Tag **v3.0.0** on `main` with release notes covering the new model, capture, Studio, and the migration steps in `README.md`.
