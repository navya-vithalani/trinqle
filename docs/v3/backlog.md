# v3 backlog

Items deliberately left out of v3 (the general backlog is `docs/backlog.md` on `main`). None is needed for the daily loop; most are cheap on top of v3.

## Parked ideas (with detail)

### Threads (phase 8, details to be decided)

**What it is.** Many things in a life do not fit a day: a song heard once in a reel that takes weeks to track down, a trip being planned, a long project with milestones. A **thread** is a long-running item that collects related captures and entries over days, weeks or months, and shows how it progressed.

**Example.** A person hears a few seconds of a song in a reel and does not save it. Weeks later the tune is stuck in their head; over more weeks they recall a few lyrics, search, and find the song, but it is not released yet. Months later the song appears in another reel, released, and the person adds it to a playlist. Each step is a small moment on a different day. Together they are one story, and nothing in the day-based model joins them.

**Likely shape (not decided).**

- A thread has a title, a kind (side quest or project), a status (open, found or done, dropped), a start date and an optional end date.
- Captures and entries can be linked to a thread (many to many). A link can be marked as a milestone. A new table plus a link table; nothing existing changes, so it is additive.
- A thread page shows its linked captures and entries in date order, with milestones highlighted and the days between them visible.
- Day Review and the structuring screen offer "Add to thread" next to Make entry.
- Insights could use threads as a driver ("weeks with an active quest") and show how long threads stay open. Exact analysis is undecided.
- Search results can include threads.

**Open questions.** How a thread is started (from a capture, from the Home screen, or both), whether milestones are a separate record or a flag on a link, how threads appear in Day Review, the Storybook and the calendar, whether projects need progress or just status, and what the Home screen shows for open threads.

**When.** Phase 8, after phase 7. Before building it, `phase-8-threads.md` must be replaced with the decided design. Nothing in phases 1 to 7 depends on threads.

### Rolling windows for insights

Day stays the unit of analysis, but some questions are about longer spans ("does a week of poor sleep change my mood?"). A cheap way is rolling-window drivers derived from the daily facts: the last 7 days' average or total of a metric, compared with a later day's outcome. Weekly entries (a weekly review) already work as normal entries on a date. Needs a design for how windows appear in Explore and in the insights list.

### Voice transcription of recorded captures

Tried Whisper (base.en, offline) and Deepgram Nova (online); neither reached the quality wanted, so everything was removed in v2.2. Android device speech is used for dictation only and does not add punctuation. If revisited: transcribing a saved audio file is a different problem from live dictation (it needs a file pipeline, a model and a background queue), the `transcript` field on captures already exists for it, and the transcript must stay editable. Also try the Android 13+ formatting option on dictation (`RecognizerIntent.EXTRA_ENABLE_FORMATTING`) to get punctuation; it depends on the device's recognizer.

### Required trinkets and "Nothing today"

Dropped from v3 because blocking Save day felt wrong. If wanted later, add an optional `required` field on trinkets (old rows simply lack it, no data migration) and design a soft version: for example, list required trinkets first in the empty-trinkets step with a nudge, never as a block.

### Apply auto-tags to existing text

Auto-tagging applies when text is saved and is not retroactive (adding an alias does not change old text). An explicit "apply to the open chapter" action in the library manager could do it on request.

### Password-encrypted backups

Backup ZIPs are plain files, and people often keep them in cloud storage. An optional password (encrypted ZIP or a simple encrypted container) would protect them. Needs a decision on the format and on what happens if the password is lost.

### Meaning-based search

Searching by meaning (not just words) would need an on-device model. Park it together with voice transcription.

## Other items

- **v2 Full Backup importer:** read a v2 Full Backup (`formatVersion 4`) and map it into the v3 model (sections to jars, questions to trinkets, parts to qubits, answers renamed, entries derived from answer instances, time parts converted, Markdown text cleaned). Do it as an importer into the new database, not as an in-place Dexie upgrade, so the old data stays safe and the import can be repeated and tested offline. Decisions needed first: Markdown handling, whether migrated days count as saved, QOTD conversion.
- **Custom trinkets with a rotating label from a user's own prompt bank** (like QOTD, but user-made). Needs a user-defined `auto` label source.
- **Importable presets.** Today presets are built in only.
- **Library trees** (items nested inside an item, for example Food, Dinner, Pasta) with an optional `parentItemId`.
- **Live start/stop moments** with a timer, if it turns out to be wanted.
- **Tap the quick-capture button to repeat the last capture type, long press for the menu.**
- **Trim or compress video** beyond the 20-second cap.
- **Reconcile chart colours with library colours** when custom chart colours are built.
- **Adaptive cycle model:** see `docs/backlog.md` on `main`. After v3.
- **Modules from other apps:** long term, data from other apps (fitness, finances) flowing in through installable modules. Not part of v3; do not build a plugin framework now.
