# BUMS

**Why.** Show which players blew a chance they should have taken, on our tickets and across the league, so we know before picking them again.

## Agreed

- **Every game counts**, not only the ones on our tickets. Players we have picked look different from the rest, and the ones who burned a pick of ours are marked.
- **Only the player's own failures count.** Bad throws, broken-up passes and contested catches don't.
- **TD offences**, in a game without a TD: an end zone drop; a catchable, uncontested end zone pass not caught; two or more carries from inside the 5; a fumble lost inside the 10.
- **Catch and yardage offences**, on our picks only: the pick missed, but the player's drops cover the gap.
- **BUM** is one offence, cleared by one good game. **BANNED** is a second offence before clearing, and takes two good games. A good game has a TD, or reaches the line that was missed.
- Labels are warnings. Chances and bot picks don't change.
- The Playbook has the table of what counts.

## Approaches

1. **Classify plays when the data is refreshed, judge players in the browser (chosen).** The browser has the tickets, including results that settled minutes ago, and the download stays small.
2. Judge everything at refresh. Simpler to load, but late results and new tickets would show stale labels.
3. Read play-by-play in the browser. No new file, but it is 16 MB and has no drop charting.

## Parts

| Part | File |
|---|---|
| What happened on one play | `src/lib/keyPlays.ts` |
| Offences, bans and redemption | `src/lib/bums.ts` |
| Download and save | `scripts/update-bums.ts`, writes `public/data/bums.json` |
| Sharing the verdicts with every page | `src/state/bums.tsx` |
| Labels, evidence and the BUMS section | `src/components/Bums.tsx` |

## Calls made while building

- Aborted snaps aren't held against the quarterback, and kneel-downs aren't carries.
- A drop outside the end zone is shown on a missed TD pick, but isn't an offence: nobody knows they'd have scored.
- Everyone starts each season clear.
- Drops for yardage picks count the yards the ball had travelled in the air, not what they might have run after it.
