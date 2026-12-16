# Phase 8: Threads (placeholder, do not build)

**Status: details to be decided.** This file is a placeholder. The agent must not implement anything from it. Before this phase starts, the contents of this file must be replaced with the decided design (data, UI, insights, Storybook, tests and acceptance checks).

**Depends on.** Phases 1 to 7. Nothing in those phases depends on threads, and adding threads later is additive (a new table and a link table).

The idea, its likely shape and the open questions are written down in `backlog.md` under "Threads". In short: a **thread** is a long-running side quest or project (a song hunted for over weeks, a trip, a long project with milestones) that collects related captures and entries over days, weeks or months, with milestones, so the story is visible in one place even though no single day holds it.

Until this file is replaced, the only work related to threads is to avoid decisions that would make them hard to add: keep captures and entries addressable by id, and keep the link-table pattern (`captureLinks`) general.
