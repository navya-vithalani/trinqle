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
