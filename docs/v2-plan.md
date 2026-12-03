> **Status: Archived / Superseded (v2.0.0 Complete).**  
> All milestones in this plan (Step 1 + Features F1–F24) have been implemented and superseded by the current canonical v2 documentation: [`docs/PRD.md`](./PRD.md), [`docs/TRD.md`](./TRD.md), [`docs/design.md`](./design.md), [`docs/code-map.md`](./code-map.md), and [`CHANGES.md`](../CHANGES.md). Kept for historical reference.

# Trinqle: v2 Plan

This is the plan for **v2**, starting on top of the completed **v1.0.0** baseline (security, full-database backups, safety snapshots, Data Health Check, form-driven demo generator, ESLint and mobile Playwright E2E are done and verified). Where this file disagrees with the legacy MVP docs (`PRD.md`, `TRD.md`, `design.md`, `plan.md`), this file wins.

It was written from a review of the code at v1.0.0 plus a long design discussion with the owner. The owner is the person who will test every feature by hand. The work is split into one step (the database) and then one section per feature. Each feature is meant to be built end to end on its own, so the owner can test it before the next one starts.

## Working rules (read before doing anything)

1. **Ask, never guess.** If anything in this file contradicts the code, does not make sense, is ambiguous, or seems to be missing, stop and ask the owner. Asking is always better than guessing. This includes small things: a label, a size, a default.
2. **One feature at a time.** Work only on the feature the owner names. Finish it end to end (data, logic, UI, tests). Do not touch other features. The only exception is a feature that says it adds a small control to another screen; touch that screen only for that control.
3. **Read the current code first.** Each feature section says what to change "based on the current code". Verify the file names and behaviour described here before editing. If the code differs from the description, ask.
4. **Do not build parked ideas.** The Parked list at the end is a reference of ideas that were deliberately not built. New ideas that come up while working go to the owner as a question, not into the code.
5. **Data safety.** Never write code that erases a user's history. In the form editor, "delete" means retire from today onwards; past answers are kept. Closed chapters are read-only. Never run destructive scripts against real user data.
6. **Done means checked.** A feature is done only when every item in its End checks passes, including the owner's visual check. Do not tick the owner's checks yourself.
7. **Quality gates for every feature:** `npm run lint`, unit tests (vitest), the E2E suite (Playwright, mobile viewport) and the production build must pass. Add tests for new logic. Keep the zero-emoji rule and the accessibility rules below.
8. **Docs.** At the end of each feature, add a short entry to `changes.md`. The full documentation pass is the last feature.
9. **Large files.** When a feature touches a very large file (`FormEditorScreen`, `NightlyFormModal`, `generator`, `ProfileScreen`), split it into small, well-named pieces as part of that feature. Do not split files the feature does not touch.
10. **Layering.** The UI never talks to Dexie directly. UI code goes through `src/data/repositories` or `src/core`. An ESLint rule enforces this (Foundations F3).

## Product direction (applies to every decision below)

- The core of Trinqle is a few minutes each night: spend time with yourself and know yourself better. Features that add tracking pressure do not belong in the journal core. Streaks, targets and the added-later split exist but are optional and off by default.
- Two goals at once: (1) the best possible app for the owner's own daily use; (2) something sensible for other people, good enough to show as a project. Nothing may be hyper-personal. Optional modules (Cycle, QOTD, tracking extras) are switchable. Balance rule: module toggles and a few appearance settings only; no endless customization for hypothetical users.
- Offline-first and local-first. Data lives on the device. There are no accounts and no AI. Sync and login are v3.
- A chapter is a story. The Storybook is where a chapter ends, and everything the app does should help build it.
- The Dashboard is for graphs you look at. Insights are things the rule-based engine notices that you might not have noticed. Explore is the manual, experimental cousin of an insight.
- Accessibility: keep text readable, respect reduced motion, and never rely on colour alone for meaning (add symbols, labels or patterns).
- The UI language is English only in v2. The owner's own writing may mix languages, so text analysis must not depend on English-only word lists.

## Shared reference: how things work

**Chapters.** A chapter lasts 20 to 45 days. A day ends at the **day boundary**: the end hour of the form window set in Settings > Day and time (default `03:00`). This one setting is used everywhere, including the logical date and the moment the Question of the Day changes. When a chapter is created, the app stores a snapshot of the form on the chapter (`formSnapshotStart`). Closing a chapter freezes it into one Storybook in the Archive. Closed chapters are read-only, enforced at the IndexedDB hook level, and their forms cannot be edited. The form carries over to the next chapter exactly as it was.

**Closing.** Two days before the planned end, a pre-close pop-up tells the owner to add anything to the book now. The end date cannot be changed in the last 2 days. Once the logical date is past the planned end date, the whole app is locked behind the closing ceremony until it is completed. It cannot be done earlier or later, and the last night's form can still be filled before the lock. The next chapter starts the day after the end date.

**What each screen sees.** The Dashboard uses only the current chapter. Insights use all data, always, regardless of chapter boundaries, with no window selector. Closed days can be opened read-only from the calendar. There is no "archive mode" in v2.

**Data rules.**
- No answer always means empty (`null`), never 0. "Missing is not zero."
- Scales are stored as 0 to 10 and displayed as stars, slider, blocks or faces with a number of divisions. Tapping level `i` of `n` stores `(i - 1) / (n - 1) * 10`.
- The part's `level` (core or extra) exists only to drive the form UI (required marking and blocking Save). The database, calculator, engine, heatmap and Dashboard treat every part alike.
- Form edits apply from today (or tomorrow if today is already saved complete) using `validFrom` and `validTo`. Changing a part's kind or library creates a new part id and retires the old one; old answers stay with the old part.
- Part kinds are exactly six: yes/no, scale, number, text, time range, library. (The owner sometimes calls the library picker a "dropdown".)
- A day's rating is stored as `dayRating` 1 to 5, with labels Awful, Low, Okay, Good, Great, shown as five faces with a neutral one in the middle. The engine reads it as 0, 2.5, 5, 7.5, 10.
- Closed chapters keep only what was frozen at close. What is frozen must be right; see Step 1.

**Derived data.** `answerLinks`, `baselines`, and the insight runs are computed from the primary data and can be rebuilt. Insight ratings and discards are the user's own and must be kept.

---

## Step 1: Database overhaul

**Depends on:** nothing. **Do not touch:** UI design. This step changes data and the code that reads and writes it; it must leave the app building, passing tests and working.

### 1. Final vibe
Nothing looks different yet. The app opens, demo data loads, and everything that worked before still works, now on the final schema. After this step the schema should not need to change again, because every later feature in this file was designed against it. Local data is test data, so this step may reset the database once. Future upgrades must not lose data, so the upgrade machinery is built now even though this first bump does not need it.

### 2. What to change and how
Dexie currently has a single `version(1)`. Add `version(2)` with the schema below. Look at `src/data/db.ts`, `src/data/types.ts`, `src/data/migrations.ts`, `src/data/repositories`, `src/core/fullBackup.ts`, `src/core/export.ts`, `src/core/freeze.ts`, `src/core/snapshots.ts` and `src/core/healthCheck.ts` first.

**Upgrade scaffolding.**
- A `schemaVersion` kept in settings. A Dexie `upgrade` function per version, even if this first one is trivial.
- A safety snapshot taken automatically before every schema upgrade (reuse `snapshots.ts`).
- **Closed chapters keep their old format.** `chapterFrozen` records are never rewritten by a migration. The Storybook viewer and the exports read each record through a version-aware reader that converts older versions to the current shape in memory, chosen by the record's `schemaVersion`. Migrations convert only the live tables (this includes the days and answers of closed chapters), so the closed-chapter write-lock must allow migrations to run.
- Full backups and chapter ZIPs carry a `formatVersion`. Restore migrates older backups when that is easy, and otherwise refuses them with a clear message. Choose whichever is simpler and note the choice in `changes.md`.

**Table changes.**
- `sections`: remove `scope` and its index.
- `questions`: remove `schedule` and `special`. Keep `parentId` (sub-questions), `repeats`, `icon`, and `showWhen` including its `cycleActive` clause. Convert any existing `schedule` into the equivalent show-when rule (weekdays become a `weekdays` condition; chapter end becomes a `chapterDay` condition counted from the end, day 1) in the generator, the seeds and the starter pack, then remove `schedule`.
- `parts`:
  - add `showWhen?` (the same rule shape as on questions, including the date-based conditions described under Rules and guards);
  - add `showOnCycle?: boolean` and `showInCalendar?: boolean`;
  - add `tracking?` inside the config, one of: for yes/no parts `{ mode: 'yesno', want: 'yes' | 'no' }`; for scale and number parts `{ mode: 'compare', op: 'gte' | 'lte' | 'eq', value: number }` (for scales the owner types the value in the part's own display units and it is stored on the 0-to-10 scale); for time-range parts either `{ mode: 'duration', op: 'gte' | 'lte' | 'eq', minutes: number }` (compared with the day's total duration of that part, summed over its sessions) or `{ mode: 'window', start: 'HH:mm', end: 'HH:mm', toleranceMin: number }`, one or the other as the owner chooses. A day is a **hit** when its answer meets the definition (for a duration, when the total meets the comparison; for a window, when both the start and the end are within the tolerance of the target window). Text and library parts have no tracking. A target number of sessions for repeating questions is deliberately left out;
  - scale config loses `min`, `max` and `step` and gains `display: 'stars' | 'slider' | 'blocks' | 'faces'` and `divisions`;
  - keep `gate`, `level`, `validFrom`, `validTo`.
- `libraries`: add a reserved **Words** library with a fixed id that cannot be deleted or retired. Words are its items.
- `days` (primary key stays `date`): remove `oneliner`, `overallRating`, `memorability`, `mode`, `expandedMore` and the `memorability` and `mode` indexes. Add `highlights` (long text), `dayRating` (1 to 5, indexed), `wordItemId`, `colorKey` (one of 12 fixed swatch keys) and `updatedAt`. Keep `stickerId`, `title`, `backfilled`, `filledAt`, `editedAt`, `chapterId`, `tz`.
- `answers`: make `[date+partId+instance]` **unique** (`&`). Fix any duplicates in the demo generator. Never overwrite `createdAt` on edit; the added-later share compares it with the end of the day.
- `chapterAnswers`: delete the table and everything that reads it.
- `chapters`: remove `customPrompts`, `photos` and `frozen` (they move to their own tables). Add:
  - `reflections: { version: 1, blocks: ReflectionBlock[] }` where a block is `{ id, kind: 'preset' | 'custom' | 'answer', presetKey?, title, text, source?: { date, partId, questionLabel }, order, createdAt, updatedAt }`. Limits: title 80 characters, written text 1,500, at most 30 blocks per chapter; answer blocks keep the answer's own text;
  - `formSnapshotStart`;
  - `bookThemeId?` (optional override of the chapter theme for the book);
  - `backCoverText?` (limit 400 characters).
- `runs`: remove `windowLabel`. `insights`: remove `windows`, rename `oneliner` to `highlights` inside the evidence days, add `kind: 'numeric' | 'text'`.
- `settings`: one typed record with a schema and defaults in a single place (see Foundations F1). Move the theme preference out of `localStorage`.
- Unchanged: `items`, `answerLinks` (derived), `cycles`, `baselines` (derived), `stickers`.

