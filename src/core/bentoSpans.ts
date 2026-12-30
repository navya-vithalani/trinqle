import type { QubitKind } from '../data/types'

/**
 * 6-column V2 Bento grid span classes for all 9 V3 Qubit kinds:
 * - time: 2 cols x 2 rows
 * - media: 3 cols x 2 rows
 * - yesno, number: 2 cols
 * - library, link: 3 cols
 * - scale, voice: 4 cols
 * - choice, text: 6 cols
 */
export function getQubitBentoSpanClass(kind: QubitKind): string {
  switch (kind) {
    case 'time':
      return 'col-span-2 row-span-2'
    case 'media':
      return 'col-span-3 row-span-2'
    case 'yesno':
    case 'number':
      return 'col-span-2'
    case 'library':
    case 'link':
      return 'col-span-3'
    case 'scale':
    case 'voice':
      return 'col-span-4'
    case 'choice':
    case 'text':
      return 'col-span-6'
  }
}
