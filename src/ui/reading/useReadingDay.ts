import { useState, useEffect, useMemo } from 'react'
import type {
  Section,
  Question,
  Part,
  Day,
  Answer,
  AnswerValue,
  Item,
  Chapter,
} from '../../data/types'
import {
  FormRepository,
  DayRepository,
  ChapterRepository,
  LibraryRepository,
} from '../../data/repositories'
import { loadCustomStickerItems, type StickerItem } from '../../core/stickers'
import { canBackfill } from '../../core/logicalDay'

export interface ReadingAnsweredPart {
  part: Part
  value: AnswerValue
}

export interface ReadingSubQuestionBlock {
  question: Question
  parts: ReadingAnsweredPart[]
}

export interface ReadingSessionBlock {
  instance: number
  parts: ReadingAnsweredPart[]
  subQuestions: ReadingSubQuestionBlock[]
}

export interface ReadingQuestionBlock {
  question: Question
  sessions: ReadingSessionBlock[]
}

export interface ReadingSectionBlock {
  id: string
  name: string
  questions: ReadingQuestionBlock[]
}

export function isReadingAnswerPresent(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') {
    const maybeRange = value as { start?: unknown; end?: unknown }
    return typeof maybeRange.start === 'string' && typeof maybeRange.end === 'string'
  }
  return true
}

export interface ReadingDayState {
  loading: boolean
  day: Day | null
  chapter: Chapter | null
  canEdit: boolean
  isClosedChapter: boolean
  sections: ReadingSectionBlock[]
  itemsById: Map<string, Item>
  customStickers: StickerItem[]
}

