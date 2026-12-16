# Trinqle v3

v3 is a rewrite of the data layer and the main screens around one idea: **capture is instant and unstructured, and structure is something the user builds later and optionally.** The app ships empty. The user builds a Studio of jars, trinkets and qubits, captures things in two taps, and files them when there is time.

**Direction.** The long-term goal is a private, local-first **life database**: anything from a person's life captured in seconds and found again years later, with no cloud and no accounts. Eventually data from other apps (fitness, finances) could flow in through installable modules. None of that is part of v3, and no plugin or integration framework should be built now; just avoid decisions that would make it impossible (keep records source-agnostic and everything exportable).

Read `architecture.md` first. It is the source of truth for vocabulary, the data model, behaviour and the Studio import file. Then work through the phase files in order. `decisions.md` records what was decided and why, including what was tried and dropped.

## Features to be added in v3

- Capture a thought in two taps and structure it later: ramble first, then file it, select sentences and turn them into entries nested inside each other, with words tagged from libraries.
- Fill entries by hand through jars and trinkets, in an icon view or a form view, with a flexible time field (start, end, duration, or "now").
- A Studio that can change freely: add, rename, reorder or retire jars, trinkets and qubits without breaking old data, charts or insights.
- Trends in a logical order: counts and averages, weekday patterns (which weekday runs high or low), and how library items (people, places, foods) relate to ratings and to the qubits around them.
- A "Curious" section of surprising correlations found in the data, clearly labelled as possibly coincidence, next to the solid insights.
- Finding anything again: search with a word or two, then see the whole day and the days around it in one place.
- Private and offline: no cloud, no accounts.
- Later (see `backlog.md`): threads for side quests and long-running projects, voice transcription of recordings, rolling-window insights.

## Starting assumptions

- v2.2.0 is released and v3 work continues on `main` from that state. Voice dictation (Android device speech only; the cloud and offline Whisper providers were tried and removed), the media capture module (`src/core/capture/`), the roaming companion capture button, the Android widget with the `trinqle://capture` deep link, the Archive `PhotoViewer`, the manifest permissions and the header changes already exist. `docs/native-decisions.md` records what worked on a real phone; camera and video capture have been verified on a real phone. Reuse all of it.
- There is no migration of v2 data. v3 uses a new database (`trinqle-v3`); the old one (`trinqle_db`, with its snapshots in `trinqle_snapshots_db`) is left alone. Old chapters come in through the legacy chapter import (phase 3).
- The app is for anyone to start using on any day: it ships empty with optional starter Studios and contains no personal data. Nothing in the design may assume a particular person.

## Rules for the agent (every phase)

1. Work on `main` (there is no long-lived v3 branch), one phase at a time. Do not start a phase until the previous one meets its acceptance checks. Phase 8 is **not to be built**: its file is a placeholder until its design is decided and the file is replaced.
2. Break each phase into small commits. After each, run `npm run lint`, `npx tsc --noEmit` and `npx vitest run`. CI must stay green. The app must build and launch at the end of every commit, because `main` is what gets built and deployed.
3. Write unit tests for every repository, rule and derived calculation. Use the existing Vitest setup and fake IndexedDB approach. Add or update Playwright smoke tests for the main flows at the end of each phase.
4. No stubs left in shipped paths. If something is deferred, it is not reachable from the UI and is listed in the phase report.
5. At the end of each phase, append a short report to `docs/v3/progress.md`: what was done, what changed from the plan and why, known gaps, and the manual checks run.
6. Keep old v2 code only where the legacy importer or the legacy Storybook renderer needs it (`src/legacy/`). Delete the rest as it is replaced.
7. UI rules do not change: mobile first, one column up to 440px, zero emoji, Icon Registry, theme tokens, reduced motion, accessible labels, tap targets large enough, never colour as the only cue.
8. Never add AI or cloud features. Voice stays Android device speech for dictation; recorded voice captures are kept as audio and are not transcribed automatically (see `backlog.md`). Plain text only for user text (no Markdown) in all new data.
9. Do not change the Studio import file format, validation rules or table names without updating `architecture.md` first.
10. If a decision is missing or two documents disagree, stop and ask instead of guessing.
11. Keep `README.md` and `docs/PRD.md` in step with the code: update them in the phase that changes the behaviour, so they are never describing the old model.
12. The data entered by the user must never be lost by a flow. Entries and captures are written the moment they are saved; "Save day" only sets a marker (see architecture section 14).
13. The repository contains no personal data. The app ships empty with starter Studios; test fixtures are synthetic (generated by the demo-data tool), never exports of a real journal.

## Testing and releases

- Develop and test on `main`. Because `main` also deploys the PWA, treat the deployed PWA as a test build until v3.0.0 is tagged; it has its own storage. During development the schema may change and test data may need re-importing, so keep Studio JSON files as the master copy.
- Android builds happen only at release tags. Releases stay clean: only meaningful versions get tags.
- Release plan (a plan, not a contract; the maintainer decides each tag as work progresses):
  - **v3.0.0**: phases 1, 2 and 3: a complete daily driver (Studio, entries, capture, structuring screen, inbox, Day Review, scheduled start and practice mode, QOTD, basic search, backups with media, legacy chapter import, chapter heatmap). Phase 4 may join v3.0.0 if it is finished in time; if not, tag v3.0.0 without it.
  - **v3.1.0**: phase 4 (tags and libraries), unless it joined v3.0.0.
  - **v3.2.0**: phase 5 (analysis, dashboard, Explore, search, trinket history, cycle trends).
  - **v3.3.0**: phase 6 (Archive and Storybook for new chapters). This must land before the first v3 chapter closes.
  - **v3.4.0**: phase 7 (Android shortcuts).
  - Phase 8 (threads): no release planned until its details are decided.
- Existing v2 users who reach the end of a chapter before v3.0.0 is out can start the next chapter on v2.2; both chapters can be imported later.

## Switching from v2 to v3 (for existing v2 users)

1. Close the current v2 chapter. Make its Storybook. Export a chapter ZIP and a Full Backup, and copy both off the phone.
2. Install v3.0.0 (same app id, so it replaces v2.2).
3. v3 offers **Delete old data**; use it.
4. Onboarding: import the Studio JSON, schedule the first chapter, then import the chapter ZIP from the Archive.

## Phase index

| Phase | File | Release |
| --- | --- | --- |
| 1 | `phase-1-core-and-studio.md` | v3.0.0 |
| 2 | `phase-2-capture-media-inbox.md` | v3.0.0 |
| 3 | `phase-3-day-chapters-onboarding.md` | v3.0.0 |
| 4 | `phase-4-tags-and-libraries.md` | v3.1.0 (or v3.0.0) |
| 5 | `phase-5-analysis-search-history.md` | v3.2.0 |
| 6 | `phase-6-archive-and-storybook.md` | v3.3.0 |
| 7 | `phase-7-android-shortcuts.md` | v3.4.0 |
| 8 | `phase-8-threads.md` | placeholder, not to be built yet |

Things deliberately left for after v3 are in `backlog.md` here and in `docs/backlog.md` on `main`.

## Definition of done (every phase)

- All tasks in the phase file are done and reachable from the UI.
- Lint, typecheck and unit tests pass; Playwright smoke tests for the phase pass; CI is green.
- Manual checks in the phase file are ticked (on the PWA; on a real APK where the phase says so).
- `architecture.md` and the phase report are up to date.
