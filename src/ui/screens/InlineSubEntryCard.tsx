import React, { useMemo } from 'react'
import { Bookmark, GitBranch, Link2, Trash2, X } from 'lucide-react'
import { type RelatedEntrySummary } from '../../data/repositories'
import {
  MAX_ENTRY_NESTING_DEPTH,
  type Answer,
  type Entry,
  type Item,
  type Jar,
  type Qubit,
  type Trinket,
} from '../../data/types'
import {
  buildInheritedMapForNodeChain,
  getVisibleQubitsForNode,
  type EntryDraftNode,
} from '../../core/entryValidation'
import { getEntryDisplayLabel, resolveEffectiveAnswersForEntry } from '../../core/inheritance'
import { type ShowWhenContext } from '../../core/showWhen'
import { isActiveOnDate } from '../../core/effectiveDating'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { getQubitBentoSpanClass } from '../../core/bentoSpans'
import { buildChoiceInheritedValues, buildDisplayQubitItems } from '../../core/choiceGroup'
import { TrinketShapeTile } from '../components/TrinketShapeTile'
import { QubitField } from '../widgets/QubitField'
import { ChoiceGroupWidget } from '../widgets/ChoiceGroupWidget'
import { type TextFieldTaggingProps } from '../widgets/TextWidget'
import { TaggableTextField } from '../tagging/TaggableTextField'
import { ScaleWidget } from '../widgets/ScaleWidget'
import { SearchableLibrarySelect } from '../widgets/SearchableLibrarySelect'

export interface OpenEntryRequestLink {
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
}

interface InlineSubEntryCardProps {
  node: EntryDraftNode
  path: number[]
  depth: number
  nodeChain: EntryDraftNode[]
  parentEntryId?: string
  date: string
  readOnly: boolean
  showWhenCtx: ShowWhenContext
  pulsingKey: string | null
  jarsById?: Map<string, Jar>
  trinketsById: Map<string, Trinket>
  qubitsById: Map<string, Qubit>
  qubitsByTrinket: Map<string, Qubit[]>
  itemsById: Map<string, Item>
  entriesById: Map<string, Entry>
  answersByEntryId: Map<string, Answer[]>
  relatedByEntryId: Map<string, RelatedEntrySummary[]>
  onPatchNode: (path: number[], updater: (n: EntryDraftNode) => EntryDraftNode) => void
  onRemoveNode: (path: number[]) => void
  onOpenAddInside: (path: number[]) => void
  onOpenLinkPicker: (path: number[]) => void
  onOpenLinkedEntry?: (req: OpenEntryRequestLink) => void
  onLibraryItemCreated?: (item: Item) => void
  buildTextTagging?: (params: {
    node: EntryDraftNode
    path: number[]
    sourceKey: string
    text: string
    allowTagging: boolean
    qubit?: Qubit
    visibleQubits: Qubit[]
    inheritedMap: ReturnType<typeof resolveEffectiveAnswersForEntry>
    persistedRelated: RelatedEntrySummary[]
  }) => TextFieldTaggingProps | undefined
  renderPickerSlot?: (path: number[], depth: number) => React.ReactNode
}

