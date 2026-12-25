# 🍑 Coco Bongo Calculator

Builds and tracks the group's weekly NFL parlay: one prop per game.

```sh
npm install
npm run dev        # http://localhost:5173
npm run data       # each week: refresh player history and defence ratings
npm run tickets    # after adding a picture to tickets/: read and grade the group's tickets
npm run fit        # once a year: re-measure the model
npm test
npm run typecheck
npm run lint
npm run build      # static files in dist/, which work at any path
```

## What it does

- **Games:** heat maps show the chance of reaching each line, from red (80% or more) down to grey. Hover a square, or tap it on a phone, to see what drives it: form, defence, injuries on both sides, weather, team total and venue. Each game also lists who is missing and whom that helps. Box a game to skip it.
- **Suggested ticket:** one pick per game at the risk you choose. Boxed games are replaced by a second pick from another game. Sliders set how much each part of the algorithm counts.
- **CogoBongo Bot Ticket:** one pick per game that is at least 40% likely this week, above the player's average, and less than 50% likely in a normal game for them. It takes the line this week helps most, prefers players the game itself helps (injuries, matchup, form) over ones only the sportsbook line favours, and mixes the kinds of prop. On 192 games of 2026 it said 56% and hit 60%, for lines those players normally reach 31% of the time. On 2025 it said 51% and hit 51%, but the model was fitted on that season. `src/lib/model/bot.ts` holds the rule.
- **Your ticket:** a place to plan the week's picks. It shows which games are still open and the chance that every pick hits. It stays in that person's browser.
- **Tickets:** every week's ticket, newest first, with what it hit, what it would have paid and which weeks are missing. Open a week to see its picks. Finished weeks are graded from player stats, and new ones from ESPN box scores.
- **Group:** who places the bet each week. Everyone has the same number of turns, and the weeks after that belong to the whole group. The names are in `src/lib/schedule.ts`; add a new year there.
- **Insights:** every week so far with its hits and misses, which weeks have no ticket yet, and how the same players' yards and catches would have done instead of touchdowns. Also hit rate by prop, player, position, odds, weather and more, plus near misses.
- **Research:** who keeps reaching a line, which defences to target at home or on the road, what weather does, and how accurate the model is.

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

## Data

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
- **The parlay chance treats legs as unrelated.** That is least accurate for two picks from one game.
- **Absences are inferred** from injury reports and who played last week, so late news can be missed.
- **A player with no recorded stats** waits until `npm run tickets` can tell from snap counts whether they played.
- **Only the group ticket is tracked.** $5 slips are skipped as personal parlays, except in the weeks after the turns run out, when everyone places the same $5 ticket. Those payouts are shown at eight times the slip, as one $40 ticket.
- **Planned picks and slider settings stay in one browser.** There is no sign-in or shared editing yet.
