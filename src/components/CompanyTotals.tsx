import { formatPercentShort } from '../engine'

export interface CompanyTotal {
  key: string
  name: string
  total: number
  /** Green only when the engine raises no totals error for this company. */
  ok: boolean
}

/** A legal person with nobody entered behind it (see lib/unresolved). */
export interface MissingBehind {
  key: string
  name: string
  /** "husain ltd: owners not entered", "XYZ TRUST: nobody entered behind it". */
  chip: string
}

const RED = 'border-coral bg-gapTint text-coral'
const GREEN = 'border-mfzGreen bg-uboTint text-darkGreen'
const CHIP = 'inline-flex items-center gap-2 rounded-pill border px-3 py-1 text-small font-medium'

/**
 * Live per-company totals. Whether a chip is green is decided by the engine's
 * validation, not by a fresh `=== 100` check here — otherwise a company inside
 * the ±0.01 tolerance could show coral while Calculate was enabled.
 *
 * A company with no owners entered has no total to show, so it gets a red chip
 * of its own saying so, and so does a trust with nobody behind it: both hold
 * Calculate exactly as a company short of 100% does.
 */
export function CompanyTotals({
  totals,
  missing = [],
}: {
  totals: CompanyTotal[]
  missing?: MissingBehind[]
}) {
  if (totals.length === 0 && missing.length === 0) {
    return (
      <p className="text-body text-muted">
        Owner totals appear here as you enter links. Every company must total 100%.
      </p>
    )
  }

  return (
    <div className="flex flex-wrap gap-2">
      {totals.map((company) => (
        <span key={company.key} className={`${CHIP} ${company.ok ? GREEN : RED}`}>
          <span className="font-semibold">{company.name}</span>
          <span>{formatPercentShort(company.total)}%</span>
        </span>
      ))}
      {missing.map((party) => (
        <span key={`missing:${party.key}`} className={`${CHIP} ${RED}`} data-missing-behind="">
          {party.chip}
        </span>
      ))}
    </div>
  )
}
