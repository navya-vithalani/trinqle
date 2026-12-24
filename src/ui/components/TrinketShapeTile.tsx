import React from 'react'
import { DEFAULT_TRINKET_SHAPE, type TrinketShape } from '../../data/types'
import { deriveDefaultTrinketShape } from '../../core/appIconShape'
import { getColorSwatch, type ColorKey } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'

interface TrinketShapeTileProps {
  shape?: TrinketShape
  trinketId?: string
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
    case 'squircle':
      return (
        <path
          d="M32 5C49 5 59 15 59 32C59 49 49 59 32 59C15 59 5 49 5 32C5 15 15 5 32 5Z"
          {...common}
        />
      )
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
    case 'octagon':
      return (
        <polygon
          points="21,6 43,6 58,21 58,43 43,58 21,58 6,43 6,21"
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
    case 'scallop':
      return (
        <path
          d="M32 4C35.8 4 38.7 6.8 41.8 8.1C45 9.4 49 8.7 51.7 11.4C54.4 14.1 53.7 18.1 55 21.3C56.3 24.4 59.1 27.3 59.1 31.1C59.1 34.9 56.3 37.8 55 40.9C53.7 44.1 54.4 48.1 51.7 50.8C49 53.5 45 52.8 41.8 54.1C38.7 55.4 35.8 58.2 32 58.2C28.2 58.2 25.3 55.4 22.2 54.1C19 52.8 15 53.5 12.3 50.8C9.6 48.1 10.3 44.1 9 40.9C7.7 37.8 4.9 34.9 4.9 31.1C4.9 27.3 7.7 24.4 9 21.3C10.3 18.1 9.6 14.1 12.3 11.4C15 8.7 19 9.4 22.2 8.1C25.3 6.8 28.2 4 32 4Z"
          {...common}
        />
      )
    case 'shield':
      return (
        <path
          d="M32 5L55 12.5V30.5C55 44.5 44.8 54.4 32 59C19.2 54.4 9 44.5 9 30.5V12.5L32 5Z"
          {...common}
        />
      )
    case 'leaf':
      return (
        <path
          d="M54 9C33 9 11 19.5 11 41C11 49.5 15.8 55 24 55C45.5 55 56 34 54 9Z"
          {...common}
        />
      )
    case 'pebble':
      return (
        <path
          d="M35 7C48.5 7 58 15.5 58 29.5C58 44.5 46 57 30 57C15 57 6 47.5 6 33.5C6 18 19.5 7 35 7Z"
          {...common}
        />
      )
    case 'cloud':
      return (
        <path
          d="M20 53H47C54.2 53 59 48.2 59 41.5C59 35.6 54.8 30.8 49.1 30C47.7 18.7 38.6 11 27.6 11C16.2 11 7 20.1 7 31.4C7 32 7 32.6 7.1 33.2C5.2 35.3 4 38.1 4 41.3C4 47.9 9.5 53 16.5 53H20Z"
          {...common}
        />
      )
    case 'clover':
      return (
        <path
          d="M32 14.5C32 8.7 36.8 5 42.2 5C47.8 5 52 9.4 52 14.8C52 19.6 48.6 23.6 44 24.5C48.8 24.9 59 27 59 35.8C59 42 54 46.8 47.8 46.8C44.1 46.8 40.9 45.1 39 42.4C39.2 44.1 39.3 45.8 39.3 47.3C39.3 53.8 36 59 32 59C28 59 24.7 53.8 24.7 47.3C24.7 45.8 24.8 44.1 25 42.4C23.1 45.1 19.9 46.8 16.2 46.8C10 46.8 5 42 5 35.8C5 27 15.2 24.9 20 24.5C15.4 23.6 12 19.6 12 14.8C12 9.4 16.2 5 21.8 5C27.2 5 32 8.7 32 14.5Z"
          {...common}
        />
      )
    case 'arch':
      return (
        <path
          d="M9 56V29C9 15.7 19.3 6 32 6C44.7 6 55 15.7 55 29V56H9Z"
          {...common}
        />
      )
    case 'circle':
    default:
      return <circle cx="32" cy="32" r="26" {...common} />
  }
}

/**
 * Renders a Trinket tile using its configured shape (or stable ID-derived shape),
 * palette color swatch, and centered Lucide icon.
 */
export const TrinketShapeTile: React.FC<TrinketShapeTileProps> = ({
  shape,
  trinketId,
  color = 'amber',
  icon,
  size = 'lg',
  className = '',
  previewOnly = false,
}) => {
  const effectiveShape =
    shape ?? (trinketId ? deriveDefaultTrinketShape(trinketId) : DEFAULT_TRINKET_SHAPE)
  const swatch = getColorSwatch(color)
  const fill = swatch?.hex ?? 'var(--color-surface)'
  const Icon = resolveStudioIconComponent(icon)

  const iconNudgeClass =
    effectiveShape === 'triangle'
      ? 'pt-2.5'
      : effectiveShape === 'cloud' || effectiveShape === 'arch'
        ? 'pt-1'
        : effectiveShape === 'star'
          ? 'pt-0.5'
          : ''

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
          className={`absolute inset-0 flex items-center justify-center pointer-events-none text-[var(--color-ink)] ${iconNudgeClass}`}
        >
          <Icon size={ICON_SIZES[size]} />
        </span>
      )}
    </span>
  )
}
