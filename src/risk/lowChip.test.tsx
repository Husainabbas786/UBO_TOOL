import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RiskChip } from '../components/RiskChip'
import { IntermediariesTable } from '../components/results/IntermediariesTable'
import { OwnershipChart } from '../components/results/OwnershipChart'
import { SummaryBlock } from '../components/results/SummaryBlock'
import { calculate } from '../engine'
import { SAMPLE_LINKS } from '../engine/sample'
import { layoutChart, riskChipWidth } from '../lib/chartLayout'
import { chart } from '../theme/tokens'
import { resolveRisk } from './countryRisk'
import { jurisdictionRisk, type CountryMap } from './jurisdiction'

/** WCAG relative luminance of a #RRGGBB colour. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** The Load example, everyone in the UAE, plus a director in the United States. */
const sample = () =>
  calculate(SAMPLE_LINKS, {
    targetKey: 'abc ltd',
    threshold: 25,
    management: [{ id: 'm-1', name: 'Jane Doe', designation: 'Director' }],
  })
const LOW: CountryMap = new Map([
  ['masood', 'United Arab Emirates'],
  ['xyz ltd', 'United Arab Emirates'],
  ['husain', 'United Arab Emirates'],
  ['dinesh', 'United States'],
  ['abc ltd', 'United Arab Emirates'],
  ['jane doe', 'United States'],
])

describe('the Low chip', () => {
  it.each([
    ['United Arab Emirates', 'individual'],
    ['United Arab Emirates', 'company'],
    ['United States', 'individual'],
    ['United States', 'company'],
  ] as const)('resolves %s (%s) to Low', (country, type) => {
    expect(resolveRisk(country, type)).toBe('Low')
  })

  it('reads "Low"', () => {
    expect(renderToStaticMarkup(<RiskChip rating="Low" />)).toMatch(/>Low<\/span>$/)
  })

  it('still draws nothing when there is no rating', () => {
    expect(renderToStaticMarkup(<RiskChip rating={null} />)).toBe('')
    expect(riskChipWidth(null)).toBe(0)
  })

  it('passes AA on its own fill, and on the chart surface', () => {
    const low = chart.riskChip.Low
    expect(contrast(low.text, low.fill)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(low.text, chart.surface)).toBeGreaterThanOrEqual(4.5)
  })

  it('is quieter than Medium: grey, with a lighter border than its text', () => {
    const low = chart.riskChip.Low
    // Neutral: the three channels sit within a narrow band of each other.
    for (const hex of [low.fill, low.stroke, low.text]) {
      const [r, g, b] = [1, 3, 5].map((o) => Number.parseInt(hex.slice(o, o + 2), 16))
      expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThanOrEqual(40)
    }
    expect(contrast(low.stroke, chart.surface)).toBeLessThan(
      contrast(chart.riskChip.Medium.stroke, chart.surface),
    )
  })
})

