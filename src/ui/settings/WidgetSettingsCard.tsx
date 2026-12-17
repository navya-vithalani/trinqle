import React, { useEffect, useMemo, useRef, useState } from 'react'
import { LayoutGrid, PlusSquare } from 'lucide-react'
import { initCharacterAnimator } from '../../characters/animator'
import { getRawCharacterSvg } from '../../characters/rawSvgs'
import { getCharacter } from '../../characters/registry'
import { sanitizeSvg } from '../../characters/sanitizer'
import { isNativeAndroid } from '../../core/native/platform'
import { requestPinNativeWidget } from '../../core/native/widget'
import { triggerHapticTick } from '../../core/settings'
import { getTheme } from '../../themes/registry'
import { StagePatternBackdrop } from '../components/CharacterStage'
import { useSetting } from '../hooks/useSetting'

interface WidgetSettingsCardProps {
  onSettingsChanged?: () => void
  onTestCapture?: () => void
  showToast?: (msg: string) => void
}

function getPreviewWidgetGreeting(userName: string): string {
  const hour = new Date().getHours()
  const base =
    hour >= 5 && hour < 12
      ? 'Good morning'
      : hour >= 12 && hour < 17
        ? 'Good afternoon'
        : 'Good evening'
  const cleanName = userName.trim()
  return cleanName ? `${base}, ${cleanName}` : base
}

export const WidgetSettingsCard: React.FC<WidgetSettingsCardProps> = ({
  onSettingsChanged,
  onTestCapture,
  showToast,
}) => {
  const [widgetEnabled, setWidgetEnabled] = useSetting('widgetEnabled')
  const [haptics] = useSetting('haptics')
  const [themeId] = useSetting('themeId')
  const [characterId] = useSetting('characterId')
  const [userName] = useSetting('userName')

  const [pinBusy, setPinBusy] = useState(false)
  const [pinHint, setPinHint] = useState<string | null>(null)
  const previewSvgHostRef = useRef<HTMLDivElement | null>(null)

  const isAndroid = isNativeAndroid()
  const theme = getTheme(themeId)
  const character = getCharacter(characterId)

  const svgContent = useMemo(() => {
    const raw = getRawCharacterSvg(character.id)
    const safe = sanitizeSvg(raw)
    return safe.valid ? safe.cleanSvg : ''
  }, [character.id])

  useEffect(() => {
    if (!svgContent || !previewSvgHostRef.current || !widgetEnabled) return
    const ctrl = initCharacterAnimator(previewSvgHostRef.current, {
      characterId: character.id,
      isSideView: false,
    })
    return () => ctrl.destroy()
  }, [svgContent, character.id, widgetEnabled])

  const greetingText = widgetEnabled ? getPreviewWidgetGreeting(userName) : 'Widget paused'

  const handleRequestPin = async () => {
    setPinBusy(true)
    setPinHint(null)
    triggerHapticTick(haptics)
    try {
      const res = await requestPinNativeWidget()
      if (res.requested) {
        setPinHint('Launcher prompt opened to add the 2x2 widget.')
        showToast?.('Add widget prompt opened')
      } else {
        setPinHint(
          'Your launcher requires manual pinning: long-press your Home screen, open Widgets, and drag Trinqle (2x2).'
        )
      }
    } finally {
      setPinBusy(false)
    }
  }

  return (
    <section
      id="widget-settings"
      aria-label="Home screen widget settings"
      className="sticker-card p-4 space-y-3"
    >
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <LayoutGrid size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Home Widget</h2>
        </div>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
          2x2 {isAndroid ? 'Android' : 'Preview'}
        </span>
      </div>

      {/* Native home-screen widget toggle */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            {isAndroid ? 'Show native home widget' : 'Sync widget appearance'}
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            {isAndroid
              ? 'Syncs your companion, name, and active theme colors with the Android 2x2 widget.'
              : 'Preview of the Android 2x2 home-screen widget synced with your companion and theme.'}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={widgetEnabled}
          aria-label="Show native home widget"
          onClick={async () => {
            const next = !widgetEnabled
            triggerHapticTick(haptics)
            await setWidgetEnabled(next)
            onSettingsChanged?.()
          }}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
            widgetEnabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
              widgetEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Live 2x2 Widget Preview (shown in both PWA and Android) */}
      <div className="flex flex-col items-center gap-2 py-2 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)]">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
          2x2 Home Widget Preview
        </span>
        <button
          type="button"
          data-testid="home-widget-preview"
          aria-label="Open Quick capture from 2x2 Home Widget preview"
          onClick={() => {
            triggerHapticTick(haptics)
            if (onTestCapture) {
              onTestCapture()
            } else {
              showToast?.('Opens Quick capture from your Home screen')
            }
          }}
          style={{
            background: `color-mix(in srgb, ${character.stageTheme.bgColor} 22%, ${theme.tokens.color.surface})`,
            borderColor: `color-mix(in srgb, ${character.stageTheme.borderColor} 55%, ${theme.tokens.color.line})`,
            borderStyle: character.stageTheme.borderStyle,
            color: theme.tokens.color.ink,
          }}
          className="relative overflow-hidden w-[168px] h-[168px] rounded-[24px] border-[2.5px] px-3 pt-6 pb-3 shadow-md flex flex-col items-center justify-between gap-1 text-center active:scale-[0.97] transition-transform cursor-pointer"
        >
          <StagePatternBackdrop
            patternId={`widget-preview-pattern-${character.id}`}
            patternType={character.stageTheme.patternType}
            color={character.stageTheme.patternColor}
          />
          <span
            style={{
              color: theme.tokens.color.accent,
              fontFamily: theme.tokens.type.fontDisplay,
            }}
            className="absolute top-2 left-3 z-10 text-[11px] font-extrabold italic tracking-tight pointer-events-none"
          >
            Trinqle
          </span>
          <div
            ref={previewSvgHostRef}
            aria-hidden="true"
            className={`relative z-10 w-20 h-20 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain transition-opacity ${
              widgetEnabled ? 'opacity-100' : 'opacity-40'
            }`}
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
          <p
            style={{ color: theme.tokens.color.ink }}
            className="relative z-10 text-[11px] font-bold text-center leading-tight break-words whitespace-normal"
          >
            {greetingText}
          </p>
        </button>
        <p className="text-[10px] text-[var(--color-ink-soft)] text-center px-3">
          {isAndroid
            ? 'Tap anywhere on the widget to jump straight into Quick capture.'
            : 'Tap anywhere on the widget preview to test it. In the Android APK, tapping the widget opens Quick capture.'}
        </p>
      </div>

      {isAndroid && (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={pinBusy || !widgetEnabled}
            onClick={() => void handleRequestPin()}
            className="w-full min-h-[42px] py-2 px-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
          >
            <PlusSquare size={14} />
            <span>{pinBusy ? 'Requesting...' : 'Add widget to home screen'}</span>
          </button>
          {pinHint && (
            <p className="text-[10px] text-[var(--color-ink-soft)] leading-relaxed">{pinHint}</p>
          )}
        </div>
      )}
    </section>
  )
}
