import type { Venue } from '../types.ts'

/** Coordinates by ESPN venue id. ESPN gives city names only, and a stadium can be far from downtown. */
const COORDINATES: Record<string, readonly [latitude: number, longitude: number]> = {
  '1353': [40.453, -3.688], // Santiago Bernabéu
  '1781': [48.924, 2.36], // Stade de France
  '2455': [51.556, -0.28], // Wembley
  '3493': [29.951, -90.081], // Caesars Superdome
  '3622': [39.049, -94.484], // Arrowhead
  '3628': [35.226, -80.853], // Bank of America
  '3673': [47.595, -122.332], // Lumen Field
  '3679': [41.506, -81.7], // Huntington Bank Field
  '3687': [32.748, -97.093], // AT&T
  '3712': [30.324, -81.637], // EverBank
  '3719': [38.908, -76.864], // Northwest
  '3727': [42.34, -83.046], // Ford Field
  '3738': [42.091, -71.264], // Gillette
  '3752': [40.447, -80.016], // Acrisure
  '3798': [44.501, -88.062], // Lambeau
  '3806': [39.901, -75.168], // Lincoln Financial
  '3810': [36.166, -86.771], // Nissan
  '3812': [39.76, -86.164], // Lucas Oil
  '3814': [39.278, -76.623], // M&T Bank
  '3839': [40.814, -74.074], // MetLife
  '3874': [39.095, -84.516], // Paycor
  '3886': [27.976, -82.503], // Raymond James
  '3891': [29.685, -95.411], // Reliant
  '3933': [41.862, -87.617], // Soldier Field
  '3937': [39.744, -105.02], // Empower Field
  '3948': [25.958, -80.239], // Hard Rock
  '3970': [33.528, -112.263], // State Farm
  '4738': [37.403, -121.97], // Levi's
  '5239': [44.974, -93.258], // U.S. Bank
  '5348': [33.755, -84.401], // Mercedes-Benz
  '5534': [51.604, -0.066], // Tottenham Hotspur
  '6501': [36.091, -115.184], // Allegiant
  '7065': [33.953, -118.339], // SoFi
  '8219': [19.303, -99.15], // Estadio Banorte
  '9119': [-37.82, 144.983], // Melbourne Cricket Ground
  '11930': [48.219, 11.625], // Munich
  '11931': [-22.912, -43.23], // Maracanã
  '11938': [42.774, -78.787], // Highmark
}

/** SoFi has a fixed canopy over the field, but ESPN lists it as outdoor. */
const COVERED_VENUES = new Set(['7065'])

export function hasRoof(venue: Venue): boolean {
  return venue.indoor || COVERED_VENUES.has(venue.id)
}

export function venueCoordinates(venueId: string): { latitude: number; longitude: number } | null {
  const found = COORDINATES[venueId]
  return found ? { latitude: found[0], longitude: found[1] } : null
}
