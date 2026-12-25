import { useQuery } from '@tanstack/react-query'
import { bumsQuery } from '../api/queries.ts'
import { CARRIES_NEEDED, playText, REDEMPTION, strikeWeek, VERDICTS, worstFirst, type Evidence, type Standing } from '../lib/bums.ts'
import { CLOSE_CARRY, PLAY_KINDS } from '../lib/keyPlays.ts'
import { weekFromNumber, weekLabel } from '../lib/season.ts'
import { useBums } from '../state/bums.tsx'
import type { Leg } from '../types.ts'
import { ChartTitle } from './ChartTitle.tsx'
import styles from './Bums.module.css'
import ui from '../ui.module.css'

const goodGames = (count: number) => `${count} good ${count === 1 ? 'game' : 'games'}`

interface BumBadgeProps {
  status: 'bum' | 'banned'
  /** One of our picks this season: a solid label instead of an outline. */
  isOurs: boolean
  burnedUs: boolean
  title?: string | undefined
}

/** Orange for a bum, red for a ban. */
export function BumBadge({ status, isOurs, burnedUs, title }: BumBadgeProps) {
  return (
    <span className={styles.badge} data-status={status} data-ours={isOurs} title={title}>
      <span aria-hidden="true">{status === 'banned' ? '🚔' : '🍑'}</span> {status === 'banned' ? 'BANNED' : 'BUM'}
      {isOurs && <span className="visually-hidden">, one of our picks</span>}
      {burnedUs && <> <span aria-hidden="true">💸</span><span className="visually-hidden">, burned us</span></>}
    </span>
  )
}

/** The label beside a name. Nothing for players in the clear. */
export function BumTag({ playerId }: { playerId: string | null }) {
  const bums = useBums()
  const standing = playerId === null ? undefined : bums?.byId.get(playerId)
  if (!bums || !standing || standing.status === 'clear') return null
  const { status, strikes, toGo, isOurs, burns } = standing
  const title = `${strikes.map((strike) => `${weekLabel(weekFromNumber(bums.season, strike.week))}: ${strike.reasons.join(', ')}`).join('. ')}. ${goodGames(toGo)} to clear.`
  return <BumBadge status={status} isOurs={isOurs} burnedUs={burns.length > 0} title={title} />
}

/** Why a player is a bum, for places with room to say it. */
export function BumReason({ playerId }: { playerId: string }) {
  const bums = useBums()
  const standing = bums?.byId.get(playerId)
  if (!bums || !standing || standing.status === 'clear') return null
  return (
    <div className={styles.callout} data-status={standing.status}>
      <BumTag playerId={playerId} />
      <Strikes standing={standing} season={bums.season} />
    </div>
  )
}

function Strikes({ standing: { strikes, toGo, status }, season }: { standing: Standing; season: number }) {
  return (
    <>
      <ul>{strikes.map((strike) => <li key={strike.week}><b>{strike.reasons.join('. ')}</b> <small>{strikeWeek(season, strike)}{strike.burnedUs && ' · 💸 burned us'}</small></li>)}</ul>
      <small>{status === 'banned' ? `${goodGames(toGo)} to be unbanned.` : `${goodGames(toGo)} to clear.`}</small>
    </>
  )
}

/** The bums and banned players in one game, whichever prop is showing. */
export function BumsInGame({ players }: { players: { id: string; name: string; team: string }[] }) {
  const bums = useBums()
  const found = players.filter(({ id }) => (bums?.byId.get(id)?.status ?? 'clear') !== 'clear')
  if (found.length === 0) return null
  return (
    <div className={ui.tight}>
      <h3>Bums in this game</h3>
      <ul className={styles.cards}>
        {found.map(({ id, name, team }) => <li key={id} className={ui.tight}><b>{name} <small>{team}</small></b><BumReason playerId={id} /></li>)}
      </ul>
    </div>
  )
}

/** Under a missed pick: the chances the player had, and whose fault each one was. */
export function MissEvidence({ leg }: { leg: Leg }) {
  const evidence = useBums()?.evidence.get(leg.id)
  if (!evidence) return null
  const { reasons, plays, isCharted }: Evidence = evidence
  return (
    <div className={styles.evidence}>
      {reasons.length > 0 && <p className={styles.verdict}><span aria-hidden="true">🍑💸</span> Should have hit: {reasons.join('. ')}</p>}
      <ul>
        {plays.map((play, index) => <li key={index}>{playText(play)}</li>)}
      </ul>
      {reasons.length === 0 && <small>{isCharted ? 'Not enough to blame the player.' : 'Drops for this week are still being charted.'}</small>}
    </div>
  )
}

