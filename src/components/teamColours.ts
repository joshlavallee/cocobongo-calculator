import type { CSSProperties } from 'react'
import type { Game, GameTeam } from '../types.ts'

/** Below this a colour is close to black, and vanishes on the dark theme. */
const TOO_DARK = 40

function brightness(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))
  return red * 0.3 + green * 0.59 + blue * 0.11
}

/** The team's main colour, or its second one when the main colour is nearly black. */
export function teamColour({ colors }: Pick<GameTeam, 'colors'>): string {
  const [main, second] = colors
  if (!main) return 'transparent'
  return `#${second && brightness(main) < TOO_DARK && brightness(second) > brightness(main) ? second : main}`
}

/** Read by the stylesheets as --away and --home. */
export const matchColours = ({ away, home }: Pick<Game, 'away' | 'home'>) => ({ '--away': teamColour(away), '--home': teamColour(home) }) as CSSProperties
