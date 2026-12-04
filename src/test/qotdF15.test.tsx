// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach } from 'vitest'
import {
  formatQotdThemeLabel,
  getDefaultQotdBank,
  listQotdThemes,
  pickPromptForDate,
  validateQotdPromptBank,
  type QotdPromptBank,
} from '../core/qotd'
import { logicalDate } from '../core/logicalDay'
import { evaluateNotificationDue } from '../core/notifications/scheduler'
import { sanitizeNotificationPrefs } from '../core/notifications/validation'
import { QotdCard } from '../ui/home/QotdCard'
import { db } from '../data/db'
import { seedFreshDemoExperience } from '../tools/demoData'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

const TEST_FIXTURE_BANK: QotdPromptBank = {
  formatVersion: 1,
  prompts: [
    { text: 'Fix A1?', theme: 'alpha-one' },
    { text: 'Fix A2?', theme: 'alpha-one' },
    { text: 'Fix A3?', theme: 'alpha-one' },
    { text: 'Fix A4?', theme: 'alpha-one' },
    { text: 'Fix A5?', theme: 'alpha-one' },
    { text: 'Fix B1?', theme: 'beta' },
    { text: 'Fix B2?', theme: 'beta' },
    { text: 'Fix B3?', theme: 'beta' },
    { text: 'Fix B4?', theme: 'beta' },
    { text: 'Fix B5?', theme: 'beta' },
  ],
}

