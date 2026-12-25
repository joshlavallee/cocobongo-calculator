<div align="center">

# 🍑 Coco Bongo Calculator

**Our group's weekly NFL parlay: what we picked, how it went, and how to pick better.**

[![Publish site](https://github.com/joshlavallee/cocobongo-calculator/actions/workflows/site.yml/badge.svg)](https://github.com/joshlavallee/cocobongo-calculator/actions/workflows/site.yml)

### [Open the live site →](https://joshlavallee.github.io/cocobongo-calculator/)

<img src="docs/screenshots/heat-map.webp" alt="This Week: a heat map of players and lines, with the reasons behind one player's 71% chance" width="900">

</div>

Every week, eight friends place one parlay together: one player prop from each game. This site keeps the record of those tickets, shows where our picks go wrong, and estimates how likely every player is to reach every line this week.

It doesn't place bets or build tickets. It's a tool for the group call.

## A quick tour

### This Week

The current week only. A heat map shows each player's chance of reaching each line, from red (80% or more) down to grey. Hover a square, or tap it on a phone, to see what moved the number: form, defence, injuries on both sides, weather, expected points, and home or away.

Choose a game for its kickoff, weather, betting line and who is missing, and whom that helps.

<img src="docs/screenshots/game.webp" alt="A game page for Packers at Bears with weather, betting line and missing players" width="900">

**CogoBongo Bot Ticket** picks one prop per game that is likely this week but would be out of the ordinary for that player, and says why.

**Best pick in each game** finds the strongest prop at the risk you choose. **Tune the algorithm** sets how much each factor counts.

<img src="docs/screenshots/algorithm.webp" alt="Nine sliders for tuning the algorithm, above the best pick in each game" width="900">

### Past Tickets

Every week's ticket, with what hit, what missed and what it would have paid. Open a week for every final score. Hover a game to highlight our picks in it, in green or red.

<img src="docs/screenshots/past-tickets.webp" alt="A past ticket with 5 of 9 picks hit, and two picks highlighted for the Titans and Lions game" width="900">

### Insight and Research

**Insight** looks for our habits: whether yards or catches would have beaten our touchdowns, our hit rate by prop, position, odds and weather, and how tickets were lost. **Research** covers the league: who keeps reaching a line, which defences to target, what injuries and weather do, and how accurate the estimates are.

| Insight | Research |
|---|---|
| <img src="docs/screenshots/insight.webp" alt="Hit rates for touchdowns against yards and catches"> | <img src="docs/screenshots/research.webp" alt="Players who most often reach 50 receiving yards, with a game by game chart"> |

### Group and Playbook

**Group** lists who places the bet each week. **Playbook** explains how to read every chart, using made-up examples. The info button beside each chart opens the same explanation.

### On a phone

<img src="docs/screenshots/phone.webp" alt="This Week, the heat map and Past Tickets on a phone" width="900">

## Run it yourself

Needs Node 22 or later.

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run data` | Refreshes player history and defence ratings. Run it each week. |
| `npm run tickets` | Reads and grades the pictures in `tickets/` |
| `npm run fit` | Measures the model again. Once a year is enough. |
| `npm test`, `npm run typecheck`, `npm run lint` | The checks that run before publishing |
| `npm run build` | Builds static files in `dist/`, which work at any path |

Built with React, TypeScript and Vite. There is no server: the site is static files, plus live data fetched in the browser.

## Group tickets

Pictures in `tickets/` become the group's history, which ships with the site so everyone sees the same record. `tickets/README.md` explains the folder. The pictures are never committed: only the picks and results in `public/data/tickets.json` are.

## Publishing

`.github/workflows/site.yml` publishes to GitHub Pages after every push to `main` and once a day in season. It refreshes player data, runs the checks and builds. The weekly routine, on the computer that has the pictures:

```
npm run data       # latest player stats
npm run tickets    # after adding the new picture to tickets/
git add -A && git commit -m "Add this week's ticket" && git push
```

The site updates a few minutes later. In the repository's settings, Pages must have its source set to "GitHub Actions".

## How a pick is scored

```
projection = own recent average × form × defence × teammates out × defenders out × team total × weather × home or away
blended    = projection pulled toward the sportsbook's line
chance     = how often players with that projection reached the line
```

- `scripts/fit-model.ts` measures every strength on 2022 to 2025 and tests on 2026, which the fit never sees. The slider value 1.0 means "as measured".
- On 2026, the chances were close to what happened. The Research page has the full comparison.
- The single best-looking pick per game runs a few points hopeful: said 77%, hit 75%; said 62%, hit 58%; said 48%, hit 46%.
- Sportsbook lines beat the model on their own for every yardage and catch prop, so picks lean on them.
- The group's own record moves the ranking only. It never changes a chance, and small samples are pulled hard toward zero.

### The bot ticket

A pick must be at least 40% likely this week, above the player's average, and less than 50% likely in a normal game for them. The bot takes the line this week helps most, prefers players the game itself helps (injuries, matchup, form) over ones only the sportsbook line favours, and mixes the kinds of prop.

On 192 games of 2026 it said 56% and hit 60%, for lines those players normally reach 31% of the time. On 2025 it said 51% and hit 51%, but the model was fitted on that season. `src/lib/model/bot.ts` holds the rule.

## Where to change things

| To change | Edit |
|---|---|
| Who places the bet each week | `src/lib/schedule.ts` |
| The words that explain each chart | `src/lib/lessons.ts` |
| How a slip is read | `src/lib/readSlip.ts` |

## Where the data comes from

| Source | Used for | Refreshed |
|---|---|---|
| nflverse | Player games, snap counts, defence ratings | `npm run data` |
| ESPN | Schedule, results, injuries, DraftKings lines | Live |
| Open-Meteo | Forecasts and past weather | Live, and `npm run data` |

`public/data/nfl.json` and `src/lib/model/fit.json` are generated. Downloads are kept in `.cache/`.

## Limitations

- **The sportsbook line behind the estimates is DraftKings'**, and it comes without prices, so nothing here proves a profit. Turn its slider to 0 to leave it out.
- **Double coverage isn't measured.** Box scores don't show it. The model uses what did show up: a missing corner helps the top two receivers most.
- **Screenshot reading was tuned on this group's bet365 slips**, so other layouts may need a correction by hand. `src/lib/readSlip.ts` holds the rules.
- **Screenshots work for the regular season only.** Playoff slips aren't read yet.
- **Overs only.** Unders, kickers, defences and first-scorer props aren't supported.
- **Absences are inferred** from injury reports and who played last week, so late news can be missed.
- **A player with no recorded stats** waits until `npm run tickets` can tell from snap counts whether they played.
- **Only the group ticket is tracked.** $5 slips are skipped as personal parlays, except in the weeks after the turns run out, when everyone places the same $5 ticket. Those payouts are shown at eight times the slip, as one $40 ticket.
- **Slider settings stay in one browser.** There is no sign-in.
