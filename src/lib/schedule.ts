/**
 * Who places the bet each week, week 1 first. To start a new season, add its year and names.
 * Everyone has the same number of turns, so the weeks past the end of a list belong to the whole group:
 * each person places the same $5 ticket.
 */
export const PLACING: Record<number, readonly string[]> = {
  2026: [
    'Josh', 'Fortin', 'Andy', 'Blake', 'Jeff', 'James', 'Deshy', 'Matty',
    'Josh', 'Fortin', 'Andy', 'Blake', 'Jeff', 'James', 'Deshy', 'Matty',
  ],
}

/** Only regular-season weeks are on the list. */
export const placerFor = (season: number, seasonType: number, week: number): string | null =>
  (seasonType === 2 && PLACING[season]?.[week - 1]) || null

/** After the list runs out, playoffs included, everyone places the same small ticket. */
export const isSharedWeek = (season: number, seasonType: number, week: number): boolean =>
  season in PLACING && (seasonType === 3 || (seasonType === 2 && week > PLACING[season]!.length))
