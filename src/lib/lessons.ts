export interface Lesson {
  title: string
  /** What the chart helps decide. */
  question: string
  points: [part: string, meaning: string][]
  /** Reads the made-up example on the Playbook page. */
  takeaway: string
}

/** How to read each chart. Shown in full on the Playbook page, and beside the real charts. */
export const LESSONS = {
  heat: {
    title: 'Chance of reaching each line',
    question: 'Who is likely to get there this week, and how high can we go?',
    points: [
      ['Each row', 'is a player, and each column is a line to reach.'],
      ['The number', 'is the percent chance they reach it this week. 62 means about 6 times in 10.'],
      ['Purple', 'means it could happen, and the more a square stands out, the likelier it is. Grey is a long shot. Green and red are kept for results.'],
      ['Left to right', 'gets harder, so the numbers always drop. A row that stays strong for longer has a higher ceiling.'],
      ['Hover or tap a square', 'to see why: injuries, the defence, recent form, the weather and more.'],
    ],
    takeaway: "Player A is safe up to about 50 yards, then it's closer to a coin flip. Player B only averages 22, but 30+ is a 43% chance this week because a starter is out. In a normal week it would be 24%. That's the kind of pick to look for.",
  },
  reliable: {
    title: 'Who keeps reaching a line',
    question: 'Does this player get there most weeks, or did one big game fool us?',
    points: [
      ['Each bar', 'is one game, oldest on the left. Taller means more yards, catches or touchdowns.'],
      ['The dashed line', 'is the number we need.'],
      ['Solid green', 'reached it. A red outline fell short.'],
    ],
    takeaway: "7 of 10 is steady, and two of the three misses weren't close. Look for green bars spread across the season, not one tall bar next to a run of red.",
  },
  defences: {
    title: 'Defences to target and avoid',
    question: 'Which matchups help our player?',
    points: [
      ['Orange', 'means the defence allows more than those players usually get. Good for us.'],
      ['Blue', 'means it allows less. Be careful.'],
      ['Stronger colour', 'means a bigger difference. Near grey means an average matchup.'],
    ],
    takeaway: "Team A is one to target with receivers (+24%) but not with running backs (-18%). Always read the column for your player's position, not the whole row.",
  },
  effects: {
    title: 'What injuries and the weather really do',
    question: 'Is the wind, or a missing starter, worth changing a pick for?',
    points: [
      ['Each number', "compares players with their own average. +22% means about a fifth more than they usually get."],
      ['Orange and blue', 'mean the same as above: orange is more, blue is less.'],
      ['"Too few"', "means there weren't enough games to say anything."],
    ],
    takeaway: "Strong wind hurts the passing game but barely touches the run, so that's a day for running backs. Anything within about 5% isn't worth changing a pick for.",
  },
  trust: {
    title: 'How far to trust the estimates',
    question: 'When the site says 70%, does it happen 70% of the time?',
    points: [
      ['Left to right', 'is the chance we gave. Bottom to top is how often it really happened.'],
      ['The dashed line', 'is perfect: said 50%, happened 50%.'],
      ['A dot below the line', 'means we were too hopeful. Above it, we were too careful.'],
    ],
    takeaway: 'Most dots sit on the line, so those chances can be trusted. The 70% dot is low: those picks only hit 60% of the time, so treat a 70% like that as a 60%.',
  },
  books: {
    title: 'Against opening sportsbook lines',
    question: 'Who guesses better, us or the sportsbook?',
    points: [
      ['Ours, Books and Blended', 'are average errors, so the lowest number wins.'],
      ['Blended', 'mixes our estimate with the sportsbook line.'],
      ['Lean', 'is how much of that mix comes from the sportsbook.'],
    ],
    takeaway: 'On receiving yards the sportsbook beats us, so our estimates lean on it by 70%. Mixing the two does best in both rows, which is why the site shows the blend.',
  },
  ranges: {
    title: 'Hit rates, and touchdowns or yards',
    question: 'Are we really good at something, or just lucky so far?',
    points: [
      ['The purple dot', 'is how often we hit.'],
      ['The band', "is where our true rate probably is. Few picks make a wide band, because we can't be sure yet."],
      ['The upright tick', 'is what the odds or our estimates expected.'],
    ],
    takeaway: "Receptions are a real strength: the whole band is past the tick. Rushing yards look just as good at 75%, but that's 3 of 4 and the band still covers the tick, so it could be luck.",
  },
  sizes: {
    title: 'How many picks is too many',
    question: 'What does each extra pick cost us?',
    points: [
      ['Each row', 'is a ticket size. Every pick on it has to hit.'],
      ['At our rate', 'is how often a ticket that size wins if we keep hitting as often as we do now.'],
      ['At 60% a pick', 'is the same ticket with safer picks.'],
      ['Our tickets', "is how many past tickets would have won if we'd kept only that many of their likeliest picks."],
    ],
    takeaway: "At 40% a pick, going from 3 picks to 7 turns 1 win in 16 into 1 in 610. The payout grows too, so smaller isn't automatically better value, but it wins far more often.",
  },
  losses: {
    title: 'How tickets were lost',
    question: 'Are we one pick away, or nowhere near?',
    points: [
      ['Each row', 'is a number of missed picks. The bar counts the losing tickets that had that many.'],
      ['Long bars at the top', 'mean we keep losing by one pick. Skipping a game could turn that around.'],
      ['Long bars at the bottom', 'mean the picks are too risky overall.'],
    ],
    takeaway: "Here half the losing tickets missed four or more. Skipping one game wouldn't save those. Safer picks would do more.",
  },
  bums: {
    title: 'Bums and bans',
    question: 'Who wasted a chance they should have taken?',
    points: [
      ['🍑 BUM', 'means one offence. A good game clears it.'],
      ['🚔 BANNED', 'means another offence before making up for the last one. It takes two good games to come back.'],
      ['A good game', 'has a touchdown. If they missed our catches or yards pick, reaching that line counts too.'],
      ['A solid label', "is a player we've picked this season. An outline is anyone else."],
      ['💸', 'means it cost us a pick. It stays all season.'],
      ['Catches and yards', "count only on our own missed picks, when the player's drops would have covered the gap."],
    ],
    takeaway: "Player A dropped a touchdown we needed, so they're a bum until they score. Player B was stopped twice from inside the 5, then did it again: leave them off the ticket until they've scored in two games. Everyone starts a new season clear, and labels never change the chances.",
  },
  due: {
    title: 'Due',
    question: 'Who was steady, then went quiet?',
    points: [
      ['⏰ DUE', 'means they reached a line in at least 5 of 6 games, then missed it three times in a row. For touchdowns, scoring in 3 of 6 is enough.'],
      ['It only shows', 'when they still get the ball as much, their usual quarterback is playing, and this defence isn\'t a tough one.'],
      ['The brackets', 'name what made a quiet game likelier: a tough defence, a different quarterback, snow, heavy rain or strong wind.'],
      ['The chance', 'already counts the slump, so the label never changes it.'],
    ],
    takeaway: "A reason to look closer, not a reason to bet. Since 2022, players with this label scored in 25% of games, and reached their usual line in 47% for other props. Slumps don't have to end on schedule.",
  },
} satisfies Record<string, Lesson>
export type LessonId = keyof typeof LESSONS