**New tables.**
- `qotdEntries`: `id`, `date` (unique), `promptText`, `theme`, `answer`, `rerollCount`, timestamps.
- `savedCharts`: `id`, `kind: 'premade' | 'custom'`, `spec` (a plain JSON chart recipe: chart type, parts, optional factor, lag, range, filters; never data), `starred`, `onHome`, `homeOrder`, timestamps.
- `bookPicks`: `id`, `chapterId`, `type: 'highlight' | 'qotd' | 'insight' | 'chart'`, a reference (day date, entry id, insight id or chart spec), `order`.
- `chapterPhotos`: `id`, `chapterId`, `blob`, `order`, `caption?`, `isCover`.
- `chapterFrozen`: `chapterId`, `schemaVersion`, `rendererVersion`, and what the book needs: overview stats and days-per-rating counts; copies of the picked highlights, QOTD entries and insights; picked chart models; the day-identifier strip data (sticker, colour and word for each day); day-lines data; the start and end form snapshots with the then-vs-now diff; a copy of the theme tokens. Only what the book uses is frozen. Other charts can be recomputed from days, answers and the form snapshot.

**Rules and guards.**
- Extend the closed-chapter write-lock to `qotdEntries` (by date), `bookPicks`, `chapterPhotos`, `chapterFrozen` and the chapter's reflections.
- Ids for themes, characters, stickers and colour keys are stable strings. If anything is renamed later, keep an alias map in code so old chapters still resolve.
- Update the form pack format (`FormPack`) for the new part fields and bump its `formatVersion`.
- Find every consumer of a removed field and repoint it. Known ones: the insights engine (`best_days` uses `overallRating`; the `rating` and `memorability` outcome kinds; the `oneliner` evidence), the heatmap and calendar (memorability marks), the Dashboard memorability card (to be removed in Feature 9), search (`oneliner`), the freeze code (`quickCount` and `fullCount`), and anything reading `mode`. Where the old UI used a removed field, use the smallest working replacement (for example the old setup page keeps working with `highlights` and a five-block `dayRating`); the proper redesign comes in Feature 1. Note each stopgap in `changes.md`.
- **Show-when rule shape** (used by questions and parts). A rule holds exactly one condition: an answer-based condition (`partId` with `op` of `eq`, `truthy` or `in`, and `value`); `cycleActive`; `weekdays: number[]` (0 is Sunday); `chapterDay: { from: 'start' | 'end', days: number[] }` (1 is the first day when counting from the start and the last day when counting from the end); `monthDays: number[]` (every month on those days; a day later than the month's last day is clamped to the month's last day); `yearDate: { month, day }` (every year; 29 February shows on 28 February in non-leap years); or `date: 'YYYY-MM-DD'` (once). Date-based conditions use the logical date (the day boundary), the chapter's start date, and its planned end date (the actual end once the chapter is closed).
- **Stopgaps until later features replace them.** Between this step and Features 17 and 19, the old chapter reflections UI (the Home Reflections row and the reflections step of the closing ceremony), the old closing ceremony and freeze, and the old Archive screens must keep working in a minimal way on the new tables (for example an old reflection prompt becomes a block title and its answer the block text; the old freeze writes into `chapterFrozen`; the old Archive reads photos from `chapterPhotos`). The owner will not use real data until everything is done, so these stopgaps may be plain. Mark each with a `STOPGAP` comment so the later feature removes it, and list them in `changes.md`.
- **Demo-data generator and E2E seeds:** update `src/dev` generator and Playwright seeds so one realistic dataset exists: a chapter with days that have `dayRating`, highlights, stickers, words and colours; QOTD entries; reflection blocks; book picks; photos; cycles; repeating sessions; and a closed chapter with frozen data. This lets every later feature be tested without real data.
- Update the Data Health Check for the new tables and the unique index.

### 3. UI redesigns
None in this step.

### 4. End checks
- [ ] `npm run lint`, unit tests, E2E and the build pass.
- [ ] The app opens on a fresh database and on a database that had v1 data (reset or migrated, as agreed with the owner).
- [ ] The schema matches the list above exactly; no dead references to removed fields or tables remain (search the code for each removed name).
- [ ] Upgrade scaffolding exists, takes a snapshot before upgrading, and has a test that upgrades a small fixture.
- [ ] A version-aware reader exists for `chapterFrozen` (even with only one version today) and has a test that reads a fixture through it.
- [ ] Full backup and chapter ZIP round-trip all new tables; restoring an old backup behaves as agreed.
- [ ] The demo generator produces the dataset described above and the Data Health Check reports it clean.
- [ ] The unique answers index rejects a duplicate insert in a test.
- [ ] Owner: opens the app with demo data and confirms nothing is broken.

---

## Foundations (short, after Step 1)

Three small items that many features depend on. Heavier shared pieces are built inside the first feature that needs them (the chart renderer in Feature 9, the bottom sheet in Feature 3).

### F1. Typed settings and module toggles
**Depends on:** Step 1. **Do not touch:** any screen.

**1. Final vibe.** Invisible. Every feature reads and writes settings through one typed API, and the optional modules are simple on/off flags.

**2. What to change and how.** `src/core/settings.ts` (`loadAppSettings`) and the `settings` table.
- One schema with types and defaults in a single place, plus a `schemaVersion` and a migration path.
- Move the theme preference from `localStorage` into settings so backups include it.
- Mark device-local keys (the PIN hash and salt, lock timing, throttle state, the recovery question and answer hash and salt). They are excluded from full backups and exports.
- Keys and defaults: form window start and end (day boundary is the end hour; keep the current defaults); time format (12-hour); week start (Monday); date format preset; haptics on; day identifiers `sticker`, `word`, `colour` (proposed defaults: sticker on, word off, colour off; confirm with the owner); modules `cycle` (off), `qotd` (proposed default: on; confirm), `trackingExtras` with `streaks`, `targets`, `addedLater` (all off); `cyclePredictions` (on) and `cycleDisclaimerSeen` (false); `qotdThemes` (all) and `qotdReminderTime` (none); notification preferences (keep what exists); `heatmapMarker` (`face`, `sticker` or `swatch`; default `face`); `calendarLayer` (last used); `backupSchedule` (weekly), `lastBackupAt`; `onboardingDone` (false); PIN keys (Feature 21).
- A small `useSetting` hook for the UI.

**3. UI redesigns.** None.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests cover defaults, migration of the theme preference, and the device-local exclusion from backups.
- [ ] No screen reads `localStorage` for settings any more.

### F2. Theme system
**Depends on:** Step 1. **Do not touch:** screens other than removing the light/dark toggle.

**1. Final vibe.** There is no light/dark toggle. Each theme is a single look. Cutesy and Clay each get a light and a dark twin. Royal, Retro and Newspaper stay light only; Cyberpunk stays dark only. The Sports theme is removed. Themes will be added later, so adding one must be easy: one new file plus one registry line.

**2. What to change and how.** `src/themes` (`registry.ts` and the theme files), the place the light/dark preference is applied, and chapter `themeId` values.
- Final theme ids: Cutesy Light, Cutesy Dark, Clay Light, Clay Dark, Retro, Royal, Newspaper, Cyberpunk. Build the twins from shared bases plus overrides, not copies.
- Remove the light/dark toggle and its code. Remove the Sports theme.
- Add an alias map in code from old theme ids to new ones so existing chapters resolve (map old Cutesy and Clay ids to their light twins, and Sports to Cutesy Light). Unknown ids still fall back to the default theme.
- Extend the theme type with an optional `book` skin (cover gradients, shapes, pattern, page background, border style, texture, fonts). Leave the values for Feature 16; only the type is added here.
- Keep the existing archive monochrome helper working generically from tokens until Feature 19 deletes it. Do not create monochrome variants for the new twins.
- All dark-native themes must pass the contrast checks the project already has.

**3. UI redesigns.** The only visible change is that the light/dark toggle disappears. Choosing a theme moves to Profile > Appearance (Feature 5).

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] The eight themes render the main screens with no unreadable text; the alias map has a test.
- [ ] No code references the removed toggle or the Sports theme.
- [ ] Owner: switches through every theme and approves the look.

### F3. Lint rules and file hygiene
**Depends on:** Step 1. **Do not touch:** behaviour.

**1. Final vibe.** Invisible. The layering rule "UI never talks to Dexie" is enforced, and the code is easier to read.

**2. What to change and how.**
- Add an ESLint `no-restricted-imports` rule that blocks `dexie` and `src/data/db` imports under `src/ui`. Fix the current violations (`HomeScreen` and `ImportDialog` touch the database directly) by adding repository functions.
- Replace the roughly 60 `any` in non-test code with real types, or leave a short comment where one is unavoidable.
- Add a short `docs/code-map.md`: a folder-level map of what lives where.

**3. UI redesigns.** None.

**4. End checks.** Lint (with the new rule), tests, E2E and build pass; the code map exists.

---

## Features

### Feature 1: Form engine and nightly form
**Depends on:** Step 1, F1, F2. **Do not touch:** the form editor, Home, Dashboard.

**1. Final vibe.** Opening tonight's form feels calm, compact and like one flow. A day header comes first (sticker, title, highlights, day rating, and optionally a word and a colour), then a bento grid of the owner's own questions. Core parts glow gently, Save guides you to what is missing, and a few minutes later you are done. What shows up follows simple rules: gates, "show when" (including "while a period is active"), and sub-questions.

