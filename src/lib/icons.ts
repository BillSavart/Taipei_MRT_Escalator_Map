import type { ExitSymbol } from './escalator'

/**
 * Inline SVG icons (24×24, stroke = currentColor). Kept as strings so the same
 * markup can be used both in React components and inside other SVG.
 */
const clock = '<circle cx="17.5" cy="17" r="4.5"/><path d="M17.5 14.8v2.4l1.5 1"/>'

const SYMBOL_BODY: Record<ExitSymbol, string> = {
  up: '<path d="M12 20V4M5 11l7-7 7 7"/>',
  down: '<path d="M12 4v16M5 13l7 7 7-7"/>',
  both: '<path d="M7.5 20V4M3 8.5 7.5 4 12 8.5M16.5 4v16M12 15.5l4.5 4.5 4.5-4.5"/>',
  upMostly: `<path d="M8 20V4M3 9l5-5 5 5"/>${clock}`,
  downMostly: `<path d="M8 4v16M3 15l5 5 5-5"/>${clock}`,
  schedule: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  oneway: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  elevator: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M9 9.5l3-3 3 3M9 14.5l3 3 3-3"/>',
  none: '<path d="M6 12h12"/>',
}

const FACILITY_BODY = {
  stairs: '<path d="M3 20h5v-5h5v-5h5V5h3"/>',
  elevator: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M9 9.5l3-3 3 3M9 14.5l3 3 3-3"/>',
  accessible:
    '<circle cx="11" cy="4" r="1.8"/><path d="M11 7.5v6h5.5l2.5 6"/><path d="M11 10.5h5"/><path d="M8 10.8a5.6 5.6 0 1 0 7.6 7.5"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  pin: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  warning: '<path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.5M12 17.2v.3"/>',
} as const

export type FacilityIcon = keyof typeof FACILITY_BODY

function wrap(body: string, size: number, strokeWidth: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}

export function symbolSvg(symbol: ExitSymbol, size = 16, strokeWidth = 2.6): string {
  return wrap(SYMBOL_BODY[symbol], size, strokeWidth)
}

export function facilitySvg(icon: FacilityIcon, size = 16, strokeWidth = 2): string {
  return wrap(FACILITY_BODY[icon], size, strokeWidth)
}

/** Inner SVG markup of a symbol, for embedding inside an existing <svg> (24×24 coordinate space). */
export function symbolBody(symbol: ExitSymbol): string {
  return SYMBOL_BODY[symbol]
}
