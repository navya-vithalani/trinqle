import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import {
  CycleRepository,
  FactsRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import type { Cycle, FactRow, Item, Qubit, Trinket } from '../data/types'
import { loadAppSettings } from './settings'

export interface V3CycleTrendsBundle {
  cycles: Cycle[]
  facts: FactRow[]
  trinkets: Trinket[]
  qubits: Qubit[]
  items: Item[]
  dayStartsAt: string
  predictionsEnabled: boolean
}

export async function loadV3CycleTrendsBundle(
  db: TrinqleDB = defaultDb
): Promise<V3CycleTrendsBundle> {
  const factsRepo = new FactsRepository(db)
  await factsRepo.ensureFactsUpToDate()

  const [settings, cycles, facts, trinkets, qubits, items] = await Promise.all([
    loadAppSettings(db),
    new CycleRepository(db).getAllCycles(),
    factsRepo.getAllFacts({ includePractice: false, includeLegacy: false }),
    new StudioRepository(db).getTrinkets(undefined, { includeRetired: true }),
    new StudioRepository(db).getQubits(undefined, { includeRetired: true }),
    new LibraryRepository(db).getAllItems(),
  ])

  return {
    cycles,
    facts,
    trinkets,
    qubits,
    items,
    dayStartsAt: settings.dayStartsAt,
    predictionsEnabled: Boolean(settings.cyclePredictions),
  }
}