**2. What to change and how.** `src/core/formEngine.ts`, `src/ui/form` (`NightlyFormModal` is about 1,500 lines; split it into the header, the bento grid, one component per part kind, and a save and validation hook).
- **Visibility.** Remove the schedule and scope branches (questions are asked every day unless a show-when says otherwise). Add part-level `showWhen`: a part is reachable when its question is reachable (full parent chain, parent gates, the question's own `showWhen`), its own `showWhen` passes, and, if it is not a gate, all gate parts on its question are true. A gate part always shows itself. Keep the `cycleActive` clause, computed per date from `cycles`. Evaluate the date-based conditions from the logical date, the chapter's start date and its planned end date (the actual end once closed); if the owner changes the planned end date, conditions counted from the end re-evaluate with the new date. `isPartReachable` stays the single source of truth for the form, completeness, the heatmap denominators and the engine. The existing parent-gate logic for sub-questions already works; keep it.
- **Required parts.** A core part must be answered to Save: yes/no chosen (blank, then yes, then no), scale chosen, number entered, time range set, text not empty, at least one library item. Unreachable parts have no row and are never required. A sub-question's core parts are required only when its gate chain is open. A repeating question with a gate needs at least one complete session; without a gate, every started session must be complete. No answer is `null`, never 0: delete the calculator rules that turn an unanswered core part into 0.
- **Scales.** Render stars, slider, blocks and faces with the part's `divisions`, and store 0 to 10. Faces are always 5 divisions, drawn as small sticker-style face icons from the theme's icon set (no emoji characters). The neutral face is in the middle and equals 5. The selected face is shown larger (a close-up) while the others dim. If the theme has no suitable face icons, ask the owner.
- **Remove Quick/Full mode** (`mode`, `expandedMore`, the quick-mode badges, and the Full/Quick legend wherever it appears).
- **Day header.** A new component replaces the old setup page. It shows the sticker tile, title, highlights and day rating always, plus the word and colour chips only when enabled in Settings. The word chip opens a small picker over the Words library with search and an inline "add new word". The colour chip opens 12 named swatches (the app gives colours no meaning). Turning an identifier off only hides it; stored values remain.
- **Saving.** Write the day (`highlights`, `dayRating`, `stickerId`, `wordItemId`, `colorKey`, `title`, `filledAt`, `editedAt`), the answers, and the answer links. Keep the backfill rule (the last 3 days) and the `backfilled` flag.
- The QOTD soft prompt after saving is added by Feature 15.

**3. UI redesigns.**
- **Day header.** Row one: a sticker tile on the left (one quarter of the width) that expands a picker grid showing only the sticker images, no names; the title on the right (three quarters). Then the highlights box: a thicker, journal-entry-styled text box, up to 5,000 characters, for venting about the day. Then the day rating: five faces in a row with a neutral one in the middle and the labels Awful, Low, Okay, Good, Great. Then the optional word and colour chips. One button: **Continue to form**. Remove the duplicate "Continue to questions" button and the Summary/Questions section header.
- **Bento grid.** Replace the one-part-below-the-other stack with a free-form layout using CSS grid dense auto-placement. Default tile sizes by kind: time range tall; yes/no and number small; scale medium; text wide; the library picker half the width of the grid (the old plan called it the "dropdown"; it is the same thing as the library picker, and one third of the width would be too small).
- **Compact.** Sections and questions get tighter padding and headers. Sub-questions render as a nested box inside their parent.
- **Time-range tile.** A tall vertical 24-hour bar, about one quarter to one third of the width. The axis starts at 03:00 by default (or earlier, rounded down, if a session starts earlier). Tapping opens the clock editor.
- **Core marking.** Core part labels use the accent colour and semibold weight, with a subtle 3-second pulsing glow (`text-shadow` of 8px at about 40% opacity; static under reduced motion). No red borders, no "required" text, no "tap to check" text. Pressing Save with missing items scrolls to the first missing part and pulses its label.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests cover part-level `showWhen`, gate and sub-question reachability, `cycleActive`, every date-based condition (weekdays, chapter day from the start and from the end, day of the month with clamping, yearly date including 29 February, exact date), core-required rules, and 0-to-10 scale storage for every display.
- [ ] E2E: fill and save a form with a gate, a sub-question, a repeating question and a conditional part; backfill a day; Save with a missing core part scrolls and pulses.
- [ ] No code references `mode`, `expandedMore`, `schedule` or `scope`.
- [ ] Owner: fills a form on the phone, checks the header, the bento layout, the core glow, the faces, and the word and colour chips (after enabling them in dev settings).

### Feature 2: Reading view
**Depends on:** Step 1, F1, Feature 1. **Do not touch:** the form itself.

**1. Final vibe.** Any day can be opened as a calm, continuous page that reads like a journal entry, not like a form. It is the destination of "Open" on day strips, memorable-day cards and search results. On an open chapter it has an Edit toggle; closed days are read-only.

**2. What to change and how.** Add a `ReadingView` screen reachable by date (the app already reads URL parameters such as `?tab=`). It loads the day and its answers and renders: the header (sticker, title, word, colour swatch, rating face, full highlights), then sections, questions and parts as they were on that date (use effective dating so retired parts still show). Show answered parts only. Render each kind read-only: yes/no as words, scales in their chosen display, numbers with units, time ranges as a small bar with times, text in full, library items as chips. **Edit** appears only for days in the open chapter and opens the nightly form for that date under the existing edit and backfill rules. Closed days show no Edit.

**3. UI redesigns.** A single scrolling column with generous type, themed. A top bar with Back, the date, and the Edit toggle on the right. No bottom nav on this screen.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] E2E: open a day from the calendar, see all answered parts, tap Edit, change an answer, return.
- [ ] A closed chapter's day opens read-only with no Edit.
- [ ] A day containing a part that was later retired still shows it.
- [ ] Owner: reads a few days on the phone and approves the feel.

### Feature 3: Form editor
**Depends on:** Step 1, F1, Feature 1. **Do not touch:** the nightly form's look.

**1. Final vibe.** Editing the form feels like arranging the actual form. Section tabs across the top; each question is a box like it looks in the form; parts sit in the same bento layout, each in a dotted rounded rectangle with a six-dot drag handle. Tap a part and a sheet slides up over the form with all its settings, sitting above the keyboard when you type. Changes live in a draft until you press Save, which shows a plain summary and commits once.

**2. What to change and how.** `src/ui/editor` (`FormEditorScreen` is about 1,600 lines; split it into the tab bar, the question box, the part tile, the part sheet, the question sheet, the change summary, and the import/export controls), `src/data/repositories` (form repo), `@dnd-kit`.
- **Draft model.** A working copy in memory. Save shows a plain-language change summary and commits in one transaction. Discard and an unsaved-changes guard on Exit. Remove the "this chapter or next chapter" prompt (`ScopePromptModal`), the schedule UI, and the scope UI.
- **How edits apply.** From today (or tomorrow if today is already saved complete) via `validFrom` and `validTo`. Changing a part's kind or library creates a new part id and retires the old one; say so inline and in the summary ("Changing the type starts a new tracker; old answers stay with the old one").
- **Delete means retire.** Deleting a section, question or part removes it from today onwards; past answers stay. Deleting a section deletes everything inside it, after a confirmation. Until Save, Discard undoes it.
- **Drag and drop.** Reorder parts inside a question; reorder questions inside a section; reorder section tabs by long-press drag; drop a question onto another section's tab to move it; a "Move to..." menu does the same for accessibility. A part may move to another question only if both have the same repeat setting (answers are keyed by part and session instance); otherwise refuse with a reason.
- **Sub-questions.** Dragging a question and dropping it inside another asks "Make it a sub-question?". Dragging a sub-question out turns it back into a question. One level of nesting only (a sub-question cannot have its own sub-questions, and a question that has sub-questions cannot be dropped into another). Refuse or warn if converting would change the session meaning because the repeat settings differ. Sub-questions behave like parts: hidden when the parent is hidden or the parent's gate is not Yes (the engine already does this).
- **Part sheet contents.** Label; kind; core or extra; kind settings (unit for numbers; for scales the display (stars, slider, blocks, faces) and divisions (faces are always 5); the library for library parts); **gate** for yes/no parts, shown as a toggle "Gate: the other parts in this question appear only when this is Yes" (at most one gate per question; a gate always shows itself; if any other part is core the gate is made core and the sheet says so); **show when** (Always by default; when another part is answered; when it equals a value or is one of several values; while a period is active, offered only when the Cycle module is on; or a date-based condition, see Show when options below); **tracking**, meaning what counts as a hit (for yes/no choose Yes or No; for scale and number choose at least, at most or exactly a number; for time range choose either a duration goal (at least, at most or exactly a length, entered as hours and minutes) or a target window with a tolerance; none for text and library), shown only when Tracking extras are on; **show on cycle page** (only when Cycle is on); **show in calendar**; delete part.
- **Question sheet contents.** Label, icon, repeats (sessions), show when, bulk toggles that set core or extra and the cycle and calendar flags on all its parts (these settings live on parts), delete question, and a small "+" beside the question's three-dot menu offering "Add a part" or "Add a sub-question".
- **Show when options.** A part or a question can be set to exactly one of: Always; when another part is answered; when another part equals a value (Yes or No for yes/no, a value for a scale or number, or a library item) or is one of several values; while a period is active (only when the Cycle module is on); on certain weekdays (Monday to Sunday chips); on certain days of the chapter counted from the start or from the end (number chips; counting from the end, 1 is the last day, so 5 means five days before the chapter ends); on certain days of every month (number chips); on a date every year (month and day); or once on an exact date. The rule shape is in Step 1. These date-based options replace the old per-question `schedule` and also work for parts. Sections have no show-when; their questions do. The sheet shows one condition type at a time with only its own controls.
- **Import and export** move here from Profile, top right: a download button exports the current form (sections, questions, parts, libraries and items, no answers, with `formatVersion`); an Import button is always available and asks **Merge** or **Override**. Merge uses a naive dedupe: sections by name, questions by label inside a section, parts by label and kind, library items by name ignoring case. Override retires the current parts from today and adds the imported ones as new parts, so past answers stay with the retired parts. Take a safety snapshot first, and say plainly what will change. The same importer is reused by onboarding.
- **Start-of-chapter snapshot.** Keep `formSnapshotStart` on the chapter (set when the chapter is created) for the Storybook's then-vs-now page.
- Remove the built-in cycle question from the starter pack and code. The only cycle hook is the show-when option.

**3. UI redesigns.**
- Full-screen. The bottom nav is hidden. The bottom bar holds only Save and Exit.
- Section tabs across the top, horizontally scrollable, with a "+" to add a section. Tapping the active tab opens a small sheet to rename or delete.
- Each question is a box styled like the nightly form. Inside it, parts appear in the same bento layout. Each part has a dotted rounded rectangle and a six-dot drag handle on the side. A dashed "+ Add part" tile sits inside each question; "+ Add question" sits at the end of the section.
- Tapping a part opens a bottom sheet that **overlays** the form (the form does not shrink). It is headed "Part X of question Y", scrolls the tapped part into view above itself, and stays above the keyboard. Add `interactive-widget=resizes-content` to the viewport meta in `index.html` (it is missing today) and add a `visualViewport` fallback.
- Tapping a question opens the question sheet in the same way.
- The sheet only shows controls relevant to the kind and to enabled modules.
- Core parts look like core in the editor too (accent-coloured, semibold label, static with no pulse), so the owner can see at a glance which parts are core.
- No templates for adding parts. A scale labelled Mood, a time range labelled Sleep window or a library picker labelled Symptoms is already two taps.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for the draft commit, effective dating, kind change creating a new part id, the move rules, sub-question conversion, merge and override import, and the safety snapshot.
- [ ] E2E: add a section, add a question and parts, drag to reorder, move a question by dropping it on a tab, make a sub-question, edit a part in the sheet with the keyboard open (the field stays visible), Save, Discard, export, import with Merge and with Override.
- [ ] Deleting a section keeps past answers visible in the reading view and charts.
- [ ] The editor file has been split into small components.
- [ ] Owner: builds and rearranges part of their real form on the phone and approves the feel, including the keyboard behaviour.

### Feature 4: Browse forms
**Depends on:** Features 2 and 3. **Do not touch:** the editor's internals.

**1. Final vibe.** Browsing the form is a **reading view of the form**: a calm, continuous page that shows the current form's sections, questions and parts the way you would read them, not the way you would edit them. An **Edit** button turns it into the editable form (the form editor from Feature 3), but only when the chapter is open; the edit is recorded as usual through effective dating. It shows only the current chapter's form. Closed chapters' forms cannot be viewed or edited. It opens from the Form row in Profile.

**2. What to change and how.** Look at the current Profile > Browse forms screen and replace it with a reading view in the same style as the day reading view (Feature 2): sections as headings, questions as boxes, and parts shown read-only in the bento layout, with each part's kind, display, gate, show-when and flags described in plain words and no editing controls. **Edit** opens the form editor (scrolled to the tapped section or question if that is easy). Reuse the reading view components where sensible. Everything about editing already exists in Feature 3.

**3. UI redesigns.** The same single-column, themed reading style as the day reading view, with a top bar holding Back and an Edit button, and no bottom nav.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] The page shows every part field in plain words and never changes anything by itself.
- [ ] E2E: open Browse from Profile, tap Edit, land in the editor, make a change, Save, return to the reading view and see it.
- [ ] Owner: approves the reading view of the form.

### Feature 5: Profile
**Depends on:** F1, F2, Features 3 and 4. **Do not touch:** Settings contents.

**1. Final vibe.** Profile is small and personal: who you are and how the app looks. It holds your name, your form, and Appearance (theme and character). Everything else lives in Settings, reached from a large, visible Settings icon at the top right.

**2. What to change and how.** Split the Profile screen (`ProfileScreen` is about 1,300 lines with many `useState` calls). Keep only: name; **Form** (block with options to browse forms or edit form); **Appearance** (theme picker over the eight themes with a preview, and the character picker); **Backup & data exprot block, including delete all data block**. Keep the existing semantics of how the theme and character apply to the current and next chapter; if unclear, ask. Everything else (backup, recovery, health check, preferences, notifications, danger zone, developer tools) moves to the Settings page in Feature 6. Form pack import and export are no longer here.

