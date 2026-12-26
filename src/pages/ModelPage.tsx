import { ChartTitle } from '../components/ChartTitle.tsx'
import { CalibrationChart, ShareBars } from '../components/charts.tsx'
import propStyles from '../components/props.module.css'
import { BOOK_SIGNALS, LINE_TRUST, REPORT } from '../lib/model/candidates.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import { FACTOR_IDS, type FactorId } from '../lib/model/projection.ts'
import { FACTORS, IDEAS, STEPS, VERDICT_LABELS } from '../lib/modelNotes.ts'
import { formatPercent } from '../lib/odds.ts'
import styles from './ModelPage.module.css'
import ui from '../ui.module.css'

/** How every chance is made, how good it is, and what we tried, so the group can argue with it. */
export default function ModelPage() {
  return (
    <div className={ui.stack}>
      <div>
        <h2>Our Model</h2>
        <p className={ui.muted}>Where the percentages come from, how good they are, and what we have tried. Challenge anything here.</p>
      </div>
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>How a chance is made</h3>
        <ol className={styles.steps}>{STEPS.map(({ title, text }) => <li key={title}><b>{title}</b><span>{text}</span></li>)}</ol>
      </section>
      <Factors />
      <Improvement />
      <Sportsbook />
      <ReportCard />
      <Ideas />
      <section className={`${ui.card} ${ui.tight}`}>
        <h3>Suggest a change</h3>
        <p>Got a theory? Post it in <b>#cocobongo-updates</b> on Discord, starting with <b>Idea:</b>. Include three things: what you noticed, which kind of prop it should change, and whether it should raise or lower the chance.</p>
        <p className={ui.muted}>An idea gets in if it makes the estimates more accurate on games the model has not seen. To try your own mix today, open <b>Tune the algorithm</b> on <a href="#/">This Week</a>. It only changes your screen.</p>
      </section>
    </div>
  )
}

function Factors() {
  const sharesOf = (kind: 'touchdowns' | 'others') => {
    const values = new Map(REPORT.factorValue.map((row) => [row.factor as FactorId, Math.max(0, row[kind])]))
    const total = [...values.values()].reduce((sum, value) => sum + value, 0)
    return FACTOR_IDS.map((factor) => ({ key: factor, label: FACTORS[factor].label, share: (values.get(factor) ?? 0) / total })).sort((first, second) => second.share - first.share)
  }
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>What counts most</h3>
      <p className={ui.muted}>We switched off one factor at a time and replayed {REPORT.season}. The longer the bar, the more accuracy we lost without it.</p>
      <div className={styles.columns}>
        <div className={ui.tight}><h4>Touchdowns</h4><ShareBars rows={sharesOf('touchdowns')} /></div>
        <div className={ui.tight}><h4>Yards and catches</h4><ShareBars rows={sharesOf('others')} /></div>
      </div>
      <details className={styles.details}>
        <summary>What each factor looks at</summary>
        <dl>{FACTOR_IDS.map((factor) => <div key={factor}><dt>{FACTORS[factor].label}</dt><dd>{FACTORS[factor].uses}</dd></div>)}</dl>
      </details>
    </section>
  )
}

function Improvement() {
  const rows = REPORT.againstAverage.map(({ market, average, ours }) => ({ key: market, label: MARKETS[market as MarketId].label, share: 1 - ours / average })).sort((first, second) => second.share - first.share)
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Is it better than just using averages?</h3>
      <p className={ui.muted}>How much smaller our errors were in {REPORT.season} than if we had only used each player's average. Football is mostly luck, so a few percent is a real gain.</p>
      <ShareBars rows={rows} digits={1} />
    </section>
  )
}

