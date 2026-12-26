import { Suspense, lazy } from 'react'
import { Entrance } from './components/Entrance.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { LookMenu, LookPicker } from './components/LookPicker.tsx'
import { MenuDrawer } from './components/MenuDrawer.tsx'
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
const PlaybookPage = lazy(() => import('./pages/PlaybookPage.tsx'))

const NAVIGATION = [
  { page: 'week', label: 'This Week', href: '#/' },
  { page: 'research', label: 'Research', href: '#/research' },
  { page: 'stats', label: 'Insight', href: '#/stats' },
  { page: 'tickets', label: 'Past Tickets', href: '#/tickets' },
  { page: 'personal', label: 'Personal Plops', href: '#/personal' },
  { page: 'bums', label: 'Bums & Bans', href: '#/bums' },
  { page: 'group', label: 'Group', href: '#/group' },
  { page: 'playbook', label: 'Playbook', href: '#/playbook' },
  { page: 'bot', label: 'Our Bot', href: '#/bot' },
  { page: 'model', label: 'Our Model', href: '#/model' },
] as const

function jiggle(peach: Element) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const poses = ['none', 'scale(1.22, 0.8)', 'scale(0.84, 1.2) rotate(-9deg)', 'scale(1.12, 0.9) rotate(7deg)', 'scale(0.95, 1.06) rotate(-4deg)', 'scale(1.03, 0.98) rotate(2deg)', 'none']
  peach.animate({ transform: poses }, { duration: 620, easing: 'ease-out' })
}

export function App() {
  const route = useRoute()
  const links = NAVIGATION.map(({ page, label, href }) => (
    <a key={page} href={href} aria-current={route.page === page ? 'page' : undefined}>
      {label}
    </a>
  ))
  return (
    <>
      <Entrance />
      <header className={styles.header}>
        <div className={styles.bar}>
          <h1 className={styles.logo}>
            <a href="#/" aria-label="Coco Bongo Calculator: go to This Week" onClick={({ currentTarget }) => jiggle(currentTarget)}>🍑</a>
          </h1>
          <nav className={styles.nav} aria-label="Main">
            {links}
          </nav>
          <div className={styles.theme}>
            <span className={styles.look}><LookMenu /></span>
            <ThemeToggle />
          </div>
          <div className={styles.menu}>
            <MenuDrawer><nav aria-label="Main">{links}</nav><LookPicker /></MenuDrawer>
          </div>
        </div>
      </header>
      <main className={styles.main}>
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
    case 'bot':
      return <BotPage />
    case 'model':
      return <ModelPage />
    case 'playbook':
      return <PlaybookPage section={route.section} />
  }
}
