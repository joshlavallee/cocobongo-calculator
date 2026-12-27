import { BotHowTo, CHANNELS } from '../components/BotHowTo.tsx'
import { LastCheck } from '../components/LastCheck.tsx'
import { ALERT_MARKS } from '../lib/alerts.ts'
import { IDEA_MARKS } from '../lib/ideas.ts'
import { LEG_MARKET_IDS, LEG_MARKETS } from '../lib/model/markets.ts'
import styles from './ModelPage.module.css'
import ui from '../ui.module.css'

/** How to use the Discord bot. */
/** For links straight to one part of the page. */
const scrollTo = (part: HTMLElement | null) => part?.scrollIntoView()

export default function BotPage({ section }: { section: string | undefined }) {
  return (
    <div className={ui.stack}>
      <div>
        <h2>Our Bot</h2>
        <p className={ui.muted}>CocoBongo Bot reads bet slips posted on Discord and adds them to this site.</p>
        <LastCheck />
      </div>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>Which channel to use</h3>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
        <div className={ui.scroll} tabIndex={0} role="region" aria-label="Which channel to use">
          <table className={styles.channels}>
            <thead><tr><th scope="col">Channel</th><th scope="col">For</th><th scope="col">Shows up on</th></tr></thead>
            <tbody>
              <tr><th scope="row">{CHANNELS.group}</th><td>The group's ticket, one a week</td><td><a href="#/tickets">Our Tickets</a> and <a href="#/stats">Insight</a></td></tr>
              <tr><th scope="row">{CHANNELS.personal}</th><td>Your own tickets, any size and any number</td><td><a href="#/personal">Personal Plops</a>, under your name</td></tr>
            </tbody>
          </table>
        </div>
        <p className={ui.muted}>Your own tickets never count in the group's record or change the site's chances.</p>
      </section>
      <section className={`${ui.card} ${ui.tight}`}><h3>Share your own ticket</h3><BotHowTo channel="personal" /></section>
      <section ref={section === 'shared' ? scrollTo : undefined} style={{ scrollMarginTop: '5rem' }} className={`${ui.card} ${ui.tight}`}>
        <h3>💰 Enter the shared $5 pool</h3>
        <p>Post your $5 ticket in <b>{CHANNELS.personal}</b> and react to it with 💰. Anyone in the channel can add the 💰. Or write "donation" or 💰 in the message with the picture, and the bot adds the 💰 for you. If one of the entries wins, everyone who entered splits it.</p>
        <p className={ui.muted}>It then shows as a <b>Shared $5</b> under your name, and with that week in <a href="#/tickets">Our Tickets</a>. Only $5 tickets count, so on any other ticket the 💰 or the word does nothing. To take it back, remove every 💰 and any mention from the message. Around games, the bot notices within about 10 minutes.</p>
      </section>
      <section className={`${ui.card} ${ui.tight}`}><h3>Share the group's ticket</h3><p>On Sundays at 10 AM Winnipeg time, the bot tags whoever's turn it is to place the ticket. If it's already in, nobody gets tagged.</p><BotHowTo channel="group" /></section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>Updates to the site</h3>
        <p>Every night at about 10 PM Winnipeg time, the bot posts what changed on the site in <b>#cocobongo-updates</b>. If nothing changed, it stays quiet.</p>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>Suggest an idea</h3>
        <p>Post it in <b>#cocobongo-updates</b> and start with <b>Idea:</b>, such as "Idea: show kickers too". The bot collects them every night at about 10 PM, and we go through the list together. Its marks on your message show where it got to:</p>
        <ul className={ui.tight}>
          <li><b>{IDEA_MARKS.queue} Saved.</b> It's in the queue until we talk about it.</li>
          <li><b>{IDEA_MARKS.planned} Planned.</b> We're going to build it.</li>
          <li><b>{IDEA_MARKS.shipped} Done.</b> It's on the site.</li>
          <li><b>{IDEA_MARKS.discarded} Not this time.</b> We talked about it and passed.</li>
        </ul>
        <p className={ui.muted}>Ideas and display names are public on <a href="https://github.com/joshlavallee/cocobongo-calculator/issues?q=is%3Aissue+label%3Aidea" target="_blank" rel="noreferrer">the project's list on GitHub</a>.</p>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>What its marks on a ticket mean</h3>
        <ul className={ui.tight}>
          <li><b>✅ It's on the site.</b> The reply lists every pick. Reload the page if you don't see it within 10 minutes.</li>
          <li><b>⚠️ It couldn't use the ticket.</b> The reply says why. Post it again once that's fixed, because it won't look at the same post twice.</li>
          <li><b>No mark.</b> It hasn't looked yet. On any game day, it checks every 10 minutes from an hour before kickoff until the games end. It also checks once a day, usually in the morning. Now and then it runs late.</li>
        </ul>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>While games are on</h3>
        <p>The bot follows every ticket and replies to it once when something big happens:</p>
        <ul className={ui.tight}>
          <li><b>{ALERT_MARKS.close} One pick away.</b> Everything else on the ticket has hit.</li>
          <li><b>{ALERT_MARKS.won} Won.</b> Every pick hit.</li>
          <li><b>{ALERT_MARKS.lost} Lost.</b> A pick missed, so the ticket is done.</li>
          <li><b>{ALERT_MARKS.out} Ruled out.</b> One of your players is on the inactive list, about 90 minutes before kickoff.</li>
        </ul>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>When a picture isn't enough</h3>
        <ul className={ui.tight}>
          <li><b>It misread a pick:</b> reply with the pick's number and what it should be. Add the name if the player is wrong too, such as "pick 2 is Travis Kelce 5+ receptions". A ✅ on your reply means it's fixed.</li>
          <li><b>The date is cut off:</b> put the week on the first line beside the picture, such as "Week 17".</li>
          <li><b>A pick was refunded:</b> add a line such as "void: Travis Kelce".</li>
          <li><b>It can't read the picture:</b> type the ticket instead. Start with "Ticket week 17", then one pick per line, such as "Derrick Henry 80+ rushing yards".</li>
        </ul>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>When a pick is refunded</h3>
        <p>If a player gets on the field for even one snap, the pick counts, stats or not. It's a refund if they never play, or if they're hurt and gone before halftime.</p>
        <p className={ui.muted}>Early injuries show up with the next morning's update, and only when the play-by-play says so. If Bet365 settles it differently, "void:" above refunds a pick.</p>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>What it can read</h3>
        <p>{LEG_MARKET_IDS.map((market) => LEG_MARKETS[market].label).join(', ')}. For player props other than sacks, it knows quarterbacks, running backs, receivers and tight ends.</p>
        <p className={ui.muted}>Overs and unders both work, such as "over 59.5" or "under 24.5". It can't read spreads or moneylines yet, so check the reply if your ticket has one. Other messages in the channel are ignored.</p>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>What everyone can see</h3>
        <p>This site is public. Personal Plops shows your Discord display name, your picks with their odds, and what each ticket could pay. Pictures and account IDs are never published. What you bet is saved encrypted, so only the bot can read it.</p>
        <p className={ui.muted}>Change your display name and the site follows at its next update, with your tickets still yours. Delete a post and its ticket goes too.</p>
      </section>
    </div>
  )
}
