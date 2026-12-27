import type { ReactNode } from 'react'
import type { Shade } from '../lib/describe.ts'

const PATHS = {
  sun: <><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5" /></>,
  moon: <path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2Z" />,
  palette: <><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.6-2.2-.5-1.6.4-2.8 2-2.8h2.2c1.7 0 2.7-1.2 2.7-3.2 0-4.9-3.8-8.8-8.5-8.8Z" /><path d="M7.5 12v.01M9.7 8v.01M14.4 8v.01" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  sliders: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></>,
  cloud: <path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11 3.8 3.8 0 0 0 7 18.5Z" />,
  rain: <><path d="M7 14.5h10a3.7 3.7 0 0 0 .5-7.35A5.6 5.6 0 0 0 6.7 7.6 3.5 3.5 0 0 0 7 14.5Z" /><path d="M9 18v2M15 18v2" /></>,
  heavyRain: <><path d="M7 13h10a3.7 3.7 0 0 0 .5-7.35A5.6 5.6 0 0 0 6.7 6.1 3.5 3.5 0 0 0 7 13Z" /><path d="M8.5 16 7 21M12.7 16l-1.5 5M17 16l-1.5 5" /></>,
  snow: <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M12 6.5l-2-2M12 6.5l2-2M12 17.5l-2 2M12 17.5l2 2" />,
  wind: <path d="M3 9h11a2.8 2.8 0 1 0-2.7-3.6M3 13h15a2.8 2.8 0 1 1-2.7 3.6M3 17h7a2.2 2.2 0 1 1-2.1 2.8" />,
  temperature: <><path d="M10 14.2V5a2.2 2.2 0 0 1 4.4 0v9.2a4.2 4.2 0 1 1-4.4 0Z" /><path d="M12.2 9v8" /></>,
  roof: <path d="M3 12c1.6-5 5-7.5 9-7.5s7.4 2.5 9 7.5M3 12h18M5 12v7.5h14V12" />,
  hot: <path d="M12 3c.6 3.6 4.8 5.4 4.8 10.4A4.9 4.9 0 0 1 12 20.5a4.9 4.9 0 0 1-4.8-5c0-2.3 1.2-3.5 2-5 .8 1 1.3 1.5 1.9 1.7C11.4 9 10.7 6 12 3Z" />,
  trend: <path d="M3 16.5 9 10.5l4 4 8-8M15.5 6.5H21V12" />,
  injury: <path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5Z" />,
  line: <path d="M4 12h16M8 7l-4 5 4 5M16 7l4 5-4 5" />,
  home: <path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9" />,
  shield: <path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.3 7 9 4.1-1.7 7-4.7 7-9V6l-7-2.5Z" />,
  points: <path d="M4 19.5V13M10 19.5V8.5M16 19.5V11M21 19.5V4.5" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5.2l3.4 2" /></>,
  pin: <><path d="M12 21c4.6-4.7 6.8-8 6.8-11.2a6.8 6.8 0 0 0-13.6 0C5.2 13 7.4 16.3 12 21Z" /><circle cx="12" cy="9.8" r="2.4" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.4v.2" /></>,
  people: <><circle cx="9" cy="8" r="3.2" /><path d="M3 19.5c.5-3.8 2.7-5.7 6-5.7s5.5 1.9 6 5.7M16 5.2a3 3 0 0 1 0 5.7M17.5 14c2 .6 3.2 2.4 3.5 5.5" /></>,
  /* Odds styles: a plus and a minus, 0.0, and a half. */
  american: <path d="M8 4v9M3.5 8.5h9M12.5 17.5h8" />,
  decimal: <><rect x="3" y="6.5" width="6" height="11" rx="3" /><path d="M12 17.4v.01" strokeWidth="2.6" /><rect x="15" y="6.5" width="6" height="11" rx="3" /></>,
  fractional: <path d="M4.6 5.6 7 4v7.4M18 4 6 20M14.3 15a2.4 2.4 0 1 1 4.2 1.6L14.2 20.5h5" />,
} satisfies Record<string, ReactNode>
export type IconName = keyof typeof PATHS

/** Decorative: always sits beside or inside something with a text label. */
export function Icon({ name, size = 18, shade }: { name: IconName; size?: number; shade?: Shade | undefined }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={shade ? `var(--shade-${shade})` : 'currentColor'} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
