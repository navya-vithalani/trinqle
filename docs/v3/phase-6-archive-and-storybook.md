# Phase 6: Archive and Storybook

**Goal.** Close chapters and make Storybooks from the new model: a new frozen snapshot, new Storybook sections for entries, media and tags, new exports, the Archive carousels and a chapter archive format that includes media. Releases as **v3.3.0**. This must land before the first v3 chapter closes.

**Depends on.** Phases 1 to 5. The Storybook renderer for legacy chapters (snapshot schema 3) stays untouched.

## Tasks

### 6.1 Freezing (snapshot schema 4)
- When a chapter closes, freeze a self-contained snapshot (`chapterFrozen`, `schemaVersion` 4): the Studio structure as it applied during the chapter (jars, trinkets, qubits, libraries and items with their colours and underline styles), all entries, answers, links, spans and day records for the chapter, each day's generated **highlight sentence** (architecture 14.3) as text, and references to the media used (with thumbnails or copies as needed so an exported book is self-contained).
- A closed chapter is immutable; the existing hooks keep it read-only. Keep the existing freeze tests' approach and add tests for the new content, including nested entries and tags.
- Before freezing, the ceremony lists any **unsaved days** and offers to review them first (backfill is not possible after closing); closing anyway freezes them as they are, with no absence claims.
- Reuse the Closing Ceremony; adapt its summary steps to the new model (counts by jar, best and toughest days, starred entries).

### 6.2 Storybook sections and the reading view
- The book's pick system (`bookPicks`) now picks entries, photos and videos' stills, tagged passages and days. Update the builder and pick modals (`StorybookBuilderModal`, `StorybookPickModal`) to choose from entries (including nested ones) and media.
- New sections: **Moments** cards or carousel (entries by jar with label, rating, tagged text underlined), **Photos of the month**, the chapter overview, great and tough days (with each day's highlight sentence), a **reading view** that browses every day's entries grouped by jar with nesting indented, and the day identifiers.
- Plain text with underlines in the library styles; the book is themed like today.

### 6.3 Exports
- Web view, print PDF, standalone offline HTML and ZIP: keep every existing export, now carrying the new content and media. Large media is downscaled for the exported book.
- **Chapter ZIP v3** (`formatVersion 3`): includes the snapshot, the chapter's data and the media. The importer reads v2 and v3 archives. Open-chapter backups remain.

### 6.4 Archive screen
- Carousels: Storybooks, Great days, Tough days, a **Photos** carousel (all photos and video stills from entries and captures, using the `PhotoViewer`), and the **QOTD** carousel (from entries of the QOTD trinket). Search and the On this day shelf from phase 5 sit here too.
- Legacy chapters appear alongside new ones and open with the legacy renderer.

### 6.5 Calendar and layers
Restore the calendar layers (completion, rating, cycle, custom) and the day preview strip on the new model. The completion layer uses the same entry-count shading and unsaved badge as the Home heatmap (phase 3). Custom layers can show any qubit flagged `showInCalendar`, or a dot for entries of a chosen trinket. The day preview shows the highlight sentence and opens the Day page (phase 5).

## Out of scope
New themes, fun onboarding, custom chart colours (see the backlog).

## Tests and acceptance
- Close a chapter with a realistic seeded dataset; the Storybook builds and exports in all formats; the exported book is self-contained and opens offline.
- Chapter ZIP v3 round-trips (export, wipe, import, identical book).
- A v2 chapter ZIP still imports and renders.
- Lint, typecheck, unit and smoke tests green.

## Manual checks
1. Close a real chapter on the phone; build the book; export the HTML and the PDF; open them on another device.
2. Photos carousel and reading view feel fast with several hundred media items.
3. The imported legacy Storybook still looks right.

## Release
Tag **v3.3.0** on `main`.
