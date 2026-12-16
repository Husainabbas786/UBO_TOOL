import type { DisplayRisk } from '../risk/countryRisk'
import { chart } from '../theme/tokens'

/**
 * A country risk pill. Every rated country gets one, Low included: a party
 * with no chip should mean "no country entered", never "probably fine". Low is
 * drawn as the quietest chip on the page so the higher tiers still stand out.
 *
 * Coloured with inline hex rather than Tailwind classes, from the same values
 * the chart uses, so the chip is identical on screen, in the chart and in an
 * exported PNG or PDF.
 */
export function RiskChip({ rating }: { rating: DisplayRisk | null | undefined }) {
  if (!rating) return null
  const colours = chart.riskChip[rating]
  return (
    <span
      className="inline-block whitespace-nowrap rounded-pill border px-2 py-px text-[11px] font-semibold leading-4"
      style={{ background: colours.fill, borderColor: colours.stroke, color: colours.text }}
    >
      {rating}
    </span>
  )
}
