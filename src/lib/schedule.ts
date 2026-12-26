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

export interface DiscordAccount {
  /** Made from the account's id with the bot's token, so it survives a new display name but not a new token. */
  key: string
  /** Used when the key no longer matches. */
  name: string
}

/** Who to tag on Discord for each name on the list. */
export const DISCORD_ACCOUNTS: Record<string, DiscordAccount> = {
  Josh: { key: '259614b64706de0e', name: 'YOSH' },
  Fortin: { key: '34e32e51f4dc6319', name: 'DrTouch III' },
  Andy: { key: '30d22503116e9d18', name: 'Andytym' },
  Blake: { key: 'f6ccf316e4b9d194', name: 'BlakeOD9' },
  Jeff: { key: '64b759fd17c90086', name: 'EDBONDO' },
  James: { key: '81499c34f58baeb3', name: 'Thomas Shitt' },
  Deshy: { key: '81f4064bb34c370c', name: 'desh' },
  Matty: { key: 'cd0273bd60f72de3', name: 'Matt' },
}
