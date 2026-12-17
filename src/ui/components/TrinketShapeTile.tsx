import React from 'react'
import { DEFAULT_TRINKET_SHAPE, type TrinketShape } from '../../data/types'
import { getColorSwatch, type ColorKey } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'

interface TrinketShapeTileProps {
  shape?: TrinketShape
  color?: ColorKey
  icon?: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
  className?: string
  previewOnly?: boolean
}

const SIZE_CLASSES: Record<NonNullable<TrinketShapeTileProps['size']>, string> = {
  xs: 'w-5 h-5',
  sm: 'w-7 h-7',
  md: 'w-10 h-10',
  lg: 'w-14 h-14',
}

const ICON_SIZES: Record<NonNullable<TrinketShapeTileProps['size']>, number> = {
  xs: 10,
  sm: 13,
  md: 18,
  lg: 22,
}

function renderShapeSvgElement(
  shape: TrinketShape,
  fill: string
): React.ReactNode {
  const stroke = 'var(--color-line)'
  const common = {
    fill,
    stroke,
    strokeWidth: 3.5,
    strokeLinejoin: 'round' as const,
  }

  switch (shape) {
    case 'square':
      return <rect x="7" y="7" width="50" height="50" rx="13" {...common} />
    case 'triangle':
      return (
        <polygon
          points="32,7 57,54 7,54"
          {...common}
        />
      )
    case 'star':
      return (
        <polygon
          points="32,5 40,21 58,24 45,36 48,55 32,46 16,55 19,36 6,24 24,21"
          {...common}
        />
      )
    case 'hexagon':
      return (
        <polygon
          points="32,5 56,18 56,46 32,59 8,46 8,18"
          {...common}
        />
      )
    case 'diamond':
      return (
        <polygon
          points="32,5 59,32 32,59 5,32"
          {...common}
        />
      )
    case 'blob':
      return (
        <path
          d="M44.5 9.5C52.6 13.4 58.2 21.8 57.6 31.3C57 40.9 50.2 51.6 40.7 55.6C31.2 59.6 19.1 56.9 12.2 49.4C5.4 41.8 3.9 29.4 9 19.6C14.1 9.8 25.9 2.6 35.6 5.6C39 6.6 41.8 8.2 44.5 9.5Z"
          {...common}
        />
      )
    case 'circle':
    default:
      return <circle cx="32" cy="32" r="26" {...common} />
  }
}

/**
 * Renders a Trinket tile using its explicit configured shape (no theme fallback),
 * palette color swatch, and centered Lucide icon.
 */
export const TrinketShapeTile: React.FC<TrinketShapeTileProps> = ({
  shape,
  color = 'amber',
  icon,
  size = 'lg',
  className = '',
  previewOnly = false,
}) => {
  const effectiveShape = shape ?? DEFAULT_TRINKET_SHAPE
  const swatch = getColorSwatch(color)
  const fill = swatch?.hex ?? 'var(--color-surface)'
  const Icon = resolveStudioIconComponent(icon)

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
    >
      <svg
        viewBox="0 0 64 64"
        aria-hidden="true"
        className="w-full h-full drop-shadow-xs overflow-visible"
      >
        {renderShapeSvgElement(effectiveShape, fill)}
      </svg>
      {!previewOnly && (
        <span
          className={`absolute inset-0 flex items-center justify-center pointer-events-none text-[var(--color-ink)] ${
            effectiveShape === 'triangle' ? 'pt-2.5' : effectiveShape === 'star' ? 'pt-0.5' : ''
          }`}
        >
          <Icon size={ICON_SIZES[size]} />
        </span>
      )}
    </span>
  )
}
