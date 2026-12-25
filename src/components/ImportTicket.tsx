import { useId, useState, type DragEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { currentScoreboardQuery, nflQuery, weekQuery } from '../api/queries.ts'
import { isModelled, LEG_MARKET_IDS, LEG_MARKETS, type LegMarket } from '../lib/model/markets.ts'
import type { NflData } from '../lib/model/nflFile.ts'
import { draftToLeg, pricesMatchPayout, pricesOf, readSlip, type Draft } from '../lib/readSlip.ts'
import { formatMoney } from '../lib/odds.ts'
import { dataStore, useAppData } from '../state/data.ts'
import styles from './ImportTicket.module.css'
import ui from '../ui.module.css'

const EXAMPLE = 'Derrick Henry, 80+ rushing yards\nTravis Kelce, anytime TD\nCeeDee Lamb, over 59.5 receiving yards'

export function ImportTicket() {
  const [isOpen, setIsOpen] = useState(false)
  const { data, isError } = useQuery({ ...nflQuery, enabled: isOpen })
  const { data: scoreboard } = useQuery({ ...currentScoreboardQuery, enabled: isOpen })
  return (
    <details className={ui.card} onToggle={(event) => { if (event.target === event.currentTarget) setIsOpen(event.currentTarget.open) }}>
      <summary>Add a ticket from a screenshot</summary>
      {isOpen && (isError
        ? <p role="alert" className={ui.bad}>Player history couldn't be loaded. Reload to try again.</p>
        : data && scoreboard
          ? <ImportForm data={data} currentWeek={scoreboard.current.seasonType === 2 && scoreboard.current.season === data.season ? scoreboard.current.week : Math.min(data.throughWeek, 18)} />
          : <p className={ui.muted}>Loading players…</p>)}
    </details>
  )
}

type Reading = { state: 'idle' } | { state: 'reading'; share: number } | { state: 'done'; found: number; readWeek: number | null; problems: string[] } | { state: 'failed'; message: string }

function ImportForm({ data, currentWeek }: { data: NflData; currentWeek: number }) {
  const { members, buyIn } = useAppData()
  const [season, setSeason] = useState(data.season)
  const [week, setWeek] = useState(currentWeek)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [stakeText, setStakeText] = useState(String(members.length * buyIn))
  const [payoutText, setPayoutText] = useState('')
  const [isBonus, setIsBonus] = useState(false)
  const [pictures, setPictures] = useState<string[]>([])
  const [reading, setReading] = useState<Reading>({ state: 'idle' })
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)
  const listId = useId()

  const lastWeek = season === data.season ? Math.max(currentWeek, Math.min(data.throughWeek, 18)) : 18
  // The latest week in the stats may still have games to come.
  const isUnplayed = season === data.season && week >= data.throughWeek
  const { data: games } = useQuery({ ...weekQuery({ season, seasonType: 2, week }), enabled: isUnplayed || drafts.some(({ market }) => !isModelled(market)) })
  const legs = drafts.map((draft) => draftToLeg(draft, data, games, season, week))
  const stake = Number(stakeText)
  const payout = payoutText.trim() === '' ? null : Number(payoutText)
  const isReady = legs.length > 0 && legs.every((leg) => leg !== null && (!isUnplayed || leg.eventId !== null)) && stake > 0 && (payout === null || payout > 0)

  const groupStake = members.length * buyIn
  const isPersonal = drafts.length > 0 && members.length > 1 && stake <= buyIn
  const pricesMatch = pricesMatchPayout(pricesOf(drafts), stake, payout)

  const accept = (text: string) => {
    const slip = readSlip(text, data, season, week)
    if (slip.week) {
      setSeason(slip.week.season)
      setWeek(slip.week.week)
    }
    setDrafts(slip.drafts)
    setIsBonus(slip.isBonus)
    if (slip.stake !== null) setStakeText(String(slip.stake))
    if (slip.payout !== null) setPayoutText(String(slip.payout))
    setReading({ state: 'done', found: slip.drafts.length, readWeek: slip.week?.week ?? null, problems: slip.problems })
    setMessage(null)
  }
  const readFiles = async (list: Iterable<File>) => {
    const files = [...list].filter((file) => file.type.startsWith('image/'))
    if (files.length === 0) return
    pictures.forEach((url) => URL.revokeObjectURL(url))
    setPictures(files.map((file) => URL.createObjectURL(file)))
    setReading({ state: 'reading', share: 0 })
    try {
      const { readPictures } = await import('../lib/ocr.ts')
      accept(await readPictures(files, (share) => setReading({ state: 'reading', share })))
    } catch (error) {
      setReading({ state: 'failed', message: error instanceof Error ? error.message : 'Unknown problem.' })
    }
  }
  const change = (id: string, changes: Partial<Draft>) => setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...changes } : draft)))
  const save = async () => {
    try {
      await dataStore.update((saved) => ({
        ...saved,
        tickets: [...saved.tickets, {
          id: crypto.randomUUID(), season, seasonType: 2, week, createdAt: new Date().toISOString(), stake, isBonus, quotedPayout: payout,
          contributors: [], boxed: [], origin: 'app', legs: legs.filter((leg) => leg !== null),
        }],
      }))
      setDrafts([])
      setPayoutText('')
      setTyped('')
      setReading({ state: 'idle' })
      pictures.forEach((url) => URL.revokeObjectURL(url))
      setPictures([])
      setMessage({ text: `Week ${week} saved.`, failed: false })
    } catch (error) {
      setMessage({ text: `Not saved. ${error instanceof Error ? error.message : ''}`, failed: true })
    }
  }

  return (
    <div className={ui.stack} style={{ paddingTop: '0.75rem' }}>
      <p className={ui.muted}>Tickets added here are saved in this browser only.</p>
      <div className={ui.formGrid}>
        <label className={ui.field}>Season
          <select value={season} onChange={(event) => setSeason(Number(event.target.value))}>{[0, 1, 2].map((years) => <option key={years}>{data.season - years}</option>)}</select>
        </label>
        <label className={ui.field}>Week
          <select value={Math.min(week, lastWeek)} onChange={(event) => setWeek(Number(event.target.value))}>{Array.from({ length: lastWeek }, (_, index) => <option key={index}>{index + 1}</option>)}</select>
        </label>
      </div>
      <div className={styles.columns}>
        <div className={ui.tight}>
          <label
            className={styles.drop}
            onDragOver={(event: DragEvent) => event.preventDefault()}
            onDrop={(event: DragEvent) => { event.preventDefault(); void readFiles(event.dataTransfer.files) }}
          >
            <b>Choose, drop or paste screenshots</b>
            <span className={ui.muted}>Pick several if the ticket is long. They are read on this device and not kept.</span>
            <input type="file" accept="image/*" multiple disabled={reading.state === 'reading'} onChange={(event) => { void readFiles(event.target.files ?? []); event.target.value = '' }} onPaste={(event) => void readFiles(event.clipboardData.files)} />
          </label>
          <p role="status" className={reading.state === 'failed' ? ui.bad : ui.muted}>
            {reading.state === 'reading' && `Reading… ${Math.round(reading.share * 100)}%`}
            {reading.state === 'done' && `Found ${reading.found} ${reading.found === 1 ? 'pick' : 'picks'}. ${reading.readWeek === null ? 'No date found, so check the week.' : `The dates say week ${reading.readWeek}.`} Check them against the picture.`}
            {reading.state === 'failed' && `The picture couldn't be read. ${reading.message}`}
          </p>
          {reading.state === 'done' && reading.problems.map((problem) => <p key={problem} className={ui.warn}>{problem}</p>)}
          {pictures.map((url) => <img key={url} src={url} alt="Your screenshot" className={styles.picture} />)}
          <details>
            <summary>Type or paste text instead</summary>
            <div className={ui.tight} style={{ paddingTop: '0.5rem' }}>
              <label className={ui.field}>One pick per line<textarea rows={5} value={typed} placeholder={EXAMPLE} onChange={(event) => setTyped(event.target.value)} /></label>
              <div><button type="button" className={ui.button} disabled={typed.trim() === ''} onClick={() => accept(typed)}>Read this text</button></div>
            </div>
          </details>
        </div>
        <div className={ui.stack} style={{ alignContent: 'start' }}>
          <datalist id={listId}>{data.players.filter((player) => player.logs.some((log) => log.season === season)).map((player) => <option key={player.id} value={player.name} />)}</datalist>
          <ul className={styles.picks} aria-label="Picks to save">
            {drafts.map((draft, index) => {
              const leg = legs[index]
              return (
                <li key={draft.id} className={styles.pick}>
                  <input aria-label={`Player ${index + 1}`} list={listId} value={draft.playerText} aria-invalid={!leg} onChange={(event) => change(draft.id, { playerText: event.target.value })} />
                  <button type="button" className={styles.remove} aria-label={`Remove ${draft.playerText || 'pick'}`} onClick={() => setDrafts((current) => current.filter(({ id }) => id !== draft.id))}>✕</button>
                  <div className={styles.fields}>
                    <input aria-label={`Line for ${draft.playerText}`} type="number" min={1} value={draft.line || ''} onChange={(event) => change(draft.id, { line: Number(event.target.value) })} />
                    <select aria-label={`Prop for ${draft.playerText}`} value={draft.market} onChange={(event) => change(draft.id, { market: event.target.value as LegMarket })}>{LEG_MARKET_IDS.map((id) => <option key={id} value={id}>{LEG_MARKETS[id].label}</option>)}</select>
                                      </div>
                  <small className={!leg ? ui.bad : leg.result === 'hit' ? ui.good : leg.result === 'miss' ? ui.bad : ui.muted}>
                    {!leg ? 'Choose a player from the list.' : leg.actual !== null ? `${leg.result === 'hit' ? 'Hit' : 'Missed'}, had ${leg.actual}` : leg.needsReview || (!isUnplayed && !leg.eventId) ? 'No stats that week' : leg.eventId ? !leg.teamAbbreviation ? 'Settled by the box score' : `${leg.teamAbbreviation} vs ${leg.opponentAbbreviation}, not graded yet` : `${leg.teamAbbreviation} has no game this week`}
                  </small>
                </li>
              )
            })}
          </ul>
          <div><button type="button" className={ui.button} onClick={() => setDrafts((current) => [...current, { id: crypto.randomUUID(), playerText: '', market: 'td', line: 1, odds: null, teams: [], sameGame: null }])}>Add a pick by hand</button></div>
          {pricesMatch !== null && (
            <p className={pricesMatch ? ui.good : ui.warn}>
              {pricesMatch ? 'The prices multiply to the payout, so no pick is missing.' : "The prices don't multiply to the payout. A pick may be missing or misread."}
            </p>
          )}
          {isPersonal && (
            <p className={ui.warn}>
              This slip is for {formatMoney(stake)}, not the group's {formatMoney(groupStake)}, so it looks like someone's own parlay. Saving it would count it in the group's record and fund.
            </p>
          )}
          <div className={ui.formGrid}>
            <label className={ui.field}>Stake ($)<input inputMode="decimal" value={stakeText} onChange={(event) => setStakeText(event.target.value)} /></label>
            <label className={ui.field}>Pays if it wins ($)<input inputMode="decimal" value={payoutText} placeholder="Optional" onChange={(event) => setPayoutText(event.target.value)} /></label>
          </div>
          <label className={ui.row}><input type="checkbox" checked={isBonus} onChange={(event) => setIsBonus(event.target.checked)} />Placed with bonus bets</label>
          <div className={ui.row}>
            <button type="button" className={ui.primary} disabled={!isReady} onClick={save}>Save ticket</button>
            <span role="status" className={message?.failed ? ui.bad : ui.good}>{message?.text}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
