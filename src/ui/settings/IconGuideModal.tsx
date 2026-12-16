import React, { useMemo, useState } from 'react'
import {
  Home,
  LayoutDashboard,
  Sparkles,
  BookOpen,
  User,
  X,
  Maximize2,
  Star,
  TrendingUp,
  BarChart2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Edit2,
  Plus,
  Trash2,
  GripVertical,
  MoreHorizontal,
  Calendar,
  Download,
  Upload,
  Settings,
  Eye,
  Delete,
  Droplet,
  Info,
  FolderKanban,
  ChevronUp,
  ChevronDown,
  XCircle,
  Smile,
  Minus,
  GitMerge,
  Search,
  Compass,
  Undo2,
  Redo2,
  Layers,
  Mic,
  Check,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  Link2,
  ExternalLink,
  Clock,
  LayoutGrid,
  List,
  Archive,
  GitBranch,
  Bookmark,
  Image,
  Camera,
  FileText,
  Type,
} from 'lucide-react'
import {
  ICON_GUIDE_AREAS,
  getIconAriaLabel,
  getIconRegistryList,
  type IconSymbolName,
} from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface IconGuideModalProps {
  isOpen: boolean
  onClose: () => void
  onOpenTermsPrivacy?: () => void
}

const SYMBOL_MAP: Record<IconSymbolName, React.ComponentType<{ size?: number; className?: string }>> = {
  Home,
  LayoutDashboard,
  Sparkles,
  BookOpen,
  User,
  X,
  Maximize2,
  Star,
  TrendingUp,
  BarChart2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Edit2,
  Plus,
  Trash2,
  GripVertical,
  MoreHorizontal,
  Calendar,
  Download,
  Upload,
  Settings,
  Eye,
  Delete,
  Droplet,
  Info,
  FolderKanban,
  ChevronUp,
  ChevronDown,
  XCircle,
  Smile,
  Minus,
  GitMerge,
  Compass,
  Undo2,
  Redo2,
  Layers,
  Mic: Mic,
  Check,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  Link2,
  ExternalLink,
  Clock,
  LayoutGrid,
  List,
  Archive,
  GitBranch,
  Bookmark,
  Image,
  Camera,
  FileText,
  Type,
}

export const IconGuideModal: React.FC<IconGuideModalProps> = ({
  isOpen,
  onClose,
  onOpenTermsPrivacy,
}) => {
  const [query, setQuery] = useState('')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const allEntries = useMemo(() => getIconRegistryList(), [])

  const filteredByArea = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ICON_GUIDE_AREAS.map((area) => {
      const items = allEntries.filter((entry) => {
        if (entry.area !== area.id) return false
        if (!q) return true
        return (
          entry.label.toLowerCase().includes(q) ||
          entry.meaning.toLowerCase().includes(q) ||
          entry.where.toLowerCase().includes(q) ||
          entry.details.toLowerCase().includes(q)
        )
      })
      return { area, items }
    }).filter((g) => g.items.length > 0)
  }, [allEntries, query])

  if (!isOpen) return null

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div
      className="fixed inset-0 z-[76] flex items-center justify-center p-3 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Icon guide"
    >
      <div className="w-full max-w-[440px] max-h-[88vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col overflow-hidden">
        <header className="px-4 py-3 border-b border-[var(--color-line)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Compass size={18} className="text-[var(--color-accent)] shrink-0" />
            <div>
              <h2 className="text-sm font-extrabold text-[var(--color-ink)]">Icon Guide</h2>
              <p className="text-[10px] text-[var(--color-ink-soft)]">
                Every icon-only button across Trinqle, tap any card for details
              </p>
            </div>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close', { subject: 'Icon guide' })}
            className="p-1.5 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg)]"
          >
            <X size={16} />
          </button>
        </header>

        <div className="px-4 pt-3 pb-2 border-b border-[var(--color-line)] bg-[var(--color-bg)]/50 shrink-0">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)] pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search icons, screens, or actions..."
              aria-label="Search icon guide"
              className="w-full pl-8 pr-3 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {filteredByArea.length === 0 ? (
            <p className="text-xs text-center text-[var(--color-ink-soft)] py-8">
              No icons matched &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filteredByArea.map(({ area, items }) => (
              <section key={area.id} className="space-y-2">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-accent)]">
                    {area.title}
                  </h3>
                  <p className="text-[11px] text-[var(--color-ink-soft)]">{area.description}</p>
                </div>
                <div className="space-y-1.5">
                  {items.map((entry) => {
                    const IconComp = SYMBOL_MAP[entry.iconName]
                    const expanded = Boolean(expandedIds[entry.id])
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => toggleExpand(entry.id)}
                        aria-expanded={expanded}
                        className="w-full text-left p-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)]/60 transition-colors"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="w-8 h-8 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-center text-[var(--color-accent)] shrink-0">
                            <IconComp size={16} />
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[var(--color-ink)]">
                                {entry.label}
                              </span>
                              <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
                                {expanded ? 'Less' : 'More'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--color-ink-soft)] mt-0.5 leading-snug">
                              {entry.meaning}
                            </p>
                            <p className="text-[10px] font-semibold text-[var(--color-accent)]/90 mt-1">
                              Where: {entry.where}
                            </p>
                            {expanded && (
                              <div className="mt-2 pt-2 border-t border-[var(--color-line)] text-[11px] text-[var(--color-ink)] leading-relaxed">
                                {entry.details}
                              </div>
                            )}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        <footer className="px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2 shrink-0">
          {onOpenTermsPrivacy ? (
            <button
              type="button"
              onClick={onOpenTermsPrivacy}
              className="text-xs font-bold text-[var(--color-accent)] hover:underline"
            >
              Terms and Privacy
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold active:scale-95"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  )
}
