# Backlog

Ideas deliberately left for later. None of them is needed for the daily loop.

### Triangles scale (7 steps)

- **Design.** One continuous rounded rectangle (a pill) divided into seven equal steps. It starts empty: nothing is lit and there is no default value. Tap a step or drag across the pill to select; tapping the selected step again clears it. Symbols from left to right: two stacked down triangles, one down triangle, a down chevron (a line, not solid), a small dot (the neutral centre), an up chevron, one up triangle, two stacked up triangles. The solid triangles must look about as large as the chevrons (roughly 16 of 32 units wide; the first mock-up had them too small).
- **Filling.** Selecting a step fills every step from the neutral centre to it: soft red on the left, soft green on the right, grey for the centre, graded so the extremes are deeper. The selected step's symbol is shown at full strength and the steps between it and the centre are faded.
- **Size.** Keep the pill at least two thirds of the form width (steps at least about 36 px wide); check legibility at that size on the phone.
- **Colours (graded, fixed, not theme tokens).** Fills from left to right: `#EE9A8F`, `#F3B3A9`, `#F8CFC8`, `#D8D3C7`, `#D6E7BE`, `#BFDB9C`, `#A5CB84`. Symbol colours: the three red steps `#7A2A22`, the centre `#4A4842`, the three green steps `#2F5614`. Nothing saturated. On very dark themes (for example Midnight) check that the pastel fills are not too bright and soften them for dark themes only if needed.
- **Storage.** Store the level 1 to 7. Charts and insights keep using a normalised 0 to 10 value, (level minus 1) divided by 6, times 10.
- **Migration.** Every scale part that currently uses Faces becomes Triangles automatically, in place (same part ID, no new version): its config changes from 5 to 7 levels, its saved answers move to the nearest level with ties toward the neutral centre (1 to 1, 2 to 3, 3 to 4, 4 to 5, 5 to 7), and any target threshold on those parts is moved with the same mapping. The form pack importer maps `faces` on scale parts the same way.
- Check every place that renders a scale answer (the form, the reading view, the calendar day sheet, charts, book pages, exports) so none still draws faces for a scale part.
- Tests: faces parts migrate with the same ID, mapped answers and mapped targets; the day rating still shows faces; the pill starts empty, fills outward correctly for each of the seven steps, supports drag, and clears on a second tap; the importer maps `faces`.

### Adaptive cycle model
Today phases come from one fixed formula using only the average cycle length and average bleed length, and with fewer than 3 completed cycles the Cycle page says "Observing" while the calendar still shades phases from the default model (an inconsistency). Replace this with one model used everywhere (calendar, banner, Cycle page):

- Start from a baseline of a 28-day cycle and a 5-day period, shown from day 1, and adapt as cycles are logged. Personal weight = min(1, valid completed cycles divided by 8). Estimated cycle length = weight times the personal average plus (1 minus weight) times 28; the bleed length is blended the same way with a prior of 5.
- Show an "Adapted to you: X%" indicator at the top of the Cycle page (0% at the start, 100% after about 8 cycles).
- Irregular cycles show a range of expected phase dates instead of hiding phases.
- Label phases and predictions as estimates. Remove the "Observing" state.
- Tests: weight and blended values at 0, 1, 3, 8 cycles; the calendar and banner agree; irregular cycles.

### New themes and Motion setting