**3. UI redesigns.** A short page. A large Settings icon at the top right. Appearance shows the themes as previews; the current one is marked.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Profile contains only name, Form, Appearance and the Settings icon; nothing else is left behind.
- [ ] `ProfileScreen` has been split into small components.
- [ ] Owner: approves the layout.

### Feature 6: Settings page
**Depends on:** F1, Feature 5. **Do not touch:** the modules' own screens.

**1. Final vibe.** One calm page of card blocks, not tabs. Each card has about five controls at most, short descriptions and sensible defaults. It is opened from the Settings icon on Profile.

**2. What to change and how.** Build the page and the cards for settings that already work. Later features add their own controls to their cards when they are built (the heatmap marker in Feature 11, Cycle in Feature 14, QOTD in 15, Tracking extras in 20, PIN in 21, onboarding replay and the legal link in 22, backup controls in 23). Cards, in order:
1. **Day and time:** form window (its end hour is the day boundary), 12 or 24-hour time, week start, date format presets (use `formatDate()`), haptic tick (Vibration API).
2. **Day setup:** toggles for sticker, word and colour; manage custom stickers (SVG or raster uploads, auto-resized to 256 px).
3. **Modules:** Cycle and QOTD (added by their features).
4. **Tracking extras (default off):** streaks and counts, targets, added-later split (added in Feature 20).
5. **Notifications:** nightly nudge, Monday insights, chapter ending, QOTD reminder (needs notification permission); keep the existing push code.
6. **Privacy:** PIN (added in Feature 21).
7. **Backup and data:** move here the existing manual backup, restore, recovery snapshots, Data Health Check and delete-all danger zone (the new backup controls come in Feature 23).
8. **About and privacy:** version, a plain statement of what is stored where (everything local; the notification server stores only a push address and the reminder time), and later the Terms and Privacy link and Replay intro.
9. **Developer tools,** hidden behind the dev flag (the existing demo generator and data tools).

**3. UI redesigns.** Card blocks with a clear title, short description and the controls. The danger zone looks different from the rest. No tabs.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Every control persists and takes effect (time format, week start, date format, haptics, identifier toggles, notifications).
- [ ] The identifier toggles change the nightly form's day header.
- [ ] Moved backup and recovery controls behave exactly as before.
- [ ] Owner: goes through every card and approves the layout and wording.

### Feature 7: Home page
**Depends on:** Features 1 and 5. **Do not touch:** the heatmap and carousel contents (Feature 11), the calendar (Feature 8), and the content of the cycle banner and the QOTD card (Features 14 and 15).

**1. Final vibe.** Home is calm and always shows what matters tonight. From top to bottom: a thin swipeable banner (the chapter, and the cycle when that module is on), tonight's form card with the backfill banner under it, the greeting and the character stage (the chapter's character doing a small animation, never standing still), a slot for the QOTD card when it is on, the carousel, the month calendar as its own card, and the backup nudge.

**2. What to change and how.** `HomeScreen` (it currently reads Dexie directly; go through repositories). Build the layout and the slots.
- A banner container that supports more than one banner (a swipe with small dots). Banner one is the existing thin chapter banner (left: day x of y; centre: chapter name; right: n days to go). It opens the chapter screen (Feature 17 builds the new one; until then keep what it opens today). The cycle banner is added by Feature 14.
- Keep the tonight card and the backfill banner under it. Keep the greeting and the character stage with its animator.
- Leave empty slots for the QOTD card and the carousel; until Features 11 and 15 exist, the current combined calendar card stays as it is.
- Keep the existing Reflections row on Home until Feature 17 moves reflections to the chapter screen (do not orphan it).
- Keep the bottom nav in the fixed order Home, Archive, Dashboard, Insights, Profile.
- Add friendly empty states for day 1 of a chapter.

**3. UI redesigns.** The vertical order above. The banner is thin and quiet. The three horizontal swipe regions on this page (banner, carousel, calendar) are separate and never nested. The chapter's character shows a gentle idle animation on the stage and, in the Storybook, on the overview spread.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] `HomeScreen` no longer imports Dexie and has been split into small components.
- [ ] E2E: Home renders in order with the demo data; the banner opens what it used to; empty state on a brand-new chapter.
- [ ] Owner: checks the order, spacing and the character animation on the phone.

### Feature 8: Calendar
**Depends on:** Step 1, F1, Feature 2. **Do not touch:** the heatmap or the carousel.

**1. Final vibe.** A normal month calendar, as its own card on Home. Swipe to change months, across chapter boundaries. A row of layer chips chooses what colours the days. Tap a day and a strip appears below with that day's details and an Open button.

**2. What to change and how.** Replace the calendar half of `UnifiedCalendarCard` with a new month calendar component. It loads days, answers and cycles for the visible month only.
- **Layers** (one at a time, chosen with chips; remember the last one): Day rating (default; faces or a 5-step colour ramp with symbols so colour is never the only signal); Colour of the day (only if enabled); Sticker (only if enabled; the sticker is the cell content); Cycle phases (only if the Cycle module is on; phase colours with a legend, period days in a darker colour); and any part flagged `showInCalendar`: a scale part as a heat colour (0 to 10), a yes/no part as a streak or activity view, a number part by quantile buckets. Quantile buckets are computed over all of the user's data, not per chapter.
- Chapter edges are marked faintly (a thin bracket or tint). Closed-chapter days open read-only.
- **Day strip.** Tapping a day shows sticker, title, word, colour dot, rating face and a highlights preview (only the identifiers that are enabled) and an **Open** button that goes to the reading view. There is only an Open button; the reading view has the Edit toggle.
- Remove the old Cycle & Health segment and the memorability marks from the old card (Feature 14 removes the update-cycle button and popup).
- **Swipe direction** follows the common convention: moving the finger from the right side of the screen to the left goes to the next month, and from left to right goes to the previous month.

**3. UI redesigns.** A clean grid with a today ring and a small legend that matches the chosen layer. The chip row sits above the grid. Phase colours and ramps are colour-blind-safe with symbols or patterns.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for layer data (quantiles over all data, phase mapping, streaks).
- [ ] E2E: switch layers, swipe months across a chapter boundary, tap a day, Open the reading view.
- [ ] A part gets a calendar layer only when `showInCalendar` is set.
- [ ] Owner: checks every layer, the legend and the swipe feel on the phone.

### Feature 9: Dashboard
**Depends on:** Step 1, F1, F2. **Do not touch:** Insights, Explore, and the Home carousel (which later reuses the chart renderer built here).

**1. Final vibe.** A scrollable list of consistent chart cards for the **current chapter only**. A row of multi-select filter chips narrows the chart types: Yes/No, Scale and number, Time range, Text, Library by part, Library by item. A search box and a starred-only toggle sit above. Starred charts show at the top. Every card has a star, an Add to Home button, and tap-to-expand. There is no scope picker, no Questions|Libraries toggle and no Premade|Explore toggle.

**2. What to change and how.** `DashboardScreen` and `src/ui/dashboard` (today: a date scope selector, Questions|Libraries tabs, a part-kind filter, search, and separate hand-drawn SVG cards per kind).
- **One chart renderer.** Replace the per-kind hand-drawn cards with a single renderer driven by a serialisable chart spec/model (the frozen chart models already work this way). The live Dashboard, saved charts, the Home carousel and the Storybook all draw from it. Cards share one structure, height and axis rules, use theme tokens, and never rely on colour alone. Because scales are stored 0 to 10, they overlay cleanly.
- **Cards by part kind.**
  - Yes/no: a heatmap from chapter day 1 to today. The header can show streak and completion (x of y) later (Feature 20 adds it).
  - Scale and number: a line or bar over the chapter. Numbers use their unit and the right aggregate (sum or mean).
  - Time range: keep the existing card for now; Feature 10 replaces it with the polar clock and trends.
  - Text: a per-part heatmap by day (empty versus length, more characters is darker). Tapping a day shows exactly what was written.
  - Library by part: for each library part, which items are used how often and on which days.
  - Library by item: for each item, which parts use it most.
- There is **no** day rating or memorability card on the Dashboard; the days-per-rating summary belongs only to the Storybook. Remove the Chapter highlights box. The old "tags filter" is replaced by the two Library chart types in the filter.
- **Stars and Home.** Starring a card or adding it to Home writes a `savedCharts` row (kind `premade`, with a spec naming the part and chart type). Charts built in Explore are `custom` rows. Starred charts sort first. A Saved charts section holds the custom ones. At most 5 charts can be on Home; adding a sixth asks which to replace.
- Tap-to-expand opens the existing detail view (`MetricDetailModal`).
- Scope is fixed to the current chapter (chapter start to today). Remove the date scope selector.
- Friendly empty state for a new chapter.

**3. UI redesigns.** Chips, search and the starred toggle sit in a compact header. Cards are the same height with the same axis style. Card header: title as "question > part", then the chart, then optional header stats, with a star and an Add to Home icon.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for the chart spec to model conversion for every chart type, and for the `savedCharts` star and Home rules (the 5-chart cap).
- [ ] E2E: filter by several chart types, search, star a card and see it at the top, add to Home, expand a card, read a text heatmap day.
- [ ] No old per-kind SVG card code, scope selector, Questions|Libraries toggle or memorability card remains.
- [ ] Owner: scrolls the Dashboard with real-looking data and approves the consistency of the charts.

### Feature 10: Time-use charts
**Depends on:** Feature 9. **Do not touch:** the Insights engine (it will use the session module built here).

**1. Final vibe.** For time-range parts the Dashboard shows when your days actually go. A polar 24-hour clock shows the typical day. Below it, small circles show every single day; tap one to expand it. Per time-range part there are start, end and midpoint trend lines and the number of sessions across the chapter. A toggle switches to day lines: one row per day against a 24-hour axis starting at the day boundary, so routines and sleep regularity are easy to see. If the chapter has no time-range parts, none of this shows.

**2. What to change and how.**
- New `src/core/sessions.ts`: derive **session records** from answers (one per repeat of a repeating question: date, question, instance, all part values, duration, start, end, midpoint, items). Measure start, end and midpoint as **minutes after the day boundary**, not clock time, so 23:30 and 00:30 do not average to noon. Also derive a regularity metric (the spread of start times, for example bedtime). Cover this module with tests.
- Charts, all through the shared renderer and serialisable chart specs so the Storybook can reuse them: the typical-day polar clock (SVG, arcs coloured by part), the per-day mini clocks, the per-part trend lines (start, end, midpoint, sessions), and day lines.
- Replace the existing time-range card from Feature 9.

**3. UI redesigns.** The polar clock marks the hours (for example 00, 06, 12, 18, adjusted so the day boundary is clear), uses a different colour per part, and has a legend. The mini clocks are a tidy grid. The day-lines toggle sits on the card.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for session derivation, minutes-after-boundary across midnight, midpoint, regularity.
- [ ] E2E: open the time-range card, expand a day, switch to day lines.
- [ ] Hidden when there are no time-range parts.
- [ ] Owner: checks the clock, the mini clocks, the trends and day lines on the phone.

### Feature 11: Home carousel and heatmap
**Depends on:** Features 7, 8, 9. **Do not touch:** the calendar card.

**1. Final vibe.** One horizontally swipeable carousel on Home: the chapter heatmap first, then up to 5 charts the owner added to Home. All cards have the same fixed height, with dots below. Tapping a heatmap day shows that day's strip, including exactly which questions were left unanswered and a quick way to go back and fill them.

