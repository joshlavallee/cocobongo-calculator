import { shortStatus, statusMeaning } from '../lib/describe.ts'
import { Tip } from './Tip.tsx'
import ui from '../ui.module.css'

/** One or two letters beside a name. The explanation, and screen readers, give the whole word. */
export function InjuryTag({ status }: { status: string }) {
  const short = shortStatus(status)
  return short && (
    <Tip className={`${ui.tag} ${ui.warn} ${ui.badge}`} text={<><b>{status}</b><span>{statusMeaning(status)}</span></>}>
      <span aria-hidden="true">{short}</span><span className="visually-hidden">{status}</span>
    </Tip>
  )
}
