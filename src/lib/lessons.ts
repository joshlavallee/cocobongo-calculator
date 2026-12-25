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
      ['Red', 'is very likely, then orange and yellow. Blue and grey are long shots.'],
      ['Left to right', 'gets harder, so the numbers always drop. A row that stays warm for longer has a higher ceiling.'],
      ['Hover or tap a square', 'to see why: injuries, the defence, recent form, the weather and more.'],
    ],
    takeaway: "Player A is safe up to about 50 yards, then it's closer to a coin flip. Player B only averages 22, but 30+ is a 46% chance this week because a starter is out. In a normal week it would be 27%. That's the kind of pick to look for.",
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
} satisfies Record<string, Lesson>
export type LessonId = keyof typeof LESSONS