function Sportsbook() {
  const lean = MARKET_IDS.flatMap((market) => (LINE_TRUST[market] === undefined ? [] : [{ key: market, label: MARKETS[market].label, share: LINE_TRUST[market] }])).sort((first, second) => second.share - first.share)
  const { leftOut, backs } = REPORT.bookSignals
  return (
    <section className={`${ui.card} ${ui.stack}`}>
      <div className={ui.tight}>
        <h3>How much we follow the sportsbook</h3>
        <p className={ui.muted}>At 100% we use its line as is. At 0% we would ignore it. Each lean is the one that worked best in weeks 1 to 9.</p>
        <ShareBars rows={lean} isWhole />
      </div>
      <div className={ui.tight}>
        <h4>When the sportsbook leaves a player out</h4>
        <p className={ui.muted}>If a game's lines are up and a player isn't there, the book expects little from them. We cut our estimate by the amount from weeks 1 to 9. The last column shows they fell short in later weeks too.</p>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
        <div className={ui.scroll} tabIndex={0} role="region" aria-label="Players the sportsbook leaves out">
          <table>
            <thead><tr><th scope="col">Prop</th><th scope="col">We cut by</th><th scope="col">Fell short by, weeks 10+</th></tr></thead>
            <tbody>{leftOut.map(({ market, used, later }) => <tr key={market}><th scope="row">{MARKETS[market as MarketId].label}</th><td>{formatPercent(1 - used)}</td><td>{formatPercent(1 - later)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={ui.muted}>Running backs' touchdowns also follow {formatPercent(BOOK_SIGNALS.backYards)} of the gap between the book's yards and ours, checked on {backs.players} games.</p>
      </div>
    </section>
  )
}

function Ideas() {
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>What we have tested</h3>
      <p className={ui.muted}>Ideas from betting guides, analysts and this group, each checked on games the model had not seen.</p>
      <ul className={styles.ideas}>
        {IDEAS.map(({ idea, verdict, found, isNew }) => (
          <li key={idea} data-verdict={verdict}>
            <span className={styles.verdict}>{VERDICT_LABELS[verdict]}</span>
            <div><b>{idea}</b>{isNew && <> <span className={styles.new}>New</span></>}<p className={ui.muted}>{found}</p></div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ReportCard() {
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="trust">How far to trust the estimates</ChartTitle>
      <p>The model learned from 2022 to 2025, then was tested on {REPORT.season} through week {REPORT.throughWeek}. When it said {formatPercent(REPORT.calibration.at(-3)?.chance ?? null)}, it happened {formatPercent(REPORT.calibration.at(-3)?.happened ?? null)} of the time.</p>
      <p>
        Suggested picks run slightly hopeful, because choosing the best-looking prop also favours our mistakes. Replaying {REPORT.season}, one pick per game:{' '}
        {REPORT.suggestions.map(({ said, happened }) => `said ${formatPercent(said)}, hit ${formatPercent(happened)}`).join('; ')}.
      </p>
      <div className={propStyles.columns}>
        <CalibrationChart points={REPORT.calibration} />
        <div className={ui.tight}>
          <ChartTitle lesson="books" level="h4">Against opening sportsbook lines</ChartTitle>
          <p className={ui.muted}>Average error in weeks 10 and later, where lower is better. The sportsbooks usually beat our own model, which is why picks lean on their lines.</p>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
          <div className={ui.scroll} tabIndex={0} role="region" aria-label="Errors against sportsbook lines">
            <table>
              <thead><tr><th scope="col">Prop</th><th scope="col">Ours</th><th scope="col">Books</th><th scope="col">Blended</th><th scope="col">Lean</th></tr></thead>
              <tbody>
                {REPORT.againstLines.map(({ market, ours, books, blended, trust }) => (
                  <tr key={market}><th scope="row">{MARKETS[market as MarketId].label}</th><td>{ours.toFixed(3)}</td><td>{books.toFixed(3)}</td><td>{blended.toFixed(3)}</td><td>{formatPercent(trust)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={ui.muted}>Good estimates are not a profit. The sportsbook keeps a cut of every leg, and a parlay pays that cut on all of them.</p>
        </div>
      </div>
    </section>
  )
}
