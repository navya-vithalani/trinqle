# v3 decision log

What was decided while planning v3, and why. The plan files reflect these decisions.

## December 2026 plan review

**Data model**
- Answers belong to an entry by `entryId`. The earlier join on `date + trinket + instance` broke when entries were moved, mis-filed or deleted out of order. `instance` is now only a display order.
- One permanent id per jar, trinket and qubit. Only creating and retiring are dated; everything else is edited in place. Adding a qubit makes earlier days "missing", never zero; a qubit is judged only from its `validFrom`.
- Changes of meaning (a qubit's kind, library or unit) are blocked. The old and new qubit are separate series; stitching them together is not logically possible.
- The facts layer recomputes the changed day with the same function a full rebuild uses, instead of patching fields per write.
- "Jar" is the final name for what was drafted as "mode". `label.mode` and `rating.mode` keep their names. The table is `jars`, the key is `jarId`, and the import file uses `jars` and `jarKey`.
- Time values: a range, a duration only, or a point. A lone start or end is a point: it has a time of day but no minutes, and is never turned into a range by guessing (a midpoint would invent a time that never happened and distort durations). Time of day is measured from the logical day start so times either side of midnight stay close. Any clock field can be filled with the current time ("Now") by long-press or a button.

**Day, Save day and highlights**
- No required trinkets, no "Nothing today", no skipped entries. Save day is never blocked. (Can return later as an optional field; see `backlog.md`.)
- No highlights text field. Entries can be starred; the day's highlight sentence is generated (second person) from starred entries and labelled captures.
- Two settings instead of one: **Day starts at** and the **Day Review window**. In v2 a single setting did both jobs.
- Backfill and editing of past days open only the Day Review, for the open chapter only. Data is written when saved; an unsaved day is "incomplete" but loses nothing. Closing a chapter warns about unsaved days.
- The chapter heatmap shades by entries per day and shows an unsaved badge; it replaces the old "parts answered" measure.

**Entry and jar UI**
- Each jar has a default view, icons or form, and a per-visit toggle. Form view works like a section of the v2 nightly form: everything is a draft until one Save jar. Drafts are kept on the device and are not backed up.
- Any trinket can be pinned (at most three) to the quick-capture menu for one-tap entry.

**Capture and tags**
- Quick capture has three fixed options (Type, Voice, Media) plus pinned trinkets. The menu is a radial of spheres that animates out of the roaming companion button.
- Captures are structured on one screen (the structuring screen): file as an entry, then make child entries from selected sentences. Phase 2 delivers this; phase 4 adds tags on top.
- A tag can be added to a library qubit of the same entry in one tap ("Add to [qubit]"), leaving the text and the tag unchanged. It is an explicit option, not automatic.
- Known library names and aliases are tagged automatically (with a per-library switch). Removal is an explicit choice in the tag popup, never a bare tap.
- Voice: only Android device speech for dictation. Whisper (offline) and Deepgram Nova (online) were tried; quality was not good enough, so they were removed in v2.2. Recorded voice captures are not transcribed. Parked in `backlog.md`.

**Process and product**
- No `v3` branch. Work on `main`; the Android app is built only at release tags.
- Release size stays flexible: v3.0.0 is phases 1 to 3, and phase 4 may join it.
- Threads (long-running side quests and projects) are parked as phase 8, with the idea written down in `backlog.md`. The phase file is a placeholder until the design is decided.
- The docs describe a general-purpose app for anyone. The repository contains no personal data; test fixtures are synthetic.

**Found while reviewing the code (fixed in the plan)**
- The old v2 database is named `trinqle_db`, not `trinqle`; the old-data notice would never have appeared.
- The Cycle screen's trend sections read the old parts and answers and are ported in phase 5 (placeholders in phase 1).
- Tracking extras (streaks, counts, targets), safety snapshots and reminders were missing from the plan and now have homes (phases 5, 2 and 3).

## Release plan review (Pass A & Pass B)

**What was dropped or simplified**
- Removed the two-clock modal (`DualClockModal`); replaced with one 24-hour clockwise dial.
- Removed `TimeValue.at`, `TimeValue.editOrder`, the "two most recent edits win" tie-breaker, per-qubit `accepts` subsets, `snapMinutes` (dial snap is a fixed 10 minutes), and per-qubit `Range`/`Point` mode.
- Removed the per-visit `icons`/`form` view toggle inside jars; jars strictly open in their configured `layout`.
- Removed the per-trinket `color` field and picker; trinkets always inherit their jar's colour and use an expanded set of 16+ shapes instead (trinkets created in the app get a random icon and shape; imported trinkets without `shape` derive a stable shape from `trinket.id`).

**Time storage, dial & migration (A1, A7, Q1)**
- `TimeValue` has strictly three shapes: **Point** (`{ start }`), **Range** (`{ start, end }` with `end > start` by 1..1439 min), or **Duration only** (`{ durationMin }` 1..1439). `start` and `end` are local wall-clock strings `YYYY-MM-DDTHH:mm` with no timezone. Derived duration is never stored when `start` and `end` exist.
- `resolvePicks(entryDate, dayStartMin, picks, anchor)` resolves dial taps into absolute times; default `anchor` becomes `'endsOnDay'`. Cross-midnight ranges such as `22:00` to `02:00` with a `03:00` day start stay inside the entry's logical day (`22:00` on `entryDate` to `02:00` on `entryDate + 1`) regardless of anchor.
- Local wall-clock minute arithmetic means a daylight-saving transition night may be off by 1 hour; this trade-off is accepted rather than storing timezones (timezones remain parked).
- Duration input treats 1–2 digits as minutes (`90` -> `1 h 30 min`), 3 digits as `H:MM` (`120` -> `1 h 20 min`, `100` -> `1 h`), 4 digits as `HHMM`, and dots/commas as decimal hours. Formatted durations omit zero parts everywhere (`2 h`, never `2 h 0 min`).
- **Now**: when duration-only is already present, `Now` sets `start = now` and `end = start + durationMin`. When `entryDate` is not the current logical date, `Now` is disabled with a "Now is only for today" hint.
- **Entry event time (`entries.at`):** earliest `start` among an entry's own time answers (ignoring inherited parent time and duration-only answers), maintained atomically in the same Dexie `'rw'` transaction (`AnswerRepository` and `DraftRepository`). `source` and `externalId` provenance fields are added with `[source+externalId]`.
- **Migration (`db.version(2)` & backup converter):** old `TimeValue` shapes (`start === end` -> Point `{ start }`, `start + durationMin` -> Range, `end + durationMin` -> Range, lone `end` -> Point `{ start }` counted in migration summary, `at` -> Point `{ start }`) are resolved using the entry's date, day-start setting, and stored anchor — falling back to the old `startsOnDay` default when none was stored so historical meaning is preserved. Both return and log a summary of converted and unconvertible rows.

**Jars, Check-in rules, Repeats & Draft audit (A2, A3, Q3)**
- `jars.defaultView` (`'icons' | 'form'`) becomes `layout` (`'tiles' | 'form'`, default `'tiles'`): **Moments jar** vs **Check-in jar**. `repeats` defaults to `true` everywhere (including Check-in jars) and moves to Advanced in `TrinketSheet`.
- Trinkets inside Check-in jars cannot set `pinToCapture` and cannot appear in other trinkets' `children` or "Add inside" menus. Switching a jar to Check-in (or moving a trinket into one) clears `pinToCapture` with a notice and strips it from `children`; invariants are enforced in repositories, `studioDraftEngine`, importer, and validator, not only UI.
- Repeating trinkets in Check-in jars with 0 or 1 entry omit the `"Entry n of m"` counter and prev/next arrows; 1-entry cards show a subtle `+` icon button (`aria-label="Add another entry"`).
- **Draft-code audit findings fixed in A2:**
  1. `JarFormView` compared live entry `updatedAt` against the single rolling `draft.updatedAt`, allowing edits to card B to mask external changes to card A. Fixed by tracking per-entry `loadedUpdatedAt` in the draft.
  2. `JarFormView` only loaded unnested (`!parentEntryId`) entries for non-repeating trinkets, and unlinked empty/untouched draft cards could collide with entries created externally (causing `saveJarFormDraftAtomic` to throw "Non-repeating trinket already has an entry"). Fixed by loading all non-repeating entries for that date (keeping parent when nested) and reconciling unlinked draft cards onto live entries (silent adopt when untouched, conflict prompt when edited).
  3. `CaptureStructuringScreen` opened "File as" / "Make entry" on non-repeating trinkets without pre-binding an existing entry id for that date; fixed to open/upsert the existing entry and prefill only empty fields.

**Choice qubits (A4, Q4, Q6)**
- Stored as grouped `yesno` qubits sharing `config.choice = { groupId, groupTitle, mode: 'single' | 'multi', display: 'row' }`; no new table or answer kind. `Choice` appears directly in `QubitSheet`'s Kind selector (pre-populating 2 options + Pick one/several toggle).
- Groups require 2–8 live options. Option keys are unique within a group; `__` is forbidden in choice/option keys; expanded `importKey` (`choiceKey__optionKey`) may be up to 82 chars (exporter groups by `groupId` without splitting on `__`).
- `single` mode selects one option and writes explicit `false` to sibling live options in the same transaction; tapping the already-selected option clears the whole group to unanswered (`undefined`), letting `noOnSavedDay` fill `false` on save day and ensuring `level: 'core'` groups require at least one `true`.
- `showWhen.answer` may target a choice option (`"Group: Option"` in the editor, `choiceKey__optionKey` with `truthy` / `eq` `true` in files). Drag-reordering moves the group as one contiguous block, and `studioDraftEngine` diffs it at group level.

**Studio sheets, settings, onboarding & Pass B scope (A8, B1–B10, Q5)**
- `dayStartsAt` remains unrestricted in backend/imports/backups, while `DayTimeSettingsCard` and onboarding limit selection to 12:00 AM–5:00 AM in 5-minute steps (5:00 AM `:00` max); stored out-of-range values remain visible as the current selection.
- New jars and trinkets receive randomized icon/colour or icon/shape defaults in repository create paths and the new-item modal (avoiding immediate repeats and unused jar colours first).
- Facts layer (`B1`) extends `FactRow` cleanly with day-level item IDs, merged time intervals, and a builder version (triggering a background rebuild when stale) without needing `db.version(3)`. Fonts for `U1` stay deferred until Pass B.
