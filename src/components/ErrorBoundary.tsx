import { Component, type ReactNode } from 'react'
import { QueryErrorResetBoundary } from '@tanstack/react-query'
import ui from '../ui.module.css'

interface BoundaryProps {
  children: ReactNode
  onReset: () => void
}

class Boundary extends Component<BoundaryProps, { error: Error | null }> {
  override state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <section className={`${ui.card} ${ui.stack}`} role="alert">
        <h2>This page couldn't load</h2>
        <p>{error.message}</p>
        <div>
          <button
            type="button"
            className={ui.primary}
            onClick={() => {
              this.props.onReset()
              this.setState({ error: null })
            }}
          >
            Try again
          </button>
        </div>
      </section>
    )
  }
}

export function ErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => <Boundary onReset={reset}>{children}</Boundary>}
    </QueryErrorResetBoundary>
  )
}
