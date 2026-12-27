import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bumsQuery } from '../api/queries.ts'
import { CARRIES_NEEDED, playText, strikeWeek, VERDICTS, worstFirst, type Evidence, type Standing, type Verdicts } from '../lib/bums.ts'
import { exitText } from '../lib/exits.ts'
import { MISS_REASONS, missExplanation, missReason } from '../lib/misses.ts'
import { CLOSE_CARRY, PLAY_KINDS } from '../lib/keyPlays.ts'
import { useBums } from '../state/bums.tsx'
import type { Leg } from '../types.ts'
import { Tip, type TipMode } from './Tip.tsx'
import styles from './Bums.module.css'
import ui from '../ui.module.css'

export const goodGames = (count: number) => `${count} good ${count === 1 ? 'game' : 'games'}`

interface BumBadgeProps {
  status: 'bum' | 'banned'
  /** One of our picks this season: a solid label instead of an outline. */
  isOurs: boolean
  burnedUs: boolean
  /** What it means for this player. Without it, the label explains nothing. */
  text?: ReactNode
  tip?: TipMode | undefined
}

/** Orange for a bum, red for a ban. */
export function BumBadge({ status, isOurs, burnedUs, text, tip = 'own' }: BumBadgeProps) {
  return (
    <Tip className={styles.badge} mode={text ? tip : 'none'} text={text} data-status={status} data-ours={isOurs}>
      <span aria-hidden="true">{status === 'banned' ? '🚔' : '🍑'}</span> {status === 'banned' ? 'BANNED' : 'BUM'}
      {isOurs && <span className="visually-hidden">, one of our picks</span>}
      {burnedUs && <> <span aria-hidden="true">💸</span><span className="visually-hidden">, burned us</span></>}
    </Tip>
  )
}

/** The label beside a name. Nothing for players in the clear. */
export function BumTag({ playerId, tip }: { playerId: string | null; tip?: TipMode }) {
  const bums = useBums()
  const standing = playerId === null ? undefined : bums?.byId.get(playerId)
  if (!bums || !standing || standing.status === 'clear') return null
  const { status, isOurs, burns } = standing
  const text = (
    <>
      <b>{status === 'banned' ? "Banned: wasted another chance before making up for the first" : 'Bum: wasted a real chance'}</b>
      <Strikes standing={standing} season={bums.season} />
      {isOurs && <small>One of our picks this season.</small>}
    </>
  )
  return <BumBadge status={status} isOurs={isOurs} burnedUs={burns.length > 0} text={text} tip={tip} />
}

/** Why a player is a bum, for places with room to say it. */
export function BumReason({ playerId }: { playerId: string }) {
  const bums = useBums()
  const standing = bums?.byId.get(playerId)
  if (!bums || !standing || standing.status === 'clear') return null
  return (
    <div className={styles.callout} data-status={standing.status}>
      <BumTag playerId={playerId} tip="none" />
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
export function BumsInGame({ players }: { players: { id: string }[] }) {
  const bums = useBums()
  const found = players.flatMap(({ id }) => { const standing = bums?.byId.get(id); return standing && standing.status !== 'clear' ? [standing] : [] }).sort(worstFirst)
  if (!bums || found.length === 0) return null
  return (
    <div className={ui.tight}>
      <h3>Bums & Bans in this game</h3>
      <BumCards standings={found} season={bums.season} />
    </div>
  )
}

/** Under a refund: the injury that caused it. Nothing when the player never got on the field. */
export function RefundReason({ leg }: { leg: Leg }) {
  const exit = useBums()?.exits.get(leg.id)
  return <p className={ui.muted}>{exit ? `Refunded: out before halftime. ${exitText(exit)}` : "Refunded: didn't play."}</p>
}

/** Under a missed pick: whether the player was hurt, the chances they had, and whose fault each one was. */
export function MissEvidence({ leg }: { leg: Leg }) {
  const bums = useBums()
  const exit = bums?.exits.get(leg.id)
  const evidence = bums?.evidence.get(leg.id)
  return (
    <>
      {bums && <MissTag leg={leg} verdicts={bums} />}
      {exit && <p className={styles.hurt}><span aria-hidden="true">🤕</span> {exitText(exit)}</p>}
      {evidence && <Plays evidence={evidence} />}
    </>
  )
}

function MissTag({ leg, verdicts }: { leg: Leg; verdicts: Verdicts }) {
  const reason = missReason(leg, verdicts)
  // Nothing to say about the pick yet, and the result is already beside it.
  if (reason === 'waiting') return null
  const { label, isLuck } = MISS_REASONS[reason]
  return <Tip className={styles.reason} data-luck={isLuck} text={<><b>{label}</b>{missExplanation(leg, reason).map((line) => <span key={line}>{line}</span>)}</>}>{label}</Tip>
}

function Plays({ evidence }: { evidence: Evidence }) {
  const { reasons, plays, isCharted } = evidence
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

export function BumCards({ standings, season }: { standings: Standing[]; season: number }) {
  return (
    <ul className={styles.cards}>
      {standings.map((standing) => (
        <li key={standing.player.id} className={styles.callout} data-status={standing.status}>
          <div className={ui.between}><b>{standing.player.name} <small>{standing.player.position} · {standing.player.team}</small></b><BumTag playerId={standing.player.id} tip="none" /></div>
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
