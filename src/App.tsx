import { Suspense, lazy } from 'react'
import { useQuery } from '@tanstack/react-query'
import { newTicketsQuery } from './api/queries.ts'
import { Entrance } from './components/Entrance.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { HELP_PAGES, HelpTabs } from './components/HelpTabs.tsx'
import { Offline } from './components/Offline.tsx'
import { OddsToggle } from './components/OddsToggle.tsx'
import { LookMenu, LookPicker } from './components/LookPicker.tsx'
import { MenuDrawer } from './components/MenuDrawer.tsx'
import { PeachToggle } from './components/PeachToggle.tsx'
import { ThemeToggle } from './components/ThemeToggle.tsx'
import { WeekPage } from './pages/WeekPage.tsx'
import { BumsProvider } from './state/bums.tsx'
import { useAutoGrade } from './state/useAutoGrade.ts'
import { useRoute, type Route } from './state/route.ts'
import styles from './App.module.css'
import ui from './ui.module.css'

const TicketsPage = lazy(() => import('./pages/TicketsPage.tsx'))
const StatsPage = lazy(() => import('./pages/StatsPage.tsx'))
const ResearchPage = lazy(() => import('./pages/ResearchPage.tsx'))
const PersonalPage = lazy(() => import('./pages/PersonalPage.tsx'))
const BumsPage = lazy(() => import('./pages/BumsPage.tsx'))
const GroupPage = lazy(() => import('./pages/GroupPage.tsx'))
const BotPage = lazy(() => import('./pages/BotPage.tsx'))
const ModelPage = lazy(() => import('./pages/ModelPage.tsx'))
const PricesPage = lazy(() => import('./pages/PricesPage.tsx'))
const PlaybookPage = lazy(() => import('./pages/PlaybookPage.tsx'))

const NAVIGATION = [
  { page: 'week', label: 'This Week', href: '#/' },
  { page: 'research', label: 'Research', href: '#/research' },
  { page: 'stats', label: 'Insight', href: '#/stats' },
  { page: 'tickets', label: 'Our Tickets', href: '#/tickets' },
  { page: 'personal', label: 'Personal Plops', href: '#/personal' },
  { page: 'bums', label: 'Bums & Bans', href: '#/bums' },
  { page: 'group', label: 'Group', href: '#/group' },
  { page: 'help', label: 'Help', href: '#/playbook' },
] as const

export function App() {
  const route = useRoute()
  const links = NAVIGATION.map(({ page, label, href }) => (
    <a key={page} href={href} aria-current={route.page === page || (page === 'help' && HELP_PAGES.some((entry) => entry.page === route.page)) ? 'page' : undefined}>
      {label}
    </a>
  ))
  return (
    <>
      <Entrance />
      <header className={styles.header}>
        <div className={styles.bar}>
          <h1 className={styles.name}>Coco Bongo Calculator</h1>
          <PeachToggle />
          <nav className={styles.nav} aria-label="Main">
            {links}
          </nav>
          <div className={styles.theme}>
            <OddsToggle />
            <span className={styles.look}><LookMenu /></span>
            <ThemeToggle />
          </div>
          <div className={styles.menu}>
            <MenuDrawer><nav aria-label="Main">{links}</nav><LookPicker /></MenuDrawer>
          </div>
        </div>
      </header>
      <main className={styles.main}>
        <Offline />
        <ErrorBoundary key={route.page}>
          <Suspense fallback={<p className={ui.muted}>Loading…</p>}>
            <AutoGrade />
            <BumsProvider><Page route={route} /></BumsProvider>
          </Suspense>
        </ErrorBoundary>
      </main>
    </>
  )
}

/** Keeps tickets and results up to date on every page. */
function AutoGrade() {
  useAutoGrade()
  useQuery(newTicketsQuery)
  return null
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case 'week':
      return <WeekPage />
    case 'tickets':
      return <TicketsPage />
    case 'personal':
      return <PersonalPage memberId={route.section} />
    case 'bums':
      return <BumsPage />
    case 'stats':
      return <StatsPage />
    case 'research':
      return <ResearchPage />
    case 'group':
      return <GroupPage />
    case 'prices':
      return <><HelpTabs page="prices" /><PricesPage /></>
    case 'bot':
      return <><HelpTabs page="bot" /><BotPage section={route.section} /></>
    case 'model':
      return <><HelpTabs page="model" /><ModelPage /></>
    case 'playbook':
      return <><HelpTabs page="playbook" /><PlaybookPage section={route.section} /></>
  }
}
