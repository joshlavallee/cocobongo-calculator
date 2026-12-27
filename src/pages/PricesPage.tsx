import checkedShot from '../assets/prices/checked.webp'
import gameShot from '../assets/prices/game.webp'
import listShot from '../assets/prices/list.webp'
import playerShot from '../assets/prices/player.webp'
import { formatAtLeast, formatOdds, formatPercent } from '../lib/odds.ts'
import { goodFrom } from '../lib/value.ts'
import { useOddsFormat } from '../state/oddsFormat.ts'
import styles from './ModelPage.module.css'
import ui from '../ui.module.css'

interface Shot { src: string; width: number; height: number; alt: string }
const STEPS: { title: string; text: string; shot: Shot }[] = [
  { title: 'Open a game', text: 'On This Week, choose a game that hasn\'t started, then scroll down to Price checker.', shot: { src: gameShot, width: 860, height: 444, alt: 'The list of games on This Week, with one chosen' } },
  { title: 'Pick what to look at', text: 'Filter by prop, by team, or by how often you want a pick to hit. "Good at" is the lowest price worth taking.', shot: { src: listShot, width: 860, height: 1460, alt: 'The price checker, with its filters above a list of picks and the price each is good at' } },
  { title: "Type in Bet365's price", text: 'Find the same player and line in Bet365, type its price and press Enter. You\'ll see if it\'s good, fair or bad, with the best value first. Then use the Price filter to see only the good ones.', shot: { src: checkedShot, width: 860, height: 891, alt: 'Three picks with a price typed in, tagged good, fair and bad' } },
  { title: 'Different line? Open the player', text: "If Bet365 doesn't have that line, choose the player's name, then a square in the heat map. The price checker is just below it.", shot: { src: playerShot, width: 860, height: 688, alt: "The price checker in a player's window, for the line chosen in the heat map" } },
]
const CHANCES = [0.8, 0.65, 0.5, 0.35, 0.2]
/** A normal price for this chance, after the sportsbook's cut. */
const EXAMPLE = { chance: 0.5, good: 120, fair: -110, bad: -160 }

/** How to use the price checker. */
export default function PricesPage() {
  const format = useOddsFormat()
  return (
    <div className={ui.stack}>
      <div>
        <h2>Price Checker</h2>
        <p className={ui.muted}>A pick can be likely and still be a bad bet if it doesn't pay enough. This compares Bet365's price with our chance.</p>
      </div>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>How to use it</h3>
        <ol className={styles.steps}>
          {STEPS.map(({ title, text, shot: { alt, ...shot } }) => <li key={title}><b>{title}</b><span>{text}</span><img className={styles.shot} loading="lazy" alt={alt} {...shot} /></li>)}
        </ol>
        <p className={ui.muted}>Type prices in any style: +150, 2.50 or 6/4. The button at the top right changes how the site shows them. Your prices stay on this device, and clearing the box removes one.</p>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>What good, fair and bad mean</h3>
        <p className={ui.muted}>For a pick we give a {formatPercent(EXAMPLE.chance)} chance:</p>
        <div className={ui.scroll}>
          <table className={styles.channels}>
            <thead><tr><th scope="col">Tag</th><th scope="col">What $1 is worth on average</th><th scope="col">Example price</th></tr></thead>
            <tbody>
              <tr><th scope="row" className={ui.good}>Good</th><td>$1.05 or more</td><td>{formatOdds(EXAMPLE.good, format)}</td></tr>
              <tr><th scope="row">Fair</th><td>$0.85 to $1.05, which is normal after the sportsbook's cut</td><td>{formatOdds(EXAMPLE.fair, format)}</td></tr>
              <tr><th scope="row" className={ui.bad}>Bad</th><td>Under $0.85</td><td>{formatOdds(EXAMPLE.bad, format)}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>The price to look for</h3>
        <div className={ui.scroll}>
          <table>
            <thead><tr><th scope="col">Our chance</th>{CHANCES.map((chance) => <th key={chance} scope="col">{formatPercent(chance)}</th>)}</tr></thead>
            <tbody><tr><th scope="row">Good at</th>{CHANCES.map((chance) => <td key={chance}>{formatAtLeast(goodFrom(chance), format)}</td>)}</tr></tbody>
          </table>
        </div>
      </section>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>Before you trust a good price</h3>
        <p>Sportsbooks usually beat our model. If a price looks far too good, check for news first: they may know something we don't. See <a href="#/model">how far to trust our chances</a>.</p>
        <p>A good price can still miss. It only means the pick pays enough for the risk.</p>
      </section>
    </div>
  )
}
