import { Suspense, lazy } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { ThemeToggle } from './components/ThemeToggle.tsx'
import { WeekPage } from './pages/WeekPage.tsx'
import { useAutoGrade } from './state/useAutoGrade.ts'
import { useRoute, type Route } from './state/route.ts'
import styles from './App.module.css'
import ui from './ui.module.css'

const TicketsPage = lazy(() => import('./pages/TicketsPage.tsx'))
const StatsPage = lazy(() => import('./pages/StatsPage.tsx'))
const ResearchPage = lazy(() => import('./pages/ResearchPage.tsx'))
const GroupPage = lazy(() => import('./pages/GroupPage.tsx'))
const SharedTicketPage = lazy(() => import('./pages/SharedTicketPage.tsx'))

const NAVIGATION = [
  { page: 'week', label: 'Games', href: '#/' },
  { page: 'tickets', label: 'Tickets', href: '#/tickets' },
  { page: 'stats', label: 'Insights', href: '#/stats' },
  { page: 'research', label: 'Research', href: '#/research' },
  { page: 'group', label: 'Group', href: '#/group' },
] as const

export function App() {
  const route = useRoute()
  return (
    <>
      <header className={styles.header}>
        <div className={styles.bar}>
          <h1 className={styles.logo}>
            <span aria-hidden="true">🍑</span>
            <span>Coco Bongo Calculator</span>
          </h1>
          <nav className={styles.nav} aria-label="Main">
            {NAVIGATION.map(({ page, label, href }) => (
              <a key={page} href={href} aria-current={route.page === page ? 'page' : undefined}>
                {label}
              </a>
            ))}
          </nav>
          <div className={styles.theme}>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className={styles.main}>
        <ErrorBoundary key={route.page}>
          <Suspense fallback={<p className={ui.muted}>Loading…</p>}>
            <AutoGrade />
            <Page route={route} />
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className={styles.footer}>
        Percentages are estimates from past games, not guarantees. Most parlays lose, so only bet
        what you can afford to lose. Player history from nflverse, games and lines from ESPN, weather from Open-Meteo.
      </footer>
    </>
  )
}

/** Keeps results up to date on every page. */
function AutoGrade() {
  useAutoGrade()
  return null
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case 'week':
      return <WeekPage />
    case 'tickets':
      return <TicketsPage />
    case 'stats':
      return <StatsPage />
    case 'research':
      return <ResearchPage />
    case 'group':
      return <GroupPage />
    case 'share':
      return <SharedTicketPage key={route.payload} payload={route.payload} />
  }
}
