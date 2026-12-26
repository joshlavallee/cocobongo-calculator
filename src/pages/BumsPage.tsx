import { useQuery } from '@tanstack/react-query'
import { bumsQuery } from '../api/queries.ts'
import { BumBadge, BumCards, goodGames } from '../components/Bums.tsx'
import styles from '../components/Bums.module.css'
import { REDEMPTION, worstFirst } from '../lib/bums.ts'
import { weekFromNumber, weekLabel } from '../lib/season.ts'
import { useBums } from '../state/bums.tsx'
import ui from '../ui.module.css'

/** Who to stay away from, ours first. */
export default function BumsPage() {
  const { isError } = useQuery(bumsQuery)
  const bums = useBums()
  const all = bums ? [...bums.byId.values()].sort(worstFirst) : []
  const current = all.filter(({ status }) => status !== 'clear')
  const ours = current.filter(({ isOurs }) => isOurs)
  const others = current.filter(({ isOurs }) => !isOurs)
  const cleared = all.filter(({ status }) => status === 'clear')
  return (
    <div className={ui.stack}>
      <div className={ui.between}>
        <div>
          <h2>Bums & Bans</h2>
          <p className={ui.muted}>Players who blew a chance they should have taken, in any game this season. Bad throws and good defence don't count.</p>
        </div>
        <a href="#/playbook/bums">What counts</a>
      </div>
      <dl className={`${ui.card} ${styles.rules}`}>
        <div><dt><BumBadge status="bum" isOurs burnedUs={false} /></dt><dd>Wasted one chance. It takes {goodGames(REDEMPTION.bum)} to clear, meaning one with a touchdown.</dd></div>
        <div><dt><BumBadge status="banned" isOurs burnedUs={false} /></dt><dd>Did it again before making up for it. Don't pick them. It takes {goodGames(REDEMPTION.banned)} to lift the ban.</dd></div>
        <div><dt>Solid or outline</dt><dd>Solid is a player we've picked this season. An outline is anyone else.</dd></div>
        <div><dt>💸 Burned us</dt><dd>It cost us a pick.</dd></div>
      </dl>
      {isError && !bums && <p role="alert" className={ui.warn}>The plays couldn't be loaded, so nobody is labelled. Reload to try again.</p>}
      {!bums && !isError && <p role="status" className={ui.muted}>Loading plays…</p>}
      {bums && (
        <>
          <section className={ui.tight} aria-label="Our picks">
            <h3>Our picks</h3>
            {ours.length === 0 ? <p>None of the players we've picked are bums right now.</p> : <BumCards standings={ours} season={bums.season} />}
            {current.length > 0 && all.every(({ burns }) => burns.length === 0) && <p className={ui.muted}>Nobody has cost us a pick this way yet this season.</p>}
            {cleared.length > 0 && <p className={ui.muted}>💸 Burned us, but cleared since: {cleared.map(({ player, burns }) => `${player.name} (${burns.map(({ week }) => weekLabel(weekFromNumber(bums.season, week))).join(', ')})`).join(', ')}.</p>}
          </section>
          {(['banned', 'bum'] as const).map((status) => {
            const standings = others.filter((standing) => standing.status === status)
            return standings.length > 0 && (
              <section key={status} className={ui.tight} aria-label={status === 'banned' ? 'Banned around the league' : 'Bums around the league'}>
                <h3>{status === 'banned' ? 'Banned' : 'Bums'} around the league <span className={ui.muted}>{standings.length}</span></h3>
                <BumCards standings={standings} season={bums.season} />
              </section>
            )
          })}
          <p className={ui.muted}>Drops are charted by hand, through {weekLabel(weekFromNumber(bums.season, bums.chartedThrough))} so far. Later ones show up a few days after the game.</p>
        </>
      )}
    </div>
  )
}
