import { useState } from 'react'
import { BOT_STYLE_IDS, BOT_STYLES, type BotStyle } from '../lib/model/bot.ts'
import { tally } from '../lib/insights.ts'
import { useBotWeek } from '../state/tickets.ts'
import type { WeekRef } from '../types.ts'
import { Fold } from './Fold.tsx'
import { PickList } from './SeasonWeeks.tsx'
import styles from './BotTicket.module.css'
import propStyles from './props.module.css'
import ui from '../ui.module.css'

/** What the bot picked in a past week, in every style that was saved. */
export function BotReview({ week }: { week: WeekRef }) {
  const picks = useBotWeek(week)
  const saved = BOT_STYLE_IDS.filter((style) => picks[style].length > 0)
  const [chosen, setChosen] = useState<BotStyle>('best')
  const [isOpen, setIsOpen] = useState(false)
  if (saved.length === 0) return null
  const style = saved.includes(chosen) ? chosen : saved[0]!
  const { hits, picks: settled } = tally(picks[style])
  return (
    <Fold title="🤖 The bot's tickets" isOpen={isOpen} onToggle={() => setIsOpen(!isOpen)}>
      <div className={ui.tight}>
        <div className={`${propStyles.segments} ${styles.styles}`} role="group" aria-label="Kind of ticket">
          {saved.map((id) => <button key={id} type="button" aria-pressed={style === id} onClick={() => setChosen(id)}>{BOT_STYLES[id].label}</button>)}
        </div>
        <p className={ui.muted}>{hits} of {settled} hit. Saved before each kickoff.</p>
        <PickList legs={picks[style]} />
      </div>
    </Fold>
  )
}
