import propStyles from './props.module.css'
import ui from '../ui.module.css'

export const HELP_PAGES = [
  { page: 'playbook', label: 'Playbook', href: '#/playbook' },
  { page: 'prices', label: 'Price Checker', href: '#/prices' },
  { page: 'bot', label: 'Our Bot', href: '#/bot' },
  { page: 'model', label: 'Our Model', href: '#/model' },
] as const

/** The pages under Help. */
export function HelpTabs({ page }: { page: (typeof HELP_PAGES)[number]['page'] }) {
  return (
    <nav className={ui.row} aria-label="Help" style={{ marginBottom: '1.1rem' }}>
      {HELP_PAGES.map((entry) => <a key={entry.page} href={entry.href} className={`${propStyles.chip} ${propStyles.tab}`} aria-current={entry.page === page ? 'page' : undefined}>{entry.label}</a>)}
    </nav>
  )
}
