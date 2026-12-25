import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import 'fake-indexeddb/auto'
import { TrinqleDB } from '../data/db'
import { StudioRepository } from '../data/repositories'
import { validateStudioImportFile } from '../core/studioPack/validator'
import { importStudioFile } from '../core/studioPack/importer'
import { exportStudioFile } from '../core/studioPack/exporter'
import { seedDemoDataV3 } from '../tools/demoData'
import starterStudioRaw from '../content/starter-studio.json'
import type { StudioImportFile } from '../data/types'

const WORKED_EXAMPLE: StudioImportFile = {
  format: 'trinqle-studio',
  formatVersion: 1,
  meta: { name: 'Sample studio', description: 'Moments, dreams, body and reflection' },
  settings: {
    dayStartsAt: '03:00',
    dayReview: { from: '21:00', to: '03:00' },
  },
  libraries: [
    {
      key: 'people',
      name: 'People',
      color: 'lavender',
      underline: 'solid',
      items: [{ name: 'Rahul', aliases: ['Rahul bhaiya'] }],
    },
    {
      key: 'places',
      name: 'Places',
      color: 'mint',
      underline: 'dotted',
      items: [{ name: 'Home' }, { name: 'College' }, { name: 'Cafe' }],
    },
    {
      key: 'food',
      name: 'Food',
      color: 'coral',
      underline: 'wavy',
      items: [{ name: 'Tea', aliases: ['chai'] }, { name: 'Puff' }],
    },
    {
      key: 'dream-themes',
      name: 'Dream themes',
      color: 'cobalt',
      underline: 'dashed',
      items: [{ name: 'Flying' }, { name: 'Being chased' }],
    },
  ],
  jars: [
    {
      key: 'moments',
      title: 'Moments',
      icon: 'Sparkles',
      color: 'amber',
      trinkets: [
        {
          key: 'moment',
          title: 'Moment',
          icon: 'Sparkles',
          repeats: true,
          pinToCapture: true,
          label: { mode: 'text' },
          rating: { mode: 'scale', display: 'triangles' },
          children: ['meal', 'conversation'],
          qubits: [
            {
              key: 'where',
              title: 'Where',
              kind: 'library',
              level: 'core',
              config: { libraryKey: 'places', multi: false, creatable: true },
            },
            {
              key: 'when',
              title: 'When',
              kind: 'time',
              level: 'core',
              config: { accepts: ['start', 'end', 'duration', 'at'], snapMinutes: 5 },
            },
            {
              key: 'story',
              title: 'What happened',
              kind: 'text',
              level: 'core',
              config: { multiline: true },
            },
            {
              key: 'photos',
              title: 'Photos',
              kind: 'media',
              level: 'extra',
              config: { allows: 'photo', max: 6 },
            },
          ],
        },
        {
          key: 'meal',
          title: 'Meal',
          icon: 'Utensils',
          repeats: true,
          label: { mode: 'library', libraryKey: 'food' },
          rating: { mode: 'scale', display: 'stars' },
          qubits: [
            {
              key: 'meal-where',
              title: 'Where',
              kind: 'library',
              level: 'core',
              config: { libraryKey: 'places', multi: false, creatable: true },
            },
          ],
        },
        {
          key: 'conversation',
          title: 'Conversation',
          icon: 'MessageCircle',
          repeats: true,
          label: { mode: 'text' },
          rating: { mode: 'none' },
          qubits: [
            {
              key: 'with',
              title: 'With',
              kind: 'library',
              level: 'core',
              config: { libraryKey: 'people', multi: true, creatable: true },
            },
          ],
        },
      ],
    },
    {
      key: 'reflection',
      title: 'Reflection',
      icon: 'Sun',
      color: 'teal',
      showWhen: { timeWindow: { from: '21:00', to: '03:00' } },
      trinkets: [
        {
          key: 'gratitude',
          title: 'Gratitude',
          icon: 'Heart',
          repeats: false,
          label: { mode: 'none' },
          rating: { mode: 'scale', display: 'triangles' },
          qubits: [
            {
              key: 'grateful-for',
              title: 'I am grateful for',
              kind: 'text',
              level: 'core',
              config: { multiline: true },
            },
          ],
        },
      ],
    },
  ],
  presets: [{ id: 'qotd', jarKey: 'reflection' }],
}

