import { useSyncExternalStore } from 'react'

export const LOOKS = [
  { id: 'glass', label: 'Glass' }, { id: 'liquid', label: 'Liquid glass' }, { id: 'clay', label: 'Clay' }, { id: 'neu', label: 'Neumorphic' },
  { id: 'skeuo', label: 'Skeuomorphic' }, { id: 'paper', label: 'Paper' }, { id: 'classic', label: 'Classic' },
] as const
export type Look = (typeof LOOKS)[number]['id']

/** Each palette's name and three colours to show for it. The colours themselves are in palettes.css. */
export const PALETTES = {
  coco: { label: 'Coco Bongo', swatch: ['#6cc3f0', '#bd93f9', '#ffb48f'] },
  splash: { label: 'Splash', swatch: ['#182733', '#6cc3f0', '#5fd6c0'] },
  sunset: { label: 'Sunset', swatch: ['#ff7fae', '#ff9f7a', '#ffd08a'] },
  turf: { label: 'Turf', swatch: ['#19291f', '#7fd69a', '#e5d27a'] },
  clear: { label: 'Clear', swatch: ['#f7f8fa', '#b8d0ee', '#8b94a3'] },
  linen: { label: 'Linen', swatch: ['#e4ded4', '#b9ae9c', '#267f59'] },
  soft: { label: 'Soft grey', swatch: ['#e0e5ec', '#a3b1c6', '#5b7cfa'] },
  'clay-lavender': { label: 'Lavender', swatch: ['#f7f5fb', '#b8a6ff', '#ff7a6b'] },
  'clay-sky': { label: 'Sky', swatch: ['#f7f5fb', '#9ec9f0', '#ff7a6b'] },
  'clay-mint': { label: 'Mint', swatch: ['#f7f5fb', '#7dd4a8', '#ff7a6b'] },
  'clay-peach': { label: 'Peach', swatch: ['#f7f5fb', '#ffb59e', '#ff7a6b'] },
  'clay-pink': { label: 'Pink', swatch: ['#f7f5fb', '#f5b8d0', '#ff7a6b'] },
  'clay-lemon': { label: 'Lemon', swatch: ['#f7f5fb', '#f5d77a', '#ff7a6b'] },
} as const
export type Palette = keyof typeof PALETTES

const OURS: Palette[] = ['coco', 'splash', 'sunset', 'turf']
/** What each theme offers, starting with the one it opens in. */
export const PALETTES_FOR: Record<Look, Palette[]> = {
  glass: [...OURS, 'clear'],
  liquid: [...OURS, 'clear'],
  clay: ['clay-lavender', 'clay-sky', 'clay-mint', 'clay-peach', 'clay-pink', 'clay-lemon', ...OURS],
  neu: ['soft', ...OURS],
  skeuo: ['linen', ...OURS],
  paper: OURS,
  classic: OURS,
}

const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const page = () => document.documentElement.dataset
/** The page itself remembers the theme. index.html sets it before the first paint, so it never flashes. */
export const useLook = () => useSyncExternalStore(subscribe, () => (page().look ?? 'glass') as Look)
export const usePalette = () => useSyncExternalStore(subscribe, () => (page().palette ?? 'coco') as Palette)

/** The palette someone last chose in each theme. */
function savedPalettes(): Partial<Record<Look, Palette>> {
  try { return JSON.parse(localStorage.getItem('coco-bongo:palettes') ?? '{}') ?? {} } catch { return {} }
}

export function savePalette(look: Look, palette: Palette) {
  if (palette === 'coco') delete page().palette
  else page().palette = palette
  try {
    localStorage.setItem('coco-bongo:palettes', JSON.stringify({ ...savedPalettes(), [look]: palette }))
    localStorage.setItem('coco-bongo:palette', palette)
  } catch { /* It lasts until the page closes. */ }
  listeners.forEach((listener) => listener())
}

/** Each theme comes back in the colours it was left in. */
export function saveLook(look: Look) {
  page().look = look
  try { localStorage.setItem('coco-bongo:look', look) } catch { /* It lasts until the page closes. */ }
  const [usual] = PALETTES_FOR[look]
  const saved = savedPalettes()[look]
  savePalette(look, saved && PALETTES_FOR[look].includes(saved) ? saved : usual!)
}
