import type { TrinqleDB } from '../db'

interface RebuildQueueState {
  pendingDates: Set<string>
  pendingFull: boolean
  timer: ReturnType<typeof setTimeout> | null
  inflight: Promise<void> | null
  cancelledGeneration: number
}

export interface DerivedRebuildQueue {
  scheduleForDate: (date: string | undefined, db: TrinqleDB) => void
  scheduleFull: (db: TrinqleDB) => void
  flush: (db: TrinqleDB) => Promise<void>
  cancel: (db: TrinqleDB) => void
}

export function createDerivedRebuildQueue(handlers: {
  rebuildAll: (db: TrinqleDB) => Promise<unknown>
  rebuildForDates: (dates: string[], db: TrinqleDB) => Promise<unknown>
}): DerivedRebuildQueue {
  const queuesByDb = new WeakMap<TrinqleDB, RebuildQueueState>()

  function getState(db: TrinqleDB): RebuildQueueState {
    let state = queuesByDb.get(db)
    if (!state) {
      state = {
        pendingDates: new Set(),
        pendingFull: false,
        timer: null,
        inflight: null,
        cancelledGeneration: 0,
      }
      queuesByDb.set(db, state)
    }
    return state
  }

  async function runDrain(db: TrinqleDB, startGen: number): Promise<void> {
    const state = getState(db)
    while (
      state.cancelledGeneration === startGen &&
      (state.pendingFull || state.pendingDates.size > 0)
    ) {
      if (state.pendingFull) {
        state.pendingFull = false
        state.pendingDates.clear()
        await handlers.rebuildAll(db)
      } else if (state.pendingDates.size > 0) {
        const dates = Array.from(state.pendingDates)
        state.pendingDates.clear()
        await handlers.rebuildForDates(dates, db)
      }
    }
  }

  function scheduleDrain(db: TrinqleDB): void {
    if (!db.isOpen()) return
    const state = getState(db)
    if (state.timer !== null || state.inflight !== null) return
    const gen = state.cancelledGeneration
    state.timer = setTimeout(() => {
      state.timer = null
      if (!db.isOpen() || state.cancelledGeneration !== gen) return
      state.inflight = runDrain(db, gen)
        .catch(() => {})
        .finally(() => {
          state.inflight = null
          if (
            state.cancelledGeneration === gen &&
            (state.pendingFull || state.pendingDates.size > 0)
          ) {
            scheduleDrain(db)
          }
        })
    }, 16)
  }

  return {
    scheduleForDate(date, db) {
      if (!date || !db.isOpen()) return
      const state = getState(db)
      state.pendingDates.add(date)
      scheduleDrain(db)
    },
    scheduleFull(db) {
      if (!db.isOpen()) return
      const state = getState(db)
      state.pendingFull = true
      scheduleDrain(db)
    },
    async flush(db) {
      const state = getState(db)
      if (state.timer !== null) {
        clearTimeout(state.timer)
        state.timer = null
      }
      if (state.inflight) {
        await state.inflight.catch(() => {})
      }
      const gen = state.cancelledGeneration
      if (state.pendingFull || state.pendingDates.size > 0) {
        state.inflight = runDrain(db, gen).finally(() => {
          state.inflight = null
        })
        await state.inflight
      }
    },
    cancel(db) {
      const state = getState(db)
      state.cancelledGeneration += 1
      state.pendingFull = false
      state.pendingDates.clear()
      if (state.timer !== null) {
        clearTimeout(state.timer)
        state.timer = null
      }
    },
  }
}