Each theme is a token file in `src/themes/` plus its own bundled font (the app's CSP blocks external fonts, so use `@fontsource` packages), a chart palette of 8 colours that are as different as possible, a storybook skin, and a motion level. The existing themes are Clay, Cutesy, Cyberpunk, Newspaper, Retro and Royal. Character backdrops are not part of a theme: they belong to the character files (`src/characters/`), so they only need to draw with the theme's colour tokens so they match each theme.

- **Minimal Pro:** neutral palette with one accent, hairline borders, small corners, no gradients, almost no shadows, a clean font such as Inter, and nearly no animation. Reads as modern and professional.
- **Comic:** bold black outlines, halftone dot textures, bright primary colours, hard offset shadows, speech-bubble style pop-ups, a comic heading font (for example Bangers) with a readable body font, and short punchy animations.
- **Pixel:** chunky pixel borders, stepped shapes, a limited palette, a pixel font for headings only (a pixel font for body text is hard to read, so use a legible one such as Pixelify Sans), and stepped animations.
- **Paper journal:** warm off-white paper, dark ink text, a subtle paper grain, ruled-line and hand-drawn accents, a handwriting-style heading font (for example Caveat) with a readable serif body, soft layered-paper shadows, and gentle page-like transitions. It suits the journaling feel.
- **Midnight:** true black background (easy on OLED screens), near-black surfaces, a dim warm accent, off-white text instead of pure white to reduce glare, no glow effects, and calm animations. Made for filling the form at night.
- **Motion setting.** A separate Motion setting (Full, Reduced, Off) that is independent of the theme and also respects the device's reduced-motion preference. Today only 2 places check `prefers-reduced-motion`.


### More fun onboarding
**Depends on:** the Motion setting, so the animations respect Reduced and Off. Only the look and feel of the existing onboarding (`src/ui/onboarding/OnboardingModal.tsx`) changes; its flow and rules do not.

- Make the onboarding cards livelier: staggered entrances, gentle parallax and floating shapes, the character reacting to each card (waving, peeking, a small celebration at the end), playful microcopy, and a more delightful progress indicator and finish moment.
- The setup screens (name, day change, modules, form, first chapter) get small animated touches too, but stay clear and fast to fill in.
- Keep the Restore backup button visible on every screen, keep Skip working, and keep the Settings Guide replay working with the same animations.
- Everything respects the Motion setting and the device's reduced-motion preference (a calm static version when motion is Off or Reduced).
- Checks: no layout shift, smooth on a mid-range phone, the existing onboarding tests still pass, and the owner approves the tone and feel on the phone.

### Customisable character greetings
**Depends on:** nothing new. It builds on the existing greeting engine in `src/core/greetings.ts` (rules with conditions, priority tiers and name tokens), which currently has one fixed set of lines. The character is Piqsie.

- **Piqsie card in Settings.** A card with a live preview of a greeting, and these controls (the agent proposes the final lists):
  - **Tone:** a few tone packs, for example Warm, Playful, Calm and Direct. Every rule has lines for each tone and falls back to the default tone when a line is missing.
  - **Topics:** on and off switches for what Piqsie talks about: time-of-day hellos, streaks and progress, reminders (fill tonight's form, back up, chapter ending), motivational quotes, question of the day nudges, and cycle comments (only offered when the Cycle module is on). A topic that is off is never mentioned.
  - **How chatty:** Quiet (no greeting), Normal and Chatty.
  - **Your own lines:** the owner can add personal lines or quotes, with an optional time-of-day or weekday condition, that join the rotation.
- **Quotes.** A built-in set of motivational quotes (the agent writes them, original or clearly public-domain), shown only when that topic is on.
- The name token keeps working, and a greeting never mentions a topic that is switched off.
- The settings are included in backups and restores, and exports.
- Tests: tone selection and fallback, each topic switch removes its lines, Quiet shows no greeting, custom lines with and without conditions, cycle lines hidden when the module is off, and the settings survive a backup and restore.

### Custom chart colours

The owner can choose the colours used in charts, mainly for the day lines, the polar clock and the time-range charts (the automatic colours are not liked), and in all other charts too.

- **Per-part colour.** Every part that appears in charts can have a chosen colour, stored on the part as an optional presentational field (it updates in place and does not create a new version). The part sheet in the form editor gets a **Chart colour** control: a row of swatches (including the current theme's chart palette), a custom colour picker, and **Automatic** to go back to the default.
- **Quick edit.** Tapping an entry in a chart legend (polar clock, day lines, time-range and other charts) opens the same colour sheet, so colours can be changed while looking at the chart.
- **Where it applies.** The polar clock, day lines, time-range charts, and every other chart that uses a part's colour, the saved charts in Explore, and the charts picked for a book. A library item chart may also allow a colour per item (the agent decides if this is simple enough).
- **Rules.** A chosen colour is used in every theme; if it has too little contrast against the theme's background, show a warning instead of silently changing it. The same part keeps the same colour everywhere. Chosen colours are included in the form pack export and import, in backups and restores.
- **Note on closed chapters.** Charts picked for a book are copied into the chapter when it closes, with the colours they had at that moment. A chapter closed before this ships keeps its old colours.
- Tests: a chosen colour shows in each chart type, Automatic restores the default, the colour survives a form pack round-trip and a backup and restore, and the contrast warning appears.

### Layer-aware Monthly Calendar day preview
**Depends on:** nothing new (builds on `MonthCalendarCard` and unified cycle phases).

Separate the tap preview under the Home Chapter Heatmap from the Monthly Calendar so each card matches its purpose:

- **Heatmap day tap (`HeatmapCalendar` + `DayPreviewStrip`):** Keep showing the full day setup, day identifiers, title, highlights (untruncated), and **Open** Reading View. (ditch unanswered parts, only use the calculation to show color as heatmap, no need to show the exact parts when clicked)
- **Monthly Calendar day tap (`MonthCalendarCard` -> dedicated day detail panel):** Keep **Open** for jumping to the full Reading View, and tailor the inline card to the active layer chip:
  - **Part layer selected:** Show only that part's parent question and **all answered parts and repeating sessions** belonging to that question for that date, formatted like Reading View (library item names, `12h`/`24h` time ranges, scales, Markdown text).
  - **Cycle phases layer selected:** Show the cycle phase and cycle day with a brief plain-language description of the phase. On **period days (`isPeriodDay`)**, also show that day's answered `showWhen.cycleActive` period-conditional questions/parts alongside any answered `showOnCycle` parts; on **non-period days**, show answered `showOnCycle` parts plus the general phase overview.
  - **Day rating / Day colour / Sticker layers selected:** Show the day's identifiers and day title alongside **Open**.
- Tests: part layer tap renders only the parent question's answered parts/sessions, cycle layer distinguishes period-day (`cycleActive` + `showOnCycle`) vs non-period-day (`showOnCycle` + phase note), identifier layers show title + identifiers, and Heatmap tap still renders full `DayPreviewStrip`.