export function useReadingDay(
  date: string,
  todayLogicalDate: string,
  lockedClosed: boolean,
  reloadTick: number
): ReadingDayState {
  const [loading, setLoading] = useState(true)
  const [day, setDay] = useState<Day | null>(null)
  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [isClosedChapter, setIsClosedChapter] = useState(lockedClosed)
  const [sections, setSections] = useState<ReadingSectionBlock[]>([])
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [customStickers, setCustomStickers] = useState<StickerItem[]>([])

  const formRepo = useMemo(() => new FormRepository(), [])
  const dayRepo = useMemo(() => new DayRepository(), [])
  const chapterRepo = useMemo(() => new ChapterRepository(), [])
  const libraryRepo = useMemo(() => new LibraryRepository(), [])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      const [
        dayRecord,
        answers,
        effectiveSnapshot,
        allSections,
        allQuestions,
        allParts,
        allItems,
        stickers,
        resolvedChapter,
        openChapter,
      ] = await Promise.all([
        dayRepo.getDay(date),
        dayRepo.getAnswersForDate(date),
        formRepo.getSnapshot(date),
        formRepo.getSections(),
        formRepo.getQuestions(),
        formRepo.getParts(),
        libraryRepo.getAllItems(),
        loadCustomStickerItems(),
        chapterRepo.getChapterForDate(date),
        chapterRepo.getOpenChapter(),
      ])

      if (cancelled) return

      const dayChapter =
        !resolvedChapter && dayRecord?.chapterId
          ? await chapterRepo.getChapterById(dayRecord.chapterId)
          : undefined
      const targetChapter = resolvedChapter || dayChapter || openChapter || null
      const closed = Boolean(lockedClosed || targetChapter?.status === 'closed')

      let editable = false
      if (!closed && targetChapter && targetChapter.status === 'open') {
        if (dayRecord) {
          editable = true
        } else {
          editable =
            date === todayLogicalDate ||
            canBackfill(date, todayLogicalDate, targetChapter.startDate, targetChapter.plannedEndDate)
        }
      }

      // Build complete schema lookup anchored in effectiveSnapshot(date), falling back to full catalog
      // if an answered record references a part whose validTo boundary happened earlier.
      const sectionMap = new Map<string, Section>()
      for (const s of allSections) sectionMap.set(s.id, s)
      for (const s of effectiveSnapshot.sections) sectionMap.set(s.id, s)

      const questionMap = new Map<string, Question>()
      for (const q of allQuestions) questionMap.set(q.id, q)
      for (const q of effectiveSnapshot.questions) questionMap.set(q.id, q)

      const partMap = new Map<string, Part>()
      for (const p of allParts) partMap.set(p.id, p)
      for (const p of effectiveSnapshot.parts) partMap.set(p.id, p)

      // Map answers by questionId -> instance -> partId -> Answer
      const validAnswers = answers.filter((a: Answer) => isReadingAnswerPresent(a.value))
      const answerLookup = new Map<string, Map<number, Answer>>()
      const instancesByQuestion = new Map<string, Set<number>>()

      for (const a of validAnswers) {
        const part = partMap.get(a.partId)
        if (!part) continue
        if (!answerLookup.has(part.id)) answerLookup.set(part.id, new Map())
        answerLookup.get(part.id)!.set(a.instance, a)

        const q = questionMap.get(part.questionId)
        const rootQId = q?.parentId || part.questionId
        if (!instancesByQuestion.has(rootQId)) instancesByQuestion.set(rootQId, new Set())
        instancesByQuestion.get(rootQId)!.add(a.instance)
      }

      // Group parts by question
      const partsByQuestion = new Map<string, Part[]>()
      for (const p of partMap.values()) {
        if (!partsByQuestion.has(p.questionId)) partsByQuestion.set(p.questionId, [])
        partsByQuestion.get(p.questionId)!.push(p)
      }
      for (const list of partsByQuestion.values()) {
        list.sort((a, b) => a.order - b.order)
      }

      // Group sub-questions by parentId
      const subQuestionsByParent = new Map<string, Question[]>()
      for (const q of questionMap.values()) {
        if (q.parentId) {
          if (!subQuestionsByParent.has(q.parentId)) subQuestionsByParent.set(q.parentId, [])
          subQuestionsByParent.get(q.parentId)!.push(q)
        }
      }
      for (const list of subQuestionsByParent.values()) {
        list.sort((a, b) => a.order - b.order)
      }

      const buildQuestionBlock = (q: Question): ReadingQuestionBlock | null => {
        const qInstances = Array.from(instancesByQuestion.get(q.id) || []).sort((a, b) => a - b)
        if (qInstances.length === 0) return null

        const qParts = partsByQuestion.get(q.id) || []
        const childQs = subQuestionsByParent.get(q.id) || []

        const sessions: ReadingSessionBlock[] = []
        for (const inst of qInstances) {
          const answeredParts: ReadingAnsweredPart[] = []
          for (const part of qParts) {
            const ans = answerLookup.get(part.id)?.get(inst)
            if (ans && isReadingAnswerPresent(ans.value)) {
              answeredParts.push({ part, value: ans.value })
            }
          }

          const subBlocks: ReadingSubQuestionBlock[] = []
          for (const subQ of childQs) {
            const subParts = partsByQuestion.get(subQ.id) || []
            const subAnswered: ReadingAnsweredPart[] = []
            for (const sp of subParts) {
              const ans = answerLookup.get(sp.id)?.get(inst)
              if (ans && isReadingAnswerPresent(ans.value)) {
                subAnswered.push({ part: sp, value: ans.value })
              }
            }
            if (subAnswered.length > 0) {
              subBlocks.push({ question: subQ, parts: subAnswered })
            }
          }

          if (answeredParts.length > 0 || subBlocks.length > 0) {
            sessions.push({
              instance: inst,
              parts: answeredParts,
              subQuestions: subBlocks,
            })
          }
        }

        if (sessions.length === 0) return null
        return { question: q, sessions }
      }

      const sortedSections = Array.from(sectionMap.values()).sort((a, b) => a.order - b.order)
      const topQuestions = Array.from(questionMap.values())
        .filter((q) => !q.parentId)
        .sort((a, b) => a.order - b.order)

      const sectionBlocks: ReadingSectionBlock[] = []
      const matchedQuestionIds = new Set<string>()

      for (const sec of sortedSections) {
        const qBlocks: ReadingQuestionBlock[] = []
        for (const q of topQuestions) {
          if (q.sectionId !== sec.id) continue
          matchedQuestionIds.add(q.id)
          const block = buildQuestionBlock(q)
          if (block) qBlocks.push(block)
        }
        if (qBlocks.length > 0) {
          sectionBlocks.push({ id: sec.id, name: sec.name, questions: qBlocks })
        }
      }

      const orphanBlocks: ReadingQuestionBlock[] = []
      for (const q of topQuestions) {
        if (matchedQuestionIds.has(q.id)) continue
        const block = buildQuestionBlock(q)
        if (block) orphanBlocks.push(block)
      }
      if (orphanBlocks.length > 0) {
        sectionBlocks.push({ id: '__other__', name: 'Notes', questions: orphanBlocks })
      }

      const itemMap = new Map<string, Item>()
      for (const item of allItems) itemMap.set(item.id, item)

      setDay(dayRecord || null)
      setChapter(targetChapter)
      setIsClosedChapter(closed)
      setCanEdit(editable)
      setSections(sectionBlocks)
      setItemsById(itemMap)
      setCustomStickers(stickers)
      setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [date, todayLogicalDate, lockedClosed, reloadTick, formRepo, dayRepo, chapterRepo, libraryRepo])

  return {
    loading,
    day,
    chapter,
    canEdit,
    isClosedChapter,
    sections,
    itemsById,
    customStickers,
  }
}
