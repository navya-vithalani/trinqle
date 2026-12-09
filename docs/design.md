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
