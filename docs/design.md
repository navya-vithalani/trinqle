# Trinqle: Design System (v2.2.0)

Mood: calm, tactile, uncluttered, local-first. Icons come strictly from the active semantic **Icon Registry** (`lucide-react`); zero emojis appear anywhere in UI or copy.

## 1. Visual Token System
Every component styles itself through CSS variables injected by `src/themes/registry.ts`. Thirteen complete **single-look themes** ship bundled with local `@fontsource/*` fonts (no runtime light/dark toggle or archive monochrome override):
1. `cutesy-light` / `cutesy-dark`
2. `clay-light` / `clay-dark`
3. `retro`
4. `royal`
5. `newspaper`
6. `cyberpunk`
7. `minimal-pro`
8. `comic`
9. `pixel`
10. `paper-journal`
11. `midnight`

Each theme defines both app tokens (`color` including `muted`, `onAccent`, `onInk`, plus `shape`, `depth`, `type`, `motion`) and a dedicated **`BookSkin`** (`coverBg`, `coverInk`, `coverSubInk`, `spineColor`, `pageBg`, `pageInk`, `pageInkSoft`, `accent`, `accentBorder`, `coverPatternCss`, `pagePatternCss`, `fontTitle`, `fontBody`).

## 2. Navigation & Core Layout
Bottom 5-tab bar: **Archive | Dashboard | Home | Insights | Profile**.
- **Home (`HomeScreen`):** Live logical-date top header -> Chapter Countdown banner (opens Chapter Overview + Storybook Builder) -> Tonight Bento Form status card (`Continue X of Y` draft progress + compact Yesterday fill/edit row) -> **QOTD Card** (compact prompt launcher -> dialog popup with **Done** state) -> Collapsible Pinned Charts & Time-Use **Home Carousel** -> Collapsible **Monthly Calendar Card** (`MonthCalendarCard`, with layer-aware day previews & read-only sheet on future dates) -> Overdue >14d Backup Warning Banner (`HomeBackupBar`, when due). Floating draggable **Companion Quick Capture** button with periodic greeting speech bubbles, double-tap animations, and `Voice`/`Camera`/`Text` quick menu (`CompanionCaptureButton` + `QuickCaptureSheet`).
- **Archive (`ArchiveScreen`):** Instant fuzzy/exact search bar across entries, highlights, QOTD, reflections, and tags + horizontal **Storybooks**, **Great Days**, **Tough Days**, and newest-first **Photos** carousels (each with expandable "See all" sheets or full-screen `PhotoViewer`).
- **Dashboard (`DashboardScreen`) & Explore (`ExploreScreen`):** Current-chapter KPI summary (`Questions` | `Libraries` toggle, Saved charts grid, interactive pointer-hover charts with tracking target bands/lines) plus floating **Explore** launcher (`Line` / `Scatter`, factor/outcome lag `0..3`, Pin to Home).
- **Insights (`InsightsScreen`):** Searchable all-history feed filtered by `Numbers` / `Writing` / `Targets` and `Active` / `Rated` / `Discarded`, with interactive evidence snippets, 5-point agreement ratings, and `See as chart` previews.
- **Cycle (`CycleScreen`):** Optional non-judgmental ring, irregular-safe banner, continuous `Day 1..N` Past Periods matrix (`Whole cycle` | `Period days` toggle), Period Conditional Trends, Patterns by Cycle Day, and `k-of-n` observations.
- **Profile & Settings:** Profile hosts theme/character dropdown previews, Form Editor, Libraries, Stickers gallery, PIN Lock status, Backup & Markdown Export, Weekly/Safety Snapshots, and Data Health Check. Settings (`SettingsScreen`) groups Day & Time, Day Setup, Preferences, Modules (`Cycle`, `QOTD`), Tracking Extras, Storybook Ceremony Time, Local Notifications, Automatic Backups (Android), Privacy PIN setup, About (Guide, Icon Guide, Terms & Privacy), and developer-gated Dev Sandbox Previews (7-tap version unlock).

## 3. Storybook & Modal Patterns
- **Nightly Form (`NightlyFormModal`):** Bordered sheet opened over Home with header Title, Sticker, Word (`Words` library), Colour (12 swatches), **1–5 Day Rating faces**, Highlights (5,000 chars), Droplets Cycle shortcut, and section bento cards.
- **Storybook Builder (`StorybookBuilderModal`):** Two-step form-styled modal: Step 1 (Title, Summary, Book Theme & Character dropdown previews, sortable Table of Contents with delete/restore), Step 2 (section pickers with previews, descriptions for auto-generated pages, Web/Print previews capped at 3 in last 2 days).
- **Storybook Viewer & Closing Ceremony:**
  - Unnumbered Covers + numbered inner spreads; clickable Overview TOC links in Web/HTML modes; per-section stat pills in section headers.
  - **Best & worst days:** Curved timeline cards with formatted dates; clicking a card in Web/HTML reveals its highlight inline; Print/PDF renders Best Highlights at top and Tough Highlights at bottom.
  - **Closing Ceremony (`ChapterGate`):** Persistent non-skippable overlay once ceremony time passes on the day after `plannedEndDate` (`Intro` -> `Empty Slots` -> `Read-Through` with Web/Print toggle -> `Closing Quote` -> `Exports` -> `Next Chapter`).