describe('Feature 15: Question of the Day (QOTD)', () => {
  beforeEach(async () => {
    await db.open()
    await db.qotdEntries.clear()
  })

  it('validates the real qotd_prompts.json against Appendix A and rejects invalid banks', () => {
    const realBank = getDefaultQotdBank()
    const realRes = validateQotdPromptBank(realBank)
    expect(realRes.errors).toEqual([])
    expect(realRes.valid).toBe(true)

    const themes = listQotdThemes(realBank)
    expect(themes.length).toBeGreaterThanOrEqual(5)
    expect(formatQotdThemeLabel('quick-takes')).toBe('Quick takes')

    // Reject unknown fields, duplicates, short themes, and bad slugs on fixture
    expect(
      validateQotdPromptBank({
        formatVersion: 1,
        extraKey: true,
        prompts: TEST_FIXTURE_BANK.prompts,
      }).valid
    ).toBe(false)

    expect(
      validateQotdPromptBank({
        formatVersion: 1,
        prompts: [
          ...TEST_FIXTURE_BANK.prompts,
          { text: 'fix a1?', theme: 'alpha-one' }, // case-insensitive duplicate
        ],
      }).valid
    ).toBe(false)

    expect(
      validateQotdPromptBank({
        formatVersion: 1,
        prompts: [
          ...TEST_FIXTURE_BANK.prompts,
          { text: 'Too few in theme?', theme: 'gamma' },
        ],
      }).valid
    ).toBe(false)

    expect(
      validateQotdPromptBank({
        formatVersion: 1,
        prompts: TEST_FIXTURE_BANK.prompts.map((p) => ({ text: p.text, theme: 'Bad Theme!' })),
      }).valid
    ).toBe(false)
  })

  it('picks deterministically per date/reroll, skips chapter-used prompts, filters themes & rolls over at day boundary', () => {
    const p0 = pickPromptForDate({
      date: '2026-11-30',
      rerollCount: 0,
      selectedThemes: [],
      bank: TEST_FIXTURE_BANK,
    })
    const p0Again = pickPromptForDate({
      date: '2026-11-30',
      rerollCount: 0,
      selectedThemes: ['nonexistent-theme'], // ignored stale theme -> falls back to all
      bank: TEST_FIXTURE_BANK,
    })
    expect(p0.text).toBe(p0Again.text)

    // Re-rolling produces a different prompt deterministically
    const p1 = pickPromptForDate({
      date: '2026-11-30',
      rerollCount: 1,
      selectedThemes: [],
      bank: TEST_FIXTURE_BANK,
    })
    expect(p1.text).not.toBe(p0.text)

    // Theme filter selects only that theme
    const betaPick = pickPromptForDate({
      date: '2026-11-30',
      rerollCount: 0,
      selectedThemes: ['beta'],
      bank: TEST_FIXTURE_BANK,
    })
    expect(betaPick.theme).toBe('beta')

    // Chapter repeats avoidance: exclude 4 of 5 'beta' prompts -> must pick the remaining 1
    const used4 = TEST_FIXTURE_BANK.prompts
      .filter((p) => p.theme === 'beta')
      .slice(0, 4)
      .map((p) => p.text)
    const remainingBeta = pickPromptForDate({
      date: '2026-11-30',
      rerollCount: 0,
      selectedThemes: ['beta'],
      chapterUsedTexts: used4,
      bank: TEST_FIXTURE_BANK,
    })
    expect(remainingBeta.text).toBe('Fix B5?')

    // Exhausting entire pool gracefully allows repeats instead of failing
    const usedAll5 = TEST_FIXTURE_BANK.prompts.filter((p) => p.theme === 'beta').map((p) => p.text)
    const wrappedBeta = pickPromptForDate({
      date: '2026-11-30',
      rerollCount: 0,
      selectedThemes: ['beta'],
      chapterUsedTexts: usedAll5,
      bank: TEST_FIXTURE_BANK,
    })
    expect(wrappedBeta.theme).toBe('beta')

    // Day-boundary rollover check: 02:30 AM stays on previous logical day; 03:30 AM advances
    const beforeBoundary = logicalDate(new Date(2026, 10, 30, 2, 30, 0), undefined, '03:00', '21:00')
    const afterBoundary = logicalDate(new Date(2026, 10, 30, 3, 30, 0), undefined, '03:00', '21:00')
    expect(beforeBoundary).toBe('2026-11-29')
    expect(afterBoundary).toBe('2026-11-30')
  })

  it('schedules generic QOTD reminders via push prefs without leaking journal content', () => {
    const clean = sanitizeNotificationPrefs({ qotdReminder: true, qotdReminderTime: '19:30' })
    expect(clean.ok).toBe(true)
    if (clean.ok) {
      expect(clean.value.qotdReminder).toBe(true)
      expect(clean.value.qotdReminderTime).toBe('19:30')
    }

    const due = evaluateNotificationDue(
      {
        id: 's1',
        subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: { p256dh: 'x', auth: 'y' } },
        tz: 'UTC',
        prefs: {
          dailyReminder: false,
          dailyReminderTime: '21:00',
          mondayInsights: false,
          mondayInsightsTime: '09:00',
          chapterEnding: false,
          qotdReminder: true,
          qotdReminderTime: '19:30',
        },
        createdAt: 0,
        updatedAt: 0,
      },
      new Date('2026-11-30T19:35:00Z'),
      false
    )
    expect(due.due).toBe(true)
    expect(due.type).toBe('qotd_reminder')
    expect(due.payload?.tag).toBe('qotd-reminder')
    expect(due.payload?.body).toMatch(/Question of the Day/i)
  })

  it('renders QotdCard on Home, saves inline answers, rerolls, and hides cleanly when disabled', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <QotdCard enabled={false} todayLogicalDate="2026-11-30" selectedThemes={[]} />
        )
      })
      await flushUi()
      expect(container.querySelector('section[aria-label="Question of the Day"]')).toBeNull()

      await act(async () => {
        root.render(
          <QotdCard enabled={true} todayLogicalDate="2026-11-30" selectedThemes={[]} />
        )
      })
      await flushUi(80)

      expect(container.textContent).toMatch(/Question of the day is ready\./i)
      expect(container.textContent).toMatch(/Theme:/i)

      const answerBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Answer'
      )
      expect(answerBtn).toBeDefined()
      await act(async () => {
        answerBtn?.click()
      })
      await flushUi()

      const doneDisabled = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      ) as HTMLButtonElement | undefined
      expect(doneDisabled?.disabled).toBe(true)

      const textarea = container.querySelector(
        'textarea[aria-label="Question of the day answer"]'
      ) as HTMLTextAreaElement
      expect(textarea).not.toBeNull()

      // Simulate React controlled textarea input
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        'value'
      )?.set
      await act(async () => {
        nativeSetter?.call(textarea, 'Spotted a kingfisher on my walk.')
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await flushUi()

      const saveBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save'
      )
      expect(saveBtn).toBeDefined()
      await act(async () => {
        saveBtn?.click()
      })
      await flushUi(80)

      const saved = await db.qotdEntries.where('date').equals('2026-11-30').first()
      expect(saved?.answer).toBe('Spotted a kingfisher on my walk.')
      expect(saved?.doneAt).toBeUndefined()

      // Re-roll persists incremented rerollCount cleanly
      const rerollBtn = container.querySelector(
        'button[aria-label="Re-roll question"]'
      ) as HTMLButtonElement
      await act(async () => {
        rerollBtn.click()
      })
      await flushUi(80)

      const updated = await db.qotdEntries.where('date').equals('2026-11-30').first()
      expect(updated?.rerollCount).toBe(1)

      // Closing with X keeps Home card visible
      const closeBtn = container.querySelector(
        'button[aria-label="Close Question of the Day"]'
      ) as HTMLButtonElement
      await act(async () => {
        closeBtn.click()
      })
      await flushUi()
      expect(container.querySelector('section[aria-label="Question of the Day"]')).not.toBeNull()

      // Re-open via Continue and mark Done -> hides Home card until next logical day
      const continueBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Continue'
      )
      await act(async () => {
        continueBtn?.click()
      })
      await flushUi()

      const doneBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      ) as HTMLButtonElement
      expect(doneBtn.disabled).toBe(false)
      await act(async () => {
        doneBtn.click()
      })
      await flushUi(80)

      const finalized = await db.qotdEntries.where('date').equals('2026-11-30').first()
      expect(typeof finalized?.doneAt).toBe('number')
      expect(container.querySelector('section[aria-label="Question of the Day"]')).toBeNull()
    } finally {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('toggles Add to book on saved QOTD answers and seeds target-based insights in demo data', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await db.chapters.put({
        id: 'ch_qotd',
        title: 'Autumn',
        startDate: '2026-11-01',
        plannedEndDate: '2026-11-30',
        themeId: 'forest-dark',
        characterId: 'cat',
        status: 'open',
        createdAt: 0,
        updatedAt: 0,
      })
      await db.qotdEntries.put({
        id: 'qotd_saved_1',
        date: '2026-11-30',
        theme: 'gratitude',
        promptText: 'What made today gentle?',
        answer: 'Hot tea and finishing a chapter.',
        rerollCount: 0,
        createdAt: 0,
        updatedAt: 0,
      })

      await act(async () => {
        root.render(
          <QotdCard
            enabled={true}
            todayLogicalDate="2026-11-30"
            chapterId="ch_qotd"
            selectedThemes={[]}
          />
        )
      })
      await flushUi(80)

      const openPopupBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Continue' || b.textContent?.trim() === 'Answer'
      )
      expect(openPopupBtn).toBeDefined()
      await act(async () => {
        openPopupBtn?.click()
      })
      await flushUi()

      const addBookBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        /Add to book/i.test(b.getAttribute('aria-label') || b.textContent || '')
      ) as HTMLButtonElement | undefined
      expect(addBookBtn).toBeDefined()

      await act(async () => {
        addBookBtn?.click()
      })
      await flushUi(80)

      const picksAfterAdd = await db.bookPicks.toArray()
      expect(picksAfterAdd.some((p) => !p.deletedAt && p.type === 'qotd' && p.ref === 'qotd_saved_1')).toBe(
        true
      )

      const addedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        /Added to book/i.test(b.getAttribute('aria-label') || b.textContent || '')
      )
      expect(addedBtn).toBeDefined()
    } finally {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    }

    // Also verify fresh demo generator reads active form dynamically & plants target insights
    const stats = await seedFreshDemoExperience()
    expect(stats.chaptersCount).toBe(3)
    const insights = await db.insights.filter((i) => !i.deletedAt).toArray()
    expect(insights.some((i) => i.kind === 'target')).toBe(true)
  }, 30_000)
})
