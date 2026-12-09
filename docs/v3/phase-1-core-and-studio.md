# Phase 1: Core and Studio

**Goal.** Replace the v2 data layer with the v3 schema, and make it possible to build a Studio (by importing a JSON file or by editing in the app), see it as a jar grid, and log entries by hand, including nested entries and the new time qubit. No capture yet.

**Depends on.** v2.2.0 and `architecture.md`.

## Tasks

### 1.1 New database
- New Dexie database `trinqle-v3` with **all** tables from architecture section 13 created now (including captures, media, spans and the legacy `chapterPhotos`), with the indexes the later phases need: unique `[date+trinketId+instance]` on entries; unique `[date+qubitId+instance]` on answers; `parentEntryId`, `trinketId` and `date` on entries; `[sourceType+sourceId]` and `itemId` on spans; `importKey` on jars, trinkets, qubits and libraries; multi-entry `aliases` on items.
- Every record keeps the existing base fields (UUIDv7 `id`, `createdAt`, `updatedAt`, `deletedAt`). Keep effective dating (`validFrom`, `validTo`) for jars, trinkets and qubits, reusing the existing helpers.
- Move the old v2 type definitions to `src/legacy/`. Remove every runtime reference to the old database. A small `legacyDbExists()` check (for the old-data notice in phase 3) can be added now.

### 1.2 Repositories (all with unit tests)
- Jars, trinkets, qubits, libraries and items: create, update (effective-dated), reorder, retire and restore, merge items, soft delete.
- Entries: create with the next `instance` for `(date, trinket)`; non-repeating trinkets allow only instance 1; nesting with `parentEntryId` up to depth 3 (reject deeper, reject cycles); soft delete cascades to children and answers.
- Answers and answerLinks: set, clear, replace; one answer per `(date, qubit, instance)`.
- Days: the existing day fields; `savedAt` instead of `filledAt`.

### 1.3 Closed-chapter protection
Database hooks reject writes to entries, answers, answerLinks, captures, captureLinks and spans whose date falls in a closed chapter (reuse the existing hook design). Imported legacy chapters are also read-only.

### 1.4 Time value
`src/core/timeValue.ts`: parse, normalize and derive the time value from architecture 3.4 (any of start, end, duration, at; at most two of start, end and duration stored; the third derived; midnight crossing; `anchor: 'endsOnDay'`; `snapMinutes`). Pure functions with thorough tests, including the conflict rule (the two most recently edited win) and duration-only values.

### 1.5 Studio import and export
- A validation module implementing every rule in architecture section 12, returning a list of errors with the JSON path and a human message.
- Import (jars **Add** and **Update**, matching by `importKey`, never deleting, effective-dated updates), and export of the current Studio to the same JSON format. Round trip: export then import into an empty app gives an equivalent Studio. Presets (`presets` section) are validated here but applied in phase 3.
- UI in Profile, Studio: choose a file, see a preview (counts of what will be added or updated, and any errors), confirm, done.
- Tests with fixtures, including the worked example in architecture 11.1 and invalid files for each rule.

### 1.6 Studio editor
Replace the old form editor. Profile shows **Studio** instead of Forms. Screens:
- jars: list, reorder (existing drag and drop), create and edit (title, icon, colour from the palette tokens, `showWhen`), retire and restore.
- trinkets within a mode: title, icon, repeats, gated, label jar (none, text, library), rating mode, children, `suggestOnTag`, `showWhen`; `required` is stored but its toggle appears in phase 3.
- Qubits: kind-specific configuration for yesno, scale, number, text, time, library and link now (photo, video and voice configuration is accepted by the data model and validation, and their widgets arrive in phase 2).
- A **Retired** view for jars, trinkets and qubits, with restore.
- A basic library manager: list, add, rename, retire, merge items. Colour, underline style and aliases come in phase 4.
- All Studio changes are effective-dated.

### 1.7 Home and the jar grid
- Home: greeting and companion character, then the **jar grid** (three columns of circular icons with title and colour). Tapping a jar shows its trinket icons with a badge showing today's entry count. Tapping an trinket lists today's entries as cards and offers Add.
- A toggle switches between icon view and a classic form view (all jars and trinkets expanded to scroll through).
- jars outside their `showWhen` window are greyed out; tapping explains when they are active and offers "Change settings".
- Remove the old nightly form card and the old Home sections that depend on v2 data. Replace the screens that still depend on v2 data (Dashboard, Insights, Explore, Archive details, calendar card) with clear placeholders that say they return in a later phase, so the app launches and navigates.

### 1.8 Entry screen and qubit widgets
- Entry screen: label (if the trinket has a label mode), rating (if enabled), qubits, nested entries, and an **Add inside** button that lists the trinket's `children` first, then all others.
- Qubit widgets for yesno, scale, number, text (plain text, no Markdown), library (reuse the existing picker with create on the spot) and link (URL plus the user's own title; never fetch previews). Reuse the existing widgets where they fit.
- New **time widget**: shows the clock inputs and a duration field; any two of start, end and duration can be entered and the third is shown as derived; a Point option for a single time. Includes the anchor behaviour. It replaces the old time range widget and fits the existing time picker look.
- Gated trinkets: a header checkbox hides the rest of the entry until it is on.

### 1.9 Nesting and inheritance
- Add inside creates a child entry with `parentEntryId`, depth capped at 3.
- Inheritance is resolved when reading (architecture 3.5): library qubits inherit from the nearest ancestor with exactly one answer for a library qubit with the same library; time qubits inherit the effective time. Never copy values into the child. Show inherited values dimmed with their source. `inherit: false` opts out.

### 1.10 showWhen engine
Extend the existing rule engine with `timeWindow` (logical-day aware, crossing midnight) and apply rules at mode, trinket and qubit level. Rules never block capture, filing or backfilling.

### 1.11 Content and test tooling
- Convert `src/content/starter-form-pack.json` and `src/content/analytic-form-pack.json` into Studio import files (`starter-studio.json` and `analytic-studio.json`), including the `aliases` map. Keep the same intent: sections become jars, questions become trinkets, parts become qubits. They must pass the new validator, with tests. Delete the old pack files, importer, exporter and validator once nothing uses them (keep what the legacy chapter importer needs under `src/legacy/`).
- Rewrite `src/tools/demoData.ts` as a seeded generator for the new model (jars, entries, answers, days, chapters) for tests and a developer-only seed. The planted-effect datasets in `src/tools/plantedEffects.ts` are rebuilt in phase 5.
- Port or delete every test that depends on the old model, so the suite stays green.
- `src/content/greetings.json` and `qotd_prompts.json` keep their text; greeting adaptation is in phase 3.
- Update `README.md` and `docs/PRD.md` for everything this phase changed.

## Out of scope
Quick capture, media, tags, Day Review, charts, search, Storybook, backups of the new tables.

## Tests and acceptance
- Import the worked example from architecture 11.1; the jar grid shows all jars; create entries in every qubit kind that exists in this phase; nest three levels and confirm a fourth is refused.
- Time value tests pass; inheritance resolves and never copies (a test that stored data of a child has no inherited values).
- Closed-chapter hooks reject writes (tests).
- Validation rejects each invalid fixture with a clear message.
- Export then import into an empty database round-trips.
- Lint, typecheck, unit and smoke tests green; the Vercel PWA works on a phone.

## Manual checks
1. Import a real Studio file on the phone PWA; edit it in the Studio; export it again.
2. Fill entries by hand through the grid and through the classic form view; check the time widget feels right with one hand.
3. A jar with a time window greys out and explains itself.
