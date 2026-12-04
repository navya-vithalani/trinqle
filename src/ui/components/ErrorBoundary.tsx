import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

interface Props {
  children: ReactNode
  compact?: boolean
  fallbackLabel?: string
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by Trinqle ErrorBoundary:', error, errorInfo)
  }

  private handleRecover = () => {
    if (this.props.compact) {
      this.setState({ hasError: false, error: null })
      return
    }
    window.location.reload()
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          className={
            this.props.compact
              ? 'p-4 flex items-center justify-center'
              : 'min-h-screen bg-[var(--color-bg)] flex items-center justify-center p-4'
          }
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-5 shadow-xl text-center space-y-3">
            <div className="w-11 h-11 mx-auto rounded-full bg-[var(--color-danger)]/15 text-[var(--color-danger)] flex items-center justify-center">
              <AlertCircle size={22} />
            </div>

            <div className="space-y-1">
              <h2 className="font-bold text-sm text-[var(--color-ink)]">
                {this.props.fallbackLabel || 'Something went wrong'}
              </h2>
              <p className="text-xs text-[var(--color-ink-soft)]">
                An unexpected error occurred while rendering this section.
              </p>
            </div>

            {this.state.error && (
              <pre className="p-2.5 bg-[var(--color-bg)] border border-[var(--color-line)] rounded-lg text-[10px] text-left text-[var(--color-ink)] overflow-x-auto max-h-28">
                {this.state.error.message}
              </pre>
            )}

            <button
              type="button"
              onClick={this.handleRecover}
              className="w-full py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs flex items-center justify-center space-x-2 active:scale-95 shadow-sm sticker-button"
            >
              <RefreshCw size={14} />
              <span>{this.props.compact ? 'Retry Section' : 'Reload App'}</span>
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
