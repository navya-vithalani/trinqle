# Phase 4: Tags and libraries

**Goal.** Tag words and phrases in any text with library items, with aliases, colours and underline styles; automatic tagging of known items; tag-to-entry shortcuts; a full library manager. This adds tags on top of the structuring screen from phase 2. Releases as **v3.1.0**, or as part of v3.0.0 if it is ready in time (see `README.md`).

**Depends on.** Phases 1 to 3. Reuse the range selection component from phase 2.

## Tasks

### 4.1 Spans
- `spans` repository: create, update rating, delete; `sourceType` in `answer`, `entryLabel`, `capture` and `captureTranscript` (the user-written text version); offsets into the plain text plus a copy of the quoted text; `itemId`; optional rating 0 to 10; `auto` (true when the app created the tag) and `rejected` (true when the user removed an automatic tag; the span is kept hidden so it is not created again).
- Closed-chapter hooks apply. Deleting an item or merging items updates open-chapter spans in place (closed chapters stay static on disk while `mergedInto` unifies Insights cleanly).
- When **Use text** (or excerpt **Make entry**) copies a capture's text into a text qubit (phase 2.5), spans fully inside that range (rejected automatic ones included) are copied with offsets shifted by `-range.start`; partially overlapping spans at boundaries are dropped.
- Tests, including offset validation against the quote and the copy on Use text.

### 4.2 Tagged text rendering
- A `TaggedText` component renders plain text with underlines in the library's colour and style (solid, dotted, dashed, wavy, double). Colour is never the only cue (different styles per library). Rejected spans are not drawn.
- Use it in entry screens, the structuring screen, the Inbox, the Day Review and everywhere user text is read. Text is plain; line breaks are kept.

### 4.3 Tag mode and the popups
- Text qubits (and capture text, text versions of voice captures, plus non-auto entry labels when enabled per trinket) can toggle anytime between **Edit** (cursor and keyboard) and **Tag mode** (no cursor; tap a word, tap a second word to select the range; long-press on any word—including already-tagged words—also starts or extends a range selection across existing tags). Unsaved modal entries stage spans in draft state until Save. Punctuation is tokenized separately with trailing punctuation excluded.
- **Selection bar & popups** (as soon as even one word is selected in Tag mode): a non-blocking inline action bar offers **Mark as tag** (choose a library, then pick an item or create one on the spot—with an optional unchecked **Add as alias** toggle when selected text differs from the item name), **Rate** (optional rating for that tag, using the tag-rating display preference in Settings), **Make entry**, and **Link entry** (attach an existing entry to that exact text span), while keeping 2nd-word tap live to extend the phrase. Make entry from an entry's text creates a top-level entry with a text-span `EntryLink` (background tint in the trinket's color), while captures continue supporting filed/excerpt links (`CaptureLink`).
- **Overlapping layers popup:** When linked entry background tints and library tag underlines overlap on a word, tapping opens a compact inline layer cycler starting on the linked entry layer and rotating through overlapping layers on re-tap or **Next layer**. On a single Tag layer, the Tag popup shows the library and item, **Remove tag**, **Rate**, **Add to [qubit]** (4.5b) and the tag-to-entry shortcut (4.5). Removing an automatic tag marks it `rejected`.
- Editing text that already has tags re-anchors tags by the stored quote; any tag touching the edited region is dropped, with an undo toast.

### 4.4 Auto-tagging and aliases
- **Auto-tagging:** when text is saved, every known item name and alias found in it is tagged automatically (`auto: true`). Matching is whole-word and case-insensitive; the longest match wins; no minimum character length or hardcoded pronoun list is applied; a name that exists in two libraries is left untagged (the user can tag it). Rejected tags are not created again for that text. Auto-tagging is not retroactive: adding an item or alias later does not change existing text (see `backlog.md`).
- Each library has an **auto-tag** switch (default on). Libraries of common words (such as "Home") can turn it off.
- Auto tags count like any other tag in analysis; removing a wrong one is how the user corrects the data.
- **Aliases:** never auto-added or silently saved. Only saved when the user explicitly turns on the **Add as alias** toggle inside the tag popup when linking mismatched text.

### 4.5 Tag-to-entry shortcuts
When the tapped tag's library is the **label library** of one or more trinkets (with `suggestOnTag` on), the tag popup offers a shortcut such as **Add Meal: Puff**; if several trinkets share the library, a small menu lists them. Choosing one creates an entry of that trinket with the item as its label and links the tagged sentence to it with its range:
- on a capture that was filed as an entry, the new entry is a **child** of that entry; on an entry's text, it creates a top-level entry linked to that exact text span via `entryLinks`;
- on an unfiled capture, the entry is created from the tagged sentence at top level and the capture stays unfiled (it can be filed later; see 2.5);
- not offered when the entry already has a nested entry with that label.
Tests for each branch.

### 4.5b Add the tagged item to a library qubit
In the tag popup, when the tagged text belongs to an entry (a text answer of that entry, or a capture filed as that entry) and the entry's trinket has a library qubit using the **same library as the tag**, offer **Add to [qubit title]** (one line per matching qubit). Choosing it sets or extends that qubit's answer for the entry with the tagged item (answer plus `answerLinks`); the text and the tag are not changed.
- Offered only when the qubit has room (multi-select below its limit, or single-select and empty) and the item is not already picked. A single-select qubit holding another item shows **Replace [current] with [item]**.
- Not offered for an unfiled capture, for closed chapters, or while the entry is an unsaved form-view draft.
- The pick and the tag are independent afterwards. Analysis counts an item once per day however it appears (architecture 9.2).
- Tests: multi-select with room, at its limit, single-select empty, single-select replace, two matching qubits, already picked, unfiled capture, closed chapter.

### 4.6 Library manager (full)
Libraries on one side and items on the other: add, rename, retire and restore, merge items, edit aliases, choose the **colour** (the palette tokens from architecture section 11) and **underline style**, set the **auto-tag** switch, and see usage counts (days, entries, tags). Each library's tags use the same colour and style everywhere. A **Retired** view with restore.

## Out of scope
Using tags in analysis (phase 5), Storybook rendering of tags (phase 6).

## Tests and acceptance
- Tag, rate, remove, re-anchor on edit, merge items, alias confirmation, auto-tagging (match rules, ambiguity, rejection stays rejected, switch off), shortcut branches, add-to-qubit branches, `TaggedText` rendering.
- Selection works with a thumb on a phone-sized viewport; no accidental selections while scrolling; tapping a tag never removes it.
- Lint, typecheck, unit and smoke tests green.

## Manual checks
1. Tag a long capture on the phone; the selection feels fast and precise.
2. Write a text with names from a library: they are tagged on save; remove one through the popup; it does not come back.
3. Alias confirmation does not nag; wrong aliases are easy to undo.
4. Underline styles are distinguishable in every theme and in the user's own colours.
5. Ramble, tap "Puff", choose Add Meal: Puff, and see the Meal appear inside the Moment.
6. In an entry with a People library qubit, tap a tagged name in its text, choose Add to People, and see the name picked while the text stays the same.

## Release
Tag **v3.0.0** on `main`
