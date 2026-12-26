# Trinqle: Design System (v3.0.0)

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
10. `paper-journal` (`'Caveat'` display headings paired with `'Patrick Hand'` body typography across the app and Storybook pages, with organic SVG cotton-paper grain and subtle ruled notebook lines)
11. `midnight`

Each theme defines both app tokens (`color` including `muted`, `onAccent`, `onInk`, plus `shape`, `depth`, `type`, `motion`) and a dedicated **`BookSkin`** (`coverBg`, `coverInk`, `coverSubInk`, `spineColor`, `pageBg`, `pageInk`, `pageInkSoft`, `accent`, `accentBorder`, `coverPatternCss`, `pagePatternCss`, `fontTitle`, `fontBody`).

## 2. Navigation & Core Layout
Bottom 5-tab bar: **Archive | Dashboard | Home | Insights | Profile**.
- **Home (`HomeScreen`):** Live logical-date top header -> Chapter Countdown / Practice Mode banner -> Waiting Inbox & Incomplete Past Days banners -> **Day Review Card** (dimmed outside window) -> Companion Stage & **Basic Calendar Card** (`Completion | Rating | Cycle` layers + Day preview strip opening **Day Page**) -> **Home Chart Carousel** (`HomeChartCarousel`: Chapter Heatmap, Polar Clock / Day Lines, up to `MAX_HOME_CHARTS = 5` pinned Dashboard/Explore charts) -> **Jar App Icon Grid** (long-press reorderable) -> Overdue Backup Warning Banner (`HomeBackupBar`, when due).
- **Archive (`ArchiveScreen`):** `SearchIndex`-backed fuzzy/exact search bar across entries, highlights, captures, and tags (jumping to matched dates on **Day Page**, including imported/legacy chapters by default with a filter toggle) + horizontal **Storybooks** (`schemaVersion: 3` v2 & `schemaVersion: 4` v3), **Great Days**, **Tough Days**, and newest-first **Photos** carousels (with "See all" sheets and full-screen `PhotoViewer`).
- **Dashboard (`DashboardScreen`), Trinket History (`TrinketHistoryModal`) & Explore (`ExploreScreen`):** Current-chapter KPI summary (`Overview` exclusive `'All'` chip, `Time Use`, `Ratings`, `Numbers`, `Habits`, `Libraries`), range Time qubits emitting both Start Time and Duration cards, Polar Clock & Day Lines, clickable **History** modal with AND-combined filters, interactive pointer-hover charts, plus floating **Explore** launcher (`Line` with optional Factor `X` dashed overlay / `Scatter`, lag `0..3` gated on Factor selection, Pin to Home).
- **Insights (`InsightsScreen`):** Searchable all-history feed driven by `v3FactsEngine` (`B2`, `Active` | `Rated` | `Discarded`), with evidence chips, 5-point agreement ratings, and `See as chart` previews.
- **Cycle (`CycleScreen`):** Optional non-judgmental ring, irregular-safe banner, continuous `Day 1..N` Past Periods matrix (`Whole cycle` | `Period days` toggle), Period Conditional Trends (`showOnCycle`), Patterns by Cycle Day, and `k-of-n` observations.
- **Profile & Settings:** Profile hosts theme/character dropdown previews, Studio Editor, Libraries, Stickers gallery, PIN Lock status, Backup v6 Data & Full ZIP export/restore, Weekly/Safety Snapshots, and Data Health Check. Settings (`SettingsScreen`) groups Day & Time (`dayStartsAt` restricted to `12 AM–5 AM` in 5-min steps), Day Setup, Preferences (`Tag rating display`), Cycle module toggle, Storybook Ceremony Time, Local Notifications, Automatic Backups (Android), Privacy PIN setup, About (Guide, Icon Guide, Terms & Privacy, Getting Good Insights), and developer-gated Dev Sandbox Previews.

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
  - Any selector with **up to 3 fixed static options** MUST render as an inline segmented toggle (e.g., Jar layout `Moments jar | Check-in jar`, Entry label `None | Text | Library`, Choice selection `Pick one | Pick several`, Qubit `Core | Extra`, Media `Both | Photo | Video`, Number summary `Sum | Avg | Last`, Conditional `Start | End`, `Filled | Equals | Any`, Insights `Active | Rated | Discarded`).
  - Selectors with **more than 3 fixed options** (e.g., Qubit Kind, Rating display style, Trinket Shape, Color swatches, Icon picker) or **dynamic/variable sets** (e.g., Target Jar, Label Library, Sibling Qubit, Linkable Entry, Allowed Sub-entries) MUST use a compact trigger + dropdown panel (scrollable directly below the header without aggressively obscuring the whole view) or focused modal (`Sub-entries allowed` modal).
