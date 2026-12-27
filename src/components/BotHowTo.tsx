import type { ReactNode } from 'react'
import shareButton from '../assets/bet365-share.webp'
import styles from '../pages/ModelPage.module.css'
import ui from '../ui.module.css'

export const CHANNELS = { group: '#cocobongo-group-tickets', personal: '#personal-plops' } as const

/** Where a step has a screenshot, it goes under the text. */
interface Step { title: string; text: string; picture?: ReactNode }

/** How to share a ticket from Bet365, step by step. */
export function BotHowTo({ channel }: { channel: keyof typeof CHANNELS }) {
  const steps: Step[] = [
    { title: 'Open My Bets in Bet365', text: 'In the Bet365 app, go to the My Bets tab and open your ticket so every pick shows.' },
    {
      title: 'Tap Share', text: "It's at the top of the ticket, beside Reuse Selections.",
      picture: <img className={styles.shot} src={shareButton} width={955} height={292} loading="lazy" alt="The top of a Bet365 ticket, with the Share button on the right circled in pink" />,
    },
    { title: `Share it to ${CHANNELS[channel]}`, text: `Choose Discord, then our server and ${CHANNELS[channel]}. ${channel === 'personal' ? 'Use your own Discord account, because that is how the bot knows whose it is. Share each ticket on its own, as many as you like.' : 'Whoever places the bet that week shares it. From week 17, anyone can.'}` },
    { title: 'Wait for the ✅', text: 'The bot replies with every pick it read. From an hour before a game until it ends, that takes about 10 minutes. Any other time, it waits for the next update.' },
    { title: 'Check its reply', text: `Is a pick wrong? Reply to the bot's message, or to the ticket, with its number and the fix, such as "pick 2 is 60+ receiving yards".${channel === 'personal' ? ' Only you can fix your own ticket.' : ''}` },
  ]
  return (
    <>
      <ol className={styles.steps}>{steps.map(({ title, text, picture }) => <li key={title}><b>{title}</b><span>{text}</span>{picture}</li>)}</ol>
      <p className={ui.muted}>The post has to be a picture showing the date, every pick and the payout. The bot can't open links. If Discord isn't in the list, or only a link shows up, post a screenshot of the ticket instead. If it takes two, put both in one post.</p>
      <p className={ui.muted}>Used a profit boost? The bot looks for it on the ticket. If the site doesn't show it, edit your post and add a line like <b>boost: 50%</b>.</p>
    </>
  )
}