## 4. Accessibility
- Reduced motion honors `prefers-reduced-motion: reduce` across Piqsie stage animations, HTML ambient parallax orbs, and book page curls (graceful crossfade fallback).
- Every icon-only button maps to `src/core/iconRegistry.ts` (`data-icon-id` + descriptive `aria-label`).
- Status and ratings never rely on colour alone (text labels, distinct shapes, face icons, and numeric readouts accompany all colour tokens).

## 5. Studio, Entry & Responsive UI Conventions (General UI Rules)
- **Zero text truncation (`...`):** Never truncate titles, labels, badges, summaries, or option text with `truncate` / `text-ellipsis` / `line-clamp`. Every container must use clean wrapping (`break-words whitespace-normal min-w-0`) so mobile layouts stay fully legible.
- **Toggle vs. Dropdown/Modal rule:**
  - Any selector with **up to 3 fixed static options** MUST render as an inline segmented toggle (e.g., Jar default view `Icons | Form`, Entry label `None | Text | Library`, Time `Range | Point`, Qubit `Core | Extra`, Media `Both | Photo | Video`, Number summary `Sum | Avg | Last`, Conditional `Start | End`, `Filled | Equals | Any`, Insights `Active | Rated | Discarded`).
  - Selectors with **more than 3 fixed options** (e.g., Qubit Kind, Rating display style, Trinket Shape, Color swatches, Icon picker, Clock snap) or **dynamic/variable sets** (e.g., Target Jar, Label Library, Sibling Qubit, Linkable Entry, Allowed Sub-entries) MUST use a compact trigger + dropdown panel (scrollable directly below the header without aggressively obscuring the whole view) or focused modal (`Sub-entries allowed` modal).
- **Compact Studio modal/tray headers & visual-only swatches:** Place compact **Color** (visual swatches only, no names), **Shape** (`ShapeDropdown`), and **Icon** (`IconPickerButton`) triggers directly inside Jar modal & Trinket sheet headers alongside Retire and Close controls so the drawer body remains short (~bottom 1/3 screen height) and focused. Color, Shape, and Icon dropdown panels expand compactly below the header.
- **Studio Read-Only vs. Edit Mode, Tabs & Bottom-Anchored Trays:**
  - Studio opens in **Read-only Form View** by default so all Jars, Trinkets, Qubits, and Libraries can be scanned calmly without editing chrome.
  - Top bar keeps **Import/Export**, **Retired**, and **Edit Mode** buttons; Studio exposes **only two top toggles** (**Jars** | **Libraries**), displays Jars as horizontal scrollable **tabs**, removes Studio Icon View completely (always Form View), and places Edit Mode **Undo / Redo / Discard / Save** controls at the top.
  - Bottom navbar is completely hidden inside Studio and no persistent footer occupies the bottom edge, so `OverlayBottomSheet` sits flush at `bottom: 0`.
- **Home Jar Reordering & Clean Cycle Banner:** Reordering Jars happens directly on the Home tab via long-press (`~250ms`) drag-and-drop; Cycle tracking uses only the top swipeable Cycle banner inside `HomeBannerCarousel` (no duplicate Cycle bar below the companion stage).
- **Conditional Display UI (`ShowWhenEditor`):**
  - Labeled **"Conditional display"** in the UI (never "Show when"), gated behind a master checkbox.
  - Individual condition types (**Day of week**, **Time window**, **Day of month**, **Chapter day**, **Cycle active**, and **When answer** for same-trinket Qubits) render as **button-shaped pills without checkboxes**—filled with `--color-accent` when configured/active and unfilled otherwise.
  - Each rule's configured value prints **directly below its own button**, never lumped into a single summary at the top.
- **Studio Back Navigation:** The Studio Editor's top-left main back arrow always navigates back out to **Profile** (prompting Save / Discard / Cancel when draft edits are unsaved). Stepping out of an isolated Trinket or Jar uses inline sub-view back controls.
- **Jar Pop-Up, Trinket Shapes & Form View:**
  - Opening a Jar renders a fixed-height (`h-[92vh]`) pop-up modal showing any optional Jar `description` banner at the top, with no top `X` button and no inter-Jar swiping. Icons view provides a compact bottom-left **Exit** button; Form view provides a 50/50 **Exit | Save** bar.
  - Jars follow the active theme shape (`rounded-full` vs `rounded-2xl`), while every Trinket chooses an explicit silhouette (`circle`, `square`, `triangle`, `star`, `hexagon`, `diamond`, `blob`) with no theme-default option.
  - In Form View, each Trinket's title and `<` / `>` / `+ Add` controls sit **above/outside** the card box so horizontally sliding repeat cards animate cleanly underneath a stable header.
- **Entries, Validation & Inline Sub-Entries:**
  - Sub-entries created via **Add inside** render inline downward inside the parent Entry modal container (V2 sub-question style) so the whole entry tree validates and saves together from the parent footer.
  - Saving blocks on unanswered gated trinkets (`Yes`/`No` pills; explicit `No` skips required checks), empty required labels/ratings, and unfilled visible `core` qubits—auto-scrolling to the offending field and pulsating its label.
  - Swiping saved entries shows **Logged** (and **Edited** when modified later) timestamps in the card header and hides unanswered or condition-hidden fields.
- **Preserved V2 Surfaces:** Home Chapter Countdown Strip (`HomeBannerCarousel` + `ChapterDetailsModal` + `StorybookBuilderModal`), `DashboardScreen`, `InsightsScreen`, and `ArchiveScreen` preserve their V2 layout shells with explicit `"Placeholder until phase ..."` notices until their respective Phases (3, 5, and 6) activate.
