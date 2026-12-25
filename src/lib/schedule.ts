/**
 * Who places the bet each week, week 1 first. To start a new season, add its year and names.
 * Weeks past the end of a list are open.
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
