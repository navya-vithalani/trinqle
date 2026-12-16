# Phase 5: Analysis, search and history

**Goal.** Make the data useful: a derived facts layer, the Insights engine on the new model (including tag-context and entry tests and a "Curious" tier), the Dashboard and Explore, one search over everything with a Day page, the trinket history screen, and the cycle trends. Releases as **v3.2.0**.

**Depends on.** Phases 1 to 4. Read architecture section 9 first; this phase implements it.

## Tasks

### 5.1 Facts layer
- A derived, rebuildable layer (never backed up) built from entries, answers, answerLinks, spans, captures and days: a **daily table** (one row per date) and **per-entry rows**. Per-entry rows carry **all** of an entry's scale, number and yes/no values and its rating, so tests such as "which library items go with higher ratings of the qubits around them" are possible.
- Mapping per architecture 9.2: kind to metric; repeating trinkets aggregated per day (scale average, number by aggregate, time as merged minutes plus start and end time of day, yes/no any, text written any, library presence any, entries per day, average entry rating, label item presence); item presence from library picks, labels, tags (automatic and manual) and inherited effective values; the day rating mapped to 0, 2.5, 5, 7.5, 10.
- **Merged time:** overlapping ranges are merged before minutes are summed; duration-only children count inside their parent.
- **Points and time of day:** a point (`at`, a lone start or a lone end) has a time of day but no minutes; it is never merged into minutes and never turned into a range by guessing (no midpoint, no default length). Time of day is measured as minutes since the logical day start, so times either side of midnight stay close. Lone starts and ends give separate start-time and end-time metrics that can be outcomes or drivers.
- **Saved-day semantics:** on a saved day, an empty yes/no qubit in an active trinket counts as No, no entries counts as 0, a number counts as 0 only with `zeroOnSavedDay`; everything else stays empty. A qubit is only judged on dates from its `validFrom`, so adding a qubit never turns older days into "No". Unsaved days make no absence claims. Practice and legacy days are included or excluded as the architecture says.
- **Update by recomputing the day:** when anything about a date changes, rebuild that date's rows with the same function a full rebuild uses. No per-write patching of individual fields. Full rebuild on restore. Tests for every mapping and rule, including points and time of day, nesting, inheritance, merged time, and that an incremental update gives exactly the same rows as a full rebuild.

### 5.2 Insights engine
- Feed the existing engine (`src/core/engine/`) from the daily table so its tests (rank tests, weekday detrending, change points, lag 0 to 3, sessions, phrases, targets and the rest) keep working. Adapt `buildDailyMetricsTable` or add an adapter; keep the engine's statistics unchanged.
- Add the new candidates: **tag and item context** (rated tags and library items with and without each context: other tags in the same text, the entry's other answers, parent entries, trinket; per-entry rows; minimum sample on each side; the same rank tests and multiple-comparison correction), how often an item occurs and where, and entry-level tests (entries per day, entry rating drivers).
- Add a **Curious** tier: unusual associations that pass a lower sureness bar than the main list (same minimum sample sizes, same corrections, exact thresholds set and justified in the phase report) shown in their own section, clearly labelled as possible coincidences, never mixed into the main insights, and ordered by how surprising they are. They can be rated and discarded like any insight.
- Keep scoring, the bar, rating and discarding of insights, and the worker. Update phrasing for the new objects.
- Tests with synthetic datasets that have a planted effect (the engine finds it) and a null dataset (the engine finds nothing in the main tier beyond the expected false-discovery rate).

### 5.3 Dashboard and Explore
- Dashboard cards by qubit kind and category chips (Yes/No, Scale and number, Time, Text, Library by qubit, Library by item), search and star as today; polar clock and day lines from merged time (arcs for ranges, ticks for points); entries per day for repeating trinkets; a library-item history view listing every day, entry, tag and capture that mentions the item; an **average by weekday** chart for any metric (which weekday runs high or low).
- **Tracking extras:** streaks and counts for yes/no qubits and entry counts, and targets, ported from v2 to the new model. The "added later" split is dropped (entries make it meaningless).
- Explore: any metric as outcome or factor (including entry counts, entry ratings and tag ratings), line or scatter, lag 0 to 3, chapter or custom range, save and pin to Home (up to 5). The Home carousel (the chapter heatmap from phase 3 and pinned charts) and the calendar card layers return here.
- Dashboard rendering never changes stored data.

### 5.4 Search and the Day page
- One index over entry labels, text answers, tags and aliases, trinket titles, captures (unfiled shown; filed originals grouped under their entry), the user-written text versions of voice captures, link titles and media captions. Stemming and small-typo tolerance. Choose a small, well-maintained library or write the index in-house; justify the choice in the phase report. Persist the index on the device and update it incrementally; rebuild on restore.
- Search UI in the Archive: results grouped by day, showing jar and trinket, with filters (tag, trinket, date range).
- **Day page:** opening a result shows the whole day in one place: the highlight sentence, title and rating, captures, entries by jar with nesting, media, and the surrounding days (previous and next day, and a week strip), so a half-remembered detail leads to the rest of the day and week. The calendar day preview opens the same page.
- Tests: stemming, typos, tags and aliases, filed vs unfiled captures, performance on a large synthetic dataset (several years of entries) kept within a stated budget.

### 5.5 trinket history and On this day
- Trinket history screen (architecture section 7): from a trinket's menu, all past entries newest first with label, rating, date, filters by date range and tag.
- **On this day**: the same entries by month and day across earlier years, shown calmly on Home or in the Archive.

### 5.6 Cycle trends
`src/core/cycle.ts` and the Cycle screen's trend sections read the old parts, answers and questions. Port them to the new model: a qubit-level `showOnCycle` flag decides which metrics appear; the phase-conditional trends and the cycle insight tests read the daily table. Replace the placeholders added in phase 1. Period logging, cycle statistics and the phase model itself are unchanged (improving the cycle model is in `docs/backlog.md` on `main`). Update the cycle tests.

## Out of scope
Storybook and freezing new chapters, threads, rolling-window drivers.

## Tests and acceptance
- Planted-effect and null dataset tests pass; absence insights appear only for saved days; the Curious tier is separate from the main list.
- Search finds a remembered detail from a seeded multi-year dataset and opens the Day page.
- Dashboard and Explore render every qubit kind; the weekday chart is correct on a planted weekly pattern.
- The cycle trends render from the new model.
- Lint, typecheck, unit and smoke tests green.

## Manual checks
1. With real data from a few weeks, check that insights read sensibly and that nothing claims absence on unsaved days.
2. Search for three half-remembered things from real entries and follow the Day page.
3. The dashboard stays quick on the phone.
4. Look through the Curious section; it feels fun and clearly labelled.

## Release
Tag **v3.2.0** on `main`.
