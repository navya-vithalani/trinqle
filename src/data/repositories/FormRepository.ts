import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type {
  Section,
  Question,
  Part,
  PartKind,
  PartLevel,
  PartConfig,
  ShowWhenRule,
  Answer,
  AnswerLink,
} from '../types'
import { filterActiveItems } from '../../core/effectiveDating'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS, clampText } from '../../core/limits'

export class FormRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getSections(date?: string): Promise<Section[]> {
    const all = await this.db.sections
      .orderBy('order')
      .filter((s) => !s.deletedAt)
      .toArray()
    return date ? filterActiveItems(all, date) : all
  }

  async getQuestions(date?: string): Promise<Question[]> {
    const all = await this.db.questions
      .orderBy('order')
      .filter((q) => !q.deletedAt)
      .toArray()
    return date ? filterActiveItems(all, date) : all
  }

  async getParts(date?: string): Promise<Part[]> {
    const all = await this.db.parts
      .orderBy('order')
      .filter((p) => !p.deletedAt)
      .toArray()
    return date ? filterActiveItems(all, date) : all
  }

  async getSnapshot(date?: string): Promise<{ sections: Section[]; questions: Question[]; parts: Part[] }> {
    const [sections, questions, parts] = await Promise.all([
      this.getSections(date),
      this.getQuestions(date),
      this.getParts(date),
    ])
    return { sections, questions, parts }
  }

  async getAllAnswers(): Promise<Answer[]> {
    return this.db.answers.filter((a) => !a.deletedAt).toArray()
  }

  async getAllAnswerLinks(): Promise<AnswerLink[]> {
    return this.db.answerLinks.filter((l) => !l.deletedAt).toArray()
  }

  async saveSection(section: Section): Promise<void> {
    await this.db.sections.put({
      ...section,
      name: clampText(section.name, LIMITS.SECTION_NAME),
    })
  }

  async createSection(params: {
    name: string
    icon?: string
    order?: number
    validFrom?: string | null
  }): Promise<Section> {
    const now = Date.now()
    const allSections = await this.getSections()
    const order = params.order ?? allSections.length

    const section: Section = {
      id: generateUUIDv7(now),
      name: clampText(params.name, LIMITS.SECTION_NAME),
      icon: params.icon || 'Folder',
      order,
      validFrom: params.validFrom ?? null,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.sections.put(section)
    return section
  }

  async reorderSections(orderedIds: string[]): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', this.db.sections, async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        const sec = await this.db.sections.get(orderedIds[i])
        if (sec) {
          await this.db.sections.put({ ...sec, order: i, updatedAt: now })
        }
      }
    })
  }

  async retireSection(id: string, date: string): Promise<void> {
    const section = await this.db.sections.get(id)
    if (section) {
      await this.db.sections.put({ ...section, validTo: date, updatedAt: Date.now() })
    }
  }

  async saveQuestion(question: Question): Promise<void> {
    await this.db.questions.put({
      ...question,
      label: clampText(question.label, LIMITS.QUESTION_LABEL),
    })
  }

  async createQuestion(params: {
    sectionId: string
    label: string
    icon?: string
    order?: number
    repeats?: boolean
    parentId?: string
    showWhen?: ShowWhenRule
    validFrom?: string | null
  }): Promise<Question> {
    const now = Date.now()
    const existing = await this.db.questions
      .where('sectionId')
      .equals(params.sectionId)
      .filter((q) => !q.deletedAt)
      .toArray()
    const order = params.order ?? existing.length

    const question: Question = {
      id: generateUUIDv7(now),
      sectionId: params.sectionId,
      label: clampText(params.label, LIMITS.QUESTION_LABEL),
      icon: params.icon,
      order,
      repeats: params.repeats ?? false,
      parentId: params.parentId,
      showWhen: params.showWhen,
      validFrom: params.validFrom ?? null,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.questions.put(question)
    return question
  }

  async moveQuestionToSection(questionId: string, targetSectionId: string): Promise<void> {
    const q = await this.db.questions.get(questionId)
    if (q) {
      const existing = await this.db.questions
        .where('sectionId')
        .equals(targetSectionId)
        .filter((item) => !item.deletedAt)
        .toArray()
      await this.db.questions.put({
        ...q,
        sectionId: targetSectionId,
        order: existing.length,
        updatedAt: Date.now(),
      })
    }
  }

  async reorderQuestions(_sectionId: string, orderedIds: string[]): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', this.db.questions, async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        const q = await this.db.questions.get(orderedIds[i])
        if (q) {
          await this.db.questions.put({ ...q, order: i, updatedAt: now })
        }
      }
    })
  }

  async retireQuestion(id: string, date: string): Promise<void> {
    const q = await this.db.questions.get(id)
    if (q) {
      await this.db.questions.put({ ...q, validTo: date, updatedAt: Date.now() })
    }
  }

  async savePart(part: Part): Promise<void> {
    await this.db.parts.put({
      ...part,
      label: clampText(part.label, LIMITS.PART_LABEL),
    })
  }

  async createPart(params: {
    questionId: string
    kind: PartKind
    label: string
    level?: PartLevel
    order?: number
    gate?: boolean
    showWhen?: ShowWhenRule
    showOnCycle?: boolean
    showInCalendar?: boolean
    config?: PartConfig
    validFrom?: string | null
  }): Promise<Part> {
    const now = Date.now()
    const existing = await this.db.parts
      .where('questionId')
      .equals(params.questionId)
      .filter((p) => !p.deletedAt)
      .toArray()
    const order = params.order ?? existing.length

    const part: Part = {
      id: generateUUIDv7(now),
      questionId: params.questionId,
      kind: params.kind,
      label: clampText(params.label, LIMITS.PART_LABEL),
      level: params.level || 'core',
      order,
      gate: params.gate,
      showWhen: params.showWhen,
      showOnCycle: params.showOnCycle,
      showInCalendar: params.showInCalendar,
      config: params.config || {},
      validFrom: params.validFrom ?? null,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.parts.put(part)
    return part
  }

  async togglePartLevel(partId: string): Promise<Part> {
    const part = await this.db.parts.get(partId)
    if (!part) throw new Error(`Part ${partId} not found`)
    const nextLevel: PartLevel = part.level === 'core' ? 'extra' : 'core'
    const updated: Part = {
      ...part,
      level: nextLevel,
      updatedAt: Date.now(),
    }
    await this.db.parts.put(updated)
    return updated
  }

  async retirePart(id: string, date: string): Promise<void> {
    const p = await this.db.parts.get(id)
    if (p) {
      await this.db.parts.put({ ...p, validTo: date, updatedAt: Date.now() })
    }
  }

  /**
   * Commits a Form Editor draft diff atomically in a single IndexedDB transaction.
   */
  async commitDraftDiff(diff: {
    effectiveDate: string
    retiredSectionIds: string[]
    upsertedSections: Section[]
    retiredQuestionIds: string[]
    upsertedQuestions: Question[]
    retiredPartIds: string[]
    newTrackerReplacements: Array<{ oldPart: Part; replacementPart: Part }>
    upsertedParts: Part[]
  }): Promise<void> {
    const now = Date.now()
    const { effectiveDate } = diff

    await this.db.transaction('rw', [this.db.sections, this.db.questions, this.db.parts], async () => {
      for (const id of diff.retiredSectionIds) {
        const sec = await this.db.sections.get(id)
        if (sec) {
          await this.db.sections.put({ ...sec, validTo: effectiveDate, updatedAt: now })
        }
      }
      for (const sec of diff.upsertedSections) {
        await this.db.sections.put({ ...sec, updatedAt: now })
      }

      for (const id of diff.retiredQuestionIds) {
        const q = await this.db.questions.get(id)
        if (q) {
          await this.db.questions.put({ ...q, validTo: effectiveDate, updatedAt: now })
        }
      }
      for (const q of diff.upsertedQuestions) {
        await this.db.questions.put({ ...q, updatedAt: now })
      }

      for (const id of diff.retiredPartIds) {
        const p = await this.db.parts.get(id)
        if (p) {
          await this.db.parts.put({ ...p, validTo: effectiveDate, updatedAt: now })
        }
      }
      for (const { oldPart, replacementPart } of diff.newTrackerReplacements) {
        const existingOld = await this.db.parts.get(oldPart.id)
        if (existingOld) {
          await this.db.parts.put({ ...existingOld, validTo: effectiveDate, updatedAt: now })
        }
        await this.db.parts.put(replacementPart)
      }
      for (const p of diff.upsertedParts) {
        await this.db.parts.put({ ...p, updatedAt: now })
      }
    })
  }
}
