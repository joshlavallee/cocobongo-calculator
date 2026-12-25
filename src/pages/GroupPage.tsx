import { useActionState, useOptimistic, useState, useTransition } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { currentScoreboardQuery } from '../api/queries.ts'
import { mergeAppData, parseAppData } from '../lib/validate.ts'
import { pickerForWeek } from '../lib/rotation.ts'
import { dataStore, useAppData, useSavedData } from '../state/data.ts'
import type { DataChange } from '../state/dataStore.ts'
import type { AppData } from '../types.ts'
import ui from '../ui.module.css'

interface Outcome {
  text: string
  failed: boolean
}

async function saveChange(change: DataChange, success: string): Promise<Outcome> {
  try {
    await dataStore.update(change)
    return { text: success, failed: false }
  } catch (error) {
    return { text: `Not saved. ${error instanceof Error ? error.message : ''}`, failed: true }
  }
}

function OutcomeText({ outcome }: { outcome: Outcome | null }) {
  return <p role="status" className={outcome?.failed ? ui.bad : ui.good}>{outcome?.text}</p>
}

export default function GroupPage() {
  return (
    <div className={ui.stack}>
      <h2>Group</h2>
      <Money />
      <Members />
      <Rotation />
      <Backup />
    </div>
  )
}

function Money() {
  const { startingBankroll, tripGoal, buyIn } = useAppData()
  const [outcome, save, isSaving] = useActionState(async (_previous: Outcome | null, form: FormData) => {
    const starting = Number(form.get('starting') || 0)
    const goalText = String(form.get('goal') ?? '').trim()
    const goal = goalText === '' ? null : Number(goalText)
    const share = Number(form.get('buyIn'))
    if (!(starting >= 0) || !(share > 0) || (goal !== null && !(goal > 0))) {
      return { text: 'Use amounts above zero.', failed: true }
    }
    return saveChange((data) => ({ ...data, startingBankroll: starting, tripGoal: goal, buyIn: share }), 'Saved.')
  }, null)
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Money</h3>
      <form action={save} className={ui.formGrid} key={`${startingBankroll}-${tripGoal}-${buyIn}`}>
        <label className={ui.field}>
          Money in the pot at the start ($)
          <input name="starting" type="number" min="0" step="0.01" defaultValue={startingBankroll} />
        </label>
        <label className={ui.field}>
          Coco Bongo trip goal ($)
          <input name="goal" type="number" min="0.01" step="0.01" defaultValue={tripGoal ?? ''} placeholder="Not set" />
        </label>
        <label className={ui.field}>
          Each person puts in per week ($)
          <input name="buyIn" type="number" min="0.01" step="0.01" defaultValue={buyIn} />
        </label>
        <button type="submit" className={ui.primary} disabled={isSaving}>Save money</button>
      </form>
      <OutcomeText outcome={outcome} />
    </section>
  )
}

function Members() {
  const { members } = useAppData()
  const [outcome, save, isSaving] = useActionState(async (_previous: Outcome | null, form: FormData) => {
    const names = [...new Set(String(form.get('members')).split('\n').map((name) => name.trim().slice(0, 40)).filter(Boolean))]
    if (names.length === 0) return { text: 'Keep at least one name.', failed: true }
    return saveChange((data) => ({ ...data, members: names }), 'Saved.')
  }, null)
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Members</h3>
      <form action={save} className={ui.tight} key={members.join('\n')}>
        <label className={ui.field}>
          One name per line, in the order they place the bet
          <textarea name="members" rows={Math.max(4, members.length)} defaultValue={members.join('\n')} />
        </label>
        <div><button type="submit" className={ui.primary} disabled={isSaving}>Save members</button></div>
      </form>
      <OutcomeText outcome={outcome} />
    </section>
  )
}

function Rotation() {
  const data = useAppData()
  const { data: scoreboard } = useSuspenseQuery(currentScoreboardQuery)
  const { season } = scoreboard.current
  const [rotation, showRotation] = useOptimistic(
    data.rotation,
    (current, change: { week: number; member: string }) => ({
      ...current,
      [season]: { ...current[season], [change.week]: change.member },
    }),
  )
  const [, startTransition] = useTransition()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const weeks = scoreboard.calendar.filter((entry) => entry.seasonType === 2)

  const assign = (week: number, member: string) =>
    startTransition(async () => {
      showRotation({ week, member })
      setOutcome(
        await saveChange(
          (saved) => ({
            ...saved,
            rotation: { ...saved.rotation, [season]: { ...saved.rotation[season], [week]: member } },
          }),
          `Week ${week} saved.`,
        ),
      )
    })

  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Who places the bet, {season}</h3>
      <p className={ui.muted}>
        Starts from the member order, repeating for full turns only. Change any week here.
      </p>
      <div className={ui.formGrid}>
        {weeks.map(({ week, label }) => {
          const picker = pickerForWeek({ members: data.members, rotation }, season, 2, week) ?? ''
          return (
            <label key={week} className={ui.field}>
              {label}
              <select value={picker} onChange={(event) => assign(week, event.target.value)}>
                <option value="">Open</option>
                {[...new Set([...data.members, ...(picker ? [picker] : [])])].map((member) => (
                  <option key={member}>{member}</option>
                ))}
              </select>
            </label>
          )
        })}
      </div>
      <OutcomeText outcome={outcome} />
    </section>
  )
}

function Backup() {
  const data = useSavedData()
  const [incoming, setIncoming] = useState<AppData | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `coco-bongo-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const readFile = async (file: File | undefined) => {
    setIncoming(null)
    setOutcome(null)
    if (!file) return
    const parsed = await file.text().then((text) => parseAppData(JSON.parse(text))).catch(() => null)
    if (parsed) setIncoming(parsed)
    else setOutcome({ text: "That file isn't a readable backup. Nothing was changed.", failed: true })
  }

  const apply = async (change: DataChange, success: string) => {
    setOutcome(await saveChange(change, success))
    setIncoming(null)
  }

  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Backup</h3>
      <p className={ui.muted}>
        Group tickets come with the site. Everything else is stored in this browser only, and clearing
        site data deletes it, so keep a backup.
      </p>
      <div className={ui.formGrid}>
        <button type="button" className={ui.button} onClick={download}>
          Export {data.tickets.length} {data.tickets.length === 1 ? 'ticket' : 'tickets'}
        </button>
        <label className={ui.field}>
          Import a backup
          <input type="file" accept="application/json,.json" onChange={(event) => readFile(event.target.files?.[0])} />
        </label>
      </div>
      {incoming && (
        <div className={ui.tight}>
          <p>The backup has {incoming.tickets.length} tickets and {incoming.members.length} members.</p>
          <div className={ui.row}>
            <button
              type="button"
              className={ui.primary}
              onClick={() => apply((saved) => mergeAppData(saved, incoming), 'New tickets added.')}
            >
              Add new tickets
            </button>
            <button type="button" className={ui.danger} onClick={() => apply(() => incoming, 'Backup restored.')}>
              Replace everything here
            </button>
          </div>
        </div>
      )}
      <OutcomeText outcome={outcome} />
    </section>
  )
}
