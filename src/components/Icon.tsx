import type { ExitSymbol } from '../lib/escalator'
import { facilitySvg, symbolSvg, type FacilityIcon } from '../lib/icons'

interface SymbolIconProps {
  symbol: ExitSymbol
  size?: number
  strokeWidth?: number
  className?: string
}

export function SymbolIcon({ symbol, size = 16, strokeWidth, className }: SymbolIconProps) {
  return (
    <span
      className={`icon${className ? ` ${className}` : ''}`}
      dangerouslySetInnerHTML={{ __html: symbolSvg(symbol, size, strokeWidth) }}
    />
  )
}

interface FacilityIconProps {
  icon: FacilityIcon
  size?: number
  strokeWidth?: number
  className?: string
}

export function Icon({ icon, size = 16, strokeWidth, className }: FacilityIconProps) {
  return (
    <span
      className={`icon${className ? ` ${className}` : ''}`}
      dangerouslySetInnerHTML={{ __html: facilitySvg(icon, size, strokeWidth) }}
    />
  )
}