- **Compact Studio modal/tray headers & visual-only swatches:** Place compact **Color** (visual swatches only, no names, on Jars) and **Icon** (`IconPickerButton`) in Jar modal headers, and **Shape** (`ShapeDropdown`) and **Icon** inside Trinket sheet headers (trinkets inherit their Jar's colour) alongside Retire and Close controls so the drawer body remains short (~bottom 1/3 screen height) when editing existing items. When **creating a new item** (Jar, Trinket, or Qubit), the exact same sheet content opens as a **centered dialog** (`bg-blur`, scroll-locked) with a prominent bottom **Done** button (cancelling via Close/backdrop/Back discards the new draft item).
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
- **Jar Pop-Up, Trinket Shapes & Check-in Layout:**
  - Opening a Jar renders a keyboard-safe fixed-height (`h-[92dvh]`) pop-up modal showing any optional Jar `description` banner at the top, corner prev/next jar switcher buttons when launched from Home, no top `X` button, and no runtime Icons/Form switcher. **Moments jars** (`layout: 'tiles'`) render a 3-column Trinket icon grid with a compact bottom-left **Exit** button; **Check-in jars** (`layout: 'form'`) render cards for each Trinket together with a 50/50 **Exit | Save** bar.
  - Jars follow the active theme shape (`rounded-full` vs `rounded-2xl`) and define the colour shared by all their Trinkets. Every Trinket uses one of 16 silhouette shapes (`circle`, `square`, `triangle`, `star`, `hexagon`, `diamond`, `blob`, `squircle`, `scallop`, `shield`, `leaf`, `pebble`, `cloud`, `clover`, `octagon`, `arch`), deriving a deterministic shape from `trinket.id` if omitted in imported JSON.
  - In Check-in jars, each Trinket's title and `<` / `>` / `+ Add` controls sit **above/outside** the card box; `"Entry n of m"` and navigation arrows appear only when two or more cards exist (showing a subtle `+` icon button on 0/1-card repeating trinkets).
- **Entries, Validation & Inline Sub-Entries:**
  - Sub-entries created via **Add inside** render inline downward inside the parent Entry modal container (V2 sub-question style) so the whole entry tree validates and saves together from the parent footer.
  - Saving blocks on empty required labels/ratings and unfilled visible `core` qubits—auto-scrolling to the offending field and pulsating its label.
  - Swiping saved entries shows **Logged** (and **Edited** when modified later) timestamps in the card header and hides unanswered or condition-hidden fields.
- **Live v3 Surfaces:** All primary screens (`HomeScreen`, `DashboardScreen`, `ExploreScreen`, `InsightsScreen`, `ArchiveScreen`, `ProfileScreen`, `StudioScreen`), modals (`JarModal`, `EntryModal`, `DayReviewModal`, `EntriesModal`, `TrinketHistoryModal`, `CameraCaptureModal`), and lazy-split Storybook workflows (`StorybookBuilderModal`, `BookViewer`, `ChapterGate`) use inner-card `role="dialog"` semantics, dynamic `dvh` / `visualViewport` keyboard clearance, and `usePrefersReducedMotion()` listeners for reduced motion.
