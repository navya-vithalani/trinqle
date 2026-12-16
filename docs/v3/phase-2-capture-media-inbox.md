# Phase 2: Capture, media and Inbox

**Goal.** Quick capture of text, voice, photo and short video; a safe media store; the Inbox and the **structuring screen** (turning a ramble into entries, with nesting); media qubits in entries; a backup format that includes media; and safety snapshots.

**Depends on.** Phase 1. Reuse the v2.2 modules: `src/core/voice/` (dictation only), `src/core/capture/`, the companion capture button, `PhotoViewer`, and the decisions in `docs/native-decisions.md`.

## Tasks

### 2.1 Media store
- `media` table plus files stored **outside** the database: on Android in app-private storage (Capacitor Filesystem, `media/<id>.<ext>`); on the web, blobs in a dedicated IndexedDB store.
- Photos compressed to a longest side of 1600 px (JPEG); thumbnails generated; videos capped at 30 seconds; audio recordings (Opus) capped at 5 minutes. Importing from the gallery is allowed for photos and videos (reject videos over 30 seconds with a clear message).
- Service API: `saveMedia`, `getMediaUrl` (revoke object URLs when done), `deleteMedia`, `usage()` (bytes by kind). Orphan detection for the health check.
- Unit tests with a fake file layer.

### 2.2 Captures
- `captures` and `captureLinks` repositories. A capture has a type (text, voice, photo, video), timestamp, logical date, label (auto or user, with `labelAuto` telling which), the original text or media, an optional user-written `transcript`, and a status (`inbox`, `kept`, `filed`). The original text is immutable; only the label, the transcript and the status change.
- Auto labels: type and local time ('Voice note, 14:32').
- A filed capture whose last link disappears (its entry was deleted) returns to the Inbox; a `kept` capture stays kept. Deleting a capture removes only its links, never the entries made from it.