**2. What to change and how.** Split the heatmap out of `UnifiedCalendarCard` (`HeatmapCalendar`) into the carousel's first card; render pinned charts from `savedCharts` (where `onHome` is true, ordered by `homeOrder` = the order they were added; reordering is parked) with the shared renderer.
- **Heatmap.** Day 1 of the chapter to today. An unfilled day uses the theme background colour. A filled day uses a gradient in 5 steps by the share of reachable parts answered, using quantile buckets of the user's own data (the denominator excludes parts that were not reachable that day; all parts count equally). When the **added-later** tracking extra is on (Feature 20), the tile uses a second hue when most of its answers were created after the day ended (compare answer `createdAt` with the end of the day) and adds a hatch pattern so colour is not the only signal; the majority picks the hue and intensity still shows how much was filled. The old corner dot for edited days is dropped.
- **Marker.** A small marker on each tile, selected in Settings (Day setup card): rating face, sticker, or colour swatch (default: rating face). Remove the old memorability star and triangle and the Full/Quick legend. The word is shown only in the day strip, not on tiles.
- **Day strip.** Sticker, title, highlights preview and all enabled identifiers, an **Open** button, and, for days in the open chapter, the list of unanswered reachable parts. Tapping one opens the nightly form for that date scrolled to that part. Existing days can always be edited while the chapter is open; days with no entry can be backfilled only within the last 3 days. Closed chapters are read-only.

**3. UI redesigns.** Fixed-height carousel cards with dots; the heatmap legend shows the 5 steps (and the added-later hue when it is on).

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for heatmap intensity (quantiles, unreachable parts excluded) and for added-later classification.
- [ ] E2E: swipe the carousel, tap a heatmap day, see the unanswered list, tap one and land on that part; a closed chapter shows no fill options.
- [ ] Adding a sixth chart to Home asks which to replace.
- [ ] Owner: swipes the carousel and checks the heatmap on the phone.

### Feature 12: Insights
**Depends on:** Step 1, Features 9 and 10. **Do not touch:** the Explore page (Feature 13), the Dashboard.

**1. Final vibe.** One list of things the engine noticed. Numeric and text insights appear in the same list, are searchable, and can be filtered by type (Numbers, Writing) and by status (active, rated, discarded) through a compact filter, not tabs. Cards look different per type (a different border or colour). One **Generate** button runs both kinds. Each card can be turned into a chart and shows a "New" badge when it was not in the previous run. Insights use all data, always.

**2. What to change and how.** `src/core/engine` (`generator.ts` is about 1,300 lines; split it), `phrasing.ts`, `types.ts`, `InsightsScreen`.
- **Scope.** Use all data regardless of chapter boundaries. Remove the window selector and `windowLabel` and `windows`. Keep an internal cap only if performance needs it. Runs are named by date and time with a short tag, for example "28 Nov, 9:41 pm, manual" (the old long label overflowed the screen).
- **Schema ripple.** Point `best_days`, the outcome kinds and the evidence at `dayRating` and `highlights`. Remove the old `rating`, `memorability` and `oneliner` uses.
- **Session-level analysis** (uses `sessions.ts`): sessions per day, total, longest, first start to last end; within-session links (duration versus rating, item versus rating); time of day versus outcome; per-item daily series; Mann-Whitney per item. Treat same-day sessions as one cluster and report both the session count and the day count.
- **Derived time metrics:** duration, start, end, midpoint and regularity fed into the weekday and baseline rules.
- **Text insights**, deterministic, local, in the Web Worker, no AI:
  1. repeated 2 to 4 word phrases, without a language-specific stop-word list: drop phrases that appear on most days and require minimum counts (the owner's writing may mix languages);
  2. a phrase as a **driver** in the existing numeric tests (with the existing false-discovery control), limited to the top ~20 phrases, with the phrase highlighted on evidence cards;
  3. **days that read alike** (required): compare entries with the same label (the same text part, or highlights against highlights). QOTD answers feed the phrase analysis but are left out of the days-that-read-alike comparison because each day's question differs. Comparing across labels is not in v2.
- **Multiple-testing guard.** New test families make the false-discovery control stricter, so cap the text drivers and run session tests only for questions that really repeat.
- **Cycle-phase tests** stay, aligned with Feature 14 (days since period start for irregular cycles).
- **Cards.** A "See as chart" button turns an insight into a chart spec (driver, outcome and lag pre-filled), shows it with the shared renderer in a sheet, and can save it into `savedCharts`. A "New" badge marks insights that were not in the previous run. Discarded insights never reappear; ratings are kept. Add `kind` to each insight for the type filter.
- Remove the Findings/Explore sub-tabs. The floating Explore entry is added by Feature 13.

**3. UI redesigns.** Type chips and a compact status filter above the list; a search box; distinctly styled text and numeric cards; a short run label that does not overflow; the New badge; the See as chart button.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] The engine's existing planted-effect validation passes, and new planted-effect tests exist for session insights, phrase drivers and days that read alike.
- [ ] A run over a two-year demo dataset finishes within the existing time budget (about 10 seconds) without blocking the UI.
- [ ] E2E: Generate, filter by type and status, search, See as chart and save it, discard an insight and confirm it never returns.
- [ ] No window selector, `windowLabel`, `windows` or `overallRating` references remain.
- [ ] Owner: runs it on realistic demo data and approves the look of numeric and text cards.

### Feature 13: Explore
**Depends on:** Features 9 and 12. **Do not touch:** insight generation.

**1. Final vibe.** An experimental page where the owner can make one chart by hand: pick an outcome, optionally a factor, a lag, line or scatter, and a date range; look at it; save or pin it. It is a proof of concept to learn what is actually wanted. It is opened from a small floating icon on both the Dashboard and the Insights screen, and from "+ New chart" in the Dashboard's saved charts. It is not a tab.

**2. What to change and how.** Reuse what the current Explore workbench (inside Insights) already has, and simplify it to one series. Outcome: any scale, number, time-range metric, or the day rating. Optional factor: a yes/no, scale, number, or library item. Lag 0 to 3. Chart type: line or scatter. Range: all data (default), the current chapter, or custom. Keep a simple correlation line with the sample size. **Save** writes a `savedCharts` row (kind `custom`); **Pin to Home** sets `onHome` (the 5-chart cap applies). Remove multi-series, smoothing, normalisation, pie and donut charts and the filter builder (all parked).

**3. UI redesigns.** The controls sit compactly at the top, the chart in the middle, Save and Pin at the bottom. The floating entry icon is small and fixed in the corner of the Dashboard and Insights screens.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for the spec to model path and the lag handling.
- [ ] E2E: build a chart, save it, see it in Saved charts, pin it to Home.
- [ ] Owner: tries a few charts and says whether the page is useful.

### Feature 14: Cycle
**Depends on:** Step 1, F1, Features 1, 3, 7, 8. **Do not touch:** the editor beyond the show-when option, and the insights engine beyond the cycle tests.

**1. Final vibe.** Cycle is an optional module (off by default) that is observation, not a period-tracker app. When it is on, Home has a second thin banner (swipe from the chapter banner) showing the day and phase. Tapping it opens a tiny popup where Start period or End period is the only action. A "Period" shortcut on the app icon opens the same popup. A Cycle page shows all past periods through the whole of time (it is not chapter-based) as a narrative, with targeted insights on only the parts you flagged. A disclaimer is shown once, when the module is turned on, and nowhere else.

**2. What to change and how.**
- **Settings (Modules card):** a Cycle toggle, a predictions on/off toggle, and the one-time disclaimer (estimates, not medical advice, not for contraception) shown when the module is first turned on.
- **Data.** `cycles` (start and end dates) is unchanged. There is no cycle log table. Daily period details (flow, pain, symptoms) are ordinary parts, shown while a period is active using the "While a period is active" show-when option (`cycleActive`, computed per date from `cycles`). Remove the built-in `special: 'cycle'` question and the Start/End control from the form, and remove the update-cycle button and popup and the Cycle & Health segment from the calendar card (R8).
- **Banner** (second slot of the Home banner container). Left: "Day N" (the day of the current period, or days since the last period ended). Centre: the approximate phase name. Right: a range such as "about 3 to 6 days" until the phase changes, hidden when predictions are unreliable or switched off.
- **Popup.** Tapping the banner opens a small popup with Start period or End period (no Save button), a small view of the last period, a "Started earlier?" date picker, and a button to open the Cycle page.
- **Shortcut.** Add one app shortcut named "Period" to the PWA manifest (shortcuts are static, so one shortcut, not Start and End) that opens the app with a URL parameter, which opens the popup. Check how the manifest is generated before editing.
- **Cycle page.** Contents:
  - a ring: the cycle as a circle in phase colours, today's marker and the predicted next start as a range;
  - Start and End buttons;
  - a list of past periods, each a single continuous rounded block with columns Day 1 to N, a small date and weekday in each cell, and thin dotted dividers. A flagged scale part chosen at the top of the page (default: the first one) fills each cell from the bottom by its 0-to-10 value, so each row reads as a curve;
  - tapping a row opens that cycle's detail: flagged parts as rows, cycle days as columns;
  - a patterns view: averages by cycle day across cycles;
  - **targeted insights** only on parts flagged `showOnCycle`, written as template sentences with a k-of-n rule ("In 4 of your last 5 cycles, sleep dipped around days 24 to 27"), always showing the sample size, and saying "not enough cycles yet" when data is thin. The page can double as a general health view because any part can be flagged.
- **Irregular cycles and PCOS.** Facts first (recorded lengths, days since start). Phases and predictions appear only when recent cycles are regular enough; otherwise show the range of lengths and no prediction. Cycle insights align on days since period start. Loosen the 45-day outlier cap in `calculateAdaptiveBaseline` and add a regularity indicator. Never nag about a late period.
- The general insights engine keeps its cycle-phase tests (Feature 12).
- There is no cycle page in the Storybook in v2.

**3. UI redesigns.** The banner looks like the chapter banner. The page is narrative: a "where you are" sentence at the top, then the ring, then the period rows, then patterns and insights. No disclaimers under individual lines.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for phase and prediction maths with regular, irregular and PCOS-like data, the loosened outlier rule, and the k-of-n sentences.
- [ ] E2E: turn the module on (disclaimer shows once), start a period from the popup, a conditional part appears in the form, end the period, open the Cycle page.
- [ ] With the module off, nothing cycle-related shows anywhere.
- [ ] No `special: 'cycle'` code or old calendar cycle segment remains.
- [ ] Owner: tries the banner, popup, shortcut and page with demo cycles.

### Feature 15: Question of the Day (QOTD)
**Depends on:** Step 1, F1, Feature 7. **Do not touch:** the Storybook controls (Feature 16 adds the add-to-book toggle).

**1. Final vibe.** A card on Home, above the carousel, with one question for the day. It stays the same all day and changes at the day boundary. You can re-roll it as often as you like. You answer inside the card itself: a text area and Save. After you save the night, the card expands as a soft, skippable prompt. It is optional and can be switched off.

