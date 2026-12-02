import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { db } from '../data/db'
import { ChapterRepository } from '../data/repositories/ChapterRepository'
import {
  BOOK_PICK_MAX,
  addAnswerToReflections,
  assembleBookFromFrozen,
  computeAutofillBookPicks,
  computeBestWorstPicks,
  toggleBookPick,
} from '../core/book'
import { getCeremonyMoment, isCeremonyDue } from '../core/chapters'
import { buildFrozenChapter, computeFormDiff, readChapterFrozen } from '../core/freeze'
import { BookPageContent } from '../ui/book/BookPageContent'
import { getTheme } from '../themes/registry'
import type { Chapter, ChapterFrozen, Day, DayRating } from '../data/types'

describe('Feature 17: Storybook builder, best/worst, ceremony moment & next chapter', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  afterEach(async () => {
    await db.close()
  })

  it('calculates ceremony moment across day-boundary edge cases', () => {
    // 09:00 >= 03:00 day boundary -> plannedEndDate + 1 calendar day at 09:00
    const morning = getCeremonyMoment('2026-11-28', '09:00', '03:00')
    expect(morning.logicalDateAfter).toBe('2026-11-29')
    expect(morning.calendarDate).toBe('2026-11-29')
    expect(morning.ceremonyTime).toBe('09:00')

    // 02:00 < 03:00 day boundary -> early hours at the end of that logical day (2026-11-30 02:00)
    const lateNight = getCeremonyMoment('2026-11-28', '02:00', '03:00')
    expect(lateNight.logicalDateAfter).toBe('2026-11-29')
    expect(lateNight.calendarDate).toBe('2026-11-30')

    const ch: Chapter = {
      id: 'ch_cer',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-28',
      status: 'open',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
      createdAt: 0,
      updatedAt: 0,
    }
    expect(isCeremonyDue(ch, new Date(2026, 10, 29, 8, 59), '09:00', '03:00')).toBe(false)
    expect(isCeremonyDue(ch, new Date(2026, 10, 29, 9, 0), '09:00', '03:00')).toBe(true)
    expect(isCeremonyDue(ch, new Date(2026, 10, 30, 1, 59), '02:00', '03:00')).toBe(false)
    expect(isCeremonyDue(ch, new Date(2026, 10, 30, 2, 0), '02:00', '03:00')).toBe(true)
  })

  it('enforces best vs worst selection rules (4+4 fallback, no neutral, min 4 rated, deterministic tiebreak)', () => {
    const makeDay = (date: string, dayRating: DayRating): Pick<Day, 'date' | 'dayRating'> => ({
      date,
      dayRating,
    })

    // Fewer than 4 non-neutral rated days -> hidden (null)
    const tooFew = [
      makeDay('2026-11-01', 5),
      makeDay('2026-11-02', 3),
      makeDay('2026-11-03', 3),
      makeDay('2026-11-04', 1),
      makeDay('2026-11-05', 4),
    ]
    expect(computeBestWorstPicks('ch_1', tooFew)).toBeNull()

    // 5 Greats, 2 Awfuls, 3 Lows, 2 Neutrals -> 4 Greats (no Goods needed), 2 Awfuls + 2 Lows, zero neutrals
    const sample: Array<Pick<Day, 'date' | 'dayRating'>> = [
      makeDay('2026-11-01', 5),
      makeDay('2026-11-02', 5),
      makeDay('2026-11-03', 5),
      makeDay('2026-11-04', 5),
      makeDay('2026-11-05', 5),
      makeDay('2026-11-06', 4), // Good should NOT be used because 4 Greats already exist
      makeDay('2026-11-07', 3),
      makeDay('2026-11-08', 3),
      makeDay('2026-11-09', 1),
      makeDay('2026-11-10', 1),
      makeDay('2026-11-11', 2),
      makeDay('2026-11-12', 2),
      makeDay('2026-11-13', 2),
    ]
    const pickedA = computeBestWorstPicks('ch_stable', sample)!
    const pickedB = computeBestWorstPicks('ch_stable', sample)!
    expect(pickedA).toEqual(pickedB)
    expect(pickedA.best).toHaveLength(4)
    expect(pickedA.best).not.toContain('2026-11-06')
    expect(pickedA.worst).toHaveLength(4)
    expect(pickedA.worst).toContain('2026-11-09')
    expect(pickedA.worst).toContain('2026-11-10')
    expect(pickedA.best).not.toContain('2026-11-07')
    expect(pickedA.worst).not.toContain('2026-11-08')
  })

  it('enforces book pick limits on every control and keeps autofill deterministic for photos too', async () => {
    const repo = new ChapterRepository()
    const ch = await repo.createChapter({ startDate: '2026-11-01', title: 'Limits' })

    for (let i = 1; i <= BOOK_PICK_MAX.highlight; i++) {
      const res = await toggleBookPick({
        chapterId: ch.id,
        type: 'highlight',
        ref: `2026-11-${String(i).padStart(2, '0')}`,
      })
      expect(res.added).toBe(true)
    }
    const overflowHl = await toggleBookPick({
      chapterId: ch.id,
      type: 'highlight',
      ref: '2026-11-25',
    })
    expect(overflowHl.added).toBe(false)
    expect(overflowHl.limitReached).toBe(true)

    for (let i = 1; i <= BOOK_PICK_MAX.reflection; i++) {
      const r = await addAnswerToReflections({
        chapterId: ch.id,
        date: `2026-11-${String(i).padStart(2, '0')}`,
        partId: 'p_text',
        questionLabel: 'Notes',
        answerText: `Entry ${i}`,
      })
      expect(r.added).toBe(true)
    }
    const overflowRefl = await addAnswerToReflections({
      chapterId: ch.id,
      date: '2026-11-25',
      partId: 'p_text',
      questionLabel: 'Notes',
      answerText: 'Overflow entry',
    })
    expect(overflowRefl.added).toBe(false)
    expect(overflowRefl.limitReached).toBe(true)

    const p1 = await repo.addChapterPhoto({
      chapterId: ch.id,
      blob: new Blob(['a'], { type: 'image/png' }),
      caption: 'One',
    })
    const auto = computeAutofillBookPicks({
      chapterId: ch.id,
      days: [],
      qotdEntries: [],
      insights: [],
      savedCharts: [],
      photos: [p1],
    })
    expect(auto.photoIds).toEqual([p1.id])
  })

  it('enforces immutable openingQuote, 3-preview limit in final 2 days, first-chapter diff, freeze, next chapter, and legacy backCoverText', async () => {
    const repo = new ChapterRepository()
    // First chapter has empty formSnapshotStart
    await db.sections.put({ id: 'sec_1', name: 'Mood', icon: 'sparkles', order: 0, validFrom: '2026-11-01', createdAt: 0, updatedAt: 0 })
    await db.questions.put({ id: 'q_1', sectionId: 'sec_1', label: 'How are you?', order: 0, repeats: false, validFrom: '2026-11-01', createdAt: 0, updatedAt: 0 })
    await db.parts.put({ id: 'p_1', questionId: 'q_1', label: 'Score', kind: 'scale', config: { divisions: 5, display: 'stars' }, order: 0, level: 'core', validFrom: '2026-11-01', createdAt: 0, updatedAt: 0 })

    const ch1 = await repo.createChapter({
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-28',
      title: 'First',
    })
    expect(ch1.formSnapshotStart?.sections).toHaveLength(0)

    const diff = computeFormDiff(ch1.formSnapshotStart!, {
      sections: await db.sections.toArray(),
      questions: await db.questions.toArray(),
      parts: await db.parts.toArray(),
      libraries: [],
    })
    expect(diff.length).toBeGreaterThanOrEqual(3)

    // Opening line can be set once if missing on older chapter, then never edited
    const withOpening = await repo.updateChapter({
      ...ch1,
      openingQuote: { text: 'Stay curious.', name: 'Navya', date: '2026-11-01' },
    })
    await expect(
      repo.updateChapter({
        ...withOpening,
        openingQuote: { text: 'Changed mind', name: 'Navya', date: '2026-11-02' },
      })
    ).rejects.toThrow(/cannot be changed/i)

    // Preview limit: blocked before T-2, allowed up to 3 in last 2 days
    await expect(repo.consumeStorybookPreview(ch1.id, '2026-11-10')).rejects.toThrow(/final two days/i)
    await repo.consumeStorybookPreview(ch1.id, '2026-11-27')
    await repo.consumeStorybookPreview(ch1.id, '2026-11-28')
    await repo.consumeStorybookPreview(ch1.id, '2026-11-28')
    await expect(repo.consumeStorybookPreview(ch1.id, '2026-11-28')).rejects.toThrow(/remain/i)

    // Freeze without auto-creating next chapter, then create next chapter explicitly
    const { closedChapter } = await repo.closeChapterWithCeremony({
      chapterId: ch1.id,
      title: 'First Finished',
      endDate: '2026-11-28',
      closingQuote: { text: 'It really grew on me.', name: 'Navya', date: '2026-11-29' },
      createNextChapter: false,
    })
    const frozen = await repo.getChapterFrozen(closedChapter.id)
    expect(frozen?.openingQuote?.text).toBe('Stay curious.')
    expect(frozen?.closingQuote?.text).toBe('It really grew on me.')
    expect(frozen?.formDiff.length).toBeGreaterThanOrEqual(3)

    const ch2 = await repo.createNextChapterFrom(closedChapter.id, {
      title: 'Chapter 2',
      themeId: 'royal',
      characterId: 'white-cat',
      openingQuote: { text: 'More calm mornings.', name: 'Navya', date: '2026-11-29' },
    })
    expect(ch2.startDate).toBe('2026-11-29')
    expect(ch2.themeId).toBe('royal')
    expect(ch2.openingQuote?.text).toBe('More calm mornings.')

    // Legacy frozen record with backCoverText preserves rendering on Back Cover
    const legacyFrozen: ChapterFrozen = buildFrozenChapter({
      chapter: {
        id: 'ch_legacy',
        startDate: '2026-09-01',
        plannedEndDate: '2026-09-28',
        endDate: '2026-09-28',
        status: 'closed',
        themeId: 'cutesy-light',
        characterId: 'white-cat',
        backCoverText: 'Old single back cover line.',
        createdAt: 0,
        updatedAt: 0,
      },
      days: [],
      answers: [],
      sections: [],
      questions: [],
      parts: [],
      libraries: [],
    })
    const parsedLegacy = readChapterFrozen(legacyFrozen)!
    const legacyBook = assembleBookFromFrozen(parsedLegacy, [])
    const backPage = legacyBook.pages.find((p) => p.section === 'back_cover')!
    const markup = renderToStaticMarkup(
      createElement(BookPageContent, { page: backPage, theme: getTheme('cutesy-light') })
    )
    expect(markup).toContain('Old single back cover line.')
  })
})
