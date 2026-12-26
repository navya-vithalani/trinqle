# Trinqle Parked Ideas & Backlog

Items deliberately left out of v3.0.0 so no idea is lost. None is required for the core daily journaling loop. Do not build any item here without an approved spec.

Each idea notes its impact on stored data:
- **Additive**: adds optional fields, tables, or screens without changing existing history.
- **Schema**: requires a new IndexedDB version and data migration when built.
- **None**: presentation or read-time logic only.

---

## 1. Future Product & UX Backlog

### Threads — Phase 8 (Additive, design undecided)
Long-running side quests and projects that collect related captures and entries across days, weeks, or months and show progression.
- **Likely shape:** `{ id, title, kind ('side_quest' | 'project'), status ('open' | 'done' | 'dropped'), startDate, endDate? }`, plus a many-to-many link table connecting captures and entries with optional milestone flags.
- **Workflow & surfaces:** Thread timeline view (milestones highlighted with elapsed days between them), "Add to thread" beside "Make entry" on Day Review and capture structuring, thread-based insight drivers, and Archive search support.
- **Design guardrail:** Existing `entryLinks` and capture IDs stay stable and general so historical entries can be attached once designed. Do not implement before finalizing open questions (entry point, milestone representation, Storybook/calendar presentation, Home surface).

### Adaptive cycle model (None)
Replace the fixed 28-day / 5-day vs observed-average formula with one continuous blended model across Calendar, Banner, and Cycle screen:
- Blend prior `(28d, 5d)` using `weight = min(1, validCompletedCycles / 8)`.
- Display an `"Adapted to you: X%"` badge (`0%` -> `100%`), replace the `"Observing"` state with explicit estimate labels, and show expected phase ranges for irregular cycles instead of hiding phases.

### Motion setting (None)
Independent `Motion` preference (`Full | Reduced | Off`) applied globally across animations, respected alongside OS `prefers-reduced-motion`.

### More fun onboarding (None, depends on Motion setting)
Staggered card entrances, gentle parallax/floating shapes, reactive companion poses per onboarding card, and celebratory completion micro-interactions—all degrading gracefully under `Reduced` / `Off` motion while keeping the flow, Skip, Settings Guide replay, and Restore shortcuts unchanged.

### Custom chart colours (Additive)
Allow assigning an explicit colour per qubit (and optionally per library item) updated in place on the structure record without creating a new version:
- **Studio & quick edit:** Swatch + custom picker + `Automatic` reset inside Qubit settings and by tapping chart legend entries (Day Lines, Polar Clock, Time-range, Dashboard/Explore, Storybook picks).
- **Rules:** Contrast check warning against active theme backgrounds; survives Studio JSON round-trips and Backup ZIPs; closed chapters keep the colours frozen at close time.
- **Follow-up:** Reconcile chart colours with library colours when both apply.

### Optional Day Review mode (Additive / None)
Allow turning off the nightly Day Review workflow in Settings for users who prefer lightweight ad-hoc logging without unreviewed-day prompts or save-day completion loops.

### Optional / open-ended Chapters mode (Additive / Schema)
Allow continuous journaling without fixed 20–45 day Chapters or forced Closing Ceremonies, with Storybooks generated on demand for any user-selected date range.

---

## 2. Data Model, Libraries & Capture Enhancements

- **Richer libraries (Additive):** Per-library custom properties (reusing qubit kinds such as Choice, Date, Text) stored on `Item` values so Libraries act as structured collections (people, places, foods) without splitting items across multiple libraries.
- **Undated life-database items (Additive / Design):** Support long-lived undated spaces (idea banks, brainstorming boards, spatial vision boards) without forcing a calendar date while keeping journal-specific naming out of the base schema.
- **Library trees (Additive):** Nested hierarchical items (`parentItemId`, e.g., `Food -> Dinner -> Pasta`).
- **Threads / interim workaround:** Tagging quests inside a Library already works today without Threads.
- **Voice transcription & dictation formatting (Additive):**
  - On-device Whisper (`base.en`) and online Deepgram Nova were removed in v2.2 due to accuracy issues; Trinqle uses Android/browser device dictation only (`transcript` field remains manually editable).
  - If revisited: evaluate cloud transcription (e.g., Gemini Flash audio transcription with explicit opt-in, API key storage, offline queuing, and updated privacy copy) or on-device speech improvements, plus Android 13+ `RecognizerIntent.EXTRA_ENABLE_FORMATTING` for dictation punctuation.
- **Quick-capture workflows (Additive / None):**
  - Optional tap-to-repeat last capture type vs long-press for radial menu.
  - Optional live start/stop timer moments.
  - Video trimming/compression tools (beyond the current 30s recording cap).