**2. What to change and how.**
- **Question bank.** The owner writes and supplies `src/content/qotd-prompts.json` before this feature starts; do not write prompts yourself. If the file is missing or invalid, stop and ask. The exact schema is in Appendix A. It is never imported through the app; editing this one file changes the whole bank. A test validates the real file against the schema (Appendix A) and the feature's own tests use a small separate fixture. Settings reads the theme list from the file, so a new theme needs no code change.
- **Picking.** The pool is the prompts in the selected themes (all by default; if nothing is selected, use all; ignore saved themes that no longer exist). The pick is deterministic from the date and the re-roll count, so a refresh shows the same question. Skip prompts already used in the current chapter; allow repeats only if the pool runs out. Changing the selected themes may change today's question only if it is still unanswered.
- **Entries.** `qotdEntries` stores the prompt text and theme as copies, so editing the bank never changes old entries. The answer is free text (the app's long-text limit) and optional; skipped means missing. Only today's question can be answered (no backfill, until the day boundary). The closed-chapter write-lock covers entries by date.
- **Settings (Modules card).** QOTD on/off, a multi-select of themes, and a reminder time (the Notifications card shows the same reminder).
- **Reminder.** Follow the existing push pattern (look at `api/` and `src/core/notifications`): extend the stored subscription with the reminder time and send a generic message with no journal text. It works only when notifications are enabled.
- The QOTD text is a source for phrase insights (Feature 12) and is searchable (Feature 19).
- Custom prompts and importing prompts are **rejected**, not parked; never build them.

**3. UI redesigns.** A compact card: the question, a re-roll icon, an inline text area and a Save button. Collapsed it shows the question and an Answer button; answered it shows the answer with an edit action. The post-save prompt simply expands and focuses this card (no separate sheet).

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for deterministic picking, re-roll, no repeats within a chapter, theme filtering, the day-boundary change, and bank validation.
- [ ] E2E: answer inline, re-roll, change the selected themes, switch the module off, the post-save prompt.
- [ ] The card never appears when QOTD is off.
- [ ] Owner: answers a few days of demo questions and edits `qotd-prompts.json` to confirm the bank changes.

### Feature 16: Storybook builder and viewer
**Depends on:** Step 1, F1, F2, Features 2, 9, 10, 12, 15. **Do not touch:** other features, except adding the small "Add to book" and "Add to reflections" controls described below.

**1. Final vibe.** Everything the owner picked during the chapter becomes a real two-sided book with page numbers and a page-turn animation. The cover shows the whole theme; every inner page takes the theme's colours, fonts, borders and textures. The book is built from picks collected all chapter long; nothing is added automatically unless the owner chooses autofill at the end.

**2. What to change and how.**
- **Core module** `src/core/book.ts`: the picks API over `bookPicks`; the page definitions; the per-type maximums in one config (highlights 10, QOTD 10, reflection blocks 10, charts 8, insights 8, photos 10). Nothing is limited while adding; the maximums are enforced only in the closing ceremony.
- **Add controls.** "Add to book" on a day's highlights (day strip and reading view), the QOTD card (a toggle), insight cards, and chart cards (Dashboard, Explore, saved charts). "Add to reflections" on text answers (the reading view and text parts in the form), which adds a reflection block carrying the question label and the answer. Touch those screens only for these controls.
- **Pages** (the order is one constant array and is a proposal): Cover (a single page); Overview (a spread: the chapter's character doing an animation on the left, on the right the title, summary, dates, the number of days per day rating, and a calculated summary whose stats can each be switched on or off in the ceremony); Days at a glance (stickers, colour strip and word of each day, only identifiers that are enabled); Highlights; QOTD; Chapter reflections; Photos; Charts (including the typical-day clock); Day lines for the whole chapter; Insights; Form then vs now (created automatically only if the form changed between the start and the end snapshots, showing what changed); Back cover. A page type with nothing picked is skipped.
- **No trimming.** Highlights, QOTD answers and reflections appear in full. Limits apply to the number of items, never their size. Long texts flow across as many pages as they need, and page numbers are assigned after layout. **First run a small spike** to prove a CSS multi-column layout in a fixed page box can flow text across pages, the same way for the viewer, the HTML export and print. If it cannot, stop and ask.
- **Renderer and viewer.** One renderer produces the numbered pages from the picked or frozen data plus the theme's `book` skin. The viewer adapts: a two-page spread with a page-curl flip on wide screens and in landscape; one page at a time on a portrait phone; a plain crossfade under reduced motion. Swipe, tap the edges, or use a page slider. Render only the current spread and its neighbours. The manifest locks the app to portrait, so the viewer requests a landscape lock itself (Screen Orientation API, which usually needs fullscreen) while the rest of the app stays portrait.
- **Theme skin.** Fill in the `book` skin (added to the theme type in F2) for every theme: cover gradients, shapes, pattern and fonts, page backgrounds, border style and texture, all defined in the theme's own code (no separate artwork). The cover shows the title, the chapter's character (animated in the in-app viewer) and an optional single image (`chapterPhotos` with `isCover`). The back cover shows the owner's `backCoverText` (a synopsis, a quote or one line) in the theme's style.
- **Preview.** Before closing, the viewer renders from the live picks; after closing it renders from `chapterFrozen`. The preview lets the owner change the book theme (`bookThemeId`).
- **Autofill** (used by Feature 17): deterministic per type (highlights from the best and worst day ratings with the longest text as a tie-break; QOTD by recency; insights by score; charts starred first), with a tie-break seeded from the chapter id so previews are stable.

**3. UI redesigns.** Left and right pages like a real book, with page numbers (the cover and back cover have none). Smooth page-curl; a crossfade under reduced motion. The small Add to book controls are quiet icons that show their state.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] The spike result is written down in `changes.md` before the dependent pages are built.
- [ ] Unit tests for the picks API, autofill determinism, skipping empty page types, then-vs-now diff, and page numbering with very long texts (a 5,000-character highlight spans several pages and is never cut).
- [ ] E2E: add to book from each place, add a text answer to reflections, open the viewer from picks, flip pages in portrait and in a landscape viewport.
- [ ] Every theme has a complete book skin.
- [ ] Owner: flips through a demo book on the phone in portrait and landscape and approves the look of several themes.

### Feature 17: Chapter popup, Storybook builder and closing ceremony
**Depends on:** Features 7 and 16. **Do not touch:** the viewer's internals, except the changes listed under "Viewer changes" below.

**Decisions that replace parts of Feature 16.** Where Feature 16's text disagrees with this feature, this feature wins:
- **Add to book** now adds straight to the book. Every page type has a maximum (highlights 10, QOTD 10, reflection blocks 10, charts 8, insights 8, photos 10). When a page is full, the control shows the items already on that page and asks the owner to remove one to add the new one (the same pattern as the Home chart limit). There is no shortlist. The maximums apply everywhere: the add controls, the builder and its popups.
- The page list is no longer one fixed constant. Each chapter has its own ordered page list that the owner can reorder, delete from and add back to. The constant from Feature 16 is only the default.
- The overview shows up to six chapter-level stats chosen by the owner. The per-metric blocks (for example `p_bath done avg n=43`) no longer appear on the first page at all.
- The viewer has no theme switcher. The theme is chosen in the builder.
- `backCoverText` is replaced by two one-line quotes (see Back cover). Old frozen chapters that have `backCoverText` keep showing it.
- The preview exists only in the last two days (see Preview).

**1. Final vibe.** Tapping the thin chapter banner opens a small popup with the chapter title, the summary, the planned end date and one button, **Build your storybook**, which replaces the old Add reflections button. Building the book is a form, visually like the nightly form, not editing inside the book. The book itself is meant to feel special, so it can be previewed only in the last two days, and only three times. When the ceremony moment arrives (a time of day the owner chose in Settings, on the day after the last day), the app locks behind a ceremony that cannot be skipped. The owner reads the finished book spread by spread, writes one closing line, freezes the chapter, and starts the next one.

**2. What to change and how.** `ChapterGate`, the chapter banner popup, `src/core/freeze.ts`, `src/core/chapters.ts`, `src/core/book.ts`.

- **Chapter popup** (replaces the old chapter popup, and the Reflections row on Home is removed): the chapter title and summary; the planned end date with a Change control (validated on Done; cannot be changed in the last 2 days; keep the existing minimum-days rule); **Build your storybook**; and, only in the last two days, **Preview** with the number of previews left.
- **Builder, step 1: Setup page.** Title, summary, character (changing it updates this chapter's character), theme (`bookThemeId`), an optional cover image, and the overview stats: up to six, chosen from the chapter-level stats the app already calculates (for example days filled, completion, average day rating, days per rating, longest streak, highlights written, QOTD answered, photos added; the agent proposes the final list), each with a plain human name. A **Continue to book** button at the bottom goes to step 2. Drafts autosave on every change.
- **Builder, step 2: pages.** Tabs along the top, one per page, named after the page. The owner can reorder the tabs, delete a page, and add a deleted page type back. Cover and overview come from the setup page and cannot be deleted; the back cover is fixed last and cannot be deleted. The tabs are of four kinds:
  - **Pick pages** (highlights, QOTD, charts, insights, photos). Each has a drop-box area; tapping it opens a selection popup where the owner browses and selects from this chapter's items. The count against the maximum shows in the popup and in the form, and the form shows a preview of what is selected. For highlights, each chosen day lets the owner choose which of its highlight text, title and day identifier show. For photos, the popup picks from the device gallery and each photo gets an optional label (the caption). Each pick page has a small **Autofill** button that fills the empty slots with the deterministic autofill from Feature 16.
  - **Reflections.** The current reflection blocks as previews and the same Add block button as today (title and text, with presets such as long-term goal, philosophy and what I learned; edit and delete). A small date beside each block's title shows the day it was added.
  - **Automatic pages** (days at a glance, day lines, best vs worst days, form then vs now). The tab shows only a short text describing what the page contains. The page is reordered or deleted from its tab like any other page.
  - **Back cover.** Shows the two quotes (see Back cover).
- **Best vs worst days page** (new, automatic). Shows the best and worst days of the chapter as one picture: a single continuous line that starts at the left edge of the left page, curves like a snake across both pages, and ends at the right edge of the right page. Each chosen day sits at a point on the line in date order, and its point expands into a small card showing only the day's title and its day identifier (the word, colour or sticker, whichever is enabled). Nothing else appears on the page. Selection: up to 4 days for the best side and up to 4 for the worst side. The best side takes Great days and, only if there are fewer than 4, fills the rest with Good days; the worst side takes Awful days and, only if there are fewer than 4, fills the rest with Low days. Neutral days are never used. The page hides itself when the chapter has fewer than 4 rated days other than neutral. Days are picked automatically (a tie-break seeded from the chapter id keeps it stable), and a **Choose days** control, which opens a selection popup like the other pick pages, is available only in the last two days and during the ceremony, because earlier the chapter does not yet have enough data to choose from.
- **Form then vs now page** (automatic). Compares `formSnapshotStart` with `formSnapshotEnd` and lists what was added, removed and changed. It appears only when something changed. For the very first chapter of an install, the start snapshot is treated as empty, so the page shows the whole form as a summary list.
- **Back cover.** Two quotes, shown the way reviews appear on the back of a book: the **opening line**, written when the chapter is created (a line about what the owner expects from the chapter), and the **closing line**, written during the ceremony (a line about the chapter that just ended). Each is one line of up to 200 characters, attributed with the name from Settings and the date it was written, for example "Navya, 3 Dec". The opening line can never be edited after it is saved. A chapter created before this feature that has no opening line lets the owner write it once; after that it is fixed.
- **Preview.** Available only in the last two days of the chapter, at most 3 times in total per chapter (opening it counts; flipping pages inside it does not, and the ceremony's own read-through does not count). It renders from the live picks, has no edit controls, and has a toggle at the top: **Web** (what the HTML export will look like, with the page-turn animation and the animated character) and **Print** (what the PDF will look like, see Viewer changes). Books of closed chapters in the Archive open any number of times with the same toggle.
- **Viewer changes** (the only exceptions to "do not touch"): remove the theme switcher; read the page list and the chosen overview stats from the chapter; render the new pages (best vs worst days, then-vs-now, the two back-cover quotes); add the Web and Print toggle. **Print mode** shows fixed sheets with no animation and no scrolling; content that does not fit a sheet continues on numbered continuation sheets, and nothing is cut. It uses the same layout that the PDF export in Feature 18 prints.
- **Ceremony time and reminder.** In Settings, a **Storybook** card with the ceremony time (a time of day, default 09:00, the same every chapter) and a **Ceremony reminder** toggle (on by default when notifications are enabled) that sends a push notification at the ceremony moment using the existing push scheduler. The ceremony moment is that time on the logical day after the planned end date; a time that falls before the day-change time (for example 02:00 with a 03:00 day change) means the early hours at the end of that logical day. The reminder is cancelled when the chapter is frozen or when the end date changes. Check that the existing push scheduler (the `api/` functions) can send a one-off notification at a given date and time, not only a daily reminder, and extend it if it cannot.
- **Ceremony.** From the ceremony moment onward the app locks behind the ceremony the next time it is opened, and if the app is already open at that moment it locks right then (a timer plus a check when the app returns to the foreground). It cannot be skipped, and the last night can still be filled before it. Steps: (1) a calm opening screen; (2) if a pick page is empty, once per empty page type, **leave empty** (the default) or **autofill**; (3) the read-through, every spread of the finished book with Next and Back, the page-turn animation (a crossfade under reduced motion), a clear "spread i of n" and a small **Edit this page** link that jumps to that page's tab in the builder and returns to the same spot; (4) the closing line; (5) **Freeze**; (6) the final screen with the exports (the backup ZIP until Feature 18 supplies the HTML and PDF); (7) **Start next chapter**, a form with the title, theme, character, planned end date and opening line, prefilled from the previous chapter (same theme and character, same length), which creates the next chapter starting the day after the end date with a fresh `formSnapshotStart`, even if the ceremony is finished later (those days can be backfilled). If a chapter from before this feature has more picks than a maximum, the ceremony asks the owner to remove the extras before the read-through.
- **Freeze.** Build `chapterFrozen` containing only what the book uses: copies of the picked texts, QOTD entries and insights; the picked chart models; the day-identifier strip data; the day lines data; the best vs worst picks; the chosen overview stats; the page list and its order; the start and end form snapshots and the then-vs-now diff; the opening and closing lines with the name and dates; and a copy of the theme tokens. Set the chapter closed and lock it (the write-lock already covers the new tables).
- The pre-close pop-up at 2 days before the end keeps its timing and gets new wording: the preview is open now, build your book, and the app locks for the ceremony at the owner's chosen time.
- Remove the `STOPGAP` code from Step 1 for the old reflections UI, the old ceremony and the old freeze.

**3. UI redesigns.** The popup is small and quiet. The builder looks and behaves like the nightly form (steps, a Continue button, tabs for pages). The ceremony is a full-screen, book-like flow. The best vs worst page is a clean picture, not a list.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for the end-date rules; the maximums at every add control; the best vs worst selection (4 plus 4, the Great-to-Good and Awful-to-Low fallback, neutral never used, hidden under 4 rated days, stable tie-break); the then-vs-now diff including the first-chapter case; the opening line being immutable; the preview limit of 3; the ceremony moment calculation including a time before the day-change time; autofill versus leave-empty; freeze contents; and next-chapter creation.
- [ ] E2E: add to book from several places and hit a limit; build a whole book in the builder (setup, reorder and delete pages, pick items, add a reflection); open the preview in both modes and run out of previews; run a full ceremony, freeze, start the next chapter, and confirm the frozen chapter is read-only.
- [ ] No page in Web or Print mode scrolls or truncates text, including very long highlights.
- [ ] The app cannot be used once the ceremony moment has passed until the ceremony is completed, whether the app was closed or open at that moment, and the last night can still be filled before that.
- [ ] Owner: builds a book, uses the previews, runs the whole ceremony on the phone, and approves the length and feel.

### Feature 18: Storybook exports
**Depends on:** Features 16 and 17. **Do not touch:** the viewer's behaviour.

**1. Final vibe.** At freeze, and again any time from the book in the Archive, the owner can get three things: an **HTML** file (the animated full booklet, openable anywhere with no app), a **PDF** (the static print view), and an **import pack** (the chapter ZIP that can be imported back into the app). The HTML and the PDF are deliberately different: the HTML is a full, lively experience; the PDF is a calm, fixed-page book.

**2. What to change and how.**
- **HTML.** One self-contained file with everything inlined: the data, the copied theme tokens, the photos as base64, the theme fonts as base64 so it looks right without installed fonts, all CSS and JS, and no network requests. It has the full theme background and patterns, a detailed page-curl flip on laptops, a two-page spread on wide screens and phones in landscape, and a single page on narrow screens. The character is animated with CSS, reacts to hovering or tapping, and there are a few toggles and movable things so it feels like a website. Charts are inline SVG with toggles. Show a "this file contains your writing" notice before sharing. Keep the file size within the budget set in Feature 24. Test by opening the file from disk in Chromium via Playwright with no app running.
- **PDF.** The Print view from Feature 17, sent through the browser's print dialog (`@media print`, `print-color-adjust: exact`, page size, one book page per sheet): fixed sheets, no animation, no scrolling, exact theme colours, continuation sheets when content overflows. This is an **experiment**: test on the owner's phone, and if it is too fiddly or bad, remove it (it is UI-only).
- **Import pack.** The existing chapter ZIP (`src/core/export.ts`) updated for the new tables and fields (the chapter with its page list, overview stats, opening and closing lines, the days, answers, QOTD entries, picks, photos with labels, frozen data) with a `formatVersion`. Importing it restores the chapter as closed. It needs only theme ids, not the theme files.
- Use the Web Share API with a file where available; otherwise download.

**3. UI redesigns.** Three buttons on the final ceremony screen and in a menu on the book in the Archive.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] The HTML opens from the file system with no server or app, works offline, shows the right fonts, flips pages, and its character reacts.
- [ ] The Print view and the PDF have no scrolling and no cut text, including for several-page highlights.
- [ ] Export then import of the ZIP round-trips a chapter exactly, including the new fields.
- [ ] Owner: opens the HTML on a laptop, tries the PDF on the phone, and decides whether to keep the PDF.

### Feature 19: Archive
**Depends on:** Features 2, 16, 17, 18. **Do not touch:** the viewer and the reading view internals.

**1. Final vibe.** The Archive tab is where finished chapters live as books. A search bar sits on top and searches everything you ever wrote. Below it are three horizontal carousels: **book covers** (theme-designed, with a gentle animation; tap one to open the book in the in-app viewer with the Web and Print toggle, with a menu for the exports), **good days** (rated Great) and **bad days** (rated Awful), in different colours, each card showing a highlight preview; tap a day to open it in the reading view. There are no tabs inside the tab.

**2. What to change and how.**
- **Delete archive mode** entirely: `ArchiveHomeScreen`, `FrozenDashboardView`, the monochrome per-theme archive helper (kept alive by F2 until now), and the app-shell switch for archive mode. Closed chapters open in the book viewer; closed days open read-only in the reading view or from the calendar. There is no "all charts of a closed chapter" view (parked).
- **Search** (`src/core/search.ts`): search text parts, library items, QOTD answers, highlights and reflections across all chapters. Results replace the carousels while typing; a result opens that day's reading view.
- **Carousels.** Good and bad days come from `dayRating` (indexed). Show the most recent ~30 of each with a See all list. Remove the old star-based Memorable days list and the old three-segment layout.
- Remove every remaining `STOPGAP` from Step 1 in the old Archive screens.

**3. UI redesigns.** A search bar, then three nice carousels. Cover cards use the theme's cover; good and bad day cards use different colours and a symbol so colour is not the only signal.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] No references to archive mode, the monochrome helper or memorability remain.
- [ ] E2E: open a book from the cover carousel in both modes, open a good day and a bad day, search for text from a highlight, a QOTD answer and a library item.
- [ ] Owner: browses the Archive with several demo chapters and approves it.

### Feature 20: Tracking extras
**Depends on:** Features 3, 6, 9, 11. **Do not touch:** the form's required-field rules.

**1. Final vibe.** Optional and off by default. A block in Settings has three toggles: Streaks and counts, Targets, and Added-later split. A part you opt in has a definition of what counts as a **hit**. When the toggles are on, tracked parts show a streak and a hit count, charts show a target line or window, and the heatmap shows the added-later hue. The wording is calm: no red, no failure colours, no guilt.

**2. What to change and how.**
- **Settings (Tracking extras card).** Three toggles (streaks and counts; targets; added-later split). The part sheet's tracking control (Feature 3) appears only when at least one is on. Everything is hidden when all are off.
- **What counts as a hit** (set per part in the part sheet, stored as `tracking` on the part):
  - yes/no: choose Yes or No as the wanted answer;
  - scale and number: at least, at most or exactly a number (for scales, typed in the part's display units and stored on the 0-to-10 scale);
  - time range: the owner chooses one of two goal types. **Duration** (the default, and the more important one): at least, at most or exactly a length, compared with the day's total duration of that part (summed over its sessions). **Window:** a target start and end with a tolerance in minutes (default 30); a day is a hit when both are within the tolerance, and the card shows the average deviation ("on average 18 minutes from your window");
  - text and library parts: no tracking. A target number of sessions for repeating questions is deliberately left out.
- **Streaks and counts.** The current streak (consecutive hit days) counts across chapter boundaries; a day with no answer is not a hit and ends the streak. The chapter also shows "hit on X of Y days" (Y is the days so far in the chapter).
- **Targets.** Draw the target line (compare or duration) or the target window on the chart.
- **Added-later split.** Enable the second hue and hatch on the heatmap (Feature 11).
- Keep all wording and symbols gentle and neutral.

**3. UI redesigns.** Small, quiet stats in the card header, a thin target line or band, and no red anywhere.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for hit logic in every mode, streaks across chapter boundaries and missing days, the window deviation, and the completion counts.
- [ ] With all three toggles off, no tracking UI shows anywhere, including the editor sheet.
- [ ] Owner: turns it on with demo data, checks each piece and the tone of the wording.


### Feature 21: PIN and app lock
**Depends on:** F1, Feature 6, F2. **Do not touch:** other screens.

**1. Final vibe.** An optional PIN (off by default) that keeps casual snoopers out. When it is set, the lock screen is the first thing the app renders, so no content flashes. It uses the current theme's colours, shapes and character. A recovery question gives a way back in if the PIN is forgotten, because there are no accounts.

**2. What to change and how.**
- **PIN.** A numeric PIN of 4 to 8 digits. Hash it with salted PBKDF2 (WebCrypto) and store the hash and salt as device-local settings, excluded from backups. Lock on a cold start and after the app has been hidden for a chosen time (immediately, 1, 5 or 15 minutes; default 1). Throttle wrong attempts (5 wrong tries, then growing waits; persist the throttle state). It is a privacy screen, not encryption; say so in the Settings description.
- **Change and turn off.** Changing the PIN asks for the current PIN, then the new PIN twice. Turning it off asks for the current PIN.
- **Recovery.** The owner writes their own security question (free text) and a one-word answer. Normalise the answer (trim, lowercase, remove accents), hash it with its own salt and throttle it the same way. "Forgot PIN" shows the question; a correct answer unlocks the app and offers to set a new PIN. The setup screen asks for a hard-to-guess answer of at least 4 characters. This is a known, accepted weakness for a privacy screen.
- **Last resort.** If both are forgotten, offer "Reset the app" (erases local data), after which a backup ZIP can be restored. Explain that this is why backups matter.
- **Settings (Privacy card).** On/off, change PIN, lock timing, recovery setup.

**3. UI redesigns.** The lock screen is themed (colours, shapes, character) and calm; a numeric keypad; clear messages for wrong attempts and throttling; the recovery screen is simple.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for hashing and verification, throttling, normalisation of the answer, timing of the lock, and that the PIN keys are excluded from backups.
- [ ] E2E: set a PIN, lock and unlock, wrong attempts get throttled, forgot-PIN flow with the question, change and turn off.
- [ ] No data renders before unlock when a PIN is set (check the first paint).
- [ ] Owner: sets a PIN, backgrounds the app, returns, and tests recovery.



### Feature 22: Onboarding, guide, header date, Terms and Privacy, starter pack
**Depends on:** Features 3, 6, 17 and 21. **Do not touch:** the form editor's importer and the restore flow (reuse both).

**1. Final vibe.** On a fresh install, a pop-up carousel with Next, Previous and Skip explains what Trinqle is in warm, flowery language. After it come a few quick setup screens and a deliberate start of the first chapter. The owner is never silently thrown into "day 1 of 28". From the very first screen to the last, a small **Restore backup** button lets someone who already has data restore it in one tap and carry on where they left off. A short Terms and Privacy page and a written icon guide exist and are linked from Settings.

**2. What to change and how.**
- **Carousel cards:** what Trinqle is (private, offline, no account, no AI); the nightly form; chapters and the Storybook; Dashboard and Insights; the optional modules; and that your data lives on this device (back it up, use a PIN). In a browser tab, show an install hint; on iPhone, explain that installing matters for storage and notifications. Progress dots and animation. Shown once (`onboardingDone`), and only on a fresh install: if the database already has days or a chapter (an existing install updating to v2), mark `onboardingDone` silently and show nothing. Delete all data and the PIN last-resort reset leave `onboardingDone` unset, so the next launch counts as a fresh install (add a test). Skip jumps to the setup screens, which always run once and have sensible defaults so the owner can just tap Continue.
- **Setup screens.**
  1. **Your name** (used on the back cover; reuse the existing name setting if there is one).
  2. **When does your day change?** The logical-day time (default 03:00), with a plain explanation and an example (for example, "at 2 a.m. it still counts as yesterday").
  3. **Modules.** A toggle with a one-line description for each optional module: Cycle, Tracking extras, and any other optional module the app has.
  4. **Your form.** The sample form or an empty form, using the form importer.
  5. **Begin your first chapter:** the theme, the character, a working title, the planned end date (default length, keep the minimum-days rule) and the **opening line** (one line about what you expect from this chapter; it cannot be changed later, and the screen says so). Saving it lands on Home.
- **Restore backup button.** Visible on every onboarding screen (for example, bottom left). One tap opens the file picker and runs the existing verified restore. After a successful restore, the backup's settings, including `onboardingDone`, are restored, so onboarding does not run again. If something was already entered during setup, the existing restore confirmation applies.
- **Header date.** A tiny logical date always shows in the app header, for example "1 Dec · Tue": the day and month without the year, then the first three letters of the weekday, using the shared date formatter and the date-format setting. It shows the logical date, so after midnight and before the day-change time it still shows the previous day. It updates live when the logical day changes (a timer to the next boundary, plus a refresh when the app returns to the foreground), not only on reload.
- **Guide button in Settings** (About card, replacing Replay intro). Replays the text cards with the same animation, without the setup screens.
- **Icon guide.** A written, interactive guide page with blocks grouped by area (journaling, Home and charts, chapters and Storybook, Cycle, and so on). Each block shows an icon, its name, what it does and where it appears, and expands for a short explanation. It is built from a single **icon registry** that is created in this step: every icon-only control in the app is defined once with its label and meaning, and the guide renders from the registry. Existing icon-only controls are switched to the registry (same look and behaviour) and take their accessible label from it. A unit test fails if an icon-only control does not come from the registry or lacks a label or meaning. The guide is linked from Settings, from beside Terms and Privacy, and from the last carousel card.
- **Starter pack.** Update the sample form pack for v2: no cycle question; scales with `display` and `divisions`; the new part fields; the current `formatVersion`.
- **Name for the back cover.** If no name is set when a quote needs one (an existing install), ask for it right there.
- **Terms and Privacy page.** A short, plain-language page linked from Settings (About and privacy) and from onboarding: what is stored where (everything on the device; the notification server keeps only a push address and the reminder time), no account, no warranty, the app is not medical advice (cycle estimates are not for contraception), and backups are the user's own responsibility. Draft the text; it is not legal advice, so tell the owner to have it reviewed if the app is released publicly.

**3. UI redesigns.** A friendly, themed carousel with progress dots; calm setup screens; the Restore backup button small and always findable but never in the way; the guide as readable, tappable blocks; the Terms and Privacy page as a simple readable page.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] E2E: a fresh install shows the carousel once; Skip, Next and Previous work; each setup screen works; choosing the sample form creates a valid form; choosing empty works; the first chapter is created only from the setup screen; an existing install with data never sees onboarding; Restore backup works from the first card and from a setup screen and skips the rest of onboarding; the Settings Guide replays only the cards.
- [ ] The header date shows the logical date and changes at the day-change time without a reload.
- [ ] The icon-guide test passes (every icon-only control is in the registry with a label and meaning).
- [ ] The starter pack validates against the current form pack format.
- [ ] Owner: reads the wording and the guide, and approves the tone and the legal text.

### Feature 23: Backup, snapshots and Markdown export
**Depends on:** Feature 6, F1. **Do not touch:** restore flows that already work (extending them for new data is allowed).

**1. Final vibe.** True silent backup to a visible place is not possible in a PWA without an account, so the app makes backing up almost effortless and protects against mistakes: a scheduled reminder with a one-tap "Back up now" that opens the share sheet (send it to Drive, email, anywhere); automatic rolling internal snapshots; a backup produced at every chapter freeze; and a request for persistent storage. A backup contains everything in the app, so a restore brings back all of it. Writing can also be exported as plain Markdown.

**2. What to change and how.**
- **Backup coverage.** The full backup and the restore must include every database table and every setting except the device-local ones (the PIN keys and push or notification registration), including everything added by Features 17 to 22: the chapters' page lists, overview stats and opening and closing lines, the best vs worst picks, photo labels, the ceremony time and reminder settings, the name, `onboardingDone` and the date-format and character settings. Raise the backup `formatVersion`. Backups made by earlier versions must still restore, with sensible defaults (no opening line, the default page list). After a restore, device-local things are set up again (for example, the ceremony reminder is rescheduled). Add a test that fails when a database table or a non-device-local setting is missing from the backup.
- **Reminder and Back up now.** A schedule setting (default weekly) driving the existing Home backup nudge. "Back up now" builds the full backup ZIP and opens the Web Share API with the file (fall back to download).
- **Rolling snapshots.** Automatically keep internal snapshots (for example weekly, keeping the last 3), in addition to the snapshots before every schema upgrade and every destructive action (reuse `snapshots.ts`).
- **Chapter freeze** already produces the chapter ZIP (Feature 18).
- **Persistent storage.** Call `navigator.storage.persist()` after install and show the status in the Backup card.
- **Markdown export.** In the Backup and data card: "Export my writing" produces a ZIP with one Markdown file per chapter: title, summary, reflections, then each day with its date, title, day rating, highlights, text answers, QOTD answers, and the other answers as readable lines. Use the existing zip code.
- Update the Backup and data card with these controls.

**3. UI redesigns.** The Backup and data card shows the last backup time, a prominent "Back up now" button, the schedule choice, snapshot status, storage status, and the export button.

**4. End checks.**
- [ ] Lint, unit tests, E2E and build pass.
- [ ] Unit tests for the schedule logic, snapshot rotation (keeps the last 3), the Markdown output on a demo chapter, and the coverage test.
- [ ] A full backup of the demo data, wipe, restore round-trips every table, the photos and the settings exactly; an older-format backup restores with the defaults.
- [ ] Owner: backs up to the share sheet, restores that file into a second browser profile or device, checks that nothing is missing, and opens the Markdown export.

### Feature 24: Docs and final regression pass
**Depends on:** every feature above.

**1. Final vibe.** The project documents itself accurately, nothing from the old design is left behind, and a complete demo shows every feature working.

**2. What to change and how.**
- Rewrite `PRD.md`, `TRD.md`, `design.md` and `README.md` for v2. Archive `plan.md` and mark the old v2 plan as superseded. Add the entry list to `changes.md`. Keep `docs/code-map.md` current. Set the version to `2.0.0` in `package.json` and the README.
- A dead-code sweep for every remaining `STOPGAP` marker and for everything removed (schedule, scope, quick/full mode, memorability, chapter answers, archive mode, Sports theme, the light/dark toggle, the old Dashboard toggles, the old Chapter screen, the viewer's theme switcher, the Replay intro button, the per-metric overview blocks, and `backCoverText` except where it is read for old frozen chapters).
- A full regression pass: lint, unit, E2E, build, and the CI workflow.
- An accessibility pass (reduced motion, contrast, colour never the only signal) and the performance budgets (an all-data insights run, the size of the HTML export, the page-turn on a mid-range Android phone).
- Clear the lint warnings (including the real ones, such as a missing hook dependency and unused assignments) so lint is clean, and split any file that breaks the project's file-size rule (`CycleScreen`, `book.ts` and `BookPageContent` are the likely ones).
- Propose tagging `v2.0.0` when the owner approves.
- **Demo data (the very last step).** Regenerate the demo data so every new feature shows without real data: an open chapter, a chapter in its last two days, and several closed chapters; page lists, overview stats, opening and closing lines, best vs worst picks, form changes (including a first chapter), photos with labels, and frozen charts that render. Then use the demo data for a final walk through the whole app as the last verification.

**3. UI redesigns.** None.

**4. End checks.**
- [ ] Every earlier feature's End checks still pass.
- [ ] The docs describe the app as it is now; no document mentions removed features as current.
- [ ] The demo data shows every page type and every new setting, and nothing in it is blank or broken.
- [ ] Owner: a final tour of the whole app.

---

## Appendix A: QOTD prompt file schema

File: `src/content/qotd-prompts.json`. The owner writes it. Example:

```json
{
  "formatVersion": 1,
  "prompts": [
    { "text": "What did you notice today that you usually miss?", "theme": "reflective" },
    { "text": "If tomorrow could repeat today, would you want it to?", "theme": "hypothetical" }
  ]
}
```

Rules (a test enforces them, and unknown fields are rejected to catch typos):
- `formatVersion`: the integer `1`.
- `prompts`: a non-empty array; each theme used must have at least 5 prompts so re-rolls have variety.
- `text`: a string of 1 to 200 characters after trimming, written as the question itself. No two prompts may have the same text (compared case-insensitively).
- `theme`: a string of 1 to 24 characters using only lowercase letters, digits and hyphens (for example `reflective`, `hypothetical`, `gratitude`). Use one consistent spelling per theme, because the list of themes in Settings is the set of distinct `theme` values. The Settings label is the theme with its first letter capitalised and hyphens turned into spaces.
- No other fields.

---

## Parked ideas (reference only, do not build)

Parked now or in the old plan's later versions:
- Android TWA/Play Store wrapper; native wrapper (Capacitor); biometrics
- Laptop/desktop layout and the laptop book designer
- Sync, login and accounts; hosted chapter URLs
- Full Explore builder (multi-series, smoothing, normalisation, pie and donut charts, filter builder)
- Sealed time capsule; multi-chapter comparison; mini experiments; tasks, goals and events
- New character system (Rive, Lottie, Spine); character import
- A cycle page in the Storybook; a standalone Words page
- All charts of a closed chapter; a closing-ceremony browse-everything picker; reordering pinned charts
- Cross-label "days that read alike"; a review of the no-trimming rule after one or two real chapters
- Replacing `gate` with part-level show-when
- Interactive onboarding tour; demo mode
- Importing forms from outside beyond form packs
- **Rejected for good:** custom QOTD prompts; a Dashboard scope picker; an Insights window selector; archive mode; the light/dark toggle