describe('the Low chip on screen', () => {
  const result = sample()

  it('sits on every chart node with a Low country, management included', () => {
    const layout = layoutChart(result, LOW)
    expect(layout.nodes).toHaveLength(6)
    for (const node of layout.nodes) expect(node.risk, node.name).toBe('Low')
    expect(layout.nodes.some((node) => node.isManagement)).toBe(true)
  })

  it('widens the box to hold it, rather than letting it run out', () => {
    const plain = layoutChart(result).nodes.find((node) => node.key === 'masood')!
    const dressed = layoutChart(result, LOW).nodes.find((node) => node.key === 'masood')!
    expect(riskChipWidth('Low')).toBeGreaterThan(0)
    expect(dressed.width).toBeGreaterThanOrEqual(plain.width)
  })

  it('is drawn in the chart SVG in literal hex, once per node', () => {
    const html = renderToStaticMarkup(<OwnershipChart result={result} countries={LOW} />)
    const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>'))
    const chips = svg.match(/fill="#5B6B7C"[^>]*>Low<\/text>/g) ?? []
    expect(chips).toHaveLength(6)
    expect(svg).toContain('fill="#F4F8FB" stroke="#AEBBC8"')
  })

  it('appears in the legend only when a Low party is drawn', () => {
    expect(renderToStaticMarkup(<OwnershipChart result={result} countries={LOW} />)).toContain(
      'Low country risk',
    )
    expect(
      renderToStaticMarkup(<OwnershipChart result={result} countries={new Map()} />),
    ).not.toContain('Low country risk')
    const noneLow: CountryMap = new Map([['masood', 'Panama']])
    expect(
      renderToStaticMarkup(<OwnershipChart result={result} countries={noneLow} />),
    ).not.toContain('Low country risk')
  })

  it('shows in the screening table Risk column', () => {
    const html = renderToStaticMarkup(<IntermediariesTable result={result} countries={LOW} />)
    const rows = html.split('<tr').slice(2) // header row and preamble out
    expect(rows).toHaveLength(result.screening.length)
    for (const row of rows) expect(row).toMatch(/>Low<\/span>/)
  })

  it('leaves the Summary’s Jurisdiction risk block to Medium and above', () => {
    expect(renderToStaticMarkup(<SummaryBlock result={result} countries={LOW} />)).not.toContain(
      'Jurisdiction risk',
    )
  })
})

describe('"All other parties: Low." in the Jurisdiction risk block', () => {
  const result = sample()
  /** Masood Medium and XYZ Ltd High; Husain, Dinesh, ABC LTD and Jane Doe Low. */
  const MIXED: CountryMap = new Map([
    ['masood', 'Panama'],
    ['xyz ltd', 'Afghanistan'],
    ['husain', 'United Arab Emirates'],
    ['dinesh', 'United States'],
    ['abc ltd', 'United Arab Emirates'],
    ['jane doe', 'United Arab Emirates'],
  ])

  /** The block alone: from its heading to the Summary's closing line. */
  const block = (countries: CountryMap) => {
    const html = renderToStaticMarkup(<SummaryBlock result={result} countries={countries} />)
    const start = html.indexOf('Jurisdiction risk')
    return start < 0 ? '' : html.slice(start, html.indexOf('Considered', start))
  }

  it('closes the block, once, after the Medium and above parties', () => {
    const html = block(MIXED)
    expect(html.match(/All other parties: Low\./g)).toHaveLength(1)
    expect(html.indexOf('All other parties: Low.')).toBeGreaterThan(html.lastIndexOf('XYZ Ltd'))
    expect(html.indexOf('All other parties: Low.')).toBeGreaterThan(html.lastIndexOf('Masood'))
    expect(jurisdictionRisk(result, MIXED).othersLow).toBe(true)
  })

  it('still lists Medium and above exactly as before, and no Low party by name', () => {
    const { tiers } = jurisdictionRisk(result, MIXED)
    expect(tiers.map((tier) => [tier.rating, tier.parties.map((p) => p.name)])).toEqual([
      ['High', ['XYZ Ltd']],
      ['Medium', ['Masood']],
    ])
    for (const name of ['Husain', 'Dinesh', 'ABC LTD', 'Jane Doe']) {
      expect(block(MIXED)).not.toContain(name)
    }
  })

  it('is left off when nobody is Low', () => {
    const noneLow: CountryMap = new Map(
      [...MIXED.keys()].map((key) => [key, key === 'xyz ltd' ? 'Afghanistan' : 'Panama']),
    )
    expect(block(noneLow)).toContain('Jurisdiction risk')
    expect(block(noneLow)).not.toContain('All other parties')
    expect(jurisdictionRisk(result, noneLow).othersLow).toBe(false)
  })

  it('is left off when a party has no country, rather than calling them Low', () => {
    const gap = new Map(MIXED)
    gap.delete('dinesh')
    expect(block(gap)).toContain('Jurisdiction risk')
    expect(block(gap)).not.toContain('All other parties')
    expect(jurisdictionRisk(result, gap).othersLow).toBe(false)
  })

  it('adds no block when everyone is Low', () => {
    expect(block(LOW)).toBe('')
  })
})