- **Apply auto-tags to existing text (None):** Explicit on-demand `"Apply to open chapter"` action in Library Manager (auto-tagging remains non-retroactive by default).
- **Optional "expected shape" on time qubits (Additive):** Per-qubit setting (`Either` | `Point` | `Range`) so Day Review can flag open-ended Ranges missing an end time.
- **Choice qubit extensions (Additive / None):**
  - Circular segmented dial layout (`ChoiceGroupDisplay` extends `'row'`).
  - Per-option tracking targets, group-level share breakdown charts (e.g., study time share by subject), and raising the `8`-option ceiling if needed.
- **Custom prompt-bank trinkets & importable presets (Additive):** User-managed rotating `auto` prompt banks (similar to QOTD) and shareable Gallery preset packs.
- **Required trinkets soft nudge (Additive):** Optional `required` flag on trinkets that orders them first in Day Review's Empty Trinkets step as a soft reminder (never blocking `Save day`).
- **Piqsie companion & stage redesign (None):** Fresh art pass for the 7 companion sprites and textured stages.
- **Themed built-in keyboard (None):** Optional in-app styled keyboard visual overlay.

---

## 3. Analytics, Insights & Time Zones

- **Tag & item context insights (Additive):** Per-entry statistical comparisons for rated tags/items across co-occurring tags, sibling answers, parent entries, and trinkets.
- **Entry-level insight tests (Additive):** Drivers behind per-day entry counts and individual entry ratings.
- **Curious tier (Additive):** Lower-sureness surprising associations surfaced in a dedicated, clearly separated section (`tier: 'curious'` already reserved on types and excluded in v3.0.0) with rating/discard support.
- **Rolling windows for insights (Additive):** 7-day rolling averages/totals as lag drivers (e.g., week-long sleep deficit vs mood).
- **Gap-based & continuity insights (None):** Derived inter-entry elapsed gap metrics using `TimeValue` and `entries.at` (e.g., interval between last meal and sleep onset).
- **Dashboard & Archive extras (None):** Standalone Average-by-Weekday metric chart, unified Library-item history view (already partially surfaced in Archive/Dashboard), `On this day` yearly resurfacing, `Photos of the month` Storybook section, dedicated QOTD Archive carousel, and optional **QOTD Storybook pages** (QOTD ships solely as a Studio Gallery preset in v3.0.0; dead `entry.qotd` HTML/print code was removed pending an explicit dedicated section design).
- **Custom Calendar dot layers (None):** Dedicated quick-toggle layer highlighting entries of a chosen trinket directly on Calendar cells.
- **Movable day break in HTML Storybook (None):** Interactive reader control shifting the Day Lines break (e.g., 9 PM–9 PM) using stored local wall-clock intervals.
- **Time zones (Additive):** Optional `tz` per entry/capture for cross-timezone travel continuity (wall-clock `YYYY-MM-DDTHH:mm` chosen for v3.0.0; timezone reconciliation deferred until needed).

---

## 4. Storage, Native Android & Integrations

- **Password-encrypted backups (Additive):** Optional passphrase encryption for exported Full/Data Backup ZIPs stored in user cloud folders (note: v3.0.0 device PIN lock only gates the local app UI and keeps `pinHash`/`pinSalt` on-device without encrypting backup ZIPs; shipping encrypted exports requires a versioned container format and explicit key-loss warnings).
- **Legacy v2 Full Backup importer (Additive):** Standalone non-destructive importer converting v2 `formatVersion: 4` full backups into `trinqle-v3` (low priority unless needed alongside v2 Chapter ZIP import).
- **Meaning-based semantic search (Additive):** On-device embedding search (parked alongside offline ML models).
- **Android capture shortcuts & overlay — Phase 7 follow-ups (Additive, native Kotlin):**
  - Direct capture deep links (`trinqle://capture/text`, `/voice`, `/media`) extending `trinqle://capture`.
  - Optional ongoing shade notification with `Type | Voice | Media` actions + Settings toggle, Android App Shortcuts on launcher long-press, Quick Settings tile, and optionally showing Inbox badge count in the 2x2 Widget via `WidgetBridge`.
  - Always-available system overlay floating capture button (`SYSTEM_ALERT_WINDOW` + foreground service) deferred until Phase 7 shortcuts are evaluated on hardware.
- **External app modules (Additive):** Importer pipeline reusing `Entry.source` + `[source+externalId]` indexes without adding a premature plugin framework before a concrete second source exists.

---

## 5. Rejected Decisions for v3.0.0 (Recorded Rationale)

- **Jar-level repeating form submissions & Check-in trinkets in pins / "Add inside":** Rejected because Check-in jars store individual entry rows rather than single bundle entities; keeping Check-in trinkets excluded preserves clean `entryId` ownership and nesting invariants.
- **Per-trinket custom colour picker:** Replaced by inheriting the parent Jar colour paired with 16 distinct Trinket SVG shapes.
- **Per-visit `Tiles | Form` layout toggle inside Jars:** Replaced by permanent per-jar `layout` (`'tiles'` Moments vs `'form'` Check-in).
- **Auto-transcribing recorded Voice captures via bundled Whisper/cloud:** Removed in v2.2; device dictation and editable transcripts cover voice text cleanly without large weights or network dependencies.
