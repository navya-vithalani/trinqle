import { resetActiveDatabase, setActiveDatabase, TrinqleDB } from '../data/db'
import type { ChapterFrozen } from '../data/types'
import { saveAppSetting } from '../core/settings'
import { seedDemoDataV3, type SeedDemoSummary } from './demoData'

export interface DemoSandboxSession {
  dbName: string
  sandboxDb: TrinqleDB
  stats: SeedDemoSummary
  exit: () => Promise<void>
}

export async function createDemoSandboxSession(seed = 42): Promise<DemoSandboxSession> {
  const dbName = `trinqle_sandbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const sandboxDb = new TrinqleDB(dbName)
  await sandboxDb.open()

  const stats = await seedDemoDataV3(sandboxDb, {
    seed,
    daysCount: 90,
    includeClosedChapter: true,
  })

  await saveAppSetting('onboardingDone', true, sandboxDb)
  await saveAppSetting(
    'modules',
    {
      cycle: true,
      qotd: true,
      trackingExtras: { streaks: false, targets: false },
    },
    sandboxDb
  )

  // Freeze synthetic ChapterFrozen snapshot for each closed demo chapter so Storybooks open cleanly in BookViewer
  const closedChapters = await sandboxDb.chapters
    .filter((c) => !c.deletedAt && c.status === 'closed')
    .toArray()
  const allDays = await sandboxDb.days.filter((d) => !d.deletedAt).toArray()

  await sandboxDb.runBypassingClosedGuard(async () => {
    for (const ch of closedChapters) {
      const end = ch.endDate || ch.plannedEndDate
      const chDays = allDays.filter((d) => d.date >= ch.startDate && d.date <= end)
      const loggedDays = chDays.filter((d) => Boolean(d.savedAt)).length
      const highlights = chDays
        .filter((d) => Boolean(d.title))
        .slice(0, 6)
        .map((d) => `${d.date}: ${d.title}`)

      const frozen: ChapterFrozen = {
        chapterId: ch.id,
        schemaVersion: 3,
        rendererVersion: 1,
        title: ch.title || 'Archived Demo Chapter',
        summary: 'Synthetic 3-month demo chapter preview.',
        startDate: ch.startDate,
        endDate: end,
        themeId: ch.themeId,
        characterId: ch.characterId,
        openingQuote: ch.openingQuote ?? {
          text: 'Every small note adds color to the story.',
          name: 'Demo',
          date: ch.startDate,
        },
        closingQuote: ch.closingQuote ?? {
          text: 'Looking back shows how steady little days add up.',
          name: 'Demo',
          date: end,
        },
        overviewStats: {
          totalDays: chDays.length || 45,
          loggedDays,
          backfillCount: 0,
          completionRate: Math.round(((loggedDays || 1) / Math.max(1, chDays.length)) * 100),
        },
        highlights: highlights.length > 0 ? highlights : ['Quiet evening walks and reflection notes'],
      }
      await sandboxDb.chapterFrozen.put(frozen)
    }
  })

  await sandboxDb.refreshChapterGuardCache()
  setActiveDatabase(sandboxDb)

  return {
    dbName,
    sandboxDb,
    stats,
    exit: async () => {
      resetActiveDatabase()
      await sandboxDb.delete().catch(() => {})
    },
  }
}
