# Trinqle parked ideas

**Do not build anything in this file as part of v3.0.0.** It exists so no idea is lost. `release-plan.md` is the only list of work for v3.0.0.

Each item is tagged with its effect on stored data:

- **Additive**: can be built any time without changing existing data (new optional fields, new tables, new screens).
- **Schema**: needs a new database version and a migration when built.
- **None**: presentation only.

When an item is promoted to real work, write its design as a short spec (like the steps in `release-plan.md`) before the agent starts.

---

## 1. Ideas from the planning discussions

### Richer libraries (Additive)
Libraries should become a living, growing collection of things (people in my life, places I've been, foods I like), not just a dropdown. The maintainer wants to classify items (friends, family, acquaintances) and describe them with extra information, in a general way that works for any kind of library. Not yet decided what exactly is wanted.

Direction to evaluate: per-library **item properties**, defined per library and reusing the qubit kinds (a choice for "Relationship", a date for "Birthday", text for "Notes"). Items would hold the values. Needs a design before any build. Avoid splitting one set of people across several libraries as a workaround; the same name in two libraries is left untagged.

### Threads (Additive)
Long-running side quests and projects that collect related captures and entries across days, with milestones (see section 4 for the earlier design notes). The maintainer considers this a major feature and wants to design how it works properly after a month of real use. It is additive: a new table plus a link table, and old entries can be linked afterwards, so nothing is lost by waiting. Until then, the pattern `entryLinks` and capture links must stay general and ids stable.

Interim workaround: a library of quests, tagged in entries.

### Gemini Flash voice transcription (Additive)
Send a saved voice capture to the Gemini Flash API and get back a transcript with punctuation, because on-device transcription is not good enough. The `transcript` field on captures already exists; the transcript must stay editable. **This reverses the current "no AI or cloud features" rule**, so before building: decide opt-in per capture or a global switch, what is sent, how the API key is held, what happens offline, and update the privacy text in the app and the docs. See also "Voice transcription" in section 5.

### Gap-based and continuity insights (None, after A1)
Time is continuous. Insights should understand the gaps between different activities ("you usually fall asleep about 3 hours after your last meal"; "this entry usually follows that one by 2 hours"). The data needed is in v3.0.0: absolute times and the derived `entries.at`. Entries without a time qubit have no event time. Design the gap metrics, how they appear in the insights list and Explore, and how entries without times are treated.

### Movable day break in the web Storybook (None, after A1)
For the HTML Storybook, let the reader move where the day breaks on the day lines (for example 9 PM to 9 PM instead of 3 AM to 3 AM) to see activities continuously. Possible because times are absolute. The HTML export must carry the absolute intervals.

### Optional "expected shape" on time qubits (Additive)
A per-qubit setting: Either (default), Point, or Range. With Range, Day Review lists entries that have a start but no end ("End missing"). Solves the ambiguity between an intentional point and a forgotten end.

### Circular layout for choice questions (None)
The choice question's `display` field is reserved; only the row layout is built. Add a circle divided into segments.

### Choice questions: more (Additive)
Per-option targets; group-level analysis such as "share of study time by subject"; more than 8 options if it turns out to be needed.

### Themed built-in keyboard (None)
A keyboard styled to the app's theme instead of the device keyboard. Cosmetic.

### Time zones (Additive)
Times are local wall-clock with no zone, and the logical day follows the device's zone. For travel, add an optional `tz` on entries and captures at creation. Decide how days and gaps behave across zones before building. The maintainer will deal with this before travelling out of the current zone.

### Other apps and modules (Additive)
Data from other apps (fitness, finances, and more) flowing into one place. v3.0.0 only reserves optional `source` and `externalId` on entries (indexed). Needs: an import contract, idempotent re-import, how imported records map to jars and trinkets, and a decision on the plugin question. Do not build a plugin framework before there is a real second use.

### Wider uses of the data model (design work)
The maintainer wants the app to work as a flexible life database beyond journaling: tracking, travel documentation, an idea bank, brainstorming, vision boards. Notes from the review:

- The structure layer (jars, trinkets, qubits, libraries) is general.
- Every entry belongs to a date, and chapters and facts hang off dates. Undated things (an idea bank, a collection) need a long-lived object that is not a day. Threads are the natural first step.
- Whiteboards and vision boards need spatial layout, which this model does not have.
- Chapters, the Storybook and the insights engine are journal-specific presentation and analysis layers.

Keep journal-specific words out of the stored schema.

### Piqsie companion and character stage redesign (None)
The companion character and its stage look dated and awkward to the maintainer and should be redesigned. Not important for daily use, so it waits. Related: the "More fun onboarding" and Motion setting items in section 6.

### Always-available floating capture button (Additive, native Android work)
A button that stays on screen over other apps, even when Trinqle is closed, and opens the quick capture menu. Assessment (general Android knowledge, not yet tried in this project):

- It needs a custom native plugin (Kotlin) because Capacitor has no overlay feature.
- The user must grant the special "Display over other apps" permission.
- It needs a foreground service with a persistent notification so Android keeps it alive.
- Some phone makers' battery managers kill it or restrict overlays; it needs testing on the real phone.
- It must respect the PIN lock (open the capture after unlock) and open `trinqle://capture`.
- Effort: medium to large, much more than the Phase 7 options, which cover most of the need without an overlay: the home screen widget, the optional ongoing notification with Type, Voice and Media actions, and launcher shortcuts. A Quick Settings tile (pull-down shade button) is another small option worth adding to Phase 7.

Recommendation: build the Phase 7 options first and decide on the overlay after living with them.

### Rejected for v3.0.0 (considered, not planned)
- **Jar-level repeats and a Check-in jar acting as a single entity in "Add inside".** Nothing in the data model represents one form submission, so it would need a new grouping record. Check-in trinkets are simply excluded from pins and "Add inside".
- **Per-trinket colour.** Replaced by inheriting the jar colour and more shapes.
- **A per-jar toggle between tiles and form at runtime.** Replaced by fixed jar kinds.

### UI and cosmetic items the maintainer will raise directly
Handled directly with the agent or added to Section U of the plan; listed here only so they are not forgotten: font updates, further visual polish of the dial, themes.

---

## 2. Phase 5 leftovers (analysis, search and history)

- **Tag and item context insights (Additive).** Rated tags and library items with and without each context (other tags in the same text, the entry's other answers, parent entries, trinket); per-entry rows; minimum sample on each side; the same rank tests and multiple-comparison correction; how often an item occurs and where.
- **Entry-level tests (Additive).** Entries per day, entry rating drivers.
- **"Curious" tier (Additive).** Unusual associations that pass a lower sureness bar, shown in their own clearly labelled section ("possible coincidences"), never mixed into the main insights, ordered by how surprising they are; can be rated and discarded like any insight.
- **Rolling windows for insights (Additive).** Drivers such as "the last 7 days' average of a metric" compared with a later day's outcome (for example "does a week of poor sleep change my mood?"). Needs a design for how windows appear in Explore and the insights list.
- **Explore (None).** Any metric as outcome or factor (including entry counts, entry ratings and tag ratings), line or scatter, lag 0 to 3, chapter or custom range, save charts and pin to Home.
- **Average by weekday chart (None).** For any metric, which weekday runs high or low.
- **Library-item history view (None).** Every day, entry, tag and capture that mentions an item.
- **On this day (None).** Entries by month and day across earlier years, shown calmly on Home or in the Archive.

## 3. Phase 6 leftovers (Archive and Storybook)

- **Photos of the month** section in the Storybook.
- **Photos carousel** in the Archive (all photos and video stills from entries and captures, using the `PhotoViewer`).
- **QOTD carousel** in the Archive (from entries of the QOTD trinket).
- **Custom calendar layers**: any qubit flagged `showInCalendar`, or a dot for entries of a chosen trinket.
- New themes, and anything else the maintainer wants in the book after using it for a chapter.

## 4. Phase 7: Android shortcuts (Additive)

Finish capture without opening the app first. Builds on the widget and the `trinqle://capture` deep link that exist from v2.2. Needs a real phone to test.

- **Deep links.** `trinqle://capture` (opens the menu) and direct links `/text`, `/voice`, `/media`. Unit-test routing; cold and warm start; with the PIN lock on, open the capture after unlock.
- **Widget.** Keep the 2x2 companion widget; point its button to `trinqle://capture`; optionally show the Inbox count in the greeting line through the existing `WidgetBridge`.
- **Notification shortcut.** An optional ongoing notification (off by default, toggle in Settings) with Type, Voice and Media actions.
- **Launcher shortcuts.** Long press on the app icon for Type, Voice and Media capture.
- **Settings card** for the notification shortcut with short widget instructions.
- Out of scope there: starting and stopping live moments, dictation inside the widget, resizable widgets.

## 5. Phase 8 and older backlog

### Threads: earlier design notes
A thread is a long-running item that collects related captures and entries over days, weeks or months and shows how it progressed. Example: a song heard in a reel, half remembered over weeks, found, not yet released, later released and added to a playlist: each step is a small moment on a different day, together one story.

Likely shape (not decided): a title, a kind (side quest or project), a status (open, found or done, dropped), a start date and an optional end date. Captures and entries can be linked to a thread (many to many), and a link can be a milestone. A thread page shows linked items in date order with milestones highlighted and the days between them visible. Day Review and the structuring screen offer "Add to thread" next to Make entry. Insights could use threads as a driver ("weeks with an active quest"). Search results can include threads.

Open questions: how a thread starts (from a capture, from Home, or both); whether milestones are a separate record or a flag on a link; how threads appear in Day Review, the Storybook and the calendar; whether projects need progress or just status; what Home shows for open threads.

### Voice transcription
Whisper (offline) and Deepgram were tried in v2 and removed for quality. Android device speech is used for dictation only and does not add punctuation. Transcribing a saved audio file is a different problem from live dictation (file pipeline, model, background queue). Also try the Android 13+ formatting option for dictation (`RecognizerIntent.EXTRA_ENABLE_FORMATTING`) to get punctuation; it depends on the device's recognizer. See also Gemini Flash in section 1.

### Other backlog items
- **Required trinkets and "Nothing today" (Additive).** Dropped because blocking Save day felt wrong. If wanted: an optional `required` field on trinkets and a soft nudge in the empty-trinkets step, never a block.
- **Apply auto-tags to existing text (None).** Auto-tagging is not retroactive. An explicit "apply to the open chapter" action in the library manager.
- **Password-encrypted backups (Additive).** Backup ZIPs are plain files and are often kept in cloud storage. An optional password (encrypted ZIP or container). Needs a format decision and a plan for a lost password. Worth raising in priority once real data exists.
- **Meaning-based search.** Needs an on-device model. Park with voice transcription.
- **v2 Full Backup importer (Additive).** Read a v2 Full Backup (`formatVersion 4`) into the v3 model. The maintainer has no v2 data to bring over, so low priority.
- **Custom trinkets with a rotating label from a user's own prompt bank** (like QOTD, user-made). Needs a user-defined `auto` label source.
- **Importable presets.** Presets are built in only today.
- **Library trees (Additive).** Items nested inside an item (Food, Dinner, Pasta) with an optional `parentItemId`.
- **Live start/stop moments with a timer**, if wanted.
- **Quick-capture button:** tap to repeat the last capture type, long press for the menu.
- **Trim or compress video** beyond the 20-second cap.
- **Reconcile chart colours with library colours** when custom chart colours are built.

## 6. Items from `docs/backlog.md`

- **Triangles scale (7 steps).** A seven-step pill from two down-triangles through a neutral centre to two up-triangles, starting empty; stored as level 1 to 7 and normalised to 0 to 10 for charts; replaces Faces with an automatic migration of answers and targets; full details are in `docs/backlog.md` and should be kept there.
- **Adaptive cycle model.** One cycle model for the calendar, banner and Cycle page, starting from a 28-day cycle and 5-day period and adapting as cycles are logged (weight = min(1, cycles / 8)), an "Adapted to you" indicator, ranges for irregular cycles, and the "Observing" state removed.
- **Motion setting.** Full, Reduced, Off, independent of the theme and respecting the device preference.
- **More fun onboarding.** Livelier cards and animation; depends on the Motion setting.
- **Custom chart colours.** Per-qubit chart colour with a contrast warning, quick edit from chart legends, included in exports and backups.

Keep `docs/backlog.md` as the home of those five (it has the full text); this list is only a pointer.
