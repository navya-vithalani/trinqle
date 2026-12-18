# Phase 1: Core and Studio

**Goal.** Replace the v2 data layer with the v3 schema, and make it possible to build a Studio (by importing a JSON file or by editing in the app), see it as a jar grid, and log entries by hand, including nested entries and the new time qubit. No capture yet.

**Depends on.** v2.2.0 and `architecture.md`.

## Tasks

### 1.1 New database
- New Dexie database `trinqle-v3` with **all** tables from architecture section 13 created now (including `entryLinks`, captures, media, spans, the device-local `drafts` and the legacy `chapterPhotos`), with the indexes the later phases need: non-unique `[date+trinketId]`, `parentEntryId`, `trinketId` and `date` on entries; `fromEntryId`, `toEntryId`, `fromDate` on `entryLinks`; unique `[entryId+qubitId]`, plus `entryId`, `date` and `qubitId` on answers; `[sourceType+sourceId]` and `itemId` on spans; `importKey` on jars, trinkets, qubits and libraries; multi-entry `aliases` on items. Auto-seed and protect `lib_words` (`Words` library) for Day Identifiers.
- Every record keeps the existing base fields (UUIDv7 `id`, `createdAt`, `updatedAt`, `deletedAt`). Jars, trinkets and qubits keep `validFrom` (set when created) and `validTo` (set when retired), reusing the existing helpers. Nothing else in the Studio is dated (architecture 3.7).
- On the web build, ask the browser for persistent storage (`navigator.storage.persist()`) and tell the user if it is refused; Android keeps app data on its own.
- Move the old v2 type definitions to `src/legacy/`. Remove every runtime reference to the old database. A small `legacyDbExists()` check (for the old-data notice in phase 3) can be added now; it looks for the old v2 database named `trinqle_db`.

