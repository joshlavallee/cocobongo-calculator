import { shortStatus } from '../lib/describe.ts'
import ui from '../ui.module.css'

/** One or two letters beside a name. Hovering, and screen readers, give the whole word. */
export function InjuryTag({ status }: { status: string }) {
  const short = shortStatus(status)
  return short && (
    <span className={`${ui.tag} ${ui.warn} ${ui.badge}`} title={status}>
      <span aria-hidden="true">{short}</span><span className="visually-hidden">{status}</span>
    </span>
  )
}
