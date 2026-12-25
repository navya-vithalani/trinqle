import { describe, it, expect } from 'vitest'
import { getEntryDisplayLabel, resolveEffectiveAnswersForEntry } from '../core/inheritance'
import type { Answer, Entry, Item, Qubit, Trinket } from '../data/types'

describe('Entry Inheritance (read-time only)', () => {
  it('resolves inherited ancestor values for qubits with inherit=true without mutating stored answers', () => {
    const tripTrinket: Trinket = {
      id: 'tr_trip',
      jarId: 'j1',
      title: 'Trip',
      order: 1,
      repeats: true,
      label: { mode: 'text' },
      rating: { mode: 'none' },
      children: ['tr_meal'],
      suggestOnTag: false,
      validFrom: '2026-01-01',
      validTo: null,
      createdAt: 1,
      updatedAt: 1,
    }
    const mealTrinket: Trinket = {
      ...tripTrinket,
      id: 'tr_meal',
      title: 'Meal',
      children: [],
    }
    const qPeople: Qubit = {
      id: 'q_people',
      trinketId: 'tr_meal',
      kind: 'library',
      title: 'People',
      order: 1,
      level: 'extra',
      config: { libraryId: 'lib_people', multi: true, creatable: true },
      inherit: true,
      validFrom: '2026-01-01',
      validTo: null,
      createdAt: 1,
      updatedAt: 1,
    }
    const qParentPeople: Qubit = { ...qPeople, id: 'q_trip_people', trinketId: 'tr_trip' }

    const parentEntry: Entry = {
      id: 'e_trip',
      date: '2026-12-16',
      trinketId: 'tr_trip',
      instance: 1,
      label: { text: 'Kyoto' },
      createdAt: 1,
      updatedAt: 1,
    }
    const childEntry: Entry = {
      id: 'e_meal',
      date: '2026-12-16',
      trinketId: 'tr_meal',
      instance: 1,
      parentEntryId: 'e_trip',
      label: { text: 'Ramen' },
      createdAt: 2,
      updatedAt: 2,
    }

    const parentAns: Answer = {
      id: 'ans_1',
      entryId: 'e_trip',
      trinketId: 'tr_trip',
      qubitId: 'q_trip_people',
      date: '2026-12-16',
      value: ['item_alex'],
      createdAt: 1,
      updatedAt: 1,
    }

    const res = resolveEffectiveAnswersForEntry({
      entry: childEntry,
      qubits: [qPeople],
      entriesById: new Map([
        ['e_trip', parentEntry],
        ['e_meal', childEntry],
      ]),
      answersByEntryId: new Map([
        ['e_trip', [parentAns]],
        ['e_meal', []],
      ]),
      qubitsById: new Map([
        ['q_people', qPeople],
        ['q_trip_people', qParentPeople],
      ]),
      trinketsById: new Map([
        ['tr_trip', tripTrinket],
        ['tr_meal', mealTrinket],
      ]),
      itemsById: new Map<string, Item>([
        [
          'item_alex',
          {
            id: 'item_alex',
            libraryId: 'lib_people',
            name: 'Alex',
            aliases: [],
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      ]),
    })

    const eff = res.get('q_people')
    expect(eff?.value).toEqual(['item_alex'])
    expect(eff?.inheritedFrom).toEqual({ entryId: 'e_trip', label: 'Kyoto' })
    expect(getEntryDisplayLabel(childEntry, mealTrinket, new Map())).toBe('Ramen')

    // Omitted inherit (legacy/unsupplied) defaults to true (inherits), while explicit false blocks inheritance
    const qInheritOmitted: Qubit = { ...qPeople, id: 'q_omitted' }
    delete (qInheritOmitted as { inherit?: boolean }).inherit
    const qInheritDisabled: Qubit = { ...qPeople, id: 'q_disabled', inherit: false }
    const effDefault = resolveEffectiveAnswersForEntry({
      entry: childEntry,
      qubits: [qInheritOmitted, qInheritDisabled],
      entriesById: new Map([
        ['e_trip', parentEntry],
        ['e_meal', childEntry],
      ]),
      answersByEntryId: new Map([
        ['e_trip', [parentAns]],
        ['e_meal', []],
      ]),
      qubitsById: new Map([
        ['q_omitted', qInheritOmitted],
        ['q_disabled', qInheritDisabled],
        ['q_trip_people', qParentPeople],
      ]),
      trinketsById: new Map([
        ['tr_trip', tripTrinket],
        ['tr_meal', mealTrinket],
      ]),
      itemsById: new Map(),
    })
    expect(effDefault.get('q_omitted')?.value).toEqual(['item_alex'])
    expect(effDefault.get('q_disabled')?.value).toBeUndefined()
  })
})
