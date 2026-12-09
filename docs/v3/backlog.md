# v3 backlog

Items deliberately left out of v3 (the general backlog is `docs/backlog.md` on `main`). None is needed for the daily loop; most are cheap on top of v3.

- **v2 Full Backup importer:** read a v2 Full Backup (`formatVersion 4`) and map it into the v3 model (sections to modes, questions to trinkets, parts to qubits, answers renamed, entries derived from answer instances, time parts converted, Markdown text cleaned). Do it as an importer into the new database, not as an in-place Dexie upgrade, so the old data stays safe and the import can be repeated and tested offline. Decisions needed first: Markdown handling, whether migrated days count as saved, QOTD conversion.
- **Custom trinkets with a rotating label from a user's own prompt bank** (like QOTD, but user-made). Needs a user-defined `auto` label source.
- **Importable presets.** Today presets are built in only.
- **Library trees** (items nested inside an item, for example Food, Dinner, Pasta) with an optional `parentItemId`.
- **Live start/stop moments** with a timer, if it turns out to be wanted.
- **Tap the quick-capture button to repeat the last capture mode, long press for the menu.**
- **Trim or compress video** beyond the 20-second cap.
- **Reconcile chart colours with library colours** when custom chart colours are built.
- **Modules from other apps:** long term, data from other apps (fitness, finances) flowing in through installable modules. Not part of v3; do not build a plugin framework now.
