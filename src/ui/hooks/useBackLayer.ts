import { useEffect, useId, useRef } from 'react'
import { useScrollLock } from './useScrollLock'
import {
  pushBackLayer,
  removeBackLayerFromUi,
  updateBackLayerCallback,
} from './backStack'

export interface UseBackLayerOptions {
  /** Prevent Back from closing this layer (e.g. PIN lock screen or Closing Ceremony). */
  blockBack?: boolean
  /** Acquire reference-counted body scroll lock while open. */
  scrollLock?: boolean
}

/**
 * Registers an open modal, bottom sheet, or full-screen overlay on the shared
 * browser + Android hardware Back stack. Safe for nested layers and UI closes.
 */
export function useBackLayer(
  isOpen: boolean,
  onClose: () => void,
  options: UseBackLayerOptions = {}
): void {
  const { blockBack = false, scrollLock = false } = options
  const id = useId()
  const onCloseRef = useRef(onClose)
  const blockBackRef = useRef(blockBack)
  const isOpenRef = useRef(isOpen)
  const seqRef = useRef<number | null>(null)

  onCloseRef.current = onClose
  blockBackRef.current = blockBack
  isOpenRef.current = isOpen

  useScrollLock(isOpen && scrollLock)

  useEffect(() => {
    if (!isOpen) return
    const seq = pushBackLayer({
      id,
      blockBack: blockBackRef.current,
      isStillOpen: () => isOpenRef.current,
      onClose: () => {
        onCloseRef.current()
      },
    })
    seqRef.current = seq

    return () => {
      seqRef.current = null
      // Remove whichever current seq this id holds (in case a guard re-pushed it)
      removeBackLayerFromUi(id, seq)
    }
  }, [isOpen, id])

  useEffect(() => {
    if (!isOpen || seqRef.current === null) return
    updateBackLayerCallback(
      id,
      seqRef.current,
      () => onCloseRef.current(),
      blockBack
    )
  }, [isOpen, id, blockBack, onClose])
}
