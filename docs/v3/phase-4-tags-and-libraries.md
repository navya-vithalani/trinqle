# Phase 4: Tags and libraries

**Goal.** Tag words and phrases in any text with library items, with aliases, colours and underline styles; tag-to-entry suggestions; a full library manager. Releases as **v3.1.0**.

**Depends on.** Phases 1 to 3. Reuse the range selection component from phase 2.

## Tasks

### 4.1 Spans
- `spans` repository: create, update rating, delete; `sourceType` in `answer`, `entryLabel`, `capture`, `captureTranscript` and `dayHighlights`; offsets into the plain text plus a copy of the quoted text; `itemId`; optional rating 0 to 10.
- Closed-chapter hooks apply. Deleting an item or merging items updates spans (merge points spans at the target item).
- Tests, including offset validation against the quote.

### 4.2 Tagged text rendering
- A `TaggedText` component renders plain text with underlines in the library's colour and style (solid, dotted, dashed, wavy, double). Colour is never the only cue (different styles per library); tapping a tag shows the library and item.
- Use it in entry screens, the Inbox, the Day Review and everywhere user text is read. Text is plain; line breaks are kept.

### 4.3 Tag mode and the popup
- Text qubits (and capture text, transcripts, entry labels, day highlights) gain two modes: **Edit** (cursor and keyboard) and **Tag mode** (no cursor; tap a word, tap a second word to select the range).
- The popup after a selection offers **Tag** (choose a library, then pick an item or create one on the spot), **Rate** (optional rating for that tag, in the user's chosen display), and on captures **Make entry** (the Split from phase 2).
- Editing text that already has tags re-anchors tags by the stored quote; any tag touching the edited region is dropped, with an undo toast.

### 4.4 Aliases and dictionary highlights
- If the selected text differs from the item's name, offer to add it as an **alias** (a toast with undo; confirmation is required, never silent). Never offer pronouns or very short words.
- Known item names and aliases found in text are shown as dotted suggestions; one tap confirms. Matching is whole-word and case-insensitive. Rejected suggestions are not offered again for that text.

### 4.5 Tag-to-entry suggestions
When a confirmed tag's library is the **label library** of one or more trinkets (with `suggestOnTag` on), the popup offers a shortcut such as **Add Meal: Puff**; if several trinkets share the library, a small menu lists them. Choosing one creates an entry of that trinket with the item as its label: on an unfiled capture it files the capture as that entry; on an existing entry's text it adds a child entry, so it inherits the parent's place and time. The tagged sentence is linked to the new entry as in Split. Offered only for confirmed tags, once per tag per text, dismissible, and not when the entry already has a nested entry with that label. Tests for each branch.

### 4.6 Library manager (full)
Libraries on one side and items on the other: add, rename, retire and restore, merge items, edit aliases, choose the **colour** (the palette tokens from architecture section 11) and **underline style**, and see usage counts (days, entries, tags). Each library's tags use the same colour and style everywhere. A **Retired** view with restore.

## Out of scope
Using tags in analysis (phase 5), Storybook rendering of tags (phase 6).

## Tests and acceptance
- Tag, rate, re-anchor on edit, merge items, alias confirmation, suggestion branches, `TaggedText` rendering.
- Selection works with a thumb on a phone-sized viewport; no accidental selections while scrolling.
- Lint, typecheck, unit and smoke tests green.

## Manual checks
1. Tag a long voice transcript on the phone; the selection feels fast and precise.
2. Alias confirmation does not nag; wrong aliases are easy to undo.
3. Underline styles are distinguishable in every theme and in the user's own colours.

## Release
Merge and tag **v3.1.0**.