describe('Studio Pack Validation, Import, Export & Demo Seed', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = new TrinqleDB(`trinqle_studio_test_${Math.random().toString(36).slice(2)}`)
    await db.open()
  })

  afterEach(async () => {
    await db.delete()
  })

  it('validates starter-studio.json and worked example cleanly', () => {
    expect(validateStudioImportFile(starterStudioRaw).valid).toBe(true)
    expect(validateStudioImportFile(WORKED_EXAMPLE).valid).toBe(true)
  })

  it('rejects invalid Studio files for every validation rule', () => {
    // Invalid format & version
    expect(validateStudioImportFile({ format: 'bad', formatVersion: 2 }).valid).toBe(false)

    // Duplicate qubit key across trinkets, auto label mode, >3 pinned, jar showWhen.answer
    const bad = structuredClone(WORKED_EXAMPLE)
    bad.jars![0].showWhen = { answer: { qubitKey: 'where', op: 'truthy' } } as never
    bad.jars![0].trinkets[1].qubits[0].key = 'where' // duplicate across trinkets
    bad.jars![0].trinkets[0].label = { mode: 'auto' } as never
    bad.jars![0].trinkets[1].pinToCapture = true
    bad.jars![0].trinkets[2].pinToCapture = true
    bad.jars![1].trinkets[0].pinToCapture = true
    bad.jars![1].trinkets[0].pinToCapture = true // still 3 across 4? Let's add 4th
    bad.jars![0].trinkets[0].pinToCapture = true
    const res = validateStudioImportFile(bad)
    expect(res.valid).toBe(false)
    expect(res.errors.some((e) => e.message.includes('not allowed on jars'))).toBe(true)
    expect(res.errors.some((e) => e.message.includes('Duplicate qubit key'))).toBe(true)
    expect(res.errors.some((e) => e.message.includes('auto'))).toBe(true)
    expect(res.errors.some((e) => e.message.includes('pinToCapture'))).toBe(true)

    // Invalid color, video > 30s, dayReview crossing dayStartsAt, bad alias metric
    const bad2 = structuredClone(WORKED_EXAMPLE)
    bad2.libraries![0].color = 'neon' as never
    bad2.settings = {
      dayStartsAt: '03:00',
      dayReview: { from: '21:00', to: '04:00' },
    }
    bad2.aliases = { mood: 'moment.story.minutes' }
    bad2.jars![0].trinkets[0].qubits.push({
      key: 'vid',
      title: 'Vid',
      kind: 'video' as never,
      level: 'extra',
      config: { maxSeconds: 45 },
    })
    const res2 = validateStudioImportFile(bad2)
    expect(res2.valid).toBe(false)
    expect(res2.errors.some((e) => e.path.includes('color'))).toBe(true)
    expect(res2.errors.some((e) => e.path.includes('dayReview.to'))).toBe(true)
    expect(res2.errors.some((e) => e.path.includes('aliases.mood'))).toBe(true)
    expect(res2.errors.some((e) => e.message.includes('30'))).toBe(true)
  })

  it('supports Add, Update (rejecting meaning changes), and export round-trip', async () => {
    const addRes = await importStudioFile(WORKED_EXAMPLE, { mode: 'add', effectiveDate: '2026-12-01' }, db)
    expect(addRes.success).toBe(true)
    expect(addRes.counts.jarsAdded).toBe(2)

    // Round trip export -> import into fresh DB (formatVersion 2, shape left unset on omitted imports)
    const exported = await exportStudioFile(db)
    expect(exported.formatVersion).toBe(2)
    expect(exported.jars![0].layout).toBe('tiles')
    expect(exported.jars![0].trinkets[0].shape).toBeUndefined()
    expect(validateStudioImportFile(exported).valid).toBe(true)

    const db2 = new TrinqleDB(`trinqle_roundtrip_${Math.random().toString(36).slice(2)}`)
    await db2.open()
    try {
      const imp2 = await importStudioFile(exported, { mode: 'add', effectiveDate: '2026-12-01' }, db2)
      expect(imp2.success).toBe(true)
      const studio2 = new StudioRepository(db2)
      expect((await studio2.getJars()).map((j) => j.title)).toEqual(['Moments', 'Reflection'])
    } finally {
      await db2.delete()
    }

    // Format 2: choice groups, Check-in layout, color deprecation warning, Check-in pin error & child warning
    const badCheckInPack: StudioImportFile = {
      format: 'trinqle-studio',
      formatVersion: 2,
      jars: [
        {
          key: 'checkin',
          title: 'Daily Check-in',
          icon: 'Heart',
          color: 'rose',
          layout: 'form',
          trinkets: [
            {
              key: 'mood-log',
              title: 'Mood Log',
              color: 'amber',
              pinToCapture: true,
              qubits: [
                {
                  key: 'bad__key',
                  title: 'Invalid',
                  kind: 'choice',
                  level: 'core',
                  config: {
                    mode: 'single',
                    display: 'row',
                    options: [
                      { key: 'a', title: 'A' },
                      { key: 'b', title: 'B' },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          key: 'moments-v2',
          title: 'Moments V2',
          icon: 'Sparkles',
          color: 'amber',
          layout: 'tiles',
          trinkets: [
            {
              key: 'moment-v2',
              title: 'Moment V2',
              children: ['mood-log'],
              qubits: [],
            },
          ],
        },
      ],
    }
    const vRes = validateStudioImportFile(badCheckInPack)
    expect(vRes.valid).toBe(false)
    expect(vRes.warnings.some((w) => w.path.endsWith('.color'))).toBe(true)
    expect(vRes.warnings.some((w) => w.message.includes('cannot be nested'))).toBe(true)
    expect(vRes.errors.some((e) => e.message.includes('cannot set pinToCapture'))).toBe(true)
    expect(vRes.errors.some((e) => e.message.includes('cannot contain "__"'))).toBe(true)

    // Valid Format 2 pack with choice group + showWhen targeting expanded choiceKey__optionKey
    const v2Db = new TrinqleDB(`trinqle_v2_${Math.random().toString(36).slice(2)}`)
    await v2Db.open()
    try {
      const validV2: StudioImportFile = {
        format: 'trinqle-studio',
        formatVersion: 2,
        jars: [
          {
            key: 'morning',
            title: 'Morning',
            icon: 'Sun',
            color: 'amber',
            layout: 'form',
            trinkets: [
              {
                key: 'breakfast',
                title: 'Breakfast',
                qubits: [
                  {
                    key: 'drink',
                    title: 'Drink',
                    kind: 'choice',
                    level: 'core',
                    config: {
                      mode: 'single',
                      display: 'row',
                      options: [
                        { key: 'coffee', title: 'Coffee' },
                        { key: 'tea', title: 'Tea' },
                      ],
                    },
                  },
                  {
                    key: 'caffeine_note',
                    title: 'Note',
                    kind: 'text',
                    level: 'extra',
                    showWhen: { answer: { qubitKey: 'drink__coffee', op: 'truthy' } },
                    config: { multiline: false },
                  },
                ],
              },
            ],
          },
        ],
      }
      const v2Check = validateStudioImportFile(validV2)
      expect(v2Check.valid).toBe(true)
      const impRes = await importStudioFile(validV2, { mode: 'add', effectiveDate: '2026-12-01' }, v2Db)
      expect(impRes.success).toBe(true)
      const exp2 = await exportStudioFile(v2Db)
      expect(exp2.formatVersion).toBe(2)
      expect(exp2.jars![0].layout).toBe('form')
      expect(exp2.jars![0].trinkets[0].repeats).toBe(true)
      const choiceQ = exp2.jars![0].trinkets[0].qubits[0]
      expect(choiceQ.kind).toBe('choice')
      expect(choiceQ.key).toBe('drink')
      const noteQ = exp2.jars![0].trinkets[0].qubits[1]
      expect(noteQ.showWhen?.answer?.qubitKey).toBe('drink__coffee')
    } finally {
      await v2Db.delete()
    }

    // Update mode rejects changing qubit kind while keeping valid updates
    const updated = structuredClone(WORKED_EXAMPLE)
    updated.jars![0].title = 'Life Moments'
    updated.jars![0].description = 'Updated moment description'
    updated.jars![0].trinkets[0].shape = 'star'
    updated.jars![0].trinkets[0].qubits[2].kind = 'scale'
    updated.jars![0].trinkets[0].qubits[2].config = { display: 'stars' }
    const updRes = await importStudioFile(updated, { mode: 'update', effectiveDate: '2026-12-10' }, db)
    expect(updRes.success).toBe(true)
    expect(updRes.qubitErrors).toHaveLength(1)
    const studio1 = new StudioRepository(db)
    const updJar = await studio1.getJarByImportKey('moments')
    expect(updJar?.title).toBe('Life Moments')
    expect(updJar?.description).toBe('Updated moment description')
    expect((await studio1.getTrinketByImportKey('moment'))?.shape).toBe('star')
    expect((await studio1.getQubitByImportKey('story'))?.kind).toBe('text')
  })

  it('seeds synthetic v3 demo data deterministically', async () => {
    const summary = await seedDemoDataV3(db, {
      seed: 42,
      daysCount: 28,
      includeClosedChapter: true,
    })
    expect(summary.chaptersCount).toBe(2)
    expect(summary.daysCount).toBe(28)
    expect(summary.entriesCount).toBeGreaterThan(20)
    expect(summary.answersCount).toBeGreaterThan(30)
  }, 15_000)

  it('ignores schedule settings on import by default and sanitizes invalid legacy dotted importKeys on export', async () => {
    const fileWithSettings = structuredClone(WORKED_EXAMPLE)
    fileWithSettings.settings = {
      dayStartsAt: '04:30',
      dayReview: { from: '20:00', to: '04:00', alwaysOpen: false },
    }
    await db.settings.put({ key: 'day_starts_at', value: '02:00' })

    const resSkipSettings = await importStudioFile(
      fileWithSettings,
      { mode: 'add', effectiveDate: '2026-12-01' },
      db
    )
    expect(resSkipSettings.success).toBe(true)
    expect((await db.settings.get('day_starts_at'))?.value).toBe('02:00')

    const resApplySettings = await importStudioFile(
      fileWithSettings,
      { mode: 'update', effectiveDate: '2026-12-01', applySettings: true },
      db
    )
    expect(resApplySettings.success).toBe(true)
    expect((await db.settings.get('day_starts_at'))?.value).toBe('04:30')

    // Dotted legacy importKey in DB gets sanitized on export so re-validation passes cleanly
    const repo = new StudioRepository(db)
    const moments = await repo.getJarByImportKey('moments')
    await db.jars.update(moments!.id, { importKey: 'moments.v1' })
    const exported = await exportStudioFile(db)
    expect(exported.jars![0].key).toMatch(/^[A-Za-z0-9_-]{1,40}$/)
    expect(validateStudioImportFile(exported).valid).toBe(true)
  })

  it('validates, imports, and exports partial since dates and library since flags', async () => {
    const invalidPack = structuredClone(WORKED_EXAMPLE)
    invalidPack.libraries![0].items!.push({ name: 'BadLeap', since: '2023-02-29' })
    const badRes = validateStudioImportFile(invalidPack)
    expect(badRes.valid).toBe(false)
    expect(badRes.errors.some((e) => e.path.includes('.since'))).toBe(true)

    const validPack = structuredClone(WORKED_EXAMPLE)
    validPack.libraries![0].sinceOnEntryCreate = false
    validPack.libraries![0].sinceOnManagerCreate = true
    validPack.libraries![0].items = [
      { name: 'YearOnly', since: '2019' },
      { name: 'MonthOnly', since: '2024-03' },
      { name: 'FullDate', since: '2025-07-04' },
      { name: 'Undated' },
    ]
    expect(validateStudioImportFile(validPack).valid).toBe(true)
    const res = await importStudioFile(validPack, { mode: 'add', effectiveDate: '2026-12-01' }, db)
    expect(res.success).toBe(true)

    const exp = await exportStudioFile(db)
    const expLib = exp.libraries!.find((l) => l.name === 'People')!
    expect(expLib.sinceOnEntryCreate).toBe(false)
    expect(expLib.sinceOnManagerCreate).toBe(true)
    expect(expLib.items).toHaveLength(4)
    expect(expLib.items).toEqual(
      expect.arrayContaining([
        { name: 'YearOnly', aliases: [], since: '2019' },
        { name: 'MonthOnly', aliases: [], since: '2024-03' },
        { name: 'FullDate', aliases: [], since: '2025-07-04' },
        { name: 'Undated', aliases: [] },
      ])
    )
  })
})
