# Trinqle v3 architecture

This is the source of truth for v3: vocabulary, data model, behaviour, the Studio import file, and the rules the phase files build on. If a phase file disagrees with this document, this document wins; fix the phase file.

**Vocabulary mapping (v2 name to v3 name).** Used only by the legacy chapter importer and old documents.

| v2 | v3 |
| --- | --- |
| section | jar |
| question | trinket |
| part | qubit |
| answer instance (session) | entry |
| form pack | Studio import file |
| nightly form | Day Review (plus the jar grid) |
| day highlights text | starred entries and a generated highlight sentence |

## 1. What the app is

Trinqle is a local-first, offline personal journal: a mobile PWA wrapped for Android with Capacitor (React, TypeScript, Dexie/IndexedDB). No accounts, no cloud, no AI. Data lives on the device; backups are files the user keeps. Dictation uses Android's built-in speech recognition; recorded audio is kept as audio and is not transcribed.

Two ideas run through it:

- **Capture is instant and unstructured; structure is added later.** The user can grab a thought, voice note, photo or short video in two taps, and organise it when they have time.
- **Nothing about a person's life is hard-coded.** The app is empty until the user builds their own Studio.

The main surfaces: Home, Archive (search, Storybooks, carousels), Dashboard, Insights, Explore (charts), Profile (Studio, settings, backups). Time is organised in **chapters** (20 to 45 day spans) that end in a read-only **Storybook**. There is also an optional cycle-tracking module, several themes, and an animated companion character.

## 2. Vocabulary

- **Capture:** a raw, timestamped item of type text, voice, photo or video, saved in the Inbox. The original is never lost.
- **Jar:** a group of trinkets, shown on Home as a sphere or a box (depending on the theme). (Examples: Moments, Body, Dreams, Reflection.)
- **trinket:** a template for something the user records: a Moment, a Dream, a Meal, a Gratitude note. It defines the qubits, an optional label, an optional rating, and whether it can happen many times a day.
- **Qubit:** one typed field inside a trinket.
- **Entry:** one filled-in instance of a trinket on a date (one particular dream, one particular meal). Entries can contain other entries.
- **Label:** an optional per-entry title, either free text or a library pick.
- **Library:** a named collection of items (People, Places, Food). **Item:** one member (Rahul). Used as a tag on text and as a label or a choice in a qubit.
- **Tag (span):** a marked word or phrase inside any text, linked to a library item.
- **Day Review:** the ceremony that closes a day: review everything, add a day title, rating and identifiers, then Save day. Past days are completed and edited through it too.
- **Star (highlight):** a star on an entry marks it as a highlight of its day. The day's highlight sentence is built from starred entries and captures the user labelled.
- **Structuring screen:** where a capture is turned into entries: file it, select sentences and make entries from them, tag words.
- **Studio:** the editor where the user builds jars, trinkets, qubits and libraries.
- **Gallery:** a catalogue of the presets built into the app (including Question of the Day and starter trinket templates such as Gratitude, Sleep Log, Quick Mood Check-in, Photo Moment, and Weekly Review). Presets cannot be created or imported by users; they can be picked into any jar and edited once added.
- **Studio import:** a JSON file that creates or updates a whole Studio at once.

## 3. Data model

All records have `id` (UUIDv7), `createdAt`, `updatedAt` and an optional `deletedAt` (soft delete). Jars, trinkets and qubits have a `validFrom` date (when created) and an optional `validTo` date (when retired). Only creating and retiring are dated; every other change to the Studio is made in place (section 3.7), so history is never rewritten and retired structure stays readable on old days.

### 3.1 Structure

- **jars:** `title`, `icon` (Icon Registry key), `color` (palette token), `order`, `layout` ('tiles' for Moments jar or 'form' for Check-in jar, default 'tiles'; see section 7), `showWhen?`, `importKey?`.
- **trinkets:** `jarId`, `title`, `icon?`, `shape?` (16+ shapes; if omitted on import, a stable shape is derived from `id` at render time), `order`, `repeats` (boolean, default `true`: one entry per day when `false`, or many when `true`), `label` (section 3.3), `rating` (section 3.3), `children` (trinket ids suggested in the 'Add inside' menu; trinkets in Check-in jars are excluded), `suggestOnTag` (boolean, default true; only meaningful when the label mode is 'library'; see section 6), `tagLabel?` (boolean, default true for `label.mode === 'text'`, always false for `label.mode === 'auto'`), `pinToCapture?` (boolean; show this trinket in the quick-capture menu, at most three trinkets, allowed only in Moments jars; see section 4), `showWhen?`, `importKey?`. Note: trinkets inherit their jar's colour and store no `color` field.
- **qubits:** `trinketId`, `kind`, `title`, `order`, `level` ('core' or 'extra'), `config` (by kind), `inherit` (boolean, default true for kinds time and library), `showInCalendar?` (boolean; show this qubit as a calendar layer), `showOnCycle?` (boolean; show its trend on the Cycle screen), `showWhen?`, `importKey?`.
- **libraries:** `name`, `color` (palette token), `underline` ('solid', 'dotted', 'dashed', 'wavy', 'double'), `autoTag` (boolean, default true; see section 6), `retired?`, `importKey?`.
- **items:** `libraryId`, `name`, `aliases` (string array), `retired?`, `mergedInto?`.

### 3.2 Qubit kinds and their configs

- **yesno:** `noOnSavedDay?` (boolean, default true; when on, visible unanswered `yesno` qubits on existing entries default to `No` when a day is saved—zero-entry trinkets never get fabricated entries), `tracking?` (target rule: want yes or no), `choice?` (group marker `{ groupId, groupTitle, mode: 'single' | 'multi', display: 'row' }` used when 2 to 8 yes/no qubits belong to one choice question; see Studio import `kind: 'choice'`).
- **scale:** `display` ('stars', 'triangles', 'slider', 'blocks'), `tracking?` (compare target). Stored 0 to 10 internally whatever the display (stars=5, triangles=7, slider=10, blocks=10 divisions; day rating uses faces=5).
- **number:** `unit?`, `min?`, `max?`, `aggregate?` ('sum', 'avg', 'last'; legacy 'mean' accepted as 'avg'), `tracking?` (compare target), `zeroOnSavedDay?` (boolean).
- **text:** `multiline` (boolean), `maxLength?`, `tags` (boolean, default true). Plain text only: no formatting. Line breaks are kept.
- **time:** `anchor` ('endsOnDay' default, or 'startsOnDay' for events starting on the logged day), `tracking?` (duration or window target). Dial snap is fixed at 10 minutes; all time qubits use the unified flexible 24-hour dial (no per-qubit Range/Point mode, `accepts`, or `snapMinutes`). See 3.4.
- **library:** `libraryId`, `multi` (boolean), `creatable` (boolean), `autofill?` (for example 'labelSource.theme').
- **media:** `allows` ('photo', 'video', or 'both'), `maxPhotos?` (optional photo count limit), `maxSeconds?` (video cap; default and hard limit 30). *(Legacy Studio JSON imports using `'photo'` or `'video'` normalize cleanly to `'media'`.)*
- **voice:** `maxSeconds` (default 300). A recording only; it is not transcribed.
- **link:** a URL plus the user's own title. The app never fetches previews.

### 3.3 Label and rating

Both are optional per trinket and apply to every entry of it.

- **label.mode:** 'none', 'text' (free text), 'library' (pick one item from `label.libraryId`), or 'auto' (filled from a built-in source with re-roll, such as the Question of the Day; this mode exists only inside built-in presets and cannot be used by trinkets the user creates). The label is stored on the entry, so a changing source (like the daily QOTD prompt) is remembered for each day.
- **rating.mode:** 'none' or 'scale' with a `display`. A rating is the entry's headline score (0 to 10 internally).

A label is a title for lists, cards, the timeline and search. It is not a qubit.

