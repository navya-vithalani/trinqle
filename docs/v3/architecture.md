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

## 1. What the app is

Trinqle is a local-first, offline personal journal: a mobile PWA wrapped for Android with Capacitor (React, TypeScript, Dexie/IndexedDB). No accounts, no cloud, no AI. Data lives on the device; backups are files the user keeps. Optional speech-to-text (on-device, or opt-in online with the user's own key) is the only model.

Two ideas run through it:

- **Capture is instant and unstructured; structure is added later.** The user can grab a thought, voice note, photo or short video in two taps, and organise it when they have time.
- **Nothing about a person's life is hard-coded.** The app is empty until the user builds their own Studio.

The main surfaces: Home, Archive (search, Storybooks, carousels), Dashboard, Insights, Explore (charts), Profile (Studio, settings, backups). Time is organised in **chapters** (20 to 45 day spans) that end in a read-only **Storybook**. There is also an optional cycle-tracking module, several themes, and an animated companion character.

## 2. Vocabulary

- **Capture:** a raw, timestamped item of type text, voice, photo or video, saved in the Inbox. The original is never lost.
- **Jar:** a group of trinkets, shown as a circular icon on Home. (Examples: Moments, Body, Dreams, Reflection.)
- **trinket:** a template for something the user records: a Moment, a Dream, a Meal, a Gratitude note. It defines the qubits, an optional label, an optional rating, and whether it can happen many times a day.
- **Qubit:** one typed field inside an trinket.
- **Entry:** one filled-in instance of an trinket on a date (one particular dream, one particular meal). Entries can contain other entries.
- **Label:** an optional per-entry title, either free text or a library pick.
- **Library:** a named collection of items (People, Places, Food). **Item:** one member (Rahul). Used as a tag on text and as a label or a choice in a qubit.
- **Tag (span):** a marked word or phrase inside any text, linked to a library item.
- **Day Review:** the ceremony that closes a day: review everything, add a day title, rating and identifiers, then Save day.
- **Studio:** the editor where the user builds modes, trinkets, qubits and libraries.
- **Gallery:** a catalogue of the presets built into the app (today only QOTD). Presets cannot be created, edited or imported; they can only be picked.
- **Studio import:** a JSON file that creates or updates a whole Studio at once.

## 3. Data model

All records have `id` (UUIDv7), `createdAt`, `updatedAt` and an optional `deletedAt` (soft delete). Structure records (modes, trinkets, qubits) also have optional `validFrom` and `validTo` dates, so changing the structure never rewrites history: it applies from a date forward, and retired structure stays readable on old days.

### 3.1 Structure

- **jars:** `title`, `icon` (Icon Registry key), `color` (palette token), `order`, `showWhen?`, `importKey?`.
- **trinkets:** `modeId`, `title`, `icon?`, `order`, `repeats` (boolean: one entry per day, or many), `gated` (boolean: a checkbox in the header; the rest shows only when on), `required` (boolean; see section 14), `label` (section 3.3), `rating` (section 3.3), `children` (trinket ids suggested in the 'Add inside' menu), `suggestOnTag` (boolean, default true; only meaningful when the label jar is 'library'; see section 6), `showWhen?`, `importKey?`.
- **qubits:** `trinketId`, `kind`, `title`, `order`, `level` ('core' or 'extra'), `config` (by kind), `inherit` (boolean, default true for kinds time and library), `showWhen?`, `importKey?`.
- **libraries:** `name`, `color` (palette token), `underline` ('solid', 'dotted', 'dashed', 'wavy', 'double'), `retired?`, `importKey?`.
- **items:** `libraryId`, `name`, `aliases` (string array), `retired?`, `mergedInto?`.

### 3.2 Qubit kinds and their configs

- **yesno:** `tracking?` (a goal: want yes or no).
- **scale:** `display` ('stars', 'slider', 'blocks', 'faces'). Stored 0 to 10 internally whatever the display.
- **number:** `unit?`, `min?`, `max?`, `aggregate?` ('sum', 'avg', 'last'), `target?`, `zeroOnSavedDay?` (boolean).
- **text:** `multiline` (boolean), `maxLength?`, `tags` (boolean, default true). Plain text only: no formatting. Line breaks are kept.
- **time:** `snapMinutes?`, `accepts` (subset of 'start', 'end', 'duration', 'at'; default all), `anchor` ('startsOnDay' default, or 'endsOnDay' for things like sleep logged on the wake day). See 3.4.
- **library:** `libraryId`, `multi` (boolean), `creatable` (boolean), `autofill?` (for example 'labelSource.theme').
- **photo:** `max?` (number of photos).
- **video:** `maxSeconds` (default and hard limit 20).
- **voice:** `maxSeconds` (default 300). A recording only; no transcription unless the user asks for it.
- **link:** a URL plus the user's own title. The app never fetches previews.

### 3.3 Label and rating

Both are optional per trinket and apply to every entry of it.

- **label.mode:** 'none', 'text' (free text), 'library' (pick one item from `label.libraryId`), or 'auto' (filled from a built-in source with re-roll, such as the Question of the Day; this jar exists only inside built-in presets and cannot be used by trinkets the user creates). The label is stored on the entry, so a changing source (like the daily QOTD prompt) is remembered for each day.
- **rating.mode:** 'none' or 'scale' with a `display`. A rating is the entry's headline score (0 to 10 internally).

A label is a title for lists, cards, the timeline and search. It is not a qubit.

### 3.4 Entries, answers and how they relate

- **entries:** `date` (logical date, YYYY-MM-DD), `trinketId`, `instance` (1, 2, 3 for that trinket on that date), `parentEntryId?`, `label?` (`{ text }` or `{ itemId }`), `labelMeta?` (for auto labels: `{ source, promptId?, rerolls? }`), `rating?`, `skipped?` (boolean; see section 14), `practice?` (boolean; see section 15). Unique on `date + trinketId + instance`. An entry holds what belongs to the whole instance. An trinket that does not repeat has only instance 1.
- **answers:** `date`, `trinketId`, `qubitId`, `instance`, `value`. Unique on `date + qubitId + instance`. An answer is the value of one qubit for one entry. An answer always belongs to an entry; an entry may have no answers (just a label or an attachment). Entry and answers connect through the same `date + trinketId + instance` key.
- **answerLinks:** `answerId`, `date`, `libraryId`, `itemId` (library picks, one row per chosen item).
- **Nesting:** an entry can sit inside another entry through `parentEntryId`. This is per entry, not per trinket: a Conversation entry can be added inside one particular Moment entry, while Moment and Conversation remain independent trinkets. Any trinket can be added inside any entry, to a maximum depth of 3 levels. The parent trinket's `children` list only decides which trinkets show first in the 'Add inside' menu.
- **Answer values:** boolean, number, string, a time value, `{ mediaIds }` (photo, video, voice), `{ url, title? }` (link).
- **Time value:** any of `start` ('HH:mm'), `end`, `durationMin`, or `at` (a single point in time), stored exactly as entered, at most two of start, end and duration. The third is derived: start and end give duration; start and duration give end; end and duration give start. If the end is earlier than the start it crosses midnight. A duration alone is valid (it has no place on the clock). If three are entered and disagree, the two most recently edited win.

### 3.5 Inheritance

A child entry can leave a qubit empty and still have an effective value from its nearest ancestor. It is resolved when reading, never copied into the child:

- **library qubits:** inherit from the nearest ancestor that has exactly one answer for a library qubit with the same library. If that is ambiguous, nothing is inherited.
- **time qubits:** inherit the ancestor's effective time. The child's own time, if present, takes over.
- Set `inherit: false` on a qubit to opt out.
- Inherited values show dimmed with the source ('from Cafe visit').

Nested time never double-counts. In analysis, overlapping time ranges are merged, so a 2-hour cafe visit with a snack inside it is one 2-hour block. A child with only a duration and no place on the clock counts inside its parent.

### 3.6 Captures, media, tags

- **captures:** `at` (local timestamp), `date` (logical date), `type` ('text', 'voice', 'photo', 'video'), `label`, `labelAuto` (true if the app generated it), `text?` (original; never changed), `mediaId?`, `transcript?` (for voice; on-device, optional), `status` ('inbox', 'kept', 'filed'). Auto labels look like 'Voice note, 14:32'.
- **captureLinks:** `captureId`, `entryId`, `usedAnswerId?` (set when the capture's text was copied into a text qubit), `range?` (`{ start, end }`, set when only part of the capture text was split into that entry). A capture can be linked to several entries and an entry can have several captures. A capture always appears on its entry as an **attachment with its own label**; it never pours into a text qubit unless the user chooses 'use text'.
- **media:** `kind` ('photo', 'video', 'audio'), `mime`, `bytes`, `durationSec?`, `width?`, `height?`, `path` (a file in app-private storage; a blob key on the web), `thumbPath?`, `takenAt`, `source` ('camera', 'gallery', 'recorder'), `caption?`. Files live outside the database. Photos are compressed (longest side 1600 px, JPEG). Videos are capped at 20 seconds.
- **spans (tags):** `sourceType` ('answer', 'entryLabel', 'capture', 'captureTranscript', 'dayHighlights'), `sourceId`, `start`, `end` (character offsets in the plain text), `quote` (a copy of the marked text, as a safety check), `itemId`, `rating?` (0 to 10, optional). Any text anywhere can carry tags. The library of the item decides the underline colour and style.

### 3.7 Days and chapters

- **days:** `date` (key), `chapterId`, `title?`, `highlights?`, `dayRating?` (1 to 5), `stickerId?`, `wordItemId?`, `colorKey?`, `backfilled?`, `savedAt?` (set by Save day), `editedAt?`.
- **chapters:** a span of 20 to 45 days. When a chapter is closed, everything dated inside it becomes read-only (entries, answers, captures, spans) and is frozen into a snapshot for the Storybook. Captures made today are unaffected; filing something into a day of a closed chapter is refused.

### 3.8 showWhen rules

A `showWhen` rule can sit on a mode, an trinket or a qubit. All conditions present must hold:

- `weekdays` (0 to 6, Sunday is 0), `monthDays`, `chapterDay`, `yearDate`, `date`
- `cycleActive` (true or false, for the optional cycle module)
- `timeWindow` (`{ from: 'HH:mm', to: 'HH:mm' }`, follows the logical day, so '21:00' to '03:00' crosses midnight and 01:00 still belongs to yesterday)
- `answer` (`{ qubitId, op, value }`: show only when another qubit has a given answer)

On a **mode**, an inactive state does not hide it: the icon is greyed out. Tapping it explains when it is active and offers 'Change settings'. On an trinket or qubit, an inactive state hides it. Rules never block capture, filing, or backfilling a past day.

## 4. Quick capture

A button is always visible in a bottom corner on every tab. Tapping it opens a small menu: **Type**, **Voice**, **Photo**, **Video**.

- Type: a text box. Voice: record and stop (transcription runs in the background on the device, if enabled). Photo: take or pick one. Video: take up to 20 seconds, with a countdown; importing from the gallery is also allowed (still limited to 20 seconds).
- After saving, one small sheet appears: an optional **label** field (blank means an auto label with type and time) and two buttons, **Review now** and **Later**. Later is the default and puts the capture in the Inbox.
- An Android home-screen widget and a notification shortcut open the same capture menu.

## 5. Inbox and review

Captures are optional. Every entry can be created directly, without any capture: from the jar grid (tap a mode, tap an trinket, tap Add), from the classic form view, from the Day Review, or inside another entry with 'Add inside'. Capture is only a faster way in for moments when there is no time to fill anything in. Entries with no capture, and captures that are never filed, are both complete and normal.

Home shows a banner while captures are waiting. The Inbox lists them. Opening a capture lets the user:

- Edit its label, play or view it, and (for text and transcripts) tag words and phrases.
- **File as a new entry:** choose an trinket; the entry is created for the capture's date and the capture is attached to it.
- **Attach to an existing entry:** pick an entry (today by default, other days available).
- **Split:** select part of the text and make that selection its own new entry, in any trinket. The rest stays.
- **Keep as is:** the capture stays in the archive as a complete record, searchable by its text, label, tags and time.
- Delete.

Filing never removes or alters the original capture.

## 6. Text and tagging

All text in the app is plain text. Any text field can carry tags.

- A text qubit has two modes. **Edit** shows the cursor and keyboard. After saving, **Tag mode** shows the text without a cursor: tapping a word selects it, tapping a second word selects the whole range between them. A small popup offers **Tag** (choose a library, then pick an item or create one on the spot), **Rate** (an optional rating for that tag) and, on captures, **Make entry**.
- If the selected text differs from the item's name, the selection is offered as a new **alias** of the item. The user confirms (a toast with undo). Very short words and pronouns are never offered.
- Known item names and aliases are highlighted as dotted suggestions that the user can confirm with a tap.
- Tagged text is underlined in the library's colour and style everywhere it is shown (forms, reading view, Storybook). Colour is never the only cue: styles differ per library and tapping a tag shows its library and item.
- **Tag-to-entry suggestions:** when the user confirms a tag whose library is the label library of one or more trinkets (with `suggestOnTag` on), the tag popup offers a shortcut such as 'Add Meal: Puff'. If several trinkets use that library, a small menu lists them. Choosing one creates a new entry of that trinket with the tagged item as its label. On an unfiled capture it files the capture as that new entry; on an existing entry's text it adds the new entry inside it, so it inherits the parent's place and time. The selected sentence is linked to the new entry (as in Split), so the story is not retyped. Suggestions appear only for tags the user confirms, never for dotted auto-highlights; each tag in a text is offered once and can be dismissed; nothing is offered if the entry already has a nested entry with that label.
- Editing text that already has tags re-anchors the tags by the stored quote. Any tag that touches the edited region is dropped, with an undo.

## 7. Home, navigation and day flow

Five tabs: Archive, Dashboard, Home, Insights, Profile (labels and icons vary by theme). Home, top to bottom: the Inbox banner (when something is waiting), the **Day Review card**, the greeting and companion character, the **jar grid**, the chapter carousel (heatmap and pinned charts), the month calendar, and a backup warning if no backup was made for two weeks.

- **jar grid:** three columns of circular icons, each with the mode's colour, icon and title. Tapping a jar shows its trinkets as small icons with the count of today's entries on the top right. Tapping an trinket lists today's entries as cards and offers **Add**. A toggle at the top switches between this icon view and a classic form view with everything expanded to scroll through.
- **trinket history:** from an trinket's icon menu, a screen lists every past entry of that trinket, newest first, with label, rating, date and a filter by date range and by tag. Tapping opens the entry (read-only if its chapter is closed).
- **Entry screen:** the label and rating (if the trinket has them), the qubits, the attachments (captures with their labels), the nested entries, and an **Add inside** button listing the trinket's `children` first.
- **Day Review:** unlocks in a time window set in Settings (for example 21:00 to 03:00; it never locks the rest of the app). It walks through all entries of the day by mode, lets the user review or edit anything, shows the trinkets that were left empty, and lets the user add the day title, the day rating (1 to 5) and identifiers (sticker, word, colour). **Save day** sets `savedAt` (it is blocked while a required trinket is unsatisfied; see section 14). Past days can be reviewed and saved afterwards.

## 8. Studio (Profile)

The Studio replaces any older form editor. It has:

- **Modes:** create, reorder, icon, colour, showWhen (including a time window), retire.
- **trinkets:** title, icon, repeats, gated, label mode, rating mode, children, showWhen, qubits (add, reorder, kind, config, level, inherit, showWhen).
- **Libraries:** a large manager: libraries on one side, items on the other; rename, retire, merge items, aliases, colour and underline style, and usage counts.
- **Gallery:** a catalogue of the presets built into the app. The user can use them but not create or import new ones. Adding a preset lets the user choose options (for QOTD, which themes) and the jar it goes into. QOTD is the only preset today: an trinket with an 'auto' label drawn from the built-in question bank (with re-roll), a theme qubit filled automatically from the prompt, and a text qubit for the answer.
- **Studio import and export:** a whole Studio as one JSON file (section 11). Imports never delete anything. A Studio import file can only pick built-in presets (section 11).

## 9. How analysis, Dashboard, Insights, Explore and Search work

This section defines how stored data becomes metrics, insights, charts and search results. It is also the checklist for whether a Studio design can show the trends its owner wants.

### 9.1 The derived layer

Everything below reads a derived, rebuildable layer built from entries, answers, library picks, tags, captures and days. It is never backed up and is rebuilt on restore. It has one row per date (the daily table) plus per-entry rows for tests that need individual entries.

### 9.2 What the Studio's data becomes

- A **non-repeating trinket** gives one value per day for each qubit.
- A **repeating trinket** gives one aggregate per day: scales are averaged; numbers use the qubit's aggregate (sum, average or last); times become merged minutes; yes/no is yes if any entry is yes; text counts as written if any entry has text; a library qubit counts an item as present if any entry picked it. It also gives an entries-per-day count, the average entry rating, and the presence of any label item.
- Kinds: yesno gives done or not; scale a value (0 to 10); number a value in its unit; time gives minutes (from the effective duration), time of day and a place on the day's clock; library gives presence of each item; text gives written or not plus word analysis; photo, video, voice and link give presence and counts only.
- An **item** counts as present on a day if it appears as a library pick, as a label, as a tag in any text, or as an inherited effective value on any entry that day. An item needs at least 3 occurrences before it is tested.
- The **day rating** (1 to 5) is mapped to 0, 2.5, 5, 7.5 and 10 so it can act as an outcome next to scales and numbers.
- **Nested time never double-counts:** overlapping ranges are merged before minutes are summed.
- **Saved days:** once a day is saved, an empty yes/no qubit in an active trinket counts as No, an trinket with no entries counts as 0 entries, and a number counts as 0 only if `zeroOnSavedDay` is on. Scales, ratings, text, library picks and times stay empty. Unsaved days make no claims of absence.

### 9.3 Insights

Insights are generated on the device, in the background, over the days of the user's history. Each one is a candidate pattern that is tested, scored and shown only if it is strong enough.

- **Outcomes** (the things to explain): scales, numbers, time minutes, entry ratings (as a daily average), and the day rating. Weekday effects are removed first when there is enough data, so Monday blues do not hide other patterns.
- **Drivers** (the things that might explain them): yes/no qubits, whether text was written, presence of library items, weekday, cycle phase, time of day, entry counts, and combinations of two or three of these. Lags of 0 to 3 days are allowed (something today shows up in what happens up to three days later).
- **Kinds of pattern found:** a yes/no or item present versus an outcome (rank test); a numeric driver versus an outcome (rank correlation); weekday effects; cycle-phase effects; combined rules; item A followed k days later by item B; unusual single days; rough or best stretches; step changes in level; streak records; best days versus the rest; repeating time sessions and links within a session; repeated phrases and phrases that go with a better or worse outcome; days that read alike (entries with the same label); and goal tests (how often a target is met, against the day rating, weekday or another factor).
- **Tag context:** a rated tag is an observation about an item. The context of that rating is every other tag in the same text, the entry's other answers (for example the place), its parent entries and its trinket. For each rated item, ratings with and without a context are compared across entries using the same rank tests, with a minimum number of entries on each side. This is how 'meals rate higher at some places' or 'dreams with a certain theme are rated higher' can be found.
- **Scoring:** every candidate has a sample size, a p-value, a corrected q-value (a false-discovery correction across all tests), an effect size, a direction, a plain-language headline, supporting facts, evidence days and often a chart. Sureness (0 to 10) and surprise (0 to 10) combine into a score, the square root of their product. Insights above a bar (default 6.5) are shown, with a minimum number shown (default 20) and a minimum of 5 days of data. A single run can evaluate up to 50,000 tests.
- **User control:** insights can be rated, filtered by status (active, rated, discarded) and by type, and discarded for good (a discarded insight never returns).
- **Limits to be honest about:** these are patterns, not proofs of cause. Trends need volume: a weekly pattern needs several weeks; a rating needs enough entries on each side. Free text alone is searchable but is not a trend unless tags, ratings or phrases connect it to something. If the user only tags things on good days, patterns will be biased; saved days and consistent logging reduce this.

### 9.4 Dashboard

The Dashboard shows the current chapter. It has a search box, a starred toggle and category chips: Yes/No, Scale and number, Time range, Text, Library by part, Library by item.

- Each tracked qubit has a chart card by kind. Time qubits also feed a polar clock and day lines that show the whole day laid out, using merged time across entries. Repeating trinkets show entries per day and their aggregates.
- A library-item history view lists every day, entry, tag and capture that mentions an item. A metric detail view opens any card.
- Charts saved from Explore appear first, and up to 5 charts can be pinned to Home next to the chapter heatmap.
- The dashboard is a view of the data; changing how it renders never changes stored records.

### 9.5 Explore

Explore builds a chart from any metric: choose an outcome and optionally a factor, a line chart (outcome over time) or a scatter (factor against outcome), a lag of 0 to 3 days, and a range (this chapter or custom dates). Charts can be saved and pinned to Home. Entry counts, entry ratings, tag ratings, minutes and every kind of qubit metric are available as outcomes or factors.

### 9.6 Search

One search covers everything (details in section 10). It looks at the user's own words, labels, tags and aliases, so a remembered detail like 'the guy at the market' or 'that train dream' finds the entry or capture, and its day.

### 9.7 Checking a wished-for trend against a Studio design

For each thing the user wants to learn, check that the Studio has both sides:

- 'Does X affect my mood?': an outcome (a mood scale, an entry rating, or the day rating) and X as a yes/no, a library item, a time of day, an entry count or a duration.
- 'Which places make meals taste better?': a rated meal entry (entry rating or a rated tag) and a Where library qubit that the meal inherits or sets itself.
- 'How much time do I study per week?': a time qubit (duration, or start and end) on the entry, with entries of that trinket or label.
- 'How do my dreams relate to my sleep?': a dream rating or scale qubits, and a sleep time qubit anchored to the wake day; the lag of 0 or 1 day links them.
- 'Have I stopped leaving the house?': an entry or library item that marks going out, and days that are saved, so that missing is read as absence.
- 'What do I keep thinking about?': tags and aliases on text, and repeated phrases.

If a wish needs an outcome or driver the Studio does not provide (for example text with no rating, tag or count), tell the user what to add, or record it as a Spec Gap.

## 10. Search, archive, backups

- **Search:** one search over entry labels, text answers, captures (unfiled ones; filed originals are grouped under their entry), voice transcripts, tag names and aliases, trinket titles, link titles and media captions. It handles stemming and small typos, and it is saved on the device and updated as the user writes. Results show the day, the jar and the trinket.
- **Archive:** Storybooks, great days and tough days, a QOTD carousel, a Photos carousel (all photos, with captions and dates), and search.
- **On this day:** resurfaces what happened on this date in earlier years.
- **Backups:** one ZIP: `data/` (one JSON file per table) and `media/` (files named by id), with a format version. Two kinds: a **Data backup** (no media; small; used for automatic backups) and a **Full backup** (with media; on demand). Derived data is never backed up and is rebuilt on restore. A PIN lock protects the screen, but data is not encrypted.

## 11. The Studio import file

A single JSON file, UTF-8, with this shape (all top-level sections except `format` and `formatVersion` are optional):

```
{
  "format": "trinqle-studio",
  "formatVersion": 1,
  "meta": { "name": "", "description": "", "author": "" },
  "settings": {
    "dayReview": { "from": "21:00", "to": "03:00" },
    "capture": { "videoMaxSeconds": 20, "transcriptionModel": "base.en" }
  },
  "aliases": { "mood": "trinketKey.qubitKey.value" },
  "libraries": [
    { "key": "", "name": "", "color": "", "underline": "solid",
      "items": [ { "name": "", "aliases": [] } ] }
  ],
  "modes": [
    { "key": "", "title": "", "icon": "", "color": "", "showWhen": {},
      "trinkets": [
        { "key": "", "title": "", "icon": "", "repeats": false, "gated": false,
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
  "presets": [ { "id": "qotd", "modeKey": "", "options": {} } ]
}
```

Field notes:

- `key`: a stable short id the file uses to refer to things (letters, digits, '-' and '_'; at most 40 characters; unique within its kind). Keys are stored on the created records as `importKey`, so importing the same file again matches existing records instead of duplicating them.
- `color`: one of the palette tokens, which are safe in every theme: `rose`, `orange`, `amber`, `lime`, `emerald`, `teal`, `sky`, `indigo`, `violet`, `pink`, `slate`, `stone`.
- `underline`: `solid`, `dotted`, `dashed`, `wavy`, `double`.
- `icon`: an Icon Registry key (a Lucide icon name such as `Moon`, `Coffee`, `Users`, `Dumbbell`). An unknown key falls back to a plain circle.
- `label` and `rating`: labels are `{ "mode": "none" }`, `{ "mode": "text" }` or `{ "mode": "library", "libraryKey": "..." }` (the 'auto' jar exists only inside built-in presets and is not allowed in files); ratings are `{ "mode": "none" }` or `{ "mode": "scale", "display": "stars" }`.
- `suggestOnTag`: optional boolean (default true) on an trinket whose label jar is 'library'; set false to stop tag suggestions for it. `children`: trinket keys. `qubit.config.libraryKey` refers to a library key. Time qubits take `accepts`, `anchor`, `snapMinutes`.
- `aliases`: an optional map from a short semantic name (for example `mood`, `sleepMinutes`, `exercise`, `study`, `studyMinutes`, `water`, `bath`, `screenHours`, `happiness`, `energy`) to a target written as `trinketKey.qubitKey.metric`, where metric is `value` (scale or number), `done` (yes/no), `minutes` (time) or `written` (text). The app stores the map as a setting, includes it in Studio exports, and uses it for the companion's greetings (their rules read recent mood, sleep, exercise and so on through these names). Rules that need an alias the Studio does not define are skipped. An Update import merges the map by name.
- `presets`: each entry picks one of the app's built-in presets by `id` and adds it to the jar with the given `modeKey`. The file cannot define a preset, and an unknown id fails validation. The only built-in preset is `qotd`; its `options` may hold an optional `themes` list (all themes if omitted; the Gallery screen shows the theme ids).
- Import jar is chosen in the app when importing, not in the file: **Add** (create what is new, skip matches) or **Update** (also update titles and settings of matched records; changes take effect from the import date forward). Importing never deletes data and never changes past answers.

### 11.1 A small worked example

```json
{
  "format": "trinqle-studio",
  "formatVersion": 1,
  "meta": { "name": "Sample studio", "description": "Moments, dreams, body and reflection" },
  "settings": { "dayReview": { "from": "21:00", "to": "03:00" } },
  "libraries": [
    { "key": "people", "name": "People", "color": "violet", "underline": "solid",
      "items": [ { "name": "Rahul", "aliases": ["Rahul bhaiya"] } ] },
    { "key": "places", "name": "Places", "color": "emerald", "underline": "dotted",
      "items": [ { "name": "Home" }, { "name": "College" }, { "name": "Cafe" } ] },
    { "key": "food", "name": "Food", "color": "orange", "underline": "wavy",
      "items": [ { "name": "Tea", "aliases": ["chai"] }, { "name": "Puff" } ] },
    { "key": "dream-themes", "name": "Dream themes", "color": "indigo", "underline": "dashed",
      "items": [ { "name": "Flying" }, { "name": "Being chased" } ] }
  ],
  "modes": [
    { "key": "moments", "title": "Moments", "icon": "Sparkles", "color": "amber",
      "trinkets": [
        { "key": "moment", "title": "Moment", "icon": "Sparkles", "repeats": true,
          "label": { "mode": "text" },
          "rating": { "mode": "scale", "display": "faces" },
          "children": ["meal", "conversation"],
          "qubits": [
            { "key": "where", "title": "Where", "kind": "library", "level": "core",
              "config": { "libraryKey": "places", "multi": false, "creatable": true } },
            { "key": "when", "title": "When", "kind": "time", "level": "core",
              "config": { "accepts": ["start", "end", "duration", "at"], "snapMinutes": 5 } },
            { "key": "story", "title": "What happened", "kind": "text", "level": "core",
              "config": { "multiline": true } },
            { "key": "thoughts", "title": "Thoughts", "kind": "text", "level": "extra",
              "config": { "multiline": true } },
            { "key": "photos", "title": "Photos", "kind": "photo", "level": "extra",
              "config": { "max": 6 } }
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
              "config": { "display": "faces" } }
          ] }
      ] },
    { "key": "dreams", "title": "Dreams", "icon": "Moon", "color": "indigo",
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
    { "key": "body", "title": "Body", "icon": "Heart", "color": "rose",
      "trinkets": [
        { "key": "sleep", "title": "Sleep", "icon": "BedDouble", "repeats": false,
          "label": { "mode": "none" },
          "rating": { "mode": "scale", "display": "faces" },
          "qubits": [
            { "key": "slept", "title": "Slept", "kind": "time", "level": "core",
              "config": { "accepts": ["start", "end", "duration"], "anchor": "endsOnDay" } }
          ] },
        { "key": "bath", "title": "Bath", "icon": "Droplets", "repeats": false, "gated": true,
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
            { "key": "exercise-time", "title": "How long", "kind": "time", "level": "core",
              "config": { "accepts": ["duration", "start", "end"] } },
            { "key": "exercise-notes", "title": "Notes", "kind": "text", "level": "extra",
              "config": { "multiline": true } }
          ] }
      ] },
    { "key": "reflection", "title": "Reflection", "icon": "Sun", "color": "teal",
      "showWhen": { "timeWindow": { "from": "21:00", "to": "03:00" } },
      "trinkets": [
        { "key": "gratitude", "title": "Gratitude", "icon": "Heart", "repeats": false,
          "label": { "mode": "none" },
          "rating": { "mode": "scale", "display": "faces" },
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
  "presets": [ { "id": "qotd", "modeKey": "reflection" } ]
}
```

## 12. Validation rules for Studio import files

1. The file is valid JSON, `format` is `trinqle-studio` and `formatVersion` is 1.
2. Every `key` is unique within its kind (libraries, modes, trinkets; qubit keys are unique across the whole file), uses only letters, digits, '-' and '_', and is at most 40 characters.
3. Every `libraryKey` refers to an existing library; every `children` entry refers to an existing trinket key; every `modeKey` in `presets` refers to an existing mode; every preset `id` is a built-in preset (only `qotd`); an trinket never lists itself as a child.
4. Colours and underline styles use only the allowed tokens. Time windows use 'HH:mm'. Weekdays are 0 to 6.
5. Qubit kinds are only: yesno, scale, number, text, time, library, photo, video, voice, link. `library` qubits need `libraryKey`. Scale and rating displays are only stars, slider, blocks or faces. Video `maxSeconds` is at most 20.
6. Label jar 'library' needs `libraryKey`; jar 'auto' needs a known `source`. Label jar 'auto' is never allowed in a file. A rating or label is never required.
7. An trinket with `repeats: false` has exactly one entry per day. Do not use it for things that can happen several times a day.
8. Modes should number about 9 or fewer; trinkets should have about 8 or fewer qubits. `required`, `gated`, `repeats` and `suggestOnTag` are booleans.
9. Every alias target refers to an existing trinket key and qubit key in the file, with a metric valid for that qubit's kind.

## 13. Database and table names

v3 uses a **new IndexedDB database** (name: `trinqle-v3`). The v2 database (`trinqle`) is never migrated and never modified by v3. On first launch v3 checks whether the old database exists and, if so, shows a notice with **Delete old data** (and a reminder to export a chapter ZIP from the old app first). Because the database is new, tables take their final names with no migration:

- Structure: `modes`, `trinkets`, `qubits`, `libraries`, `items`.
- Records: `entries`, `answers`, `answerLinks`, `captures`, `captureLinks`, `media`, `spans`, `days`.
- Time and book: `chapters`, `chapterFrozen`, `chapterPhotos` (kept only so imported legacy chapters keep their photos), `bookPicks`, `cycles`, `stickers`.
- Analysis and app: `insights`, `runs`, `baselines`, `savedCharts`, `settings`.
- Derived and rebuildable (never backed up): the facts store and the search index.

All tables are created once, in phase 1, even if some stay empty until a later phase, so later phases add no migrations. Old type definitions live in `src/legacy/` and are used only by the importer. v2 Full Backups are **not** restorable in v3 (use the chapter ZIPs); v3 has its own backup format (section 10).

## 14. Required trinkets, "Nothing today", and Save day

- `required` is a setting of the trinket and is versioned like every other trinket setting (it follows `validFrom` and `validTo`). Turning it on never makes earlier days incomplete.
- A required trinket is **satisfied** on a day if at least one non-deleted entry of it exists, or the user tapped **Nothing today**. Nothing today creates an entry with `skipped: true` and no answers. A skipped entry satisfies the requirement, never counts as an entry in counts, and never contributes values. For a `gated` trinket, answering the gate either way satisfies it.
- An trinket that is hidden on that date (its own `showWhen`, or its mode's `showWhen`, or an inactive validity range) never blocks anything.
- **Save day is disabled** while any required, visible trinket is unsatisfied. The Day Review lists what is missing with a button to fill each one, or to tap Nothing today.
- Past days follow the same rule, using the trinket settings that were valid on that date.

## 15. Chapters, scheduled start and practice mode

- Onboarding and Settings let the user **schedule the first chapter**: a start date and a length (20 to 45 days), or start today, or decide later.
- While there is **no active chapter** the app is in **practice mode**. Everything works (Studio, jar grid, capture, Day Review, charts, search), and saving works, but every record created is stamped `practice: true` by one central database hook (on entries, answers, answerLinks, captures, captureLinks, media, spans and days). A banner says so. Practice records have no chapter.
- **Clear practice data** (Settings and the banner) deletes all practice-stamped records and their media files, and leaves the Studio, libraries and settings untouched.
- When the scheduled start date arrives (checked on app open, using the logical day), the app creates the chapter, offers to clear practice data (default: clear), and leaves practice mode.
- Imported legacy chapters are never practice data.

## 16. Legacy chapter import (v2 chapter ZIP)

The importer reads the v2 chapter archive (`formatVersion 2`) and creates a **closed, archive-only chapter**:

- Imported: the chapter record (marked `legacy: true`), `chapterFrozen.json` with its snapshot (`schemaVersion` 3), the chapter photos into `chapterPhotos`, day summaries (title, rating, identifiers, chapter) so calendars and heatmaps work, stickers, and cycles if present.
- **Not** imported: v2 answers, questions, parts and sections. Legacy days have no entries, are excluded from insights and search results beyond their Storybook, and stay read-only.
- The v2 Storybook renderer and frozen snapshot schema 3 are kept forever, so an imported Storybook looks exactly as it did. New chapters freeze with `schemaVersion` 4 (phase 6).
- Reuse the existing import dialog and its conflict modes (skip, overwrite, import as copy).

## 17. Quick Capture and Day Review details

- **Auto labels** for captures: type and local time, such as 'Voice note, 14:32'. A user label replaces it and sets `labelAuto` to false.
- **Day Review** unlocks in the window from Settings (default 21:00 to 03:00, following the logical day), never locks the rest of the app, and can be opened for past days. **Save day** sets `savedAt` (subject to section 14). Reopening a day clears `savedAt` and its derived absence facts.

## 18. Voice transcription

Voice captures are recorded first and transcribed in the background. The same provider chain as v2.2 applies: online first (Groq `whisper-large-v3-turbo`, the user's own key, opt-in) then offline (Whisper `base.en`, downloaded once). A failure never blocks capture. The audio file is kept as the original until the user deletes it; the transcript is editable text. If neither engine can run, the transcription job waits and retries later.

## 19. Built-in presets

Presets ship inside the app and cannot be created, edited or imported. The only preset is `qotd`:

- trinket **Question of the Day**: `repeats: false`, label jar `auto` with source `qotd` (the day's prompt from the built-in bank, re-rollable; `labelMeta` stores `{ source: 'qotd', promptId, rerolls }`), no rating.
- Qubits: **Theme** (library qubit, library "QOTD themes", filled automatically from the prompt, `autofill: 'labelSource.theme'`) and **Answer** (multiline text, taggable).
- Import options: which prompt themes to include, and the jar to place it in. The prompt bank, themes and rotation logic come from the existing QOTD module.
