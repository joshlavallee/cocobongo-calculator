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

The current week only. A heat map shows each player's chance of reaching each line, in purple: the more a square stands out, the likelier it is. Green and red are kept for results. Hover a square, or tap it on a phone, to see what moved the number: form, defence, injuries on both sides, weather, expected points, and home or away.

Choose a game for its kickoff, weather, betting line and who is missing, and whom that helps.

<img src="docs/screenshots/game.webp" alt="A game page for Packers at Bears with weather, betting line and missing players" width="900">

**CogoBongo Bot Ticket** picks one prop per game that is likely this week but would be out of the ordinary for that player, and says why. Switch it to Safest, TD Only, Multi TD or Mongo (long shots) for other kinds of ticket. Every style's picks are saved before each kickoff, so its record can't be improved with hindsight. Best Bet is the one scored against us.

Once games start, **our ticket updates live**: how far each pick has got, how far it has to go, and the time left in the game. It checks every 30 seconds while the page is open.

A ticket's **chance of winning** follows the games, with a chart of its swings. `src/lib/live.ts` works out each pick from the score and the clock, and `src/lib/model/links.ts` allows for picks that rise and fall together. When one pick is left, the ticket moves to the top under **One pick away**. Each pick also says whether Bet365's price was good, fair or bad for its chance.

**Best pick in each game** finds the strongest over or under at the risk you choose. Each game also lists picks that help each other and lines that moved. Open a player to compare them with another. **Tune the algorithm** sets how much each factor counts.

**⏰ DUE** marks a steady player who has gone quiet for three games with the same workload. It is information, not a tip: `src/lib/due.ts` holds the rule and how often such slumps ended.

<img src="docs/screenshots/algorithm.webp" alt="Nine sliders for tuning the algorithm, above the best pick in each game" width="900">

### Our Tickets

Every week's ticket, with what hit, what missed and what it would have paid. Open a week for every final score. Hover a game to highlight our picks in it, in green or red. Each week also gets a short recap, and a replay that swaps our touchdowns for the same players' catches or yards.

<img src="docs/screenshots/past-tickets.webp" alt="A past ticket with 5 of 9 picks hit, and two picks highlighted for the Titans and Lions game" width="900">

🤕 marks a missed pick whose player left the game hurt, with the injury and roughly when. It is pieced together from injury notes in the play-by-play, snap counts and the next injury report, so it says "probably" when no note names the player.

### Bums & Bans

Names players who blew a chance they should have taken: an end zone drop, two failed carries from inside the 5, a fumble at the goal line. One offence makes a 🍑 BUM, and a second before a good game gets them 🚔 BANNED. Players we've picked have a solid label, and 💸 marks the ones who cost us a pick. The labels follow them around the site, and the Playbook has the full rules.

### Insight and Research

**Insight** looks for our habits: how we do against the bot, who keeps letting us down, what each extra pick costs, whether yards or catches would have beaten our touchdowns, our hit rate by prop, position, odds and weather, and how tickets were lost. **Research** covers the league: who keeps reaching a line, which defences to target, and what injuries and weather do.

| Insight | Research |
|---|---|
| <img src="docs/screenshots/insight.webp" alt="Hit rates for touchdowns against yards and catches"> | <img src="docs/screenshots/research.webp" alt="Players who most often reach 50 receiving yards, with a game by game chart"> |

### Group and Playbook

**Personal Plops** shows everyone's own tickets from Discord, one person at a time, with their stats and habits beside the group's. **Group** has the season's leaderboard and awards, and lists who places the bet each week. The next three are under **Help** in the menu. **Our Bot** explains how to post tickets on Discord. **Playbook** explains how to read every chart, using made-up examples. **Our Model** shows how the chances are made, how good they are and what was tested. The info button beside each chart opens the same explanation.

### Price checker

Each upcoming game lists the lowest price worth taking for its props: 1.05 divided by our chance. Type Bet365's price to see whether it's good, fair or bad. The rules are in `src/lib/value.ts`, the same ones that tag tickets, and typed prices stay in the browser. The Help page's pictures are in `src/assets/prices`.

### Themes

Seven themes, each in dark and light with its own list of colours: glass, liquid glass, clay, neumorphic, skeuomorphic, paper and classic. Shapes and shadows are in `src/themes.css`, with the materials of liquid glass, clay, neumorphic and skeuomorphic in `src/looks`, colours in `src/palettes.css`, and which goes with which in `src/state/look.ts`. The four newest follow setproduct.com's design guides, with darker text where the guides' own colours were too faint to read.

