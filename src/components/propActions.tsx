import type { Prop } from '../lib/model/candidates.ts'
import { toggleSlipLeg, type SlipLeg } from '../state/slip.ts'
import ui from '../ui.module.css'

export function toSlipLeg({ game, player, opponent, market, mean }: Prop, line: number): SlipLeg {
  return {
    season: game.season, seasonType: game.seasonType, week: game.week,
    playerId: player.id, playerName: player.name, position: player.position,
    teamAbbreviation: player.team, opponentAbbreviation: opponent.abbreviation,
    eventId: game.id, kickoff: game.kickoff, market, line, mean,
  }
}

export const toggleProp = (prop: Prop, line: number) => toggleSlipLeg(toSlipLeg(prop, line))

export function InjuryTag({ status }: { status: string }) {
  return <span className={`${ui.tag} ${ui.warn}`}>{status}</span>
}