### 2.3 Quick-capture button
- The quick-capture button is the **companion character button** from v2.2 (roaming, resting or plain, with its settings). Tapping it opens a radial menu with three fixed options, **Type**, **Voice** and **Media**, followed by up to three **pinned trinkets** (a trinket's *Show in quick capture* setting, at most three). The temporary **Check** item goes; the diagnostics stay in Settings. The button stays hidden on the lock screen and while a capture is open, and the deep link `trinqle://capture` opens the same menu.
- **Pinned trinkets:** pinned trinkets follow their own `showWhen` (and their jar's `showWhen`) and are omitted from the quick-capture menu while inactive. A pinned sphere shows the trinket's icon and a short title. Tapping it opens today's new entry of that trinket directly; for a trinket that does not repeat and already has an entry today, it opens that entry. No capture is created.
- **Radial menu look.** Separate spheres (shaped to the theme; with more than four they arrange in two arcs) animate out of the companion button, each with its icon, and the rest of the app dims behind them. Because the button roams, the spheres fan out away from the nearest screen edge so they never leave the screen. Back or a tap outside closes it. Reduced motion replaces the animation with a simple fade. Every sphere has an accessible label and a large tap target.
- **Type:** text box and Save. **Voice:** record and stop (5 minute cap, warning at 4:30). **Media:** opens the camera screen from v2.2 (tap for a photo, hold for a video with a visible 30-second countdown) with a gallery picker for photos and videos. The result is saved as a photo capture or a video capture.
- After saving (capture written immediately): one small sheet with an optional **label** field (blank means the auto label) and two buttons, **Review now** and **Later**. Later (or dismissing the sheet) keeps the capture in the Inbox. **Review now** opens the structuring screen (2.5).
- Capture must work offline and never depend on anything finishing in the background.

### 2.4 Voice captures (no automatic transcription)
Voice captures are recorded, kept as audio (the original) and shown with a player. They are **not** transcribed automatically: transcription was tried (Whisper, Deepgram) and removed because the quality was not good enough (see `backlog.md`). The `transcript` field exists so the user can type or dictate a text version of a voice capture by hand (Android device speech dictation, which adds no punctuation); once it has text, the capture behaves like a text capture for filing, tagging and search. Do not add a transcription queue, providers or model downloads.

### 2.5 Inbox and the structuring screen
- Home shows a banner while captures are waiting (count, tap opens the Inbox). The Inbox lists captures newest first. Opening a capture, from the Inbox or through **Review now**, opens the **structuring screen**: one screen for the capture text (or the media with its text version), its actions and the entries made from it.
- **File as** creates an entry from the whole capture: choose a trinket, and optionally **inside** an existing entry of that day. The capture is attached to the new entry with a link without a range (the capture's **primary link**). Offer **Use text** to copy the text into a chosen text qubit, and **Use media** (photo and video captures) to place the photo or video into a chosen photo or video qubit (`usedAnswerId`; the media file is shared, not copied, and is deleted only when no capture or answer references it). If the capture has a label the user wrote, it pre-fills the entry's label.
- **Make entry** works on a selection: select part of the text (range selection, below), choose a trinket, and a new entry is created with a link that stores the `range`. Where it goes: **inside the entry the capture was filed as**, when there is one (so a capture filed as a Moment can have a Meal and a Conversation made from its sentences, as children of that Moment); otherwise the user is asked for a parent (an entry of that day) or none (a top-level entry). A parent already at depth 3 cannot take a child; the choice is disabled with a short reason. Children inherit place and time through the normal inheritance (architecture 3.5). The original capture is never changed.
- The text shows the ranges that already became entries as coloured brackets, each labelled with its trinket, so it is clear which part became what. Tapping a bracket opens that entry.
- If entries were already made from the capture before it was filed (phase 4 shortcuts can do this), **File as** offers to move them inside the new entry (default on). Any that would end up deeper than depth 3 stay where they are.
- **Attach to existing entry**: choose an entry (today first, other days available), no range.
- **Keep as is**: status `kept`. A capture is a complete record even if never filed. A capture can exist forever without any entry.
- Edit the label and the text version; delete (soft delete, then **Empty trash** in Settings for a hard delete of text and files; check `answers` as well as `captures` before deleting a `media` file).
- Filing never changes or removes the original. A capture appears on its entry as an **attachment with its own label**.
- Build the shared **range selection** component here: tap a word, tap a second word to select everything between; no cursor; used by Make entry now and by tagging in phase 4. Phase 4 adds tags on top of this same screen; this phase must already deliver the whole ramble-to-structure loop without tags.

### 2.6 Media qubits
Widgets for photo (up to `max`), video and voice qubits in entries: capture or pick, preview, delete. Answers store `{ mediaIds }`. Photos reuse the `PhotoViewer`.

### 2.7 Backup v5
- One ZIP: `data/` with one JSON file per table and `media/` with files named by id, plus a format version. Two kinds: **Data backup** (no media; small; used for scheduled automatic backups) and **Full backup** (with media; on demand). Derived data is never included. Device-local settings are excluded.
- Restore with validation (a v2 backup is rejected with a clear message pointing to the chapter ZIP route). Handle missing media files gracefully.
- Update the health check for orphan entries, answers, captures, links and media, and for media files missing on disk.
- Update the existing backup reminders and Android automatic backups to use data backups.

### 2.8 Safety snapshots
Keep the v2.2 snapshot mechanism (`src/core/snapshots.ts` and `trinqle_snapshots_db`, tagging v3 snapshots with format metadata so they stay distinct from v2 snapshots, the weekly rolling snapshots and the snapshots taken before destructive actions such as import-replace, delete-all, chapter close and health-check fixes) and point it at the new tables. Snapshots hold data only, not media files. A destructive action never runs before its snapshot is written. Unit tests for the new tables.

## Out of scope
Tags (auto-tagging and Tag mode), Day Review, analysis, Storybook, automatic transcription.

## Tests and acceptance
- Captures of every type save offline, auto-label, and survive an app restart.
- Filing, attaching and Make entry produce the right entries and links; the original capture is unchanged (tests).
- A capture filed as one entry, then two selections made into entries, gives two children of that entry, each linked with its range; a depth-3 parent refuses a child; a capture left unfiled can still have entries made from it, asking for the parent.
- A backup then restore reproduces the data and media byte for byte (test with fake files).
- A snapshot exists before each destructive action (tests).
- The radial menu stays on screen for a button in each corner and edge, including with six spheres (component test or Playwright check).
- Deleting a filed entry returns its capture to the Inbox; deleting a capture leaves the entries made from it.
- Lint, typecheck, unit and smoke tests green.

## Manual checks (on a real APK; this phase needs a tagged build, so batch the checks)
1. Two-tap capture of each type; check the radial menu, the label sheet and Review now / Later flow with one hand, with the button roaming near each edge.
2. Photo and 30-second video from the camera and from the gallery.
3. Ramble a paragraph, Review now: file it as a Moment, make a Meal and a Conversation from two sentences, open the Moment and see the children and the attachment.
4. A voice capture plays back; type a text version and file it.
5. Full backup, wipe data, restore; media is back.
6. Storage use looks sane after ten captures.
