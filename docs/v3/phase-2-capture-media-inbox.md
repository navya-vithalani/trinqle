# Phase 2: Capture, media and Inbox

**Goal.** Quick capture of text, voice, photo and short video; a safe media store; the Inbox; filing, attaching and splitting; media qubits in entries; and a backup format that includes media.

**Depends on.** Phase 1. Reuse the v2.2 modules: `src/core/voice/`, `src/core/capture/`, the companion capture button, `PhotoViewer`, and the decisions in `docs/native-decisions.md`.

## Tasks

### 2.1 Media store
- `media` table plus files stored **outside** the database: on Android in app-private storage (Capacitor Filesystem, `media/<id>.<ext>`); on the web, blobs in a dedicated IndexedDB store.
- Photos compressed to a longest side of 1600 px (JPEG); thumbnails generated; videos capped at 20 seconds; audio recordings (Opus) capped at 5 minutes. Importing from the gallery is allowed for photos and videos (reject videos over 20 seconds with a clear message).
- Service API: `saveMedia`, `getMediaUrl` (revoke object URLs when done), `deleteMedia`, `usage()` (bytes by kind). Orphan detection for the health check.
- Unit tests with a fake file layer.

### 2.2 Captures
- `captures` and `captureLinks` repositories. A capture has a type (text, voice, photo, video), timestamp, logical date, label (auto or user), the original text or media, an optional transcript, and a status (`inbox`, `kept`, `filed`). The original text is immutable; only the label and status change.
- Auto labels: type and local time ('Voice note, 14:32').

### 2.3 Quick-capture button
- The quick-capture button is the **companion character button** from v2.2 (roaming, resting or plain, with its settings). Rewire its menu to the real capture flow: **Type**, **Voice**, **Photo**, **Video** (the temporary **Check** item goes; the diagnostics stay in Settings). It stays hidden on the lock screen and while a capture is open, and the deep link `trinqle://capture` opens the same menu.
- Type: text box and Save. Voice: record and stop (5 minute cap, warning at 4:30). Photo: camera or gallery. Video: record with a visible 20-second countdown, or import.
- After saving: one small sheet with an optional **label** field (blank means the auto label) and two buttons, **Review now** and **Later**. Later is the default. Capture ends in one tap.
- Capture must work offline and never depend on transcription finishing.

### 2.4 Voice transcription jobs
Voice captures are saved first. A background queue transcribes them with the v2.2 provider chain (online first if enabled, then offline). Failures never show an error screen; jobs retry later (on app open, when the network returns, when the model is downloaded). The audio is kept as the original. The transcript is editable text stored on the capture.

### 2.5 Inbox and review
- Home shows a banner while captures are waiting (count, tap opens the Inbox). The Inbox lists captures newest first.
- Capture detail: play or view, edit the label, edit the transcript, and actions:
  - **File as new entry**: choose an trinket; the entry is created for the capture's date and the capture is attached to it (a `captureLinks` row). Offer **Use text** to copy the text into a chosen text qubit (`usedAnswerId`).
  - **Attach to existing entry**: choose an entry (today first, other days available).
  - **Split**: select part of the text and make that selection its own entry in any trinket; the link stores the `range`; the rest stays.
  - **Keep as is**: status `kept`. A capture is a complete record even if never filed.
  - Delete (soft delete, then **Empty trash** in Settings for a hard delete of text and files).
- Filing never changes or removes the original. A capture appears on its entry as an **attachment with its own label**.
- Build the shared **range selection** component here: tap a word, tap a second word to select everything between; no cursor; used by Split now and by tagging in phase 4.

### 2.6 Media qubits
Widgets for photo (up to `max`), video and voice qubits in entries: capture or pick, preview, delete. Answers store `{ mediaIds }`. Photos reuse the `PhotoViewer`.

### 2.7 Backup v5
- One ZIP: `data/` with one JSON file per table and `media/` with files named by id, plus a format version. Two kinds: **Data backup** (no media; small; used for scheduled automatic backups) and **Full backup** (with media; on demand). Derived data is never included. Device-local settings (such as the API key) are excluded.
- Restore with validation (a v2 backup is rejected with a clear message pointing to the chapter ZIP route). Handle missing media files gracefully.
- Update the health check for orphan entries, answers, captures, links and media, and for media files missing on disk.
- Update the existing backup reminders and Android automatic backups to use data backups.

## Out of scope
Tags, Day Review, analysis, Storybook.

## Tests and acceptance
- Captures of every type save offline, auto-label, and survive an app restart.
- Filing, attaching and splitting produce the right entries and links; the original capture is unchanged (tests).
- A backup then restore reproduces the data and media byte for byte (test with fake files).
- Transcription queue tests (retry, provider fallback, no error UI).
- Lint, typecheck, unit and smoke tests green.

## Manual checks (on a real APK; this phase needs a tagged build, so batch the checks)
1. Two-tap capture of each type; check the sheet and Review now / Later flow with one hand.
2. Voice capture offline then online; the transcript appears later without errors.
3. Photo and 20-second video from the camera and from the gallery.
4. File, attach and split from the Inbox; open the entry and see the attachments.
5. Full backup, wipe data, restore; media is back.
6. Storage use looks sane after ten captures.