### 3.4 Entries, answers and how they relate

- **entries:** `date` (logical date, YYYY-MM-DD), `trinketId`, `instance` (a display order number among that trinket's entries on that date; it is not an identity), `at?` (local wall-clock `YYYY-MM-DDTHH:mm` equal to the earliest `start` among this entry's own time answers, maintained atomically by the repositories; never falls back to `createdAt`), `source?` and `externalId?` (optional provenance fields preserved across backups/imports), `parentEntryId?`, `label?` (`{ text }` or `{ itemId }`), `labelMeta?` (for auto labels: `{ source, promptId?, rerolls? }`), `rating?`, `starred?` (boolean; the entry is a highlight of its day), `practice?` (boolean; see section 15). An entry holds what belongs to the whole instance. A trinket that does not repeat has at most one live entry per date (enforced by the repository regardless of nesting).
- **answers:** `entryId`, `date` (a denormalized copy of the entry's date, kept equal to it in the same transaction), `trinketId` (denormalized), `qubitId`, `value`. Unique on `entryId + qubitId`. An answer is the value of one qubit for one entry and belongs to exactly one entry. Entry and answers connect only through `entryId`, never through a date-and-position key, so deleting or reordering other entries never moves or breaks an answer. An entry may have no answers (just a label or an attachment).
- **answerLinks:** `answerId`, `date`, `libraryId`, `itemId` (library picks, one row per chosen item).
- **entryLinks:** `fromEntryId`, `toEntryId`, `fromDate` (denormalized date of `fromEntryId` for closed-chapter write protection), `label?` (optional note for why they relate), and optional text-span fields (`sourceType?: 'answer' | 'entryLabel'`, `sourceId?`, `range?: { start, end }`, `quote?`) when created or linked from an entry's text range. Non-nesting cross-references between entries ("this entry is related to that"), used by Search and Entry screens, ignored by analysis/highlights, and designed to stay reusable for Phase 8 Threads. An open-chapter entry can link to an entry in a closed chapter without mutating the closed entry.
- **Nesting:** an entry can sit inside another entry through `parentEntryId`. This is per entry, not per trinket: a Conversation entry can be added inside one particular Moment entry, while Moment and Conversation remain independent trinkets. Any trinket belonging to a Moments jar (`layout: 'tiles'`) can be added inside any entry (provided non-repeating trinkets don't already have a live entry on that date), to a maximum depth of 3 levels (root = 1, child = 2, grandchild = 3). Trinkets in Check-in jars (`layout: 'form'`) cannot be newly added inside another entry. The parent trinket's `children` list only decides which trinkets show first in the 'Add inside' menu.
- **Answer values:** boolean, number, string, a time value, `{ mediaIds }` (photo, video, voice), `{ url, title? }` (link).
- **Time value:** `{ start?, end?, durationMin? }`, representing exactly one of three valid shapes: a **Point** (`{ start }`), a **Range** (`{ start, end }` where `end` is 1 to 1439 minutes after `start`), or a **Duration only** (`{ durationMin }` from 1 to 1439 minutes with no clock placement). `start` and `end` are stored as absolute local wall-clock date-times (`YYYY-MM-DDTHH:mm`, no seconds or timezone). When both `start` and `end` exist, duration is derived (`end - start`) and `durationMin` is never stored alongside them; an `end` without a `start` and `start === end` are both invalid. Initial dial picks resolve through `resolvePicks(entryDate, dayStartMin, picks, anchor)` using clockwise dial order so ranges stay within the logical day or follow `endsOnDay`/`startsOnDay` when crossing `dayStartsAt`; once resolved, editing one handle adjusts only that end relative to the stored partner, and adding `durationMin` when `start` exists computes `end = start + durationMin`. A lone `start` is never turned into a range by guessing, and in analysis a point contributes a time of day with no minutes.

### 3.5 Inheritance

A child entry can leave a qubit empty and still have an effective value from its nearest ancestor. It is resolved when reading, never copied into the child:

- **library qubits:** inherit from the nearest ancestor that has exactly one answer for a library qubit with the same library. If that is ambiguous (multiple qubits with that library on the ancestor), nothing is inherited. If the ancestor's qubit is multi-select with multiple items and the child qubit is single-select (`multi: false`), nothing is inherited; if the ancestor picked exactly one item, a single-select child inherits it.
- **time qubits:** inherit the ancestor's effective time. The child's own time, if present, takes over.
- Set `inherit: false` on a qubit to opt out.
- Inherited values show dimmed with the source ('from Cafe visit').

Nested time never double-counts. In analysis, overlapping time ranges are merged, so a 2-hour cafe visit with a snack inside it is one 2-hour block. A child with only a duration and no place on the clock counts inside its parent.

### 3.6 Captures, media, tags

- **captures:** `at` (local timestamp), `date` (logical date), `type` ('text', 'voice', 'photo', 'video'; the Media button saves a photo or a video), `label`, `labelAuto` (true if the app generated it), `text?` (original; never changed), `mediaId?`, `transcript?` (for voice captures: a text version the user writes or dictates; the app never transcribes automatically), `status` ('inbox', 'kept', 'filed'). Auto labels look like 'Voice note, 14:32'.
- **captureLinks:** `captureId`, `entryId`, `usedAnswerId?` (set when the capture's text was copied into a text qubit, or its photo or video was placed into a photo or video qubit), `range?` (`{ start, end }`, set when only part of the capture text was split into that entry). A capture can be linked to several entries and an entry can have several captures. A capture always appears on its entry as an **attachment with its own label**; it never pours into a text qubit unless the user chooses 'use text'.
- **media:** `kind` ('photo', 'video', 'audio'), `mime`, `bytes`, `durationSec?`, `width?`, `height?`, `path` (a file in app-private storage; a blob key on the web), `thumbPath?`, `takenAt`, `source` ('camera', 'gallery', 'recorder'), `caption?`. Files live outside the database. Photos are compressed (longest side 1600 px, JPEG). Videos are capped at 30 seconds. A media file is deleted only when no capture and no answer still references it.
- **spans (tags):** `sourceType` ('answer', 'entryLabel', 'capture', 'captureTranscript'), `sourceId`, `start`, `end` (character offsets in the plain text), `quote` (a copy of the marked text, as a safety check), `itemId`, `rating?` (0 to 10, optional), `auto?` (true when the app created the tag, see section 6), `rejected?` (true when the user removed an automatic tag; the span is kept, hidden, so it is not created again). Any text anywhere can carry tags. The library of the item decides the underline colour and style.

### 3.7 Changing the Studio without breaking history

Every jar, trinket and qubit keeps one permanent id for life, so renaming or restructuring never breaks old data, charts or insights.

- **Edited in place:** names, icons, colours, order, display options (such as how a scale looks), label and rating settings, `children`, `showWhen`, `repeats`, targets, limits and similar settings. Old answers keep their stored values and are read with the current settings.
- **Adding** a trinket or a qubit never touches old data. A qubit applies only to dates from its `validFrom`: earlier days do not show it, and analysis makes no claim about its absence there, even on saved days.
- **Retiring** sets `validTo`. Existing entries and answers stay readable and are shown on the days that have them; new entries on later dates no longer offer it. Restoring clears `validTo`.
- **Changes of meaning are blocked:** a qubit's kind, a library qubit's library, a number's unit. The editor says so and offers **Retire this and create a new one**. The old and new qubit are separate series in every chart and insight; they are never stitched together.
- **Items** inside libraries: merging repoints open-chapter answers, links, entry labels, spans, and day words to the target item, keeps closed chapters visually static on disk, and uses `mergedInto` so Insights unify historical references cleanly; retiring hides an item from pickers but keeps it on old data.
- A Studio import **Update** follows the same rules (section 11).

### 3.8 Days and chapters

- **days:** `date` (key), `chapterId`, `title?`, `dayRating?` (1 to 5), `stickerId?`, `wordItemId?`, `colorKey?`, `backfilled?`, `savedAt?` (set by Save day), `editedAt?`.
- **chapters:** a span of 20 to 45 days. When a chapter is closed, everything dated inside it becomes read-only (entries, answers, captures, spans) and is frozen into a snapshot for the Storybook. Captures made today are unaffected; filing something into a day of a closed chapter is refused. Closing a chapter that still has unsaved days first offers to review them (backfill is not possible afterwards); closing anyway freezes them as they are.

### 3.9 showWhen rules

A `showWhen` rule can sit on a jar, a trinket or a qubit. All conditions present must hold:

- `weekdays` (0 to 6, Sunday is 0), `monthDays`, `chapterDay`, `yearDate`, `date`
- `cycleActive` (true or false, for the optional cycle module)
- `timeWindow` (`{ from: 'HH:mm', to: 'HH:mm' }`, follows the logical day (see "Day starts at", section 14.4), so '21:00' to '03:00' crosses midnight and 01:00 still belongs to yesterday)
- `answer` (`{ qubitId, op, value }` in DB; `{ qubitKey, op, value }` in Studio import files: disallowed on jars; scoped only to another qubit in the **same trinket**)

On a **jar**, an inactive state does not hide it: the icon is greyed out. Tapping it explains when it is active and offers 'Change settings'. On a trinket or qubit, an inactive state hides it. Rules never block capture, filing, or backfilling a past day. `timeWindow` is a live time-of-day display cue only and never marks a trinket as hidden/absent for a whole saved date or backfill Day Review.

## 4. Quick capture

The **companion button** is always visible on every tab (it can roam, rest or stay plain). Tapping it opens a radial menu with three fixed options (**Type**, **Voice** and **Media**) followed by up to three **pinned trinkets**.

- The menu is a set of separate spheres, shaped to the theme and each with an icon, that animate out of the button while the rest of the app dims. They fan out away from the nearest screen edge so they always stay on screen; with more than four they arrange in two arcs. Reduced motion uses a fade. Back or a tap outside closes the menu.
- **Type:** a text box. **Voice:** record and stop (5 minutes at most); the audio is kept as the original and is not transcribed automatically. **Media:** the camera screen: tap for a photo, hold for a video of up to 30 seconds with a countdown, or pick a photo or video from the gallery (videos are still limited to 30 seconds). A media capture is saved as a photo capture or a video capture.
- **Pinned trinkets:** any trinket in a **Moments jar** (`layout: 'tiles'`) can be shown in this menu (`pinToCapture`; at most three). Trinkets in Check-in jars (`layout: 'form'`) cannot be pinned. Pinned trinkets follow their own `showWhen` (and their jar's `showWhen`) and are omitted from the quick-capture menu while inactive. A pinned sphere shows the trinket's icon and a short title. Tapping it opens today's new entry of that trinket directly; for a trinket that does not repeat and already has an entry today, it opens that entry. No capture is created.
- After saving (which writes the capture immediately), one small sheet appears: an optional **label** field (blank means an auto label with type and time) and two buttons, **Review now** and **Later**. Later (or dismissing the sheet) keeps the capture in the Inbox. Review now opens the structuring screen (section 5).
- An Android home-screen widget and a notification shortcut open the same menu (phase 7).

## 5. Inbox and the structuring screen

Captures are optional. Every entry can be created directly, without any capture: from the jar grid (open a jar, tap a trinket), from the classic form view, from the Day Review, or inside another entry with 'Add inside'. Capture is the fastest way in and the natural start of the habit this app is built for: ramble first, structure later. Entries with no capture, and captures that are never filed, are both complete and normal.

Home shows a banner while captures are waiting. The Inbox lists them. Opening a capture, from the Inbox or through **Review now**, opens the **structuring screen**: the capture's text (or its media with a text version), tagging, and the entries made from it. The user can:

- Edit its label, play or view it, edit the text version of a voice capture, and tag words and phrases.
- **File as:** choose a trinket, optionally inside an existing entry of that day. The entry is created for the capture's date and the capture is attached to it (the capture's **primary link**, without a range). If entries were already made from the capture, offer to move them inside the new entry. If the capture has a label the user wrote, it pre-fills the entry's label. Offer **Use text** (copy the text into a text qubit, with its tags) and, for photo and video captures, **Use media** (place the photo or video into a photo or video qubit; the file is shared, not copied).
- **Make entry** (on a selected range of text): create an entry of any trinket from the selected sentence, linked to it with its range. It goes **inside the entry the capture was filed as** when there is one; otherwise the user chooses a parent entry of that day or none. A parent already at depth 3 cannot take a child.
- **Attach to an existing entry:** pick an entry (today by default, other days available).
- **Keep as is:** the capture stays in the archive as a complete record, searchable by its text, label, tags and time.
- Delete.

Example: the user rambles "Went to the cafe with Rahul, had a puff, he told me about his exam." They file it as a Moment, select "had a puff" and make a Meal, select "he told me about his exam" and make a Conversation. Both are children of the Moment and inherit its place and time. The text shows coloured brackets around the parts that became entries.

Filing never removes or alters the original capture. If the entry a capture was filed into is deleted and the capture has no other links, it returns to the Inbox; a capture that was kept stays kept. Deleting a capture never deletes entries made from it (only the link is removed).

## 6. Text and tagging

All text in the app is plain text. Any text field can carry tags.

- **Tag mode on text qubits and labels:** Text qubits (unless `tags: false`) and text entry labels (unless `tagLabel: false`; `label.mode === 'auto'` is excluded) can switch anytime between **Edit** (cursor and keyboard) and **Tag mode** (no cursor; tapping a word selects it, tapping a second word selects the whole range between them; long-press also works on any word—including already-tagged words—to start or extend a range selection across existing tags). For unsaved entries inside the modal, tags are staged in draft state and committed with the entry; **Add to [qubit]** waits until the entry is saved (and is unavailable for unfiled captures, closed chapters, or form-view drafts). Punctuation is tokenized separately and trailing punctuation is excluded from selections and aliases. Selecting even a single word shows a non-blocking inline action bar below the text (**Mark as tag**, **Rate**, **Make entry**—with choice of trinket—and **Link entry**—linking an existing entry to that exact text span), while keeping second-word tap live to extend the phrase.
- **Overlapping layers & visual separation:** Text ranges linked to created/linked entries render with a subtle background tint in the trinket's color, while tags render as underlines in the library's color and style (independent combinations: Tag only, Entry only, or both). When multiple entries/tags overlap on the same word, tapping opens a compact inline layer cycler popup starting on the linked entry layer and cycling cleanly through overlapping tags on re-tap or **Next layer**.
- **Auto-tagging:** when text is saved, known item names and aliases found in it are tagged automatically (`auto`). Matching is whole-word and case-insensitive; the longest match wins; no minimum character length or hardcoded pronoun list is applied; a name that exists in two libraries is left to the user. Each library has an auto-tag switch (default on). It is not retroactive: adding an alias later does not change existing text.
- **Tag popup:** tapping any existing tag in Tag mode, automatic or manual, shows its library and item, **Remove tag**, **Rate** (using the Settings tag-rating display preference), the **Add to [qubit]** option and the tag-to-entry shortcut. Nothing is removed by the tap itself. Removing an automatic tag marks it `rejected`, so it does not come back for that text.
- **Aliases:** never added silently. When creating or linking a tag whose text differs from the item name, an optional **Add as alias** toggle in the popup (default off) lets the user save it as an alias only when explicitly checked.
- Tagged text is underlined in the library's colour and style everywhere it is shown (forms, reading view, Storybook). Colour is never the only cue: styles differ per library and tapping a tag shows its library and item.
- **Tag-to-entry shortcuts:** when the tapped tag's library is the label library of one or more trinkets (with `suggestOnTag` on), the popup offers a shortcut such as 'Add Meal: Puff'. If several trinkets use that library, a small menu lists them. Choosing one creates an entry of that trinket with the tagged item as its label, linked to the tagged sentence with its range. On an entry's text it creates a top-level entry with a text-span `entryLink`; on a filed capture it nests inside the primary entry; on an unfiled capture it is created at top level and the capture stays unfiled. Nothing is offered if the entry already has a linked/nested entry with that label.
- **Add to a library qubit:** when the tagged text belongs to an entry (a text answer of the entry, or a capture filed as that entry) whose trinket has a **library qubit using the same library as the tag**, the tag popup offers **Add to [qubit title]**. Choosing it adds the tagged item to that qubit's picks for the entry; the text and the tag stay exactly as they are. If the entry's trinket has several such qubits, each is listed. It is offered when the qubit has room (a multi-select qubit below its limit, or a single-select qubit that is empty) and the item is not already picked; a single-select qubit holding another item (or displaying an inherited item) shows **Replace [current] with [item]** instead. The pick is independent of the tag afterwards (removing one does not remove the other). It is not offered once the chapter is closed, and not while the entry is still an unsaved draft. An item present both as a tag and as a pick on the same day counts once in analysis.
- Editing text that already has tags re-anchors the tags by the stored quote. Any tag that touches the edited region is dropped, with an undo.
- When **Use text** copies a capture's text (or **Make entry** uses an excerpt range) into a text qubit, spans **fully inside** that range are copied with offsets shifted by `-range.start` (rejected automatic ones included), while spans only partially overlapping the boundary are dropped.

## 7. Home, navigation and day flow

Five tabs: Archive, Dashboard, Home, Insights, Profile (labels and icons vary by theme). Home, top to bottom: the Inbox banner (when something is waiting), the **Day Review card**, the greeting and companion character, the **jar grid**, the chapter heatmap (and pinned charts from phase 5), the month calendar, and a backup warning if no backup was made for two weeks.

- **Jar grid:** each jar is a sphere or a box (depending on the theme) with its colour, icon and title. The grid has 3 or 4 columns, whichever leaves the fewest empty slots in the last row (a tie goes to 3): 8 jars use 4 columns, 9 jars use 3. Tapping a jar opens a full **jar screen** (not a pop-up); swiping sideways moves between Moments jars. Each jar opens strictly in its configured `layout`: a **Moments jar** (`tiles`) shows the jar's trinkets with icons/shapes and a badge with today's entry count, while a **Check-in jar** (`form`) opens directly in the form view (there is no per-session toggle between views). The jar grid is for **today only**; past days are reached through the Day Review.
- **Tapping a trinket:** with no entries today it opens a new entry directly; a non-repeating trinket that already has an entry opens that entry; a repeating trinket with entries opens the **entries screen**: swipeable read-only cards, one per entry, each with an Edit button (which opens the entry screen), and **Add new entry** at the top.
- **Form view** (Check-in jar): all of the jar's trinkets stacked on one screen, like a section of the v2 nightly form. Non-repeating trinkets show their qubits inline (loading any existing live entry for today, including nested ones, rather than creating duplicates); a repeating trinket with 0 or 1 entry shows one card cleanly without a counter or arrows (plus a subtle `+` icon button when 1 entry exists), and shows swipeable cards with "Entry n of m" and arrows when 2+ cards exist; nested entries can be added inside Moments-jar entries. Everything is a **draft** until the single **Save jar** button at the bottom saves the whole jar in one transaction, checking per-entry `loadedUpdatedAt` and reconciling unlinked non-repeating draft cards against external edits (prompting keep/use-saved if needed) without duplicating or losing data. Exiting Form view prompts to **Save jar** or **Discard**, while `drafts` auto-saves on every change for crash/restart recovery (kept on device, not in backups or analysis). Form view is for today only.
- **trinket history:** from a trinket's icon menu, a screen lists every past entry of that trinket, newest first, with label, rating, date and a filter by date range and by tag. Tapping opens the entry (read-only if its chapter is closed).
- **Entry screen:** takes a date (so the Day Review can use it for past days). It shows the label and rating (if the trinket has them), a **star** button, the qubits, the attachments (captures with their labels), the nested entries, and an **Add inside** button listing the trinket's `children` first.
- **Order:** a day's entries are ordered by effective start time (when they have one), then by creation time; nested entries sit under their parent.
- **Chapter heatmap:** one tile per day of the chapter, shaded by the **number of entries** that day (nested entries included): no entries is the lightest shade, the busiest day of the chapter the darkest, in five steps based on quantiles of the days that have entries; dark themes invert through theme tokens. A small round **unsaved badge** at the top-right corner of a tile, slightly outside its edge, marks past days of the open chapter that were not saved; it has an accessible label and tapping it opens the backfill Day Review. Practice days show the practice mark; legacy chapter days shade by day rating.
- **Day Review:** open during the Day Review window set in Settings (it never locks the rest of the app). It walks through the day's captures, entries by jar, the empty trinkets, and the day title, rating and identifiers. Details and backfill rules are in section 14.

## 8. Studio (Profile)

The Studio replaces any older form editor. It has:

- **Jars:** create, reorder, icon, colour, showWhen (including a time window), retire.
- **Trinkets:** title, icon, repeats, label mode, rating mode, children, showWhen, qubits (add, reorder, kind, config, level, inherit, showInCalendar, showOnCycle, showWhen). Edits follow section 3.7: in place, with changes of meaning blocked.
- **Libraries:** a large manager: libraries on one side, items on the other; rename, retire, merge items, aliases, colour, underline style, the auto-tag switch, and usage counts.
- **Gallery:** a catalogue of built-in presets (accessible from the Gallery button next to Edit Mode in Studio). QOTD is the built-in auto-prompt preset (with re-roll and automatic theme qubit); additional editable trinket presets (Gratitude, Sleep Log, Quick Mood Check-in, Photo Moment, Weekly Review) can also be added into any jar.
- **Studio import and export:** a whole Studio as one JSON file (section 11). Imports never delete anything. A Studio import file can only pick built-in presets (section 11).

## 9. How analysis, Dashboard, Insights, Explore and Search work

This section defines how stored data becomes metrics, insights, charts and search results. It is also the checklist for whether a Studio design can show the trends the user wants.

### 9.1 The derived layer

Everything below reads a derived, rebuildable layer built from entries, answers, library picks, tags, captures and days. It is never backed up and is rebuilt on restore. It has one row per date (the daily table) plus per-entry rows for tests that need individual entries; per-entry rows carry all of an entry's scale, number and yes/no values and its rating. When anything about a date changes, that date's rows are rebuilt with the same function a full rebuild uses; there is no per-write patching of individual fields.

### 9.2 What the Studio's data becomes

- A **non-repeating trinket** gives one value per day for each qubit.
- A **repeating trinket** gives one aggregate per day: scales are averaged; numbers use the qubit's aggregate (sum, average or last); times become merged minutes; yes/no is yes if any entry is yes; text counts as written if any entry has text; a library qubit counts an item as present if any entry picked it. It also gives an entries-per-day count, the average entry rating, and the presence of any label item.
- Kinds: yesno gives done or not (each choice option counts as an ordinary yes/no metric labelled `"Group title: Option"`); scale gives a value (0 to 10); number gives a value in its unit; time gives minutes (derived from `end - start` or stored `durationMin`; a point has no minutes and counts as missing for duration targets), time of day (start time of day from a range or point, and end time of day from a range, measured as minutes since `dayStartsAt` relative to the entry's logical day so times either side of midnight stay close, and cross-midnight ranges are attributed to the entry's day without splitting); library gives presence of each item; text gives written or not plus word analysis; media (`photo`/`video`), voice and link give presence and counts only.
- An **item** counts as present on a day if it appears as a library pick, as a label, as a tag (automatic or manual) in any text, or as an inherited effective value on any entry that day. An item needs at least 3 occurrences before it is tested.
- The **day rating** (1 to 5) is mapped to 0, 2.5, 5, 7.5 and 10 so it can act as an outcome next to scales and numbers.
- **Nested time never double-counts:** overlapping ranges are merged before minutes are summed. Points are never merged into minutes and never turned into ranges.
- **Saved days:** once a day is saved, an empty yes/no qubit in an active trinket counts as No, a trinket with no entries counts as 0 entries, and a number counts as 0 only if `zeroOnSavedDay` is on. Scales, ratings, text, library picks and times stay empty. A qubit is only judged on dates from its `validFrom`, so adding one never turns older days into No. Unsaved days make no claims of absence.

### 9.3 Insights

Insights are generated on the device, in the background, over the days of the user's history. Each one is a candidate pattern that is tested, scored and shown only if it is strong enough.

- **Outcomes** (the things to explain): scales, numbers, time minutes, entry ratings (as a daily average), and the day rating. Weekday effects are removed first when there is enough data, so Monday blues do not hide other patterns.
- **Drivers** (the things that might explain them): yes/no qubits, whether text was written, presence of library items, weekday, cycle phase, time of day, entry counts, and combinations of two or three of these. Lags of 0 to 3 days are allowed (something today shows up in what happens up to three days later).
- **Kinds of pattern found:** a yes/no or item present versus an outcome (rank test); a numeric driver versus an outcome (rank correlation); weekday effects; cycle-phase effects; combined rules; item A followed k days later by item B; unusual single days; rough or best stretches; step changes in level; streak records; best days versus the rest; repeating time sessions and links within a session; repeated phrases and phrases that go with a better or worse outcome; days that read alike (entries with the same label); and goal tests (how often a target is met, against the day rating, weekday or another factor).
- **Tag context:** a rated tag is an observation about an item. The context of that rating is every other tag in the same text, the entry's other answers (for example the place), its parent entries and its trinket. For each rated item (and for how often an item occurs, and where), ratings with and without a context are compared across entries using the same rank tests, with a minimum number of entries on each side. This is how 'meals rate higher at some places' or 'dreams with a certain theme are rated higher' can be found.
- **Curious tier:** a separate, clearly labelled section for unusual associations that pass a lower sureness bar than the main list (same minimum sample sizes and corrections). It is ordered by surprise, flagged as possibly coincidence, never mixed into the main insights, and can be rated and discarded like any insight.
- **Scoring:** every candidate has a sample size, a p-value, a corrected q-value (a false-discovery correction across all tests), an effect size, a direction, a plain-language headline, supporting facts, evidence days and often a chart. Sureness (0 to 10) and surprise (0 to 10) combine into a score, the square root of their product. Insights above a bar (default 6.5) are shown, with a minimum number shown (default 20) and a minimum of 5 days of data. A single run can evaluate up to 50,000 tests.
- **User control:** insights can be rated, filtered by status (active, rated, discarded) and by type, and discarded for good (a discarded insight never returns).
- **Limits to be honest about:** these are patterns, not proofs of cause. Trends need volume: a weekly pattern needs several weeks; a rating needs enough entries on each side. Free text alone is searchable but is not a trend unless tags, ratings or phrases connect it to something. If the user only tags things on good days, patterns will be biased; saved days and consistent logging reduce this.

### 9.4 Dashboard

The Dashboard shows the current chapter. It has a search box, a starred toggle and category chips: Yes/No, Scale and number, Time range, Text, Library by qubit, Library by item.

- Each tracked qubit has a chart card by kind. Time qubits also feed a polar clock and day lines that show the whole day laid out, using merged time across entries. Repeating trinkets show entries per day and their aggregates. An **average by weekday** chart is available for any metric. Streaks, counts and targets are shown for yes/no qubits and entry counts.
- A library-item history view lists every day, entry, tag and capture that mentions an item. A metric detail view opens any card.
- Charts saved from Explore appear first, and up to 5 charts can be pinned to Home next to the chapter heatmap.
- The dashboard is a view of the data; changing how it renders never changes stored records.

### 9.5 Explore

Explore builds a chart from any metric: choose an outcome and optionally a factor, a line chart (outcome over time) or a scatter (factor against outcome), a lag of 0 to 3 days, and a range (this chapter or custom dates). Charts can be saved and pinned to Home. Entry counts, entry ratings, tag ratings, minutes and every kind of qubit metric are available as outcomes or factors.

### 9.6 Search

One search covers everything (details in section 10). It looks at the user's own words, labels, tags and aliases, so a remembered detail like 'the guy at the market' or 'that train dream' finds the entry or capture, and its day.

### 9.7 Weeks, long-running things and the day as the unit

Day is the unit of analysis. A weekly review is an entry on a date like any other. Weekday patterns, lags of up to three days and chapter-length views already cover most weekly questions. Rolling-window drivers (for example the last 7 days' average sleep against today's mood) and **threads** (long-running side quests and projects that span weeks) are not part of the first v3 phases; they are described in `backlog.md` and phase 8.

### 9.8 Checking a wished-for trend against a Studio design

For each thing the user wants to learn, check that the Studio has both sides:

- 'Does X affect my mood?': an outcome (a mood scale, an entry rating, or the day rating) and X as a yes/no, a library item, a time of day, an entry count or a duration.
- 'Which places make meals taste better?': a rated meal entry (entry rating or a rated tag) and a Where library qubit that the meal inherits or sets itself.
- 'How much time do I study per week?': a time qubit (duration, or start and end) on the entry, with entries of that trinket or label.
- 'How do my dreams relate to my sleep?': a dream rating or scale qubits, and a sleep time qubit anchored to the wake day; the lag of 0 or 1 day links them.
- 'Have I stopped leaving the house?': an entry or library item that marks going out, and days that are saved, so that missing is read as absence.
- 'What do I keep thinking about?': tags and aliases on text, and repeated phrases.

If a wish needs an outcome or driver the Studio does not provide (for example text with no rating, tag or count), tell the user what to add, or record it as a Spec Gap.

## 10. Search, archive, backups

- **Search:** one search over entry labels, text answers, captures (unfiled ones; filed originals are grouped under their entry), the text versions of voice captures, tag names and aliases, trinket titles, link titles and media captions. It handles stemming and small typos, and it is saved on the device and updated as the user writes. Results show the day, the jar and the trinket, and open a **Day page**: the whole day in one place (highlight sentence, captures, entries with nesting, media) with the neighbouring days.
- **Archive:** Storybooks, great days and tough days, a QOTD carousel, a Photos carousel (all photos, with captions and dates), and search.
- **On this day:** resurfaces what happened on this date in earlier years.
- **Backups:** one ZIP: `data/` (one JSON file per table) and `media/` (files named by id), with a format version. Two kinds: a **Data backup** (no media; small; used for automatic backups) and a **Full backup** (with media; on demand). Derived data is never backed up and is rebuilt on restore. Safety snapshots (the v2.2 mechanism, data only) are taken weekly and before destructive actions. A PIN lock protects the screen, but data is not encrypted.

## 11. The Studio import file

A single JSON file, UTF-8, with this shape (all top-level sections except `format` and `formatVersion` are optional):

```
{
  "format": "trinqle-studio",
  "formatVersion": 2,
  "meta": { "name": "", "description": "", "author": "" },
  "settings": {
    "dayReview": { "from": "21:00", "to": "03:00" },
    "capture": { "videoMaxSeconds": 30 }
  },
  "aliases": { "mood": "trinketKey.qubitKey.value" },
  "libraries": [
    { "key": "", "name": "", "color": "", "underline": "solid", "autoTag": true,
      "items": [ { "name": "", "aliases": [] } ] }
  ],
  "jars": [
    { "key": "", "title": "", "icon": "", "color": "", "layout": "tiles", "showWhen": {},
      "trinkets": [
        { "key": "", "title": "", "icon": "", "shape": "circle", "repeats": true, "pinToCapture": false,
          "label": { "mode": "none" },
          "rating": { "mode": "none" },
          "children": [],
          "showWhen": {},
          "qubits": [
            { "key": "", "title": "", "kind": "text", "level": "core",
              "inherit": true, "showWhen": {}, "config": {} }
          ] }
      ] }
  ],
  "presets": [ { "id": "qotd", "jarKey": "", "options": {} } ]
}
```

Field notes:

- `key`: a stable short id the file uses to refer to things (letters, digits, '-' and '_'; at most 40 characters; unique within its kind; double underscore `__` is disallowed in `choice` keys and option keys). Keys are stored on the created records as `importKey`, so importing the same file again matches existing records instead of duplicating them. Choice options expand to yes/no qubits whose `importKey` is `choiceKey__optionKey` (up to 82 characters).
- `color`: one of the palette tokens from `src/core/colors.ts`, which are safe in every theme: `rose`, `coral`, `amber`, `gold`, `sage`, `mint`, `teal`, `sky`, `cobalt`, `lavender`, `plum`, `slate`. Trinkets have no `color` field (format 1 trinket `color` values are ignored with a warning on import and omitted on export).
- `underline`: `solid`, `dotted`, `dashed`, `wavy`, `double`.
- `layout` (on jars): `tiles` (**Moments jar**, default) or `form` (**Check-in jar**); format 1 `defaultView` (`'icons' | 'form'`) is accepted and mapped (`'icons'` -> `'tiles'`). `repeats` (on trinkets) defaults to `true`. `pinToCapture` (on trinkets): show the trinket in the quick-capture menu; allowed only in `tiles` jars, at most three trinkets may set it. Check-in trinkets listed in another trinket's `children` are dropped with a warning.
- `icon`: a Lucide studio icon key (such as `Moon`, `Coffee`, `Users`, `Dumbbell`, `MessageCircle`, `BedDouble`) from `src/core/questionIcons.ts`. An unknown key falls back to a plain circle (`Circle`). `shape` (optional on trinkets): one of the 16+ registered shapes; when omitted, renderers derive a stable shape from `trinket.id`.
- `label` and `rating`: labels are `{ "mode": "none" }`, `{ "mode": "text" }` or `{ "mode": "library", "libraryKey": "..." }` (the 'auto' mode exists only inside built-in presets and is not allowed in files); ratings are `{ "mode": "none" }` or `{ "mode": "scale", "display": "stars" | "triangles" | "slider" | "blocks" }`.
- `suggestOnTag`: optional boolean (default true) on a trinket whose label mode is 'library'; set false to stop tag suggestions for it. `children`: trinket keys (Check-in trinkets are dropped with a warning). `qubit.config.libraryKey` refers to a library key. Time qubits use `anchor` (`endsOnDay` default, or `startsOnDay`) and optional `tracking` (`accepts` and `snapMinutes` in format 1 files are ignored with a warning, and `at` imports as a point). `choice` qubits (import/export only) have `config: { mode: 'single' | 'multi', options: [ { key, title } ] }` (2 to 8 options) and expand to grouped `yesno` qubits. `showWhen.answer` may target a choice option via `choiceKey__optionKey`. Qubits may set `showInCalendar` and `showOnCycle`; libraries may set `autoTag` (default true).
- `aliases`: an optional map from a short semantic name (for example `mood`, `sleepMinutes`, `exercise`, `study`, `studyMinutes`, `water`, `bath`, `screenHours`, `happiness`, `energy`) to a target written as `trinketKey.qubitKey.metric`, where metric is `value` (scale or number), `done` (yes/no), `minutes` (time) or `written` (text). The app stores the map as a setting, includes it in Studio exports, and uses it for the companion's greetings (their rules read recent mood, sleep, exercise and so on through these names). Rules that need an alias the Studio does not define are skipped. An Update import merges the map by name.
- `presets`: each entry picks one of the app's built-in presets by `id` (such as `qotd`, `gratitude`, `sleep-log`, `mood-check-in`, `photo-moment`, `weekly-review`) and adds it to the jar with the given `jarKey`. The file cannot define custom preset logic, and an unknown id fails validation. For `qotd`, `options` may hold an optional `themes` list (all themes if omitted; the Gallery screen shows the theme ids).
- The import mode is chosen in the app when importing, not in the file: **Add** (create what is new, skip matches) or **Update** (also update titles and settings of matched records, in place, following section 3.7; new trinkets and qubits are dated from the import date; an attempt to change the kind or library of an existing qubit is rejected for that qubit with an error). Importing never deletes data and never changes past answers.

### 11.1 A small worked example

```json
{
  "format": "trinqle-studio",
  "formatVersion": 2,
  "meta": { "name": "Sample studio", "description": "Moments, dreams, body and reflection" },
  "settings": { "dayReview": { "from": "21:00", "to": "03:00" } },
  "libraries": [
    { "key": "people", "name": "People", "color": "lavender", "underline": "solid",
      "items": [ { "name": "Rahul", "aliases": ["Rahul bhaiya"] } ] },
    { "key": "places", "name": "Places", "color": "mint", "underline": "dotted",
      "items": [ { "name": "Home" }, { "name": "College" }, { "name": "Cafe" } ] },
    { "key": "food", "name": "Food", "color": "coral", "underline": "wavy",
      "items": [ { "name": "Tea", "aliases": ["chai"] }, { "name": "Puff" } ] },
    { "key": "dream-themes", "name": "Dream themes", "color": "cobalt", "underline": "dashed",
      "items": [ { "name": "Flying" }, { "name": "Being chased" } ] }
  ],
  "jars": [
    { "key": "moments", "title": "Moments", "icon": "Sparkles", "color": "amber", "layout": "tiles",
      "trinkets": [
        { "key": "moment", "title": "Moment", "icon": "Sparkles", "repeats": true, "pinToCapture": true,
          "label": { "mode": "text" },
          "rating": { "mode": "scale", "display": "triangles" },
          "children": ["meal", "conversation"],
          "qubits": [
            { "key": "where", "title": "Where", "kind": "library", "level": "core",
              "config": { "libraryKey": "places", "multi": false, "creatable": true } },
            { "key": "when", "title": "When", "kind": "time", "level": "core",
              "config": { "anchor": "startsOnDay" } },
            { "key": "story", "title": "What happened", "kind": "text", "level": "core",
              "config": { "multiline": true } },
            { "key": "thoughts", "title": "Thoughts", "kind": "text", "level": "extra",
              "config": { "multiline": true } },
            { "key": "photos", "title": "Photos", "kind": "media", "level": "extra",
              "config": { "allows": "photo", "maxPhotos": 6 } }
          ] },
        { "key": "meal", "title": "Meal", "icon": "Utensils", "repeats": true,
          "label": { "mode": "library", "libraryKey": "food" },
          "rating": { "mode": "scale", "display": "stars" },
          "qubits": [
            { "key": "meal-where", "title": "Where", "kind": "library", "level": "core",
              "config": { "libraryKey": "places", "multi": false, "creatable": true } },
            { "key": "meal-notes", "title": "Notes", "kind": "text", "level": "extra",
              "config": { "multiline": false } }
          ] },
        { "key": "conversation", "title": "Conversation", "icon": "MessageCircle", "repeats": true,
          "label": { "mode": "text" },
          "rating": { "mode": "none" },
          "qubits": [
            { "key": "with", "title": "With", "kind": "library", "level": "core",
              "config": { "libraryKey": "people", "multi": true, "creatable": true } },
            { "key": "about", "title": "About", "kind": "text", "level": "core",
              "config": { "multiline": true } },
            { "key": "vibe", "title": "Vibe", "kind": "scale", "level": "extra",
              "config": { "display": "triangles" } }
          ] }
      ] },
    { "key": "dreams", "title": "Dreams", "icon": "Moon", "color": "cobalt", "layout": "tiles",
      "trinkets": [
        { "key": "dream", "title": "Dream", "icon": "Moon", "repeats": true,
          "label": { "mode": "text" },
          "rating": { "mode": "scale", "display": "stars" },
          "qubits": [
            { "key": "dream-story", "title": "The dream", "kind": "text", "level": "core",
              "config": { "multiline": true } },
            { "key": "vividness", "title": "How vivid", "kind": "scale", "level": "extra",
              "config": { "display": "slider" } },
            { "key": "uniqueness", "title": "How unusual", "kind": "scale", "level": "extra",
              "config": { "display": "slider" } },
            { "key": "dream-theme", "title": "Theme", "kind": "library", "level": "extra",
              "config": { "libraryKey": "dream-themes", "multi": true, "creatable": true } }
          ] }
      ] },
    { "key": "body", "title": "Body", "icon": "Heart", "color": "rose", "layout": "form",
      "trinkets": [
        { "key": "sleep", "title": "Sleep", "icon": "BedDouble", "repeats": false,
          "label": { "mode": "none" },
          "rating": { "mode": "scale", "display": "triangles" },
          "qubits": [
            { "key": "slept", "title": "Slept", "kind": "time", "level": "core",
              "config": { "anchor": "endsOnDay" } }
          ] },
        { "key": "bath", "title": "Bath", "icon": "Droplets", "repeats": false,
          "label": { "mode": "none" },
          "rating": { "mode": "none" },
          "qubits": [
            { "key": "head-bath", "title": "Head bath", "kind": "yesno", "level": "core", "config": {} },
            { "key": "soap", "title": "Used soap", "kind": "yesno", "level": "extra", "config": {} }
          ] },
        { "key": "exercise", "title": "Exercise", "icon": "Dumbbell", "repeats": true,
          "label": { "mode": "text" },
          "rating": { "mode": "none" },
          "qubits": [
            { "key": "exercise-kind", "title": "Activity", "kind": "choice", "level": "core",
              "config": { "mode": "single", "options": [ { "key": "walk", "title": "Walk" }, { "key": "run", "title": "Run" }, { "key": "gym", "title": "Gym" } ] } },
            { "key": "exercise-time", "title": "How long", "kind": "time", "level": "core",
              "config": { "anchor": "startsOnDay" } },
            { "key": "exercise-notes", "title": "Notes", "kind": "text", "level": "extra",
              "config": { "multiline": true } }
          ] }
      ] },
    { "key": "reflection", "title": "Reflection", "icon": "Sun", "color": "teal",
      "showWhen": { "timeWindow": { "from": "21:00", "to": "03:00" } },
      "trinkets": [
        { "key": "gratitude", "title": "Gratitude", "icon": "Heart", "repeats": false,
          "label": { "mode": "none" },
          "rating": { "mode": "scale", "display": "triangles" },
          "qubits": [
            { "key": "grateful-for", "title": "I am grateful for", "kind": "text", "level": "core",
              "config": { "multiline": true } }
          ] }
      ] },
    { "key": "weekly", "title": "Weekly review", "icon": "CalendarCheck", "color": "sky",
      "showWhen": { "weekdays": [0] },
      "trinkets": [
        { "key": "week-wins", "title": "Wins", "repeats": false,
          "label": { "mode": "none" }, "rating": { "mode": "scale", "display": "stars" },
          "qubits": [
            { "key": "wins", "title": "What went well", "kind": "text", "level": "core",
              "config": { "multiline": true } }
          ] }
      ] }
  ],
  "presets": [ { "id": "qotd", "jarKey": "reflection" } ]
}
```

## 12. Validation rules for Studio import files

1. The file is valid JSON, `format` is `trinqle-studio` and `formatVersion` is `1` or `2` (exporter writes `2`).
2. Every `key` is unique within its kind (libraries, jars, trinkets; qubit keys are unique across the whole file, and option keys are unique within their choice group), uses only letters, digits, '-' and '_', and is at most 40 characters. Double underscore (`__`) is disallowed in choice keys and option keys; expanded `importKey` values (`choiceKey__optionKey`) are allowed up to 82 characters.
3. Every `libraryKey` refers to an existing library; every `children` entry refers to an existing trinket key (any Check-in trinket in `children` is dropped with a warning); every `jarKey` in `presets` refers to an existing jar; every preset `id` is a known built-in preset; a trinket never lists itself as a child.
4. Colours and underline styles use only the allowed tokens (`color` on a trinket is ignored with a warning). Time windows use 'HH:mm'. Weekdays are 0 to 6.
5. Qubit kinds in files are only: yesno, scale, number, text, time, library, media (legacy photo/video normalized), voice, link, choice. `library` qubits need `libraryKey`. `choice` qubits need `mode` (`single` or `multi`), 2 to 8 options with unique keys, and no `tracking`. Time `accepts`/`snapMinutes` in format 1 files emit warnings and are ignored. Scale and rating displays are only stars, triangles, slider or blocks. Video `maxSeconds` is at most 30.
6. Label mode 'library' needs `libraryKey`; mode 'auto' needs a known `source` and is never allowed in a file. A rating or label is never required.
7. A trinket with `repeats: false` has at most one live entry per logical day. `repeats` defaults to `true` when omitted.
8. Jars should number about 9 or fewer; trinkets should have about 8 or fewer qubits. `repeats`, `suggestOnTag`, `pinToCapture`, `autoTag`, `showInCalendar` and `showOnCycle` are booleans.
9. Every alias target refers to an existing trinket key and qubit key in the file, with a metric valid for that qubit's kind.
10. `layout` is `tiles` (default) or `form` (format 1 `defaultView` `'icons'|'form'` accepted). At most three trinkets set `pinToCapture`, and `pinToCapture` on a Check-in (`layout: 'form'`) trinket fails validation with an error. `showWhen.answer` is disallowed on jars and may only reference a `qubitKey` in the same trinket (including expanded `choiceKey__optionKey` options with `truthy`/`eq` `true`). `settings.dayReview.to` may not cross `Day starts at` (unless `alwaysOpen` is true).
11. An Update import never changes the kind or library of an existing qubit (section 3.7); such an entry is reported as an error for that qubit.

## 13. Database and table names

v3 uses a **new IndexedDB database** (name: `trinqle-v3`). `db.version(2)` upgrades v1 records cleanly (converting stored time answers to absolute `{ start?, end?, durationMin? }`, renaming `jars.defaultView` to `layout`, dropping `trinket.color`, populating `entries.at`, and adding indexes `entries.at` and `entries.[source+externalId]`; future schema changes append `db.version(n)`). The v2 database (`trinqle_db`) is never migrated and never modified by v3. On first launch v3 checks whether the old database `trinqle_db` exists and, if so, shows a notice with **Delete old data** (and a reminder to export a chapter ZIP from the old app first). Because the database is new, tables take their final names:

- Structure: `jars`, `trinkets`, `qubits`, `libraries`, `items` (including the auto-seeded, protected `Words` library `lib_words` for Day Identifiers).
- Records: `entries`, `entryLinks`, `answers`, `answerLinks`, `captures`, `captureLinks`, `media`, `spans`, `days`.
- Time and book: `chapters`, `chapterFrozen`, `chapterPhotos` (kept only so imported legacy chapters keep their photos), `bookPicks`, `cycles`, `stickers`.
- Analysis and app: `insights`, `runs`, `baselines`, `savedCharts`, `settings`.
- Device-local, never backed up: `drafts` (unsaved jar form drafts).
- Derived and rebuildable (never backed up): the facts store and the search index.

All tables are created once, in phase 1, even if some stay empty until a later phase, so later phases add no migrations. Old type definitions live in `src/legacy/` and are used only by the importer. v2 Full Backups are **not** restorable in v3 (use the chapter ZIPs); v3 has its own backup format (section 10). The v2.2 snapshots mechanism (`trinqle_snapshots_db`) is kept, tagged with v3 format metadata, and pointed at the new tables; **Delete old data** removes `trinqle_db` and prunes only v2-format snapshots from `trinqle_snapshots_db`.

## 14. Saved days, empty trinkets and Day Review

### 14.1 Saved days and absence
- Nothing is required, and **Save day is never blocked**.
- Entries and captures are written the moment they are saved. `savedAt` on the day is only a marker that the day was reviewed; it never decides whether data exists.
- On a saved day: an empty yes/no qubit (with `noOnSavedDay` enabled, default true) inside an **existing entry** counts as No (entries are never fabricated for zero-entry trinkets), a trinket with no entries counts as 0 entries, and a number counts as 0 only with `zeroOnSavedDay`. Scales, ratings, text, library picks and times stay empty. A qubit is judged only on dates from its `validFrom`. A trinket hidden on that date (its own date-level `showWhen`, its jar's date-level `showWhen`, or an inactive validity range; `timeWindow` is excluded) is never judged. Unsaved days make no claims of absence.

### 14.2 Day Review
It uses a 5-step flow with a top progress bar and lets the user add, jump, or edit anything on the way:
0. **Intro (Day summary):** the day **title**, **rating** (1 to 5), and activated **identifiers** (sticker, word, colour).
1. **Remaining Inbox & Drafts:** waiting Inbox captures, saved Entry drafts, and unsaved Jar form drafts for the day.
2. **Saved Entries & Captures:** all saved entries (grouped by jar, swipeable/browsable with edit option and star) and captures of the day, noting that visible unanswered `yesno` qubits (with default-No enabled) on existing entries count as `No` when saved.
3. **Empty Trinkets:** every visible trinket with zero entries that day (ignoring `timeWindow`), noting they will be marked as not done / no entry, with an Add button on each.
4. **Reading Overview & Save:** full reading-mode day overview (entries by jar with nesting, captures, identifiers) + auto-generated **highlight sentence** preview, with quick edit links before final **Save day**.
**Save day** sets `savedAt`. Reopening a saved day clears `savedAt` and its derived absence facts.

### 14.3 The day's highlight sentence
There is no highlights text field. The sentence is built when read, in the second person, with varied natural phrasing (for example "What stood out today: Puff, the cafe visit and a long walk."). It uses **starred entries** (their label, library item name, or the trinket's title when there is no label) and **captures whose label the user wrote** (auto labels never count), in time order, at most five, with identical texts (ignoring case, including when a filed capture's label matches a starred entry's label) listed once. Nothing is shown when there are none. It is used in the Day Review preview, calendar previews, the Day page, Great and Tough days and the Storybook; when a chapter closes, the sentence for each day is frozen as text in the snapshot. Legacy chapters keep their old highlight text.

### 14.4 Day settings
Two independent settings:
- **Day starts at** (default 03:00): decides which date a moment belongs to; before this time it counts as the previous day. The `logicalDate` helper uses it, and `timeWindow` rules follow it.
- **Day Review window** (default 21:00 to 03:00, with an optional **Always open (24/7)** switch): when the Day Review card is open. `dayReview.to` cannot cross `Day starts at`. The nightly reminder fires when the window opens (and is disabled while Always open 24/7 is enabled).
Changing one never changes the other.

### 14.5 Backfill and editing past days
- A past day of the open chapter without `savedAt` is an **incomplete day**: it shows a backfill banner on Home and the unsaved badge on the heatmap and calendar. Its entries and captures are all still there.
- Backfilling or editing a past day opens **only the Day Review** for that date; adding and editing entries and captures happens inside it through the shared entry screen. The jar grid is for today only.
- Any past day from the open chapter's start up to yesterday can be backfilled or edited. Days in closed chapters are read-only. In practice mode there is no backfill.
- The qubits shown for a past day are those that applied on that date (section 3.7).

## 15. Chapters, scheduled start and practice mode

- Onboarding and Settings let the user **schedule the first chapter**: a start date and a length (20 to 45 days), or start today, or decide later.
- While there is **no active chapter** the app is in **practice mode**. Everything works during the current logical day (Studio, jar grid, capture, Day Review, inbox), and saving works, with every record created stamped `practice: true` by one central database hook (on entries, answers, answerLinks, captures, captureLinks, media, spans and days). The Home chapter strip displays **"Practice Mode"** and opens a details/schedule sheet. Practice records have no chapter.
- **Auto-wipe on day change & chapter start:** past practice data (`date < todayLogicalDate`) automatically wipes on logical day rollover, and all remaining practice data wipes automatically (without keeping it) when a scheduled chapter start date arrives or when a chapter starts. **Clear practice data** (Settings and the Practice Mode sheet) also lets the user clear practice records immediately while leaving the Studio, libraries and settings untouched.
- Imported legacy chapters are never practice data.
- In practice mode, backfill and the unsaved badge are not offered; practice days carry a practice mark.

## 16. Legacy chapter import (v2 chapter ZIP)

The importer reads the v2 chapter archive (`formatVersion 2`) and creates a **closed, archive-only chapter**:

- Imported: the chapter record (marked `legacy: true`), `chapterFrozen.json` with its snapshot (`schemaVersion` 3), the chapter photos into `chapterPhotos`, day summaries (title, rating, identifiers, chapter, and the old highlights text) so calendars and heatmaps work (legacy days are shaded by day rating), stickers, and cycles if present.
- **Not** imported: v2 answers, questions, parts and sections. Legacy days have no entries, are excluded from insights and search results beyond their Storybook, and stay read-only.
- The v2 Storybook renderer and frozen snapshot schema 3 are kept forever, so an imported Storybook looks exactly as it did. New chapters freeze with `schemaVersion` 4 (phase 6).
- Reuse the existing import dialog and its conflict modes (skip, overwrite, import as copy).

## 17. Capture details

- **Auto labels** for captures: type and local time, such as 'Voice note, 14:32'. A user label replaces it and sets `labelAuto` to false. Only user labels count for the day's highlight sentence (section 14.3).
- The label sheet after saving, the radial menu and the structuring screen are described in sections 4 and 5; Day Review details are in section 14.

## 18. Voice: dictation and recorded audio

- **Dictation:** text fields have a microphone button that uses Android's built-in speech recognition (live, on the device). It adds no punctuation. This is the only speech feature.
- **Voice captures** are recorded and kept as audio (the original, up to 5 minutes) with a player. They are **not transcribed automatically**. Cloud and offline Whisper transcription were tried and removed in v2.2 because the quality was not good enough; see `backlog.md` for what a future attempt would need. The capture's optional `transcript` field holds a text version the user writes or dictates; once it has text, the capture behaves like a text capture for filing, tagging and search.
- Do not add transcription providers, model downloads or a background transcription queue.

## 19. Built-in presets

Presets ship inside the app and cannot be created or imported by users. They live in the Studio **Gallery** (beside Edit Mode):
- **Question of the Day (`qotd`):** `repeats: false`, label mode `auto` with source `qotd` (the day's prompt from the built-in bank, re-rollable; `labelMeta` stores `{ source: 'qotd', promptId, rerolls }`), no rating, **Theme** library qubit (`autofill: 'labelSource.theme'`), and **Answer** multiline text qubit. Import options: prompt themes and target jar.
- **Additional editable trinket presets:** **Gratitude**, **Sleep Log**, **Quick Mood Check-in**, **Photo Moment**, and **Weekly Review** — each creates a normal editable trinket in the chosen jar.
