import { isValidColorKey } from '../colors'
import { isDayReviewEndValidForBoundary } from '../logicalDay'
import { MIN_CHOICE_OPTIONS, MAX_CHOICE_OPTIONS } from '../choice'
import { isValidPartialDate } from '../partialDate'
import {
  MAX_PINNED_CAPTURE_TRINKETS,
  TRINKET_SHAPES,
  type QubitKind,
  type StudioImportFile,
  type StudioImportShowWhenRule,
  type UnderlineStyle,
} from '../../data/types'

export interface StudioValidationIssue {
  path: string
  message: string
}

export interface StudioValidationResult {
  valid: boolean
  errors: StudioValidationIssue[]
  warnings: StudioValidationIssue[]
}

const KEY_RE = /^[A-Za-z0-9_-]{1,40}$/
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const VALID_UNDERLINES: ReadonlySet<string> = new Set<UnderlineStyle>([
  'solid',
  'dotted',
  'dashed',
  'wavy',
  'double',
])

const VALID_QUBIT_KINDS: ReadonlySet<string> = new Set([
  'yesno',
  'choice',
  'scale',
  'number',
  'text',
  'time',
  'library',
  'media',
  'photo',
  'video',
  'voice',
  'link',
])

const VALID_SCALE_DISPLAYS: ReadonlySet<string> = new Set(['stars', 'slider', 'blocks', 'triangles'])
const VALID_JAR_LAYOUTS: ReadonlySet<string> = new Set(['tiles', 'form'])
const VALID_DEFAULT_VIEWS: ReadonlySet<string> = new Set(['icons', 'form'])
const VALID_TRINKET_SHAPES: ReadonlySet<string> = new Set<string>(TRINKET_SHAPES)
const VALID_AGGREGATES: ReadonlySet<string> = new Set(['sum', 'avg', 'mean', 'last'])
const VALID_TIME_ANCHORS: ReadonlySet<string> = new Set(['startsOnDay', 'endsOnDay'])
const VALID_MEDIA_ALLOWS: ReadonlySet<string> = new Set(['photo', 'video', 'both'])
const VALID_PRESETS: ReadonlySet<string> = new Set([
  'qotd',
  'gratitude',
  'sleep-log',
  'mood-check-in',
  'photo-moment',
  'weekly-review',
])

