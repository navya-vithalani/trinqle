# Trinqle v3

v3 is a rewrite of the data layer and the main screens around one idea: **capture is instant and unstructured, and structure is something the user builds later and optionally.** The app ships empty. The user builds a Studio of jars, trinkets and qubits, captures things in two taps, and files them when there is time.

**Direction.** The long-term goal is a private, local-first **life database**: anything from a person's life captured in seconds and found again years later, with no cloud and no accounts. Eventually data from other apps (fitness, finances) could flow in through installable modules. None of that is part of v3, and no plugin or integration framework should be built now; just avoid decisions that would make it impossible (keep records source-agnostic and everything exportable).

Read `architecture.md` first. It is the source of truth for vocabulary, the data model, behaviour and the Studio import file. Then work through the phase files in order.

## Starting assumptions

- v2.2.0 is released and the `v3` branch was created from that tag. Voice dictation (cloud and offline providers, model download, settings), the media capture module (`src/core/capture/`), the roaming companion capture button and its menu, the Android widget with the `trinqle://capture` deep link, the Archive `PhotoViewer`, the manifest permissions and the header changes already exist. `docs/native-decisions.md` records what worked on a real phone. Reuse all of it.
- There is no migration of v2 data. v3 uses a new database (`trinqle-v3`); the old one is left alone. Old chapters come in through the legacy chapter import (phase 3).
- The only user today is the owner; the design should still not hard-code anything about one person.

## Rules for the agent (every phase)

1. Work only on the `v3` branch, one phase at a time. Do not start a phase until the previous one meets its acceptance checks. Never touch `main`.
2. Break each phase into small commits. After each, run `npm run lint`, `npx tsc --noEmit` and `npx vitest run`. CI must stay green. The app must build and launch at the end of every commit.
3. Write unit tests for every repository, rule and derived calculation. Use the existing Vitest setup and fake IndexedDB approach. Add or update Playwright smoke tests for the main flows at the end of each phase.
4. No stubs left in shipped paths. If something is deferred, it is not reachable from the UI and is listed in the phase report.
5. At the end of each phase, append a short report to `docs/v3/progress.md`: what was done, what changed from the plan and why, known gaps, and the manual checks run.
6. Keep old v2 code only where the legacy importer or the legacy Storybook renderer needs it (`src/legacy/`). Delete the rest as it is replaced.
7. UI rules do not change: mobile first, one column up to 440px, zero emoji, Icon Registry, theme tokens, reduced motion, accessible labels, tap targets large enough, never colour as the only cue.
8. Never add AI or cloud features, except the opt-in online transcription from v2.2. Plain text only for user text (no Markdown) in all new data.
9. Do not change the Studio import file format, validation rules or table names without updating `architecture.md` first.
10. If a decision is missing or two documents disagree, stop and ask instead of guessing.
11. Keep `README.md` and `docs/PRD.md` in step with the code: update them in the phase that changes the behaviour, so they are never describing the old model.

## Branches, testing and releases

- Test on the **Vercel branch URL** for `v3` (stable, updates on every push). Install it as a PWA on laptop and phone. It has its own storage, so no real data is at risk. During development the schema may change and the preview's data may need re-importing, so keep the Studio JSON file as the master copy.
- Android builds happen only at release tags. Releases stay clean: only meaningful versions get tags.
- Release plan:
  - **v3.0.0**: phases 1, 2 and 3. A complete daily driver: Studio, entries, capture, inbox, Day Review, scheduled start and practice mode, QOTD, basic search, backups with media, legacy chapter import. Charts, insights and the new Storybook come in later releases (see the list at the end of phase 3).
  - **v3.1.0**: phase 4 (tags and libraries).
  - **v3.2.0**: phase 5 (analysis, dashboard, Explore, search, trinket history).
  - **v3.3.0**: phase 6 (Archive and Storybook for new chapters). This must land before the first v3 chapter closes.
  - **v3.4.0**: phase 7 (Android shortcuts).
- After v3.0.0 is merged to `main`, later phases are developed on short-lived branches from `main`.
- The v3.0.0 cut is only the three phases above. If it is not ready when the current v2 chapter ends, the owner starts the next chapter on v2.2 and both chapters are imported later.

## Switching from v2 to v3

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
| 4 | `phase-4-tags-and-libraries.md` | v3.1.0 |
| 5 | `phase-5-analysis-search-history.md` | v3.2.0 |
| 6 | `phase-6-archive-and-storybook.md` | v3.3.0 |
| 7 | `phase-7-android-shortcuts.md` | v3.4.0 |

Things deliberately left for after v3 are in `backlog.md` here and in `docs/backlog.md` on `main`.

## Definition of done (every phase)

- All tasks in the phase file are done and reachable from the UI.
- Lint, typecheck and unit tests pass; Playwright smoke tests for the phase pass; CI is green.
- Manual checks in the phase file are ticked (on the Vercel PWA; on a real APK where the phase says so).
- `architecture.md` and the phase report are up to date.
