# Phase 5: Analysis, search and history

**Goal.** Make the data useful: a derived facts layer, the Insights engine on the new model (including tag-context and entry tests), the Dashboard and Explore, one search over everything, and the trinket history screen. Releases as **v3.2.0**.

**Depends on.** Phases 1 to 4. Read architecture section 9 first; this phase implements it.

## Tasks

### 5.1 Facts layer
- A derived, rebuildable layer (never backed up) built from entries, answers, answerLinks, spans, captures and days: a **daily table** (one row per date) and **per-entry rows**.
- Mapping per architecture 9.2: kind to metric; repeating trinkets aggregated per day (scale average, number by aggregate, time as merged minutes, yes/no any, text written any, library presence any, entries per day, average entry rating, label item presence); item presence from library picks, labels, tags and inherited effective values; the day rating mapped to 0, 2.5, 5, 7.5, 10; `skipped` entries excluded from counts.
- **Merged time:** overlapping ranges are merged before minutes are summed; duration-only children count inside their parent.
- **Saved-day semantics:** on a saved day, an empty yes/no qubit in an active trinket counts as No, no entries counts as 0, a number counts as 0 only with `zeroOnSavedDay`; everything else stays empty. Unsaved days make no absence claims. Practice and legacy days are included or excluded as the architecture says.
- Rebuild incrementally on writes; full rebuild on restore. Tests for every mapping and rule, including nesting, inheritance and merged time.

### 5.2 Insights engine
- Feed the existing engine (`src/core/engine/`) from the daily table so its tests (rank tests, weekday detrending, change points, lag 0 to 3, sessions, phrases, targets and the rest) keep working. Adapt `buildDailyMetricsTable` or add an adapter; keep the engine's statistics unchanged.
- Add the new candidates: **tag context** (rated tags with and without each context: other tags in the same text, the entry's other answers, parent entries, trinket; per-entry rows; minimum sample on each side; the same rank tests and multiple-comparison correction) and entry-level tests (entries per day, entry rating drivers).
- Keep scoring, the bar, rating and discarding of insights, and the worker. Update phrasing for the new objects.
- Tests with synthetic datasets that have a planted effect (the engine finds it) and a null dataset (the engine finds nothing beyond the expected false-discovery rate).

### 5.3 Dashboard and Explore
- Dashboard cards by qubit kind and category chips (Yes/No, Scale and number, Time, Text, Library by qubit, Library by item), search and star as today; polar clock and day lines from merged time; entries per day for repeating trinkets; a library-item history view listing every day, entry, tag and capture that mentions the item.
- Explore: any metric as outcome or factor (including entry counts, entry ratings and tag ratings), line or scatter, lag 0 to 3, chapter or custom range, save and pin to Home (up to 5). The Home carousel (chapter heatmap and pinned charts) and the calendar card layers return here.
- Dashboard rendering never changes stored data.

### 5.4 Search
- One index over entry labels, text answers, tags and aliases, trinket titles, captures (unfiled shown; filed originals grouped under their entry), voice transcripts, link titles and media captions. Stemming and small-typo tolerance. Choose a small, well-maintained library or write the index in-house; justify the choice in the phase report. Persist the index on the device and update it incrementally; rebuild on restore.
- Search UI in the Archive: results grouped by day, showing jar and trinket, with filters (tag, trinket, date range).
- Tests: stemming, typos, tags and aliases, filed vs unfiled captures, performance on a large synthetic dataset (several years of entries) kept within a stated budget.

### 5.5 trinket history and On this day
- trinket history screen (architecture section 7): from an trinket's menu, all past entries newest first with label, rating, date, filters by date range and tag.
- **On this day**: the same entries by month and day across earlier years, shown calmly on Home or in the Archive.

## Out of scope
Storybook and freezing new chapters.

## Tests and acceptance
- Planted-effect and null dataset tests pass; absence insights appear only for saved days.
- Search finds a remembered detail from a seeded multi-year dataset.
- Dashboard and Explore render every qubit kind.
- Lint, typecheck, unit and smoke tests green.

## Manual checks
1. With real data from a few weeks, check that insights read sensibly and that nothing claims absence on unsaved days.
2. Search for three half-remembered things from your own entries.
3. The dashboard stays quick on the phone.

## Release
Merge and tag **v3.2.0**.
