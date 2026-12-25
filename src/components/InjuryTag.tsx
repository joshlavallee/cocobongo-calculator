import ui from '../ui.module.css'

export function InjuryTag({ status }: { status: string }) {
  return <span className={`${ui.tag} ${ui.warn}`}>{status}</span>
}
