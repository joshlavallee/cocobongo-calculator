import styles from '../pages/ModelPage.module.css'

export const CHANNELS = { group: '#cocobongo-group-tickets', personal: '#personal-plops' } as const

/** How to post a ticket, step by step. */
export function BotHowTo({ channel }: { channel: keyof typeof CHANNELS }) {
  const steps = [
    { title: 'Screenshot the slip', text: channel === 'personal' ? 'Get the date, every pick and the payout. If it takes two screenshots, put both in one post.' : 'Get the date, every pick, the wager and the payout. If it takes two screenshots, put both in one post.' },
    { title: `Post it in ${CHANNELS[channel]}`, text: channel === 'personal' ? 'Post it from your own Discord account. That is how the bot knows whose it is. One post per ticket, as many as you like.' : 'Whoever places the bet that week posts it. From week 17, anyone can.' },
    { title: 'Wait for the ✅', text: 'The bot replies with every pick it read. On Sundays from noon to 1:15 PM that takes a few minutes. Other posts are read the next morning.' },
    { title: 'Check its reply', text: channel === 'personal' ? 'If a pick is wrong, delete your post and post a clearer picture.' : 'If a pick is wrong, post a clearer picture and it replaces the first.' },
  ]
  return <ol className={styles.steps}>{steps.map(({ title, text }) => <li key={title}><b>{title}</b><span>{text}</span></li>)}</ol>
}