const VALID_METRICS_BY_KIND: Record<string, ReadonlySet<string>> = {
  yesno: new Set(['done']),
  scale: new Set(['value']),
  number: new Set(['value']),
  time: new Set(['minutes']),
  text: new Set(['written']),
  library: new Set(),
  media: new Set(),
  photo: new Set(),
  video: new Set(),
  voice: new Set(),
  link: new Set(),
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function validateShowWhen(
  rule: unknown,
  path: string,
  options: { allowAnswer: boolean; sameTrinketQubitKeys?: Set<string> },
  errors: StudioValidationIssue[]
): void {
  if (rule === undefined) return
  if (!isPlainObject(rule)) {
    errors.push({ path, message: 'showWhen must be an object' })
    return
  }
  const r = rule as StudioImportShowWhenRule
  if (r.weekdays !== undefined) {
    if (!Array.isArray(r.weekdays) || r.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      errors.push({ path: `${path}.weekdays`, message: 'weekdays must be integers from 0 to 6' })
    }
  }
  if (r.monthDays !== undefined) {
    if (!Array.isArray(r.monthDays) || r.monthDays.some((d) => !Number.isInteger(d) || d < 1 || d > 31)) {
      errors.push({ path: `${path}.monthDays`, message: 'monthDays must be integers from 1 to 31' })
    }
  }
  if (r.chapterDay !== undefined) {
    if (
      !isPlainObject(r.chapterDay) ||
      (r.chapterDay.from !== 'start' && r.chapterDay.from !== 'end') ||
      !Array.isArray(r.chapterDay.days) ||
      r.chapterDay.days.some((d) => !Number.isInteger(d) || d < 1 || d > 45)
    ) {
      errors.push({ path: `${path}.chapterDay`, message: 'Invalid chapterDay rule' })
    }
  }
  if (r.yearDate !== undefined) {
    if (
      !isPlainObject(r.yearDate) ||
      !Number.isInteger(r.yearDate.month) ||
      r.yearDate.month < 1 ||
      r.yearDate.month > 12 ||
      !Number.isInteger(r.yearDate.day) ||
      r.yearDate.day < 1 ||
      r.yearDate.day > 31
    ) {
      errors.push({ path: `${path}.yearDate`, message: 'Invalid yearDate rule' })
    }
  }
  if (r.date !== undefined && (typeof r.date !== 'string' || !DATE_RE.test(r.date))) {
    errors.push({ path: `${path}.date`, message: 'date must be YYYY-MM-DD' })
  }
  if (r.cycleActive !== undefined && typeof r.cycleActive !== 'boolean') {
    errors.push({ path: `${path}.cycleActive`, message: 'cycleActive must be a boolean' })
  }
  if (r.timeWindow !== undefined) {
    if (
      !isPlainObject(r.timeWindow) ||
      typeof r.timeWindow.from !== 'string' ||
      !HHMM_RE.test(r.timeWindow.from) ||
      typeof r.timeWindow.to !== 'string' ||
      !HHMM_RE.test(r.timeWindow.to)
    ) {
      errors.push({ path: `${path}.timeWindow`, message: 'timeWindow requires valid HH:mm from and to' })
    }
  }
  if (r.answer !== undefined) {
    if (!options.allowAnswer) {
      errors.push({ path: `${path}.answer`, message: 'showWhen.answer is not allowed on jars' })
    } else if (!isPlainObject(r.answer)) {
      errors.push({ path: `${path}.answer`, message: 'showWhen.answer must be an object' })
    } else {
      const qKey = r.answer.qubitKey
      if (typeof qKey !== 'string' || !qKey) {
        errors.push({ path: `${path}.answer.qubitKey`, message: 'answer.qubitKey must be a non-empty string' })
      } else if (options.sameTrinketQubitKeys && !options.sameTrinketQubitKeys.has(qKey)) {
        errors.push({
          path: `${path}.answer.qubitKey`,
          message: `answer.qubitKey "${qKey}" must reference a qubit in the same trinket`,
        })
      }
      if (r.answer.op !== 'eq' && r.answer.op !== 'truthy' && r.answer.op !== 'in') {
        errors.push({ path: `${path}.answer.op`, message: 'answer.op must be eq, truthy, or in' })
      } else if (r.answer.op === 'eq' && r.answer.value === undefined) {
        errors.push({ path: `${path}.answer.value`, message: 'answer.op "eq" requires a value' })
      } else if (r.answer.op === 'in' && !Array.isArray(r.answer.value)) {
        errors.push({ path: `${path}.answer.value`, message: 'answer.op "in" requires an array value' })
      }
    }
  }
}

export function validateStudioImportFile(raw: unknown): StudioValidationResult {
  const errors: StudioValidationIssue[] = []
  const warnings: StudioValidationIssue[] = []

  if (!isPlainObject(raw)) {
    return {
      valid: false,
      errors: [{ path: '$', message: 'Studio file must be a JSON object' }],
      warnings: [],
    }
  }

  const file = raw as Partial<StudioImportFile>

  if (file.format !== 'trinqle-studio') {
    errors.push({ path: '$.format', message: 'format must be "trinqle-studio"' })
  }
  if (file.formatVersion !== 1 && file.formatVersion !== 2) {
    errors.push({ path: '$.formatVersion', message: 'formatVersion must be 1 or 2' })
  }

  // Settings
  let dayStartsAt = '03:00'
  if (file.settings !== undefined) {
    if (!isPlainObject(file.settings)) {
      errors.push({ path: '$.settings', message: 'settings must be an object' })
    } else {
      if (file.settings.dayStartsAt !== undefined) {
        if (typeof file.settings.dayStartsAt !== 'string' || !HHMM_RE.test(file.settings.dayStartsAt)) {
          errors.push({ path: '$.settings.dayStartsAt', message: 'dayStartsAt must be HH:mm' })
        } else {
          dayStartsAt = file.settings.dayStartsAt
        }
      }
      if (file.settings.dayReview !== undefined) {
        if (!isPlainObject(file.settings.dayReview)) {
          errors.push({ path: '$.settings.dayReview', message: 'dayReview must be an object' })
        } else {
          const from = file.settings.dayReview.from ?? '21:00'
          const to = file.settings.dayReview.to ?? '03:00'
          const alwaysOpen = file.settings.dayReview.alwaysOpen
          if (typeof from !== 'string' || !HHMM_RE.test(from)) {
            errors.push({ path: '$.settings.dayReview.from', message: 'dayReview.from must be HH:mm' })
          }
          if (typeof to !== 'string' || !HHMM_RE.test(to)) {
            errors.push({ path: '$.settings.dayReview.to', message: 'dayReview.to must be HH:mm' })
          }
          if (alwaysOpen !== undefined && typeof alwaysOpen !== 'boolean') {
            errors.push({ path: '$.settings.dayReview.alwaysOpen', message: 'alwaysOpen must be boolean' })
          }
          if (HHMM_RE.test(from) && HHMM_RE.test(to) && !alwaysOpen) {
            if (!isDayReviewEndValidForBoundary(from, to, dayStartsAt)) {
              errors.push({
                path: '$.settings.dayReview.to',
                message: `dayReview.to (${to}) cannot cross dayStartsAt (${dayStartsAt})`,
              })
            }
          }
        }
      }
      if (file.settings.capture !== undefined) {
        if (!isPlainObject(file.settings.capture)) {
          errors.push({ path: '$.settings.capture', message: 'capture settings must be an object' })
        } else if (file.settings.capture.videoMaxSeconds !== undefined) {
          // TEMP(v3.0.0 -> v3.0.1): Deprecation warning for ignored v3.0.0 setting; remove after v3.0.0 packs retire.
          warnings.push({
            path: '$.settings.capture.videoMaxSeconds',
            message: 'settings.capture.videoMaxSeconds has no effect and will be ignored (video cap is fixed at 30s)',
          })
        }
      }
    }
  }

  // Libraries
  const libraryKeys = new Set<string>()
  if (file.libraries !== undefined) {
    if (!Array.isArray(file.libraries)) {
      errors.push({ path: '$.libraries', message: 'libraries must be an array' })
    } else {
      file.libraries.forEach((lib, idx) => {
        const p = `$.libraries[${idx}]`
        if (!isPlainObject(lib)) {
          errors.push({ path: p, message: 'Library must be an object' })
          return
        }
        if (typeof lib.key !== 'string' || !KEY_RE.test(lib.key)) {
          errors.push({ path: `${p}.key`, message: 'Library key must match /^[A-Za-z0-9_-]{1,40}$/' })
        } else if (libraryKeys.has(lib.key)) {
          errors.push({ path: `${p}.key`, message: `Duplicate library key "${lib.key}"` })
        } else {
          libraryKeys.add(lib.key)
        }
        if (typeof lib.name !== 'string' || !lib.name.trim()) {
          errors.push({ path: `${p}.name`, message: 'Library requires a non-empty name' })
        }
        if (!isValidColorKey(lib.color)) {
          errors.push({ path: `${p}.color`, message: `Invalid palette color "${String(lib.color)}"` })
        }
        if (typeof lib.underline !== 'string' || !VALID_UNDERLINES.has(lib.underline)) {
          errors.push({ path: `${p}.underline`, message: `Invalid underline style "${String(lib.underline)}"` })
        }
        if (lib.autoTag !== undefined && typeof lib.autoTag !== 'boolean') {
          errors.push({ path: `${p}.autoTag`, message: 'autoTag must be a boolean' })
        }
        if (lib.sinceOnEntryCreate !== undefined && typeof lib.sinceOnEntryCreate !== 'boolean') {
          errors.push({
            path: `${p}.sinceOnEntryCreate`,
            message: 'sinceOnEntryCreate must be a boolean',
          })
        }
        if (lib.sinceOnManagerCreate !== undefined && typeof lib.sinceOnManagerCreate !== 'boolean') {
          errors.push({
            path: `${p}.sinceOnManagerCreate`,
            message: 'sinceOnManagerCreate must be a boolean',
          })
        }
        if ((lib as { retired?: unknown }).retired !== undefined && typeof (lib as { retired?: unknown }).retired !== 'boolean') {
          errors.push({
            path: `${p}.retired`,
            message: 'retired must be a boolean',
          })
        }
        if (lib.items !== undefined) {
          if (!Array.isArray(lib.items)) {
            errors.push({ path: `${p}.items`, message: 'items must be an array' })
          } else {
            lib.items.forEach((it, iIdx) => {
              if (!isPlainObject(it) || typeof it.name !== 'string' || !it.name.trim()) {
                errors.push({ path: `${p}.items[${iIdx}]`, message: 'Item requires a non-empty name' })
              } else {
                if (
                  it.aliases !== undefined &&
                  (!Array.isArray(it.aliases) || it.aliases.some((a) => typeof a !== 'string'))
                ) {
                  errors.push({ path: `${p}.items[${iIdx}].aliases`, message: 'aliases must be strings' })
                }
                if (it.since !== undefined && it.since !== null && !isValidPartialDate(it.since)) {
                  errors.push({
                    path: `${p}.items[${iIdx}].since`,
                    message:
                      'since must be a valid YYYY, YYYY-MM, or YYYY-MM-DD partial date (year 1900–2100)',
                  })
                }
              }
            })
          }
        }
      })
    }
  }

  // Jars, trinkets, qubits
  const jarKeys = new Set<string>()
  const checkInTrinketKeys = new Set<string>()
  const trinketKeys = new Set<string>()
  const globalQubitKeys = new Set<string>()
  const trinketQubitsMap = new Map<string, Map<string, QubitKind>>()
  let pinnedCount = 0

  if (file.jars !== undefined) {
    if (!Array.isArray(file.jars)) {
      errors.push({ path: '$.jars', message: 'jars must be an array' })
    } else {
      if (file.jars.length > 9) {
        warnings.push({ path: '$.jars', message: `Studio has ${file.jars.length} jars; 9 or fewer is recommended` })
      }
      file.jars.forEach((jar, jIdx) => {
        const jp = `$.jars[${jIdx}]`
        if (!isPlainObject(jar)) {
          errors.push({ path: jp, message: 'Jar must be an object' })
          return
        }
        if (typeof jar.key !== 'string' || !KEY_RE.test(jar.key)) {
          errors.push({ path: `${jp}.key`, message: 'Jar key must match /^[A-Za-z0-9_-]{1,40}$/' })
        } else if (jarKeys.has(jar.key)) {
          errors.push({ path: `${jp}.key`, message: `Duplicate jar key "${jar.key}"` })
        } else {
          jarKeys.add(jar.key)
        }
        if (typeof jar.title !== 'string' || !jar.title.trim()) {
          errors.push({ path: `${jp}.title`, message: 'Jar requires a non-empty title' })
        }
        if (jar.description !== undefined && typeof jar.description !== 'string') {
          errors.push({ path: `${jp}.description`, message: 'Jar description must be a string' })
        }
        if (!isValidColorKey(jar.color)) {
          errors.push({ path: `${jp}.color`, message: `Invalid palette color "${String(jar.color)}"` })
        }
        if (jar.layout !== undefined && !VALID_JAR_LAYOUTS.has(jar.layout)) {
          errors.push({ path: `${jp}.layout`, message: 'layout must be "tiles" or "form"' })
        }
        if (jar.defaultView !== undefined && !VALID_DEFAULT_VIEWS.has(jar.defaultView)) {
          errors.push({ path: `${jp}.defaultView`, message: 'defaultView must be "icons" or "form"' })
        }
        const resolvedJarLayout: 'tiles' | 'form' =
          jar.layout === 'form' || (jar.layout === undefined && jar.defaultView === 'form')
            ? 'form'
            : 'tiles'
        validateShowWhen(jar.showWhen, `${jp}.showWhen`, { allowAnswer: false }, errors)

        if (!Array.isArray(jar.trinkets)) {
          errors.push({ path: `${jp}.trinkets`, message: 'Jar trinkets must be an array' })
          return
        }

        jar.trinkets.forEach((tr, tIdx) => {
          const tp = `${jp}.trinkets[${tIdx}]`
          if (!isPlainObject(tr)) {
            errors.push({ path: tp, message: 'Trinket must be an object' })
            return
          }
          if (typeof tr.key !== 'string' || !KEY_RE.test(tr.key)) {
            errors.push({ path: `${tp}.key`, message: 'Trinket key must match /^[A-Za-z0-9_-]{1,40}$/' })
          } else if (trinketKeys.has(tr.key)) {
            errors.push({ path: `${tp}.key`, message: `Duplicate trinket key "${tr.key}"` })
          } else {
            trinketKeys.add(tr.key)
            if (resolvedJarLayout === 'form') {
              checkInTrinketKeys.add(tr.key)
            }
          }
          if (typeof tr.title !== 'string' || !tr.title.trim()) {
            errors.push({ path: `${tp}.title`, message: 'Trinket requires a non-empty title' })
          }
          if (tr.color !== undefined) {
            warnings.push({
              path: `${tp}.color`,
              message: 'Trinket color is deprecated and will be ignored (trinkets inherit jar color)',
            })
          }
          if (tr.shape !== undefined && (typeof tr.shape !== 'string' || !VALID_TRINKET_SHAPES.has(tr.shape))) {
            errors.push({
              path: `${tp}.shape`,
              message: `Trinket shape must be one of: ${TRINKET_SHAPES.join(', ')}`,
            })
          }
          if (tr.repeats !== undefined && typeof tr.repeats !== 'boolean') {
            errors.push({ path: `${tp}.repeats`, message: 'repeats must be a boolean' })
          }
          if (tr.suggestOnTag !== undefined && typeof tr.suggestOnTag !== 'boolean') {
            errors.push({ path: `${tp}.suggestOnTag`, message: 'suggestOnTag must be a boolean' })
          }
          if (tr.tagLabel !== undefined && typeof tr.tagLabel !== 'boolean') {
            errors.push({ path: `${tp}.tagLabel`, message: 'tagLabel must be a boolean' })
          }
          if (tr.pinToCapture !== undefined) {
            if (typeof tr.pinToCapture !== 'boolean') {
              errors.push({ path: `${tp}.pinToCapture`, message: 'pinToCapture must be a boolean' })
            } else if (tr.pinToCapture) {
              if (resolvedJarLayout === 'form') {
                errors.push({
                  path: `${tp}.pinToCapture`,
                  message: 'Check-in jar trinkets cannot set pinToCapture',
                })
              } else {
                pinnedCount++
              }
            }
          }

          if (tr.label !== undefined) {
            if (!isPlainObject(tr.label)) {
              errors.push({ path: `${tp}.label`, message: 'label must be an object' })
            } else if ((tr.label as { mode?: unknown }).mode === 'auto') {
              errors.push({ path: `${tp}.label.mode`, message: 'label mode "auto" is reserved for built-in presets' })
            } else if (
              tr.label.mode !== 'none' &&
              tr.label.mode !== 'text' &&
              tr.label.mode !== 'library'
            ) {
              errors.push({ path: `${tp}.label.mode`, message: 'label.mode must be none, text, or library' })
            } else if (tr.label.mode === 'library') {
              if (typeof tr.label.libraryKey !== 'string' || !libraryKeys.has(tr.label.libraryKey)) {
                errors.push({
                  path: `${tp}.label.libraryKey`,
                  message: `Unknown libraryKey "${String(tr.label.libraryKey)}"`,
                })
              }
            }
          }

          if (tr.rating !== undefined) {
            // TEMP(v3.0.0 -> v3.0.1): Compatibility warning for removed v3.0.0 field; remove after v3.0.0 packs retire.
            warnings.push({
              path: `${tp}.rating`,
              message: 'Trinket rating was removed in v3.0.1 and will be ignored (use a scale qubit instead)',
            })
          }

          const sameTrinketQubits = new Map<string, QubitKind>()
          if (!Array.isArray(tr.qubits)) {
            errors.push({ path: `${tp}.qubits`, message: 'Trinket qubits must be an array' })
          } else {
            if (tr.qubits.length > 8) {
              warnings.push({
                path: `${tp}.qubits`,
                message: `Trinket "${tr.title || tr.key}" has ${tr.qubits.length} qubits; 8 or fewer is recommended`,
              })
            }

            // Collect same-trinket qubit keys first for showWhen.answer validation
            const sameKeys = new Set<string>()
            tr.qubits.forEach((q) => {
              if (!isPlainObject(q) || typeof q.key !== 'string') return
              sameKeys.add(q.key)
              if (q.kind === 'choice') {
                const cfg = isPlainObject(q.config) ? q.config : {}
                if (Array.isArray(cfg.options)) {
                  cfg.options.forEach((opt) => {
                    if (isPlainObject(opt) && typeof opt.key === 'string') {
                      sameKeys.add(`${q.key}__${opt.key}`)
                    }
                  })
                }
              }
            })

            validateShowWhen(
              tr.showWhen,
              `${tp}.showWhen`,
              { allowAnswer: true, sameTrinketQubitKeys: sameKeys },
              errors
            )

            tr.qubits.forEach((q, qIdx) => {
              const qp = `${tp}.qubits[${qIdx}]`
              if (!isPlainObject(q)) {
                errors.push({ path: qp, message: 'Qubit must be an object' })
                return
              }
              const qKindStr = String(q.kind ?? '')
              if (qKindStr === 'choice') {
                if (typeof q.key !== 'string' || !KEY_RE.test(q.key)) {
                  errors.push({ path: `${qp}.key`, message: 'Choice key must match /^[A-Za-z0-9_-]{1,40}$/' })
                } else if (q.key.includes('__')) {
                  errors.push({ path: `${qp}.key`, message: 'Choice key cannot contain "__"' })
                } else if (globalQubitKeys.has(q.key)) {
                  errors.push({ path: `${qp}.key`, message: `Duplicate qubit key "${q.key}" across file` })
                } else {
                  globalQubitKeys.add(q.key)
                }
              } else if (typeof q.key !== 'string' || !KEY_RE.test(q.key)) {
                errors.push({ path: `${qp}.key`, message: 'Qubit key must match /^[A-Za-z0-9_-]{1,40}$/' })
              } else if (globalQubitKeys.has(q.key)) {
                errors.push({ path: `${qp}.key`, message: `Duplicate qubit key "${q.key}" across file` })
              } else {
                globalQubitKeys.add(q.key)
                if (typeof q.kind === 'string' && VALID_QUBIT_KINDS.has(q.kind)) {
                  const qk = q.kind as string
                  sameTrinketQubits.set(q.key, (qk === 'photo' || qk === 'video' ? 'media' : qk) as QubitKind)
                }
              }
              if (typeof q.title !== 'string' || !q.title.trim()) {
                errors.push({ path: `${qp}.title`, message: 'Qubit requires a non-empty title' })
              }
              if (typeof q.kind !== 'string' || !VALID_QUBIT_KINDS.has(q.kind)) {
                errors.push({ path: `${qp}.kind`, message: `Invalid qubit kind "${String(q.kind)}"` })
              }
              if (q.level !== 'core' && q.level !== 'extra') {
                errors.push({ path: `${qp}.level`, message: 'Qubit level must be "core" or "extra"' })
              }
              if (q.inherit !== undefined) {
                // TEMP(v3.0.0 -> v3.0.1): Compatibility warning for removed v3.0.0 field; remove after v3.0.0 packs retire.
                warnings.push({
                  path: `${qp}.inherit`,
                  message: 'Automatic inheritance was removed in v3.0.1; inherit will be ignored',
                })
              }
              for (const boolKey of ['showInCalendar', 'showOnCycle'] as const) {
                if (q[boolKey] !== undefined && typeof q[boolKey] !== 'boolean') {
                  errors.push({ path: `${qp}.${boolKey}`, message: `${boolKey} must be a boolean` })
                }
              }
              validateShowWhen(
                q.showWhen,
                `${qp}.showWhen`,
                { allowAnswer: true, sameTrinketQubitKeys: sameKeys },
                errors
              )

              const cfg = isPlainObject(q.config) ? q.config : {}
              if (qKindStr === 'choice') {
                if (cfg.mode !== undefined && cfg.mode !== 'single' && cfg.mode !== 'multi') {
                  errors.push({
                    path: `${qp}.config.mode`,
                    message: 'Choice mode must be "single" or "multi"',
                  })
                }
                if (
                  cfg.display !== undefined &&
                  cfg.display !== 'buttons' &&
                  cfg.display !== 'dropdown' &&
                  // TEMP(v3.0.0 -> v3.0.1): Accept legacy v3.0.0 display value 'row' (mapped to 'buttons').
                  cfg.display !== 'row'
                ) {
                  errors.push({
                    path: `${qp}.config.display`,
                    message: 'Choice display must be "buttons" or "dropdown"',
                  })
                }
                if (
                  cfg.unansweredOnSavedDay !== undefined &&
                  cfg.unansweredOnSavedDay !== 'no' &&
                  cfg.unansweredOnSavedDay !== 'null'
                ) {
                  errors.push({
                    path: `${qp}.config.unansweredOnSavedDay`,
                    message: 'Choice unansweredOnSavedDay must be "no" or "null"',
                  })
                }
                if (cfg.tracking !== undefined) {
                  errors.push({
                    path: `${qp}.config.tracking`,
                    message: 'Choice qubits do not support tracking',
                  })
                }
                if (!Array.isArray(cfg.options)) {
                  errors.push({
                    path: `${qp}.config.options`,
                    message: 'Choice qubit requires an options array',
                  })
                } else {
                  if (cfg.options.length < MIN_CHOICE_OPTIONS || cfg.options.length > MAX_CHOICE_OPTIONS) {
                    errors.push({
                      path: `${qp}.config.options`,
                      message: `Choice qubit requires ${MIN_CHOICE_OPTIONS} to ${MAX_CHOICE_OPTIONS} options`,
                    })
                  }
                  const optionKeysInGroup = new Set<string>()
                  cfg.options.forEach((opt, oIdx) => {
                    const op = `${qp}.config.options[${oIdx}]`
                    if (!isPlainObject(opt)) {
                      errors.push({ path: op, message: 'Choice option must be an object' })
                      return
                    }
                    if (typeof opt.title !== 'string' || !opt.title.trim()) {
                      errors.push({ path: `${op}.title`, message: 'Choice option requires a non-empty title' })
                    }
                    if (typeof opt.key !== 'string' || !KEY_RE.test(opt.key)) {
                      errors.push({ path: `${op}.key`, message: 'Option key must match /^[A-Za-z0-9_-]{1,40}$/' })
                    } else if (opt.key.includes('__')) {
                      errors.push({ path: `${op}.key`, message: 'Option key cannot contain "__"' })
                    } else if (optionKeysInGroup.has(opt.key)) {
                      errors.push({ path: `${op}.key`, message: `Duplicate option key "${opt.key}" in choice group` })
                    } else {
                      optionKeysInGroup.add(opt.key)
                      if (typeof q.key === 'string' && !q.key.includes('__')) {
                        const expandedKey = `${q.key}__${opt.key}`
                        if (expandedKey.length > 82) {
                          errors.push({
                            path: `${op}.key`,
                            message: `Expanded choice key "${expandedKey}" exceeds 82 characters`,
                          })
                        } else if (globalQubitKeys.has(expandedKey)) {
                          errors.push({
                            path: `${op}.key`,
                            message: `Duplicate expanded choice key "${expandedKey}" across file`,
                          })
                        } else {
                          globalQubitKeys.add(expandedKey)
                          sameTrinketQubits.set(expandedKey, 'yesno')
                        }
                      }
                    }
                  })
                }
              } else if (qKindStr === 'library') {
                if (typeof cfg.libraryKey !== 'string' || !libraryKeys.has(cfg.libraryKey)) {
                  errors.push({
                    path: `${qp}.config.libraryKey`,
                    message: `Unknown libraryKey "${String(cfg.libraryKey)}"`,
                  })
                }
                if (cfg.multi !== undefined && typeof cfg.multi !== 'boolean') {
                  errors.push({ path: `${qp}.config.multi`, message: 'library multi must be a boolean' })
                }
                if (cfg.creatable !== undefined && typeof cfg.creatable !== 'boolean') {
                  errors.push({ path: `${qp}.config.creatable`, message: 'library creatable must be a boolean' })
                }
              } else if (qKindStr === 'yesno') {
                if (cfg.noOnSavedDay !== undefined && typeof cfg.noOnSavedDay !== 'boolean') {
                  errors.push({
                    path: `${qp}.config.noOnSavedDay`,
                    message: 'noOnSavedDay must be a boolean',
                  })
                }
                if (
                  cfg.unansweredOnSavedDay !== undefined &&
                  cfg.unansweredOnSavedDay !== 'null' &&
                  cfg.unansweredOnSavedDay !== 'no' &&
                  cfg.unansweredOnSavedDay !== 'yes'
                ) {
                  errors.push({
                    path: `${qp}.config.unansweredOnSavedDay`,
                    message: 'unansweredOnSavedDay must be null, no, or yes',
                  })
                }
                if (cfg.tracking !== undefined) {
                  const t = cfg.tracking as Record<string, unknown>
                  if (!isPlainObject(t) || t.mode !== 'yesno' || (t.want !== 'yes' && t.want !== 'no')) {
                    errors.push({ path: `${qp}.config.tracking`, message: 'Invalid yes/no tracking rule' })
                  }
                }
              } else if (qKindStr === 'scale') {
                if (typeof cfg.display !== 'string' || !VALID_SCALE_DISPLAYS.has(cfg.display)) {
                  errors.push({
                    path: `${qp}.config.display`,
                    message: 'Scale display must be stars, slider, blocks, or triangles',
                  })
                }
                if (cfg.tracking !== undefined) {
                  const t = cfg.tracking as Record<string, unknown>
                  if (
                    !isPlainObject(t) ||
                    t.mode !== 'compare' ||
                    (t.op !== 'gte' && t.op !== 'lte' && t.op !== 'eq') ||
                    typeof t.value !== 'number' ||
                    !Number.isFinite(t.value)
                  ) {
                    errors.push({ path: `${qp}.config.tracking`, message: 'Invalid scale tracking rule' })
                  }
                }
              } else if (qKindStr === 'media' || qKindStr === 'video') {
                if (
                  qKindStr === 'media' &&
                  cfg.allows !== undefined &&
                  (typeof cfg.allows !== 'string' || !VALID_MEDIA_ALLOWS.has(cfg.allows))
                ) {
                  errors.push({
                    path: `${qp}.config.allows`,
                    message: 'Media allows must be photo, video, or both',
                  })
                }
                if (
                  cfg.maxSeconds !== undefined &&
                  (typeof cfg.maxSeconds !== 'number' || cfg.maxSeconds <= 0 || cfg.maxSeconds > 30)
                ) {
                  errors.push({
                    path: `${qp}.config.maxSeconds`,
                    message: 'Video maxSeconds must be between 1 and 30',
                  })
                }
              } else if (q.kind === 'number') {
                if (
                  cfg.aggregate !== undefined &&
                  (typeof cfg.aggregate !== 'string' || !VALID_AGGREGATES.has(cfg.aggregate))
                ) {
                  errors.push({
                    path: `${qp}.config.aggregate`,
                    message: 'Number aggregate must be sum, avg, or last',
                  })
                }
                if (cfg.min !== undefined && (typeof cfg.min !== 'number' || !Number.isFinite(cfg.min))) {
                  errors.push({ path: `${qp}.config.min`, message: 'Number min must be a finite number' })
                }
                if (cfg.max !== undefined && (typeof cfg.max !== 'number' || !Number.isFinite(cfg.max))) {
                  errors.push({ path: `${qp}.config.max`, message: 'Number max must be a finite number' })
                }
                if (
                  typeof cfg.min === 'number' &&
                  typeof cfg.max === 'number' &&
                  cfg.min > cfg.max
                ) {
                  errors.push({ path: `${qp}.config`, message: 'Number min cannot exceed max' })
                }
                if (
                  cfg.step !== undefined &&
                  (typeof cfg.step !== 'number' || !Number.isFinite(cfg.step) || cfg.step <= 0)
                ) {
                  errors.push({ path: `${qp}.config.step`, message: 'Number step must be > 0' })
                }
                if (cfg.tracking !== undefined) {
                  const t = cfg.tracking as Record<string, unknown>
                  if (
                    !isPlainObject(t) ||
                    t.mode !== 'compare' ||
                    (t.op !== 'gte' && t.op !== 'lte' && t.op !== 'eq') ||
                    typeof t.value !== 'number' ||
                    !Number.isFinite(t.value)
                  ) {
                    errors.push({ path: `${qp}.config.tracking`, message: 'Invalid number tracking rule' })
                  }
                }
              } else if (q.kind === 'time') {
                // TEMP(v3.0.0 -> v3.0.1): Deprecation warnings for obsolete v3.0.0 time config fields.
                if (cfg.mode !== undefined) {
                  warnings.push({
                    path: `${qp}.config.mode`,
                    message: 'Time mode is obsolete in unified dial and will be ignored',
                  })
                }
                if (cfg.accepts !== undefined) {
                  warnings.push({
                    path: `${qp}.config.accepts`,
                    message: 'Time accepts is obsolete in unified dial and will be ignored',
                  })
                }
                if (cfg.snapMinutes !== undefined) {
                  warnings.push({
                    path: `${qp}.config.snapMinutes`,
                    message: 'Time snapMinutes is fixed at 10 minutes and will be ignored',
                  })
                }
                if (
                  cfg.anchor !== undefined &&
                  (typeof cfg.anchor !== 'string' || !VALID_TIME_ANCHORS.has(cfg.anchor))
                ) {
                  errors.push({
                    path: `${qp}.config.anchor`,
                    message: 'Time anchor must be startsOnDay or endsOnDay',
                  })
                }
                if (cfg.tracking !== undefined) {
                  const t = cfg.tracking as Record<string, unknown>
                  if (!isPlainObject(t)) {
                    errors.push({ path: `${qp}.config.tracking`, message: 'Invalid time tracking rule' })
                  } else if (t.mode === 'duration') {
                    if (
                      (t.op !== 'gte' && t.op !== 'lte' && t.op !== 'eq') ||
                      typeof t.minutes !== 'number' ||
                      !Number.isFinite(t.minutes) ||
                      t.minutes < 0
                    ) {
                      errors.push({ path: `${qp}.config.tracking`, message: 'Invalid duration tracking rule' })
                    }
                  } else if (t.mode === 'window') {
                    if (
                      typeof t.start !== 'string' ||
                      !HHMM_RE.test(t.start) ||
                      typeof t.end !== 'string' ||
                      !HHMM_RE.test(t.end) ||
                      (t.toleranceMin !== undefined &&
                        (typeof t.toleranceMin !== 'number' || !Number.isFinite(t.toleranceMin) || t.toleranceMin < 0))
                    ) {
                      errors.push({ path: `${qp}.config.tracking`, message: 'Invalid window tracking rule' })
                    }
                  } else {
                    errors.push({ path: `${qp}.config.tracking`, message: 'Time tracking mode must be duration or window' })
                  }
                }
              }
            })
          }

          if (typeof tr.key === 'string') {
            trinketQubitsMap.set(tr.key, sameTrinketQubits)
          }
        })
      })

      // Second pass on jars for children references
      file.jars.forEach((jar, jIdx) => {
        if (!isPlainObject(jar) || !Array.isArray(jar.trinkets)) return
        jar.trinkets.forEach((tr, tIdx) => {
          if (!isPlainObject(tr) || tr.children === undefined) return
          const tp = `$.jars[${jIdx}].trinkets[${tIdx}].children`
          if (!Array.isArray(tr.children)) {
            errors.push({ path: tp, message: 'children must be an array of trinket keys' })
            return
          }
          tr.children.forEach((childKey, cIdx) => {
            if (typeof childKey !== 'string' || !trinketKeys.has(childKey)) {
              errors.push({
                path: `${tp}[${cIdx}]`,
                message: `Unknown child trinket key "${String(childKey)}"`,
              })
            } else if (checkInTrinketKeys.has(childKey)) {
              warnings.push({
                path: `${tp}[${cIdx}]`,
                message: `Check-in trinket "${childKey}" cannot be nested under "Add inside" and will be omitted`,
              })
            }
          })
        })
      })
    }
  }

  if (pinnedCount > MAX_PINNED_CAPTURE_TRINKETS) {
    errors.push({
      path: '$.jars',
      message: `At most ${MAX_PINNED_CAPTURE_TRINKETS} trinkets may set pinToCapture (found ${pinnedCount})`,
    })
  }

  // Presets
  if (file.presets !== undefined) {
    if (!Array.isArray(file.presets)) {
      errors.push({ path: '$.presets', message: 'presets must be an array' })
    } else {
      file.presets.forEach((pr, idx) => {
        const pp = `$.presets[${idx}]`
        if (!isPlainObject(pr)) {
          errors.push({ path: pp, message: 'Preset must be an object' })
          return
        }
        if (typeof pr.id !== 'string' || !VALID_PRESETS.has(pr.id)) {
          errors.push({ path: `${pp}.id`, message: `Unknown preset id "${String(pr.id)}"` })
        }
        if (typeof pr.jarKey !== 'string' || !jarKeys.has(pr.jarKey)) {
          errors.push({ path: `${pp}.jarKey`, message: `Unknown jarKey "${String(pr.jarKey)}"` })
        }
      })
    }
  }

  // Aliases
  if (file.aliases !== undefined) {
    if (!isPlainObject(file.aliases)) {
      errors.push({ path: '$.aliases', message: 'aliases must be an object map' })
    } else {
      for (const [aliasName, target] of Object.entries(file.aliases)) {
        const ap = `$.aliases.${aliasName}`
        if (typeof target !== 'string') {
          errors.push({ path: ap, message: 'Alias target must be a string "trinketKey.qubitKey.metric"' })
          continue
        }
        const parts = target.split('.')
        if (parts.length !== 3) {
          errors.push({ path: ap, message: `Alias "${aliasName}" must have format trinketKey.qubitKey.metric` })
          continue
        }
        const [tKey, qKey, metric] = parts
        const qMap = trinketQubitsMap.get(tKey)
        if (!qMap) {
          errors.push({ path: ap, message: `Alias "${aliasName}" references unknown trinketKey "${tKey}"` })
          continue
        }
        const qKind = qMap.get(qKey)
        if (!qKind) {
          errors.push({
            path: ap,
            message: `Alias "${aliasName}" references unknown qubitKey "${qKey}" on trinket "${tKey}"`,
          })
          continue
        }
        if (!VALID_METRICS_BY_KIND[qKind].has(metric)) {
          errors.push({
            path: ap,
            message: `Metric "${metric}" is not valid for qubit "${qKey}" of kind "${qKind}"`,
          })
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}
