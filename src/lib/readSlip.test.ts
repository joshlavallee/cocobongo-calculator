import { describe, expect, it } from 'vitest'
import type { NflData, PlayerHistory } from './model/nflFile.ts'
import { PAGE_BREAK, pricesMatchPayout, readSlip } from './readSlip.ts'

/* The text below is what the reader really saw in two bet365 screenshots, stray marks included. */
const YARDS_SLIP = `Sun 20 Dec 06:43 bet365
7) Reuse Selections (™ Share
© Antonio Williams: 40+ Rec Yards 2.05
Rec Yards
7+ ATL Falcons Sun Dec 20
WAS Commanders 12:00 PM
o Justice Hill: 30+ Rush Yards 3.50
Rush Yards
=» BAL Ravens Sun Dec 20
® PIT Steelers 12:00 PM
© Chuba Hubbard: 20+ Rec Yards 1.86 7
Rec Yards \\ td /
{4 CIN Bengals Sun Dec 20
CAR Panthers 12:00 PM
© Isaiah Likely: 60+ Rec Yards 2.40
Rec Yards
+ CLE Browns Sun Dec 20
ny NY Giants 12:00 PM
© Cameron Ward: 20+ Rush Yards 1.95
Rush Yards
IND Colts Sun Dec 20
@® TEN Titans 12:00 PM
O0 Jakobi Meyers: 4+ Receptions 2.05
Receptions
< JAX Jaguars Sun Dec 20
‘7 HOU Texans 12:00 PM
© Christian Watson: 6+ Receptions 2.30
Receptions
= MIA Dolphins Sun Dec 20
< GB Packers 12:00 PM
© Jordyn Tyson: 4+ Receptions 1.95
Receptions
+ NO Saints Sun Dec 20
* TB Buccaneers 12:00 PM
Wager To Return
$5.00 $2,893.04
Cash Out $4.75`

const TOUCHDOWN_SLIP = `Sun 20 Dec 15:09 bet365
v¥ Bhayshul Tuten +130
Anytime TD Scorer
Q4 02:00 1 2 Half 3 4 T [3
“t» JAX Jaguars 3 10 13 3 0 16
(J? HOU Texans o 3 3 7 0 10 /
(D)
\\ )
® Rico Dowdle +310
Anytime TD Scorer
OT 10:00 1 2 Half 3 4 OT TT J
<2» BAL Ravens 0 7 7 0 6 0 13
@ PIT Steelers 0 10 10 0 3 0 13
Wager To Return
$5.00 $47.15
Cash Out $58.67`

const person = (name: string, team: string) => ({ id: name, name, team, position: 'WR', logs: [{ season: 2026, week: 14, team }] }) as unknown as PlayerHistory
const ROSTER = [
  ['Antonio Williams', 'WSH'], ['Justice Hill', 'BAL'], ['Chuba Hubbard', 'CAR'], ['Isaiah Likely', 'NYG'], ['Cam Ward', 'TEN'], ['Jakobi Meyers', 'JAX'],
  ['Christian Watson', 'GB'], ['Jordyn Tyson', 'NO'], ['Bhayshul Tuten', 'JAX'], ['Rico Dowdle', 'PIT'], ['Charvarius Ward', 'SF'],
] as const
const league = (skip = '') => ({ season: 2026, throughWeek: 15, players: ROSTER.filter(([name]) => name !== skip).map(([name, team]) => person(name, team)) }) as unknown as NflData
const picks = (text: string, data = league()) => readSlip(text, data, 2026, 3).drafts.map(({ playerText, market, line, odds }) => [playerText, market, line, odds])

describe('real bet365 slips', () => {
  it('reads yardage and catch picks, matching nicknames by team', () => {
    expect(picks(YARDS_SLIP)).toEqual([
      ['Antonio Williams', 'recYds', 40, 105], ['Justice Hill', 'rushYds', 30, 250], ['Chuba Hubbard', 'recYds', 20, -116], ['Isaiah Likely', 'recYds', 60, 140],
      ['Cam Ward', 'rushYds', 20, -105], ['Jakobi Meyers', 'rec', 4, 105], ['Christian Watson', 'rec', 6, 130], ['Jordyn Tyson', 'rec', 4, -105],
    ])
  })
  it("finds a name even when the picture's spaces are off", () => {
    const names = ['Jakobi Meyers', 'Jako bi Meyers', "Ja'kobi Meyers", "Ja' kobi Meyers", 'JakobiMeyers']
    for (const name of names) expect(picks(`${name}: 4+ Receptions 2.05\nReceptions\nJAX Jaguars Sun Dec 20\nCLE Browns`)).toEqual([['Jakobi Meyers', 'rec', 4, 105]])
  })
  it('keeps a pick whose player is unknown, so it can be corrected', () => {
    expect(picks(YARDS_SLIP, league('Cam Ward'))[4]).toEqual(['Cameron Ward', 'rushYds', 20, -105])
    expect(picks(YARDS_SLIP, league('Cam Ward'))).toHaveLength(8)
  })
  it('ignores live scores under a touchdown pick', () => {
    expect(picks(TOUCHDOWN_SLIP)).toEqual([['Bhayshul Tuten', 'td', 1, 130], ['Rico Dowdle', 'td', 1, 310]])
  })
  it('takes the week from the dates on the slip', () => {
    const weekFrom = (text: string) => readSlip(text, league(), 2026, 3).week
    expect(weekFrom(YARDS_SLIP)).toEqual({ season: 2026, week: 15 })
    expect(weekFrom(TOUCHDOWN_SLIP)).toEqual({ season: 2026, week: 15 })
    expect(weekFrom('Sun 13 Dec 09:00\nMon Dec 21')).toEqual({ season: 2026, week: 15 })
    expect(weekFrom('Thu Sep 4')).toEqual({ season: 2025, week: 1 })
    expect(weekFrom('Sun Jan 4')).toEqual({ season: 2025, week: 18 })
    expect(weekFrom('Justice Hill 30+ rush yards')).toBeNull()
  })
  it('uses the payout to notice a missing pick', () => {
    const { drafts, stake, payout } = readSlip(YARDS_SLIP, league(), 2026, 3)
    const odds = drafts.map((draft) => draft.odds)
    expect([stake, payout]).toEqual([5, 2893.04])
    expect(pricesMatchPayout(odds, stake!, payout)).toBe(true)
    expect(pricesMatchPayout(odds.slice(1), stake!, payout)).toBe(false)
    expect(pricesMatchPayout([...odds, null], stake!, payout)).toBeNull()
  })
  it('joins two pictures of one ticket without repeating picks', () => {
    expect(picks(`${YARDS_SLIP}${PAGE_BREAK}${YARDS_SLIP}`)).toHaveLength(8)
  })
})