### On a phone

Add it to the home screen to open it like an app. `public/sw.js` keeps the last pages, player history and scores for when there's no connection.

<img src="docs/screenshots/phone.webp" alt="This Week on a phone, and the menu in the dark and light themes" width="900">

## Run it yourself

Needs Node 22 or later.

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run data` | Refreshes player history and defence ratings, then saves the bot's picks. Run it each week. |
| `npm run stats`, `npm run bums`, `npm run scores`, `npm run bot` | The parts of `npm run data` |
| `npm run discord -- picks` | Shows the Discord message without sending it. Also `results`. |
| `npm run tickets` | Reads and grades the pictures in `tickets/` |
| `npm run discord-tickets` | Adds the tickets posted on Discord. The publish step runs it. |
| `npm run fit` | Measures the model again. Once a year is enough. |
| `npm test`, `npm run typecheck`, `npm run lint` | The checks that run before publishing |
| `npm run build` | Builds static files in `dist/`, which work at any path |

Built with React, TypeScript and Vite. There is no server: the site is static files, plus live data fetched in the browser.

## Group tickets

Pictures in `tickets/` become the group's history, which ships with the site so everyone sees the same record. `tickets/README.md` explains the folder. The pictures are never committed: only the picks and results in `public/data/tickets.json` are.

Once the Discord bot is set up, whoever places the bet can post the screenshot there instead. See [Discord](#discord).

## Publishing

`.github/workflows/site.yml` publishes to GitHub Pages after every push to `main` and once a day in season. It refreshes player data, saves the bot's picks, runs the checks and builds. The published site keeps the bot's record between commits: each run reads the picks back from it, changes only the ones whose games haven't started, and stops if it can't. The weekly routine, on the computer that has the pictures:

```
npm run data       # latest player stats
npm run tickets    # after adding the new picture to tickets/
git add -A && git commit -m "Add this week's ticket" && git push
```

The site updates a few minutes later. In the repository's settings, Pages must have its source set to "GitHub Actions".

## Discord

One bot does seven jobs. None runs until it is set up.

- **Collects ideas.** Messages in the updates channel that start with `Idea:` become GitHub issues with the `idea` label, every night before the update goes out. Open ones are the queue. Add the `planned` label to accept one. Close it as completed once it ships, or as not planned to discard it. The bot shows each step on the Discord message (💡 🛠️ ✅ ❌) the next time it runs.
- **Posts what's new.** Add an entry to `CHANGELOG.md` with each change people will notice. At 10 PM Winnipeg time, `.github/workflows/updates.yml` posts the entries that aren't in the updates channel yet (`DISCORD_UPDATES_CHANNEL`). Run that workflow by hand to post sooner.
- **Reads the group's ticket.** In Bet365, open the ticket under My Bets, tap Share and send it to the tickets channel. From an hour before a game until it ends, on any day, `.github/workflows/watch.yml` looks for new posts every 10 minutes. The daily publish catches the rest. GitHub's timers can be hours late, so the watcher wakes every half hour, waits when a game or the Sunday call is less than 12 hours away, does its own timing, and starts its own next run. Once the site is updated, the bot marks the post ✅ and replies with every pick it read, or marks it ⚠️ and says why it couldn't. On Sunday at 10 AM Winnipeg time it tags whoever's turn it is to place the ticket, unless it is already in. If there is still no ticket by 1:15 PM, it asks once more. Who gets tagged is in `DISCORD_ACCOUNTS` in `src/lib/schedule.ts`. Those keys are made with the bot's token, so after a token reset it goes by display name until they are updated.
- **Says when it last looked.** Every check notes its time and what started it, on the `bot-status` branch (`check.json`) or with the published site. The site shows the newest of the two, and works out the next one in `src/lib/checks.ts`. Change that file when a workflow's timing changes.
- **Reads everyone's own tickets** from a second channel, on the same schedule. See [Personal tickets](#personal-tickets).
- **Follows tickets.** While games are on, the watcher replies to a ticket once when it is one pick away, wins, loses, or has a player ruled out. The emoji it leaves on the post is how it remembers. It also saves each ticket's chance to `swings.json` on the `bot-status` branch, for the chart.
- **Says when it's in trouble.** If a publish, the watcher or the nightly update fails, it messages Josh, at most once every three hours (`scripts/report-trouble.ts`).
- **Posts messages.** The bot ticket on Sunday mornings, and the week's results on Tuesdays.

How tickets in the channel work:

- Several pictures in one post count as one ticket.
- The newest post for a week replaces an older one. Deleting a post removes its ticket at the next publish.
- No clear picture? Type it: a first line that says `Ticket week 17`, then one pick per line.
- A `void: Player Name` line beside the picture refunds that pick.
- One snap of any kind keeps a pick alive, from ESPN's game rosters. A player who never got on the field is a refund, and so is one noted as hurt in the first half who played no more than half the snaps.
- A ticket in the `tickets/` folder wins over Discord's for the same week.
- $5 slips are skipped until week 17, as in the folder. From then on any $5 slip counts as the group's, so keep side parlays out of this channel.
- Pictures aren't saved, and the site never shows who posted the group's ticket.

### Personal tickets

- Every post is a ticket of its own, at any stake. To fix one, its owner replies with the pick's number and the right prop, such as "pick 2 is 60+ receiving yards". The reply has to stay, because each publish reads it again. In the group's channel anyone can fix a pick.
- Tickets belong to the Discord account that posted them, so they survive a change of name. The site shows the server's display name.
- `public/data/personal.json` is made at each publish and never committed, because it holds people's names. It has a scrambled key for each account, made with the bot's token, instead of the Discord ID. Resetting the token changes the keys: tickets from the last 200 days move to the new ones by themselves, and older ones don't.
- Everyone the private channel was shared with is listed, by name or through a role, even without a ticket. The server's owner and administrators can open every channel, so they are only listed if they were added too, or once they have a ticket. Discord only allows that when **Server Members Intent** is on. Without it, people appear once they have written something there.
- When a slip's prices don't multiply to its payout, the picture is read again in other ways (`PASSES` in `scripts/nfl/slips.ts`), and a reading that adds up wins. Saved personal tickets that don't add up are read again on every publish, and corrected with a new reply.
- A 💰 reaction from anyone on a $5 ticket enters it in the shared $5 pool, and so does "donation" or 💰 in its message, which the bot then marks with its own 💰. At any other wager, or one that couldn't be read, neither does anything. The site labels it **Shared $5**.
- They never count in the group's record or the model.
- What someone bet is saved encrypted with the bot's token, because the file is public, and nothing on the site shows it. It is kept for a future where people can sign in and see their own. After a token reset, posts from the last 200 days are read again; older wagers are lost.

### Setting it up

1. At https://discord.com/developers/applications, create an application and open its **Bot** page. Turn off **Public Bot**. Turn on **Message Content Intent**, which lets it see pictures, and **Server Members Intent**, which lets it list who is in the personal tickets channel.
2. On the same page, reset the token and copy it. In this repository on GitHub, open Settings, then Secrets and variables, then Actions. Save it as a secret named `DISCORD_BOT_TOKEN`. Anyone with the token controls the bot, so don't share it.
3. On the application's **OAuth2** page, tick the `bot` scope and these permissions: View Channels, Send Messages, Read Message History, Add Reactions. Open the link it makes to add the bot to the server.
4. Make a channel only for the group's tickets. If it's private, add the bot to it.
5. In Discord's settings, under Advanced, turn on Developer Mode. Right-click a channel to copy its ID. On the **Variables** tab beside the secrets, save `DISCORD_TICKETS_CHANNEL` for the group's tickets, `DISCORD_PERSONAL_CHANNEL` for everyone's own and `DISCORD_POSTS_CHANNEL` for the bot's messages.

GitHub pauses schedules after 60 days without a commit, so check the Actions page before each season.

## How a pick is scored

```
projection = own recent average × form, workload and time on the field × defence × teammates out × defenders out × team total and pace × weather × home or away
blended    = projection pulled toward the sportsbook's line, or cut when the book left the player out
chance     = how often players with that projection reached the line
```

- `scripts/fit-model.ts` measures every strength on 2022 to 2025 and tests on 2026, which the fit never sees. The slider value 1.0 means "as measured".
- On 2026, the chances were close to what happened. The **Our Model** page has the full comparison, and every idea that was tested.
- The single best-looking pick per game: said 77%, hit 73%; said 62%, hit 62%; said 49%, hit 43%.
- Time on the field (snap share lately against usual) and how many plays each team runs were added in December 2026, after refitting with each season from 2023 to 2026 held out in turn.
- A game played without a target or carry counts as zero, from snap counts, once that game's stats are in. nflverse leaves those games out, which made part-time receivers and tight ends look better than they are. Checked with each season from 2023 to 2026 held out in turn. Quarterbacks are left out because it made passing worse, and a separate factor for the level of the snap share added nothing.
- When a game has at least 11 players listed and someone is not among them, the projection is cut. The cut is measured on weeks 1 to 9 and checked on the weeks after.
- Raise `NFL_FORMAT` when `nfl.json` changes shape, and run `npm run fit` after changing any input.
- Workload counts targets, how far downfield they were thrown, and carries. It made every catch and yardage estimate better on both 2025 and 2026. Carries and targets near the goal line were tested for touchdowns too, and made those estimates worse, so they were left out.
- Sportsbook lines beat the model on their own for every yardage and catch prop, so picks lean on them.
- The group's own record moves the ranking only. It never changes a chance, and small samples are pulled hard toward zero.

### The bot ticket

A pick must be at least 40% likely this week, above the player's average, and less than 50% likely in a normal game for them. The bot takes the line this week helps most, prefers players the game itself helps (injuries, matchup, form) over ones only the sportsbook line favours, and mixes the kinds of prop.

On 225 games of 2026 it said 55% and hit 59%, for lines those players normally reach 30% of the time. On 2025 it said 52% and hit 51%, but the model was fitted on that season. `src/lib/model/bot.ts` holds the rule.

That is **Best Bet**, the default, and the only one scored against us (`public/data/bot.json`). The other styles are saved before each kickoff too, in `public/data/bot-styles.json`, so they can be reviewed on This Week and Our Tickets. On the same games:

| Style | Picks | 2026 said / hit | 2025 said / hit |
|---|---|---|---|
| Safest | Likeliest pick per game, at a line of at least half the player's average | 88% / 90% | 86% / 85% |
| TD Only | Likeliest touchdown scorer per game | 52% / 55% | 49% / 49% |
| Multi TD | Likeliest to score twice, from the best half of the games | 23% / 28% | 21% / 21% |
| Mongo | 12% to 25% chances that this week helps | 22% / 21% | 22% / 24% |

## Where to change things

| To change | Edit |
|---|---|
| Who places the bet each week | `src/lib/schedule.ts` |
| The words that explain each chart | `src/lib/lessons.ts` |
| What makes a bum, and how a ban is lifted | `src/lib/bums.ts`, `src/lib/keyPlays.ts` |
| The words and tested ideas on Our Model | `src/lib/modelNotes.ts` |
| When the goal-line warning shows | `src/lib/goalLine.ts` |
| What counts as hurt, robbed, close or never likely | `src/lib/misses.ts` |
| How a slip is read | `src/lib/readSlip.ts` |

## Where the data comes from

| Source | Used for | Refreshed |
|---|---|---|
| nflverse | Player games, snap counts, defence ratings | `npm run data` |
| nflverse play-by-play, with FTN's hand charting | Drops, goal-line carries and fumbles, for the bum labels | `npm run data` |
| ESPN | Schedule, live and final results, injuries, team colours, DraftKings lines | Live |
| Open-Meteo | Forecasts and past weather | Live, and `npm run data` |

Everything in `public/data/` except hand-checked tickets, and `src/lib/model/fit.json`, is generated. `lines.json` isn't committed: each publish saves the morning's DraftKings lines, and the site only asks ESPN for a game's latest when someone opens it. Downloads are kept in `.cache/`.

## Limitations

- **The sportsbook line behind the estimates is DraftKings'**, and it comes without prices, so nothing here proves a profit. Turn its slider to 0 to leave it out.
- **Double coverage isn't measured.** Box scores don't show it. The model uses what did show up: a missing corner helps the top two receivers most.
- **Screenshot reading was tuned on this group's bet365 slips**, so other layouts may need a correction by hand. `src/lib/readSlip.ts` holds the rules.
- **No real playoff slip has been read yet.** The dates and rounds are tested with made-up ones.
- **Live numbers follow ESPN's box score**, so they can trail the broadcast, and a pick that is "there now" can still slip back until the game ends.
- **Unders are graded, not suggested.** The bot reads and settles them, but the picks and heat maps are about reaching a line. Kickers, defences and first-scorer props aren't supported.
- **Drops are charted by hand** and arrive a few days after the games, so a bum label can be late. Nobody records whether a failed carry was the runner's fault or the blocking.
- **Absences are inferred** from injury reports and who played last week, so late news can be missed.
- **A player with no recorded stats** is checked against ESPN's game rosters, then snap counts, to see whether they played.
- **Only the group ticket is tracked.** $5 slips are skipped as personal parlays, except in the weeks after the turns run out, when everyone places the same $5 ticket. Those payouts are shown at eight times the slip, as one $40 ticket.
- **Slider settings stay in one browser.** There is no sign-in.
