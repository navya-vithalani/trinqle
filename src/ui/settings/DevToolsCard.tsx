import React, { useState } from 'react'
import { Database, AlertCircle, RefreshCw } from 'lucide-react'
import { importFormPack } from '../../data/formPack/importer'
import analyticPackRaw from '../../content/analytic-form-pack.json'
import type { FormPack } from '../../data/types'

interface DevToolsCardProps {
  onDataReloaded: () => void
  showToast: (msg: string) => void
}

export const DevToolsCard: React.FC<DevToolsCardProps> = ({
  onDataReloaded,
  showToast,
}) => {
  const [isGeneratingDemo, setIsGeneratingDemo] = useState(false)
  const [demoSeedInput, setDemoSeedInput] = useState('')
  const [demoAlert, setDemoAlert] = useState<string | null>(null)

  const handleGenerateDemoData = async () => {
    setIsGeneratingDemo(true)
    setDemoAlert(null)
    try {
      const { generateDemoData } = await import('../../tools/demoData')
      const parsedSeed = demoSeedInput.trim() ? Number(demoSeedInput.trim()) : undefined
      const stats = await generateDemoData(undefined, {
        seed: parsedSeed && Number.isFinite(parsedSeed) ? parsedSeed : undefined,
      })
      showToast(
        `Seeded ${stats.chaptersCount} chapters, ${stats.daysCount} days, ${stats.cyclesCount} cycles (seed ${stats.seed})!`
      )
      setTimeout(() => window.location.reload(), 1200)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to generate demo data'
      setDemoAlert(msg)
      showToast(msg)
    } finally {
      setIsGeneratingDemo(false)
    }
  }

  const handleLoadAnalyticPack = async () => {
    setDemoAlert(null)
    try {
      await importFormPack(analyticPackRaw as unknown as FormPack, 'replace')
      showToast('Loaded Analytic Habits & Metrics pack')
      onDataReloaded()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load analytic pack'
      setDemoAlert(msg)
      showToast(msg)
    }
  }

  return (
    <div className="sticker-card p-4 space-y-3 border-[var(--color-accent2)]/40 bg-[var(--color-accent2)]/10">
      <div className="flex items-center space-x-2 text-xs font-bold text-[var(--color-ink)]">
        <Database size={16} className="text-[var(--color-accent2)]" />
        <span>Developer tools</span>
      </div>
      <p className="text-xs text-[var(--color-ink-soft)]">
        Form-driven generator: reads your active form to seed 2 closed chapters with frozen insights & photos, 1 open chapter, cycles, and planted effects.
      </p>
      {demoAlert && (
        <div className="p-2.5 rounded-xl bg-[var(--color-warn)]/15 border border-[var(--color-warn)]/40 text-xs text-[var(--color-warn)] flex items-center gap-2">
          <AlertCircle size={14} className="shrink-0" />
          <span>{demoAlert}</span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <input
          type="number"
          value={demoSeedInput}
          onChange={(e) => setDemoSeedInput(e.target.value)}
          placeholder="Random seed (optional)"
          className="flex-1 p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
        />
        <button
          type="button"
          onClick={handleLoadAnalyticPack}
          className="py-2 px-3 rounded-[var(--radius-pill)] border border-[var(--color-accent2)]/50 bg-[var(--color-surface)] text-[var(--color-accent2)] font-semibold text-xs active:scale-95 shrink-0"
        >
          Load Analytic Form
        </button>
      </div>
      <button
        type="button"
        disabled={isGeneratingDemo}
        onClick={handleGenerateDemoData}
        className="w-full py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent2)] text-[var(--color-on-accent,white)] font-bold text-xs sticker-button flex items-center justify-center space-x-2 disabled:opacity-50 active:scale-95"
      >
        <RefreshCw size={14} className={isGeneratingDemo ? 'animate-spin' : ''} />
        <span>{isGeneratingDemo ? 'Seeding Data...' : 'Generate Demo Data (Current Form)'}</span>
      </button>
    </div>
  )
}