export const InlineSubEntryCard: React.FC<InlineSubEntryCardProps> = ({
  node,
  path,
  depth,
  nodeChain,
  parentEntryId,
  date,
  readOnly,
  showWhenCtx,
  pulsingKey,
  jarsById,
  trinketsById,
  qubitsById,
  qubitsByTrinket,
  itemsById,
  entriesById,
  answersByEntryId,
  relatedByEntryId,
  onPatchNode,
  onRemoveNode,
  onOpenAddInside,
  onOpenLinkPicker,
  onOpenLinkedEntry,
  onLibraryItemCreated,
  buildTextTagging,
  renderPickerSlot,
}) => {
  const trinket = trinketsById.get(node.trinketId)

  const currentQubits = useMemo(
    () =>
      (qubitsByTrinket.get(node.trinketId) ?? []).filter(
        (q) => !q.deletedAt && (isActiveOnDate(q, date) || q.id in node.answers)
      ),
    [node.trinketId, node.answers, qubitsByTrinket, date]
  )

  const inheritedMap = useMemo(
    () =>
      buildInheritedMapForNodeChain({
        chain: nodeChain,
        date,
        parentEntryId,
        entriesById,
        answersByEntryId,
        currentQubits,
        qubitsById,
        trinketsById,
        itemsById,
      }),
    [
      nodeChain,
      date,
      parentEntryId,
      entriesById,
      answersByEntryId,
      currentQubits,
      qubitsById,
      trinketsById,
      itemsById,
    ]
  )

  const visibleQubits = useMemo(
    () =>
      getVisibleQubitsForNode({
        node,
        currentQubits,
        inheritedMap,
        showWhenCtx,
        date,
      }),
    [node, currentQubits, inheritedMap, showWhenCtx, date]
  )

  if (!trinket || node.deleted) return null

  const labelItems =
    trinket.label.mode === 'library'
      ? Array.from(itemsById.values()).filter(
          (it) =>
            it.libraryId === (trinket.label as { mode: 'library'; libraryId: string }).libraryId &&
            !it.retired &&
            !it.deletedAt
        )
      : []

  const persistedRelated = node.entryId
    ? (relatedByEntryId.get(node.entryId) ?? []).filter(
        ({ link }) => !(node.linksToRemove ?? []).includes(link.id)
      )
    : []
  const visibleChildren = node.children
    .map((child, idx) => ({ child, idx }))
    .filter(({ child }) => !child.deleted)

  const canNestMore = depth < MAX_ENTRY_NESTING_DEPTH
  const labelTargetKey = `${node.localId}:label`
  const ratingTargetKey = `${node.localId}:rating`
  const parentJar = jarsById?.get(trinket.jarId)

  return (
    <div
      id={`entry-node-${node.localId}`}
      className="rounded-2xl border-2 border-[var(--color-accent)]/35 bg-[var(--color-bg)]/75 p-3 space-y-2.5 shadow-xs"
    >
      {/* Inline Sub-entry Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <TrinketShapeTile
            shape={trinket.shape}
            trinketId={trinket.id}
            color={parentJar?.color ?? 'amber'}
            icon={trinket.icon}
            size="sm"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <GitBranch size={11} className="text-[var(--color-accent)] shrink-0" />
              <span className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                {trinket.title}
              </span>
              <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
                L{depth}/{MAX_ENTRY_NESTING_DEPTH}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-icon-id="entry_star"
            disabled={readOnly}
            aria-label={getIconAriaLabel('entry_star', { active: node.starred })}
            onClick={() => onPatchNode(path, (n) => ({ ...n, starred: !n.starred }))}
            className={`p-1 rounded-full border transition-colors ${
              node.starred
                ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
            }`}
          >
            <Bookmark size={12} className={node.starred ? 'fill-[var(--color-accent)]' : ''} />
          </button>

          {!readOnly && (
            <button
              type="button"
              data-icon-id="entry_delete"
              aria-label={`Remove ${trinket.title} sub-entry`}
              onClick={() => onRemoveNode(path)}
              className="p-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

          {trinket.label.mode === 'text' && (
            <div id={`entry-field-${labelTargetKey}`}>
              {trinket.tagLabel !== false && buildTextTagging ? (
                <TaggableTextField
                  text={node.labelText}
                  onChangeText={(nextVal) =>
                    onPatchNode(path, (n) => ({ ...n, labelText: nextVal }))
                  }
                  multiline={false}
                  disabled={readOnly}
                  placeholder={`Untitled ${trinket.title.toLowerCase()}...`}
                  ariaLabel={`${trinket.title} label`}
                  inputClassName={`w-full border-0 border-b-2 focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-sm font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55 ${
                    pulsingKey === labelTargetKey
                      ? 'border-[var(--color-danger)] core-label-nudge'
                      : 'border-[var(--color-line)]'
                  }`}
                  {...(buildTextTagging({
                    node,
                    path,
                    sourceKey: 'entryLabel',
                    text: node.labelText,
                    allowTagging: true,
                    visibleQubits,
                    inheritedMap,
                    persistedRelated,
                  }) ?? {
                    allowTagging: false,
                    spans: [],
                    date,
                  })}
                />
              ) : (
                <input
                  type="text"
                  disabled={readOnly}
                  value={node.labelText}
                  placeholder={`Untitled ${trinket.title.toLowerCase()}...`}
                  onChange={(e) =>
                    onPatchNode(path, (n) => ({ ...n, labelText: e.target.value }))
                  }
                  className={`w-full border-0 border-b-2 focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-sm font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55 ${
                    pulsingKey === labelTargetKey
                      ? 'border-[var(--color-danger)] core-label-nudge'
                      : 'border-[var(--color-line)]'
                  }`}
                />
              )}
            </div>
          )}

          {trinket.label.mode === 'library' && (
            <div id={`entry-field-${labelTargetKey}`}>
              <SearchableLibrarySelect
                compact
                libraryId={trinket.label.libraryId}
                items={labelItems}
                value={node.labelItemId}
                entryDate={date}
                placeholder={`Choose ${trinket.title.toLowerCase()}...`}
                ariaLabel={`${trinket.title} label`}
                disabled={readOnly}
                pulsing={pulsingKey === labelTargetKey}
                onChange={(itemId) =>
                  onPatchNode(path, (n) => ({ ...n, labelItemId: itemId }))
                }
                onItemCreated={onLibraryItemCreated}
              />
            </div>
          )}

          {trinket.rating.mode === 'scale' && (
            <div id={`entry-field-${ratingTargetKey}`} className="w-fit">
              <ScaleWidget
                label="Rating"
                compact
                isCore
                isPulsing={pulsingKey === ratingTargetKey}
                value={node.rating}
                config={{ display: trinket.rating.display }}
                disabled={readOnly}
                onChange={(val) => onPatchNode(path, (n) => ({ ...n, rating: val }))}
              />
            </div>
          )}

          {visibleQubits.length > 0 && (
            <div className="grid grid-cols-6 gap-2 items-stretch">
              {buildDisplayQubitItems(visibleQubits).map((item) => {
                if (item.type === 'choiceGroup') {
                  const firstOpt = item.options[0]
                  const gTargetKey = `${node.localId}:qubit:${firstOpt.id}`
                  return (
                    <div
                      key={`choice-${item.groupId}`}
                      id={`entry-field-${gTargetKey}`}
                      className="col-span-6 flex flex-col gap-1 min-w-0"
                    >
                      <ChoiceGroupWidget
                        meta={item.meta}
                        options={item.options}
                        answers={node.answers}
                        inheritedValues={buildChoiceInheritedValues(item.options, inheritedMap)}
                        disabled={readOnly}
                        isPulsing={pulsingKey === gTargetKey}
                        onBatchChange={(updates) =>
                          onPatchNode(path, (n) => {
                            const nextAnswers = { ...n.answers }
                            for (const [qId, val] of Object.entries(updates)) {
                              if (val === undefined) delete nextAnswers[qId]
                              else nextAnswers[qId] = val
                            }
                            return { ...n, answers: nextAnswers }
                          })
                        }
                      />
                    </div>
                  )
                }
                const q = item.qubit
                const inh = inheritedMap.get(q.id)
                const ownVal = node.answers[q.id]
                const qTargetKey = `${node.localId}:qubit:${q.id}`
                return (
                  <div
                    key={q.id}
                    id={`entry-field-${qTargetKey}`}
                    className={`${getQubitBentoSpanClass(q.kind)} flex flex-col gap-1 min-w-0`}
                  >
                    <QubitField
                      qubit={q}
                      compact
                      isPulsing={pulsingKey === qTargetKey}
                      value={ownVal}
                      inheritedValue={ownVal === undefined ? inh?.value : undefined}
                      inheritedFromLabel={
                        ownVal === undefined ? inh?.inheritedFrom?.label : undefined
                      }
                      itemsById={itemsById}
                      date={date}
                      disabled={readOnly}
                      textTagging={
                        q.kind === 'text' && buildTextTagging
                          ? buildTextTagging({
                              node,
                              path,
                              sourceKey: `qubit:${q.id}`,
                              text: typeof ownVal === 'string' ? ownVal : '',
                              allowTagging: (q.config as { tags?: boolean }).tags !== false,
                              qubit: q,
                              visibleQubits,
                              inheritedMap,
                              persistedRelated,
                            })
                          : undefined
                      }
                      onChange={(val) =>
                        onPatchNode(path, (n) => {
                          const nextAnswers = { ...n.answers }
                          if (val === undefined || val === null) delete nextAnswers[q.id]
                          else nextAnswers[q.id] = val
                          return { ...n, answers: nextAnswers }
                        })
                      }
                    />
                  </div>
                )
              })}
            </div>
          )}

          {(persistedRelated.length > 0 || node.linksToAdd.length > 0) && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {persistedRelated.map(({ link, entry: other }) => {
                const otherTr = trinketsById.get(other.trinketId)
                return (
                  <div
                    key={link.id}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-0.5 text-[10px]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLinkedEntry?.({
                          date: other.date,
                          trinketId: other.trinketId,
                          entryId: other.id,
                        })
                      }
                      className="font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)]"
                    >
                      {getEntryDisplayLabel(other, otherTr, itemsById)}
                      {link.label ? ` · ${link.label}` : ''}
                    </button>
                    {!readOnly && node.entryId && (
                      <button
                        type="button"
                        data-icon-id="entry_unlink"
                        aria-label={getIconAriaLabel('entry_unlink')}
                        onClick={() =>
                          onPatchNode(path, (n) => ({
                            ...n,
                            linksToRemove: n.linksToRemove?.includes(link.id)
                              ? n.linksToRemove
                              : [...(n.linksToRemove ?? []), link.id],
                          }))
                        }
                        className="text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                )
              })}
              {node.linksToAdd.map((staged, idx) => {
                const target = entriesById.get(staged.targetEntryId)
                const targetTr = target ? trinketsById.get(target.trinketId) : undefined
                return (
                  <div
                    key={`${staged.targetEntryId}_${idx}`}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--color-accent)]/50 bg-[var(--color-accent)]/10 px-2 py-0.5 text-[10px]"
                  >
                    <span className="font-semibold text-[var(--color-ink)]">
                      {target ? getEntryDisplayLabel(target, targetTr, itemsById) : 'Linked'}
                      {staged.label ? ` · ${staged.label}` : ''}
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        data-icon-id="entry_unlink"
                        aria-label={getIconAriaLabel('entry_unlink')}
                        onClick={() =>
                          onPatchNode(path, (n) => ({
                            ...n,
                            linksToAdd: n.linksToAdd.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Nested Children & Inline Actions */}
          {visibleChildren.length > 0 && (
            <div className="pl-2.5 border-l-2 border-[var(--color-accent)]/30 space-y-2.5 pt-1">
              {visibleChildren.map(({ child, idx }) => (
                <InlineSubEntryCard
                  key={child.localId}
                  node={child}
                  path={[...path, idx]}
                  depth={depth + 1}
                  nodeChain={[...nodeChain, child]}
                  parentEntryId={parentEntryId}
                  date={date}
                  readOnly={readOnly}
                  showWhenCtx={showWhenCtx}
                  pulsingKey={pulsingKey}
                  jarsById={jarsById}
                  trinketsById={trinketsById}
                  qubitsById={qubitsById}
                  qubitsByTrinket={qubitsByTrinket}
                  itemsById={itemsById}
                  entriesById={entriesById}
                  answersByEntryId={answersByEntryId}
                  relatedByEntryId={relatedByEntryId}
                  onPatchNode={onPatchNode}
                  onRemoveNode={onRemoveNode}
                  onOpenAddInside={onOpenAddInside}
                  onOpenLinkPicker={onOpenLinkPicker}
                  onOpenLinkedEntry={onOpenLinkedEntry}
                  onLibraryItemCreated={onLibraryItemCreated}
                  buildTextTagging={buildTextTagging}
                  renderPickerSlot={renderPickerSlot}
                />
              ))}
            </div>
          )}

          {renderPickerSlot?.(path, depth)}

          {!readOnly && (
            <div className="flex items-center gap-1.5 pt-0.5">
              {canNestMore && (
                <button
                  type="button"
                  data-icon-id="entry_nest"
                  onClick={() => onOpenAddInside(path)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[10px] font-semibold text-[var(--color-ink)]"
                >
                  <GitBranch size={11} />
                  <span>Add inside</span>
                </button>
              )}
              <button
                type="button"
                data-icon-id="entry_link"
                onClick={() => onOpenLinkPicker(path)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[10px] font-semibold text-[var(--color-ink)]"
              >
                <Link2 size={11} />
                <span>Link</span>
              </button>
            </div>
          )}
    </div>
  )
}