/** Top of Past Tickets: who to stay away from, ours first. */
export function BumsSection() {
  const { isError } = useQuery(bumsQuery)
  const bums = useBums()
  const all = bums ? [...bums.byId.values()].sort(worstFirst) : []
  const current = all.filter(({ status }) => status !== 'clear')
  const ours = current.filter(({ isOurs }) => isOurs)
  const others = current.filter(({ isOurs }) => !isOurs)
  const cleared = all.filter(({ status }) => status === 'clear')
  return (
    <section className={`${ui.card} ${ui.stack}`} aria-label="Bums">
      <div className={ui.tight}>
        <ChartTitle lesson="bums">🍑 BUMS</ChartTitle>
        <p className={ui.muted}>Players who blew a chance they should have taken, in any game this season. Bad throws and good defence don't count.</p>
        <dl className={styles.rules}>
          <div><dt><BumBadge status="bum" isOurs burnedUs={false} /></dt><dd>Wasted one chance. It takes {goodGames(REDEMPTION.bum)} to clear, meaning one with a touchdown.</dd></div>
          <div><dt><BumBadge status="banned" isOurs burnedUs={false} /></dt><dd>Did it again before making up for it. Don't pick them. It takes {goodGames(REDEMPTION.banned)} to lift the ban.</dd></div>
          <div><dt>Solid or outline</dt><dd>Solid is a player we've picked this season. An outline is anyone else.</dd></div>
          <div><dt>💸 Burned us</dt><dd>It cost us a pick.</dd></div>
        </dl>
      </div>
      {isError && !bums && <p role="alert" className={ui.warn}>The plays couldn't be loaded, so nobody is labelled. Reload to try again.</p>}
      {!bums && !isError && <p role="status" className={ui.muted}>Loading plays…</p>}
      {bums && (
        <>
          <div className={ui.tight}>
            <h4>Our picks</h4>
            {ours.length === 0 ? <p>None of the players we've picked are bums right now.</p> : <BumCards standings={ours} season={bums.season} />}
            {current.length > 0 && all.every(({ burns }) => burns.length === 0) && <p className={ui.muted}>Nobody has cost us a pick this way yet this season.</p>}
            {cleared.length > 0 && <p className={ui.muted}>💸 Burned us, but cleared since: {cleared.map(({ player, burns }) => `${player.name} (${burns.map(({ week }) => weekLabel(weekFromNumber(bums.season, week))).join(', ')})`).join(', ')}.</p>}
          </div>
          {others.length > 0 && (
            <details>
              <summary><b>Around the league</b> <span className={ui.muted}>{others.filter(({ status }) => status === 'banned').length} banned, {others.filter(({ status }) => status === 'bum').length} bums</span></summary>
              <BumCards standings={others} season={bums.season} />
            </details>
          )}
          <p className={ui.muted}>Drops are charted by hand, through {weekLabel(weekFromNumber(bums.season, bums.chartedThrough))} so far. Later ones show up a few days after the game.</p>
        </>
      )}
    </section>
  )
}

function BumCards({ standings, season }: { standings: Standing[]; season: number }) {
  return (
    <ul className={styles.cards}>
      {standings.map((standing) => (
        <li key={standing.player.id} className={styles.callout} data-status={standing.status}>
          <div className={ui.between}><b>{standing.player.name} <small>{standing.player.position} · {standing.player.team}</small></b><BumTag playerId={standing.player.id} /></div>
          <Strikes standing={standing} season={season} />
        </li>
      ))}
    </ul>
  )
}

/** For the Playbook: what counts, with how often each has happened this season. */
export function VerdictTable() {
  const { data } = useQuery(bumsQuery)
  const games = data?.players.flatMap((player) => player.games.filter(({ season }) => season === data.season)) ?? []
  const counts = new Map(PLAY_KINDS.map((kind) => [kind, kind === 'stuffed'
    ? games.filter(({ touchdowns, plays }) => touchdowns === 0 && plays.filter((play) => play.kind === kind).length >= CARRIES_NEEDED).length
    : games.reduce((sum, { plays }) => sum + plays.filter((play) => play.kind === kind && (kind !== 'drop' || play.endZone)).length, 0)]))
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it
    <div className={ui.scroll} tabIndex={0} role="region" aria-label="What makes a bum">
      <table className={styles.verdicts}>
        <thead><tr><th scope="col">What happened</th><th scope="col">Counts?</th>{data && <th scope="col">This season</th>}</tr></thead>
        <tbody>
          {PLAY_KINDS.map((kind) => {
            const { label, isFault, why } = VERDICTS[kind]
            return (
              <tr key={kind}>
                <th scope="row">{label}<small>{why}</small></th>
                <td className={isFault ? ui.warn : ui.muted}><b>{isFault ? 'Yes' : 'No'}</b></td>
                {data && <td>{counts.get(kind)}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className={ui.muted}>Everything here is for games without a touchdown. Carries are counted in games with {CARRIES_NEEDED} or more from inside the {CLOSE_CARRY}.</p>
    </div>
  )
}