### 1.2 Repositories (all with unit tests)
- Jars, trinkets, qubits, libraries and items: create, update in place, reorder, retire and restore, merge items, soft delete. Edits that change what a qubit means (its kind, its library, a number's unit) are rejected with a message that offers "Retire and create a new one" (architecture 3.7).
- Entries: create with the next `instance` (a display order number, not an identity); non-repeating trinkets allow only one live entry per date, enforced in the repository; nesting with `parentEntryId` up to depth 3 (reject deeper, reject cycles, keep parent/child on the same date); `starred` flag; soft delete cascades to children, answers, and `entryLinks`, and removes the entry's capture links (capture status follows phase 2.2). `entryLinks`: link/unlink related entries (non-nesting, ignored by analysis). Drafts: auto-save, load and delete an unsaved jar form draft for a jar and date.
- Answers and answerLinks belong to an entry by `entryId`: set, clear (hard-delete on clear so `&[entryId+qubitId]` stays safe), replace; one answer per `(entryId, qubitId)`. `date` is a denormalized copy kept equal to the entry's date.
- Days: the existing day fields minus `highlights`; `savedAt` instead of `filledAt`.

### 1.3 Closed-chapter protection
Database hooks reject writes to entries, answers, answerLinks, captures, captureLinks and spans whose date falls in a closed chapter (reuse the existing hook design). Imported legacy chapters are also read-only.

### 1.4 Time value
`src/core/timeValue.ts`: parse, normalize and derive the time value from architecture 3.4 (any of start, end, duration, at; at most two of start, end and duration stored; the third derived; midnight crossing; `anchor: 'endsOnDay'`; `snapMinutes`). Shapes: range, duration only, and point (`at`, a lone start or a lone end). A point never becomes a range by guessing (no midpoint, no default length) and has a time of day but no minutes. `fillNow(field)` sets a field to the current minute and counts as an edit of that field. Pure functions with thorough tests, including the conflict rule (the two most recently edited win), duration-only values, points and `fillNow`.

### 1.5 Studio import and export
- A validation module implementing every rule in architecture section 12, returning a list of errors with the JSON path and a human message.
- Import (jars **Add** and **Update**, matching by `importKey`, never deleting). Update changes matched records in place and never touches past answers; new trinkets and qubits are dated from the import date; a file that tries to change the kind or library of an existing qubit is rejected for that qubit with a clear error. Export of the current Studio to the same JSON format. Round trip: export then import into an empty app gives an equivalent Studio. Presets (`presets` section) are validated here but applied in phase 3.
- UI in Profile, Studio: choose a file, see a preview (counts of what will be added or updated, and any errors), confirm, done.
- Tests with fixtures, including the worked example in architecture 11.1 and invalid files for each rule.

### 1.6 Studio editor
Replace the old form editor. Profile shows **Studio** instead of Forms. Screens:
- Jars: list, reorder (existing drag and drop), create and edit (title, icon, colour from the palette tokens, default view (icons or form), `showWhen`), retire and restore.
- Trinkets within a jar: title, icon, repeats, label mode (none, text, library), rating mode, children, `suggestOnTag`, show in quick capture (at most three trinkets; the editor says so), `showWhen`.
- Qubits: kind-specific configuration for yesno, scale, number (with `'sum' | 'avg' | 'last'` aggregate), text, time, library and link now (photo, video (30s cap) and voice configuration is accepted by the data model and validation, and their widgets arrive in phase 2), plus v2 `tracking` target config and the optional `showInCalendar` and `showOnCycle` flags. Adding a qubit to an existing trinket is allowed at any time; earlier days simply have no answer (architecture 3.7).
- A **Retired** view for jars, trinkets and qubits, with restore.
- A basic library manager: list, add, rename, retire, merge items. Colour, underline style, aliases and the auto-tag switch come in phase 4.
- Edits apply in place; only creating and retiring are dated.

### 1.7 Home, the jar grid and the entry flow
- Home: greeting and companion character, then the **jar grid**. Each jar is a sphere or a box depending on the theme, with its icon, colour and title. The grid uses 3 or 4 columns, whichever leaves the fewest empty slots in the last row (a tie goes to 3): 8 jars use 4 columns, 9 jars use 3.
- Tapping a jar opens a full **jar screen** (not a pop-up). Swiping sideways moves to the neighbouring jars. The screen shows the jar's trinkets as icons with the name below and a badge with today's entry count.
- Tapping a trinket:
  - no entries today: opens a new entry directly;
  - a non-repeating trinket that already has an entry: opens that entry directly;
  - a repeating trinket with one or more entries: opens the **entries screen** (swipeable read-only cards, one per entry, each with an Edit button that opens the entry screen, and **Add new entry** at the top). Cards are read-only because horizontal swipes would otherwise fight with sliders and the time dial.
- Each jar has a **default view** (icons or form), set in the Studio, and a toggle on the jar screen switches between them for that visit. **Form view** works like a section of the v2 nightly form: all of the jar's trinkets on one screen; non-repeating trinkets inline; repeating trinkets as swipeable cards with a plus button to add another entry; everything stays a **draft** until one **Save jar** button saves the whole jar in a single transaction. Exiting Form view prompts **Save jar** or **Discard**, while `drafts` auto-saves on every change for crash/restart recovery (kept on the device, not in backups or analysis). In form view, swiping between jars is off (previous and next buttons instead) and cards swipe by their header strip, dots or arrows, so sliders and the time dial keep their drag. Form view is for today only.
- Entries in lists and cards are ordered by effective start time (when they have one), then creation time, with nested entries under their parent.
- Jars outside their `showWhen` window are greyed out; tapping explains when they are active and offers "Change settings".
- The jar grid is for today only. Past days are reached through Day Review (phase 3).
- Remove the old nightly form card and the old Home sections that depend on v2 data. Replace the screens/flows that still depend on v2 data (Dashboard, Insights, Explore, Archive details, calendar card, Backup/Export card, Closing Ceremony, and the trend sections of the Cycle screen) with clear placeholders labeled `"Placeholder until phase X"` (plus a minimal Phase 1 empty-Studio starter prompt until Phase 3 onboarding), so the app launches and navigates cleanly. Period logging, past periods and cycle statistics on the Cycle screen depend only on the `cycles` table and keep working.

### 1.8 Entry screen and qubit widgets
- Entry screen (takes the date as a parameter, so Day Review can reuse it for past days): label (if the trinket has a label mode), rating (if enabled), a **star** button (marks the entry as a highlight of the day), qubits, nested entries, an **Add inside** button that lists the trinket's `children` first, then all others, and a **Related entries** section (`entryLinks`) to link/unlink related entries without nesting.
- Qubit widgets for yesno, scale, number, text (plain text, no Markdown), library (reuse the existing picker with create on the spot) and link (URL plus the user's own title; never fetch previews). Reuse the existing widgets where they fit.
- New **time widget**: shows the clock inputs and a duration field; any two of start, end and duration can be entered and the third is shown as derived; a Point option for a single time. Includes the anchor behaviour. Derived fields are marked as calculated. **Long-pressing any clock field offers Now**, which fills that field with the current minute (long-pressing End is the usual case: the end is now, and entering a duration or a start later calculates the rest). The time picker also has a visible **Now** button, so the action is discoverable and accessible. A lone start or end is a point, shown as such, and is never expanded into a range. It replaces the old time range widget and fits the existing time picker look.
- **Removed in pre-Phase 3 cleanup:** gated trinkets were replaced by standard zero-entry Day Review handling.

### 1.9 Nesting and inheritance
- Add inside creates a child entry with `parentEntryId`, depth capped at 3.
- Inheritance is resolved when reading (architecture 3.5): library qubits inherit from the nearest ancestor with exactly one answer for a library qubit with the same library; time qubits inherit the effective time. Never copy values into the child. Show inherited values dimmed with their source. `inherit: false` opts out.

### 1.10 showWhen engine and the two day settings
- Extend the existing rule engine with `timeWindow` (logical-day aware, crossing midnight) and apply rules at jar, trinket and qubit level (`showWhen.answer` disallowed on jars and scoped to the same trinket). Rules never block capture, filing or backfilling; `timeWindow` is a live display cue only.
- Split the old single "form window" setting into two settings (architecture 14.4): **Day starts at** (default 03:00; decides which date a moment belongs to, used by the logical-date helper) and the **Day Review window** (default 21:00 to 03:00, plus an optional 24/7 toggle; `dayReview.to` may not cross `Day starts at`). They are independent: changing the review window must never move the day boundary. The settings UI for both is built in phase 3; this phase only stores them and makes `logicalDate` use "Day starts at".

### 1.11 Content and test tooling
- Provide a valid minimal placeholder `src/content/starter-studio.json` alongside `src/content/STUDIO_SCHEMA_GUIDE.md` (with the complete schema, rules, palette/icon lists, and examples so the owner can author/replace `starter-studio.json`), and convert `src/content/analytic-form-pack.json` into `src/content/analytic-studio.json`, including the `aliases` map. Both must pass the new validator, with tests. Delete the old pack files, importer, exporter and validator once nothing uses them (keep what the legacy chapter importer needs under `src/legacy/`).
- Rewrite `src/tools/demoData.ts` as a seeded generator for the new model (jars, entries, answers, days, chapters) for tests and a developer-only seed. The planted-effect datasets in `src/tools/plantedEffects.ts` are rebuilt in phase 5.
- Port or delete every test that depends on the old model, so the suite stays green.
- `src/content/greetings.json` and `qotd_prompts.json` keep their text; greeting adaptation is in phase 3.
- Update `README.md` and `docs/PRD.md` for everything this phase changed.

## Out of scope
Quick capture, media, tags, Day Review, charts, search, Storybook, backups of the new tables.

## Tests and acceptance
- Import the worked example from architecture 11.1; the jar grid shows all jars; create entries in every qubit kind that exists in this phase; nest three levels and confirm a fourth is refused.
- Answers survive deleting another instance of the same trinket on the same day (they follow their entry, not a position).
- Time value tests pass (including Now, a lone start or end, and conflicts); inheritance resolves and never copies (a test that stored data of a child has no inherited values).
- A form-view draft survives a restart; Save jar saves everything or nothing; discarding clears the draft.
- Renaming a trinket or qubit leaves old answers intact; changing a qubit's kind is rejected; a qubit added today shows no answer and no absence on earlier days.
- Closed-chapter hooks reject writes (tests).
- Validation rejects each invalid fixture with a clear message.
- Export then import into an empty database round-trips.
- Changing the Day Review window does not change `logicalDate` (test).
- Lint, typecheck, unit and smoke tests green; the PWA works on a phone.

## Manual checks
1. Import a real Studio file on the phone PWA; edit it in the Studio; export it again.
2. Fill entries by hand through the grid and through the classic form view; check the time widget feels right with one hand.
3. A jar with a time window greys out and explains itself.
4. Open a jar, swipe to the next jar, open a trinket with two entries, swipe between the cards, edit one.
5. Switch a jar to form view: fill two trinkets and a second entry of a repeating one, leave the screen, come back (the draft is there), then Save jar.
6. Long-press the End time and choose Now; then enter a duration and check the start is calculated.
