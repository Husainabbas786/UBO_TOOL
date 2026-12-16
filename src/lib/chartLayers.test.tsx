import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { OwnershipChart } from '../components/results/OwnershipChart'
import { closingLine, SummaryBlock } from '../components/results/SummaryBlock'
import { buildGraph, calculate, type CalculationResult } from '../engine'
import {
  asNominee,
  LIFTED_CASE,
  MANUAL_CASE,
  NOMINEE_CASE,
  owns,
  THREE_LEVEL_CHAIN,
  TRUST_AND_NOMINEE_CASE,
  TRUST_CASE,
  TWO_PATHS_CASE,
  UNREACHABLE_PULL_CASE,
  type LayerCase,
} from '../engine/layerCases'
import { SAMPLE_LINKS } from '../engine/sample'
import type { CountryMap } from '../risk/jurisdiction'
import {
  badgeBoxes,
  BADGE_HEIGHT,
  LABEL_HEIGHT,
  layoutChart,
  type ChartLayout,
  type ChartRect,
} from './chartLayout'

const BOARD = [
  { id: 'b1', name: 'Jane Doe', designation: 'Director' as const },
  { id: 'b2', name: 'John Roe', designation: 'Manager' as const },
  { id: 'b3', name: 'Sara Noor', designation: 'Authorized Person' as const },
]

const LOAD_EXAMPLE: LayerCase = { links: SAMPLE_LINKS, targetKey: 'abc ltd' }

/** Every case the chart has to draw truthfully, by name. */
const CASES: Record<string, LayerCase> = {
  'Load example': LOAD_EXAMPLE,
  'Load example with management': { ...LOAD_EXAMPLE, management: BOARD },
  'three-level chain': THREE_LEVEL_CHAIN,
  'trust': TRUST_CASE,
  'nominee': NOMINEE_CASE,
  'two paths of different length': TWO_PATHS_CASE,
  'trust and nominee, three layers': { ...TRUST_AND_NOMINEE_CASE, management: BOARD },
  'training manual ABC FZ LLC': MANUAL_CASE,
  'the case dagre lifts': LIFTED_CASE,
  'a company off the structure pulling on it': UNREACHABLE_PULL_CASE,
  'wide, with a nominee and management': {
    targetKey: 'abcd company',
    management: BOARD,
    links: [
      asNominee('Mohammed Altaf', 100, 'Yangda Corporation', 'Huang Zhen'),
      owns('Yangda Corporation', 'company', 40, 'ABCD Company'),
      owns('Mohammed Altaf', 'individual', 21, 'ABCD Company'),
      owns('Second Holdings', 'company', 39, 'ABCD Company'),
      owns('Layla', 'individual', 60, 'Second Holdings'),
      owns('Tariq', 'individual', 40, 'Second Holdings'),
    ],
  },
}

function run({ links, targetKey, management }: LayerCase): CalculationResult {
  return calculate(links, { targetKey, threshold: 25, management })
}

/** Everyone in the UAE, so every box carries a country line and a Low chip. */
function uae(result: CalculationResult): CountryMap {
  const countries = new Map<string, string>()
  for (const node of result.graph.nodes) countries.set(node.key, 'United Arab Emirates')
  for (const person of result.management) countries.set(person.key, 'United Arab Emirates')
  return countries
}

function drawn(layerCase: LayerCase): { result: CalculationResult; layout: ChartLayout } {
  const result = run(layerCase)
  return { result, layout: layoutChart(result, uae(result)) }
}

const centreOf = (rect: ChartRect) => rect.y + rect.height / 2

const overlaps = (a: ChartRect, b: ChartRect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

/** Does the segment p→q pass through the rectangle? (Liang–Barsky clipping.) */
function segmentHits(
  p: { x: number; y: number },
  q: { x: number; y: number },
  rect: ChartRect,
): boolean {
  let t0 = 0
  let t1 = 1
  const dx = q.x - p.x
  const dy = q.y - p.y
  const edges: Array<[number, number]> = [
    [-dx, p.x - rect.x],
    [dx, rect.x + rect.width - p.x],
    [-dy, p.y - rect.y],
    [dy, rect.y + rect.height - p.y],
  ]
  for (const [step, room] of edges) {
    if (step === 0) {
      if (room < 0) return false
      continue
    }
    const t = room / step
    if (step < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return false
  }
  return true
}

/** Everything drawn on the chart apart from the layer marks themselves. */
function obstacles(layout: ChartLayout): { boxes: ChartRect[]; lines: Array<ChartRect['x'][]> } {
  const boxes: ChartRect[] = [...layout.nodes]
  for (const node of layout.nodes) {
    for (const badge of badgeBoxes(node)) boxes.push({ ...badge, height: BADGE_HEIGHT })
  }
  for (const edge of layout.edges) {
    boxes.push({
      x: edge.labelX - edge.labelWidth / 2,
      y: edge.labelY - LABEL_HEIGHT / 2,
      width: edge.labelWidth,
      height: LABEL_HEIGHT,
    })
  }
  const lines: number[][] = []
  for (const path of [...layout.edges, ...layout.connectors]) {
    path.points.forEach((point, index) => {
      const next = path.points[index + 1]
      if (next) lines.push([point.x, point.y, next.x, next.y])
    })
  }
  return { boxes, lines }
}

describe('every party sits on its own layer\u2019s row', () => {
  it.each(Object.entries(CASES))('%s', (_name, layerCase) => {
    const { result, layout } = drawn(layerCase)
    const { rows } = layout.layers
    expect(rows.map((row) => row.layer)).toEqual(
      Array.from({ length: result.layerCount + 1 }, (_, layer) => layer),
    )

    for (const node of layout.nodes) {
      if (node.layer === null) continue
      const row = rows.find((candidate) => candidate.layer === node.layer)!
      expect(Math.abs(centreOf(node) - row.centreY), `${node.name} on Layer ${node.layer}`)
        .toBeLessThanOrEqual(1)
    }
    // Higher layers above lower ones, Layer 1 above the Meydan FZ company.
    for (let index = 1; index < rows.length; index += 1) {
      expect(rows[index]!.centreY).toBeLessThan(rows[index - 1]!.centreY)
    }
  })

  it('keeps a direct shareholder on Layer 1 even when dagre would lift it', () => {
    const { layout } = drawn(LIFTED_CASE)
    const node = (key: string) => layout.nodes.find((candidate) => candidate.key === key)!
    expect(node('c co').layer).toBe(1)
    expect(centreOf(node('c co'))).toBe(centreOf(node('d co')))
    expect(centreOf(node('c co'))).toBeGreaterThan(centreOf(node('f co')))
    expect(layout.layers.total).toBe(4)
  })

  it('keeps a party on its row when a company off the structure pulls on it', () => {
    const { layout } = drawn(UNREACHABLE_PULL_CASE)
    const node = (key: string) => layout.nodes.find((candidate) => candidate.key === key)!
    expect(layout.layers.rows.map((row) => row.text)).toEqual([
      'Meydan FZ company',
      'Layer 1',
      'Layer 2',
    ])
    expect(node('p1').layer).toBe(1)
    expect(centreOf(node('p1'))).toBe(centreOf(node('x1')))
    expect(centreOf(node('p1'))).toBeGreaterThan(centreOf(node('a')))
    expect(node('other co').layer).toBeNull()
  })

  it('gives management no layer, and no row', () => {
    const { layout } = drawn(CASES['Load example with management']!)
    const officers = layout.nodes.filter((node) => node.isManagement)
    expect(officers).toHaveLength(3)
    for (const officer of officers) expect(officer.layer).toBeNull()
    expect(layout.layers.rows).toHaveLength(3)
  })

  it('still draws a party with no route to the company, without a layer', () => {
    const links = [
      owns('Masood', 'individual', 100, 'ABC LTD'),
      owns('Masood', 'individual', 100, 'Other Co'),
    ]
    const layout = layoutChart(calculate(links, { targetKey: 'abc ltd', threshold: 25 }))
    expect(layout.nodes.find((node) => node.key === 'other co')?.layer).toBeNull()
    expect(layout.layers.total).toBe(1)
    expect(layout.layers.rows.map((row) => row.text)).toEqual(['Meydan FZ company', 'Layer 1'])
  })

  it('never draws a false label when the drawn arrows loop', () => {
    const links = [asNominee('Ali', 60, 'X Co', 'Bilal'), asNominee('Bilal', 40, 'X Co', 'Ali')]
    expect(buildGraph(links).nodes).toHaveLength(3)
    const layout = layoutChart(calculate(links, { targetKey: 'x co', threshold: 25 }))
    for (const node of layout.nodes) {
      if (node.layer === null) continue
      const row = layout.layers.rows.find((candidate) => candidate.layer === node.layer)
      // Either no labels at all, or a label that is true for this party.
      if (row) expect(Math.abs(centreOf(node) - row.centreY)).toBeLessThanOrEqual(1)
    }
  })
})

describe('the layer marks stay clear of the drawing', () => {
  it.each(Object.entries(CASES))('%s', (_name, layerCase) => {
    const { layout } = drawn(layerCase)
    const { badge, rows } = layout.layers
    const { boxes, lines } = obstacles(layout)

    for (const mark of [badge, ...rows]) {
      for (const box of boxes) expect(overlaps(mark, box), JSON.stringify(mark)).toBe(false)
      for (const [x1, y1, x2, y2] of lines) {
        expect(segmentHits({ x: x1!, y: y1! }, { x: x2!, y: y2! }, mark)).toBe(false)
      }
    }

    // The labels sit in a gutter left of everything, so the management lane
    // on the right is never anywhere near them.
    const drawingLeft = Math.min(
      ...boxes.map((box) => box.x),
      ...lines.flatMap(([x1, , x2]) => [x1!, x2!]),
    )
    for (const row of rows) expect(row.x + row.width).toBeLessThan(drawingLeft)

    // The badge has a band of its own above the top row and its role badges.
    const drawingTop = Math.min(
      ...boxes.map((box) => box.y),
      ...lines.flatMap(([, y1, , y2]) => [y1!, y2!]),
    )
    expect(badge.y + badge.height).toBeLessThan(drawingTop)
  })

  it('never lets two parties overlap', () => {
    for (const layerCase of Object.values(CASES)) {
      const { layout } = drawn(layerCase)
      layout.nodes.forEach((a, index) => {
        for (const b of layout.nodes.slice(index + 1)) {
          expect(overlaps(a, b), `${a.name} / ${b.name}`).toBe(false)
        }
      })
    }
  })
})

describe('the layer marks in the exported chart', () => {
  it.each(Object.entries(CASES))('%s: inside the tight crop, setting its top-left corner', (_n, c) => {
    const { layout } = drawn(c)
    const { badge, rows } = layout.layers
    for (const mark of [badge, ...rows]) {
      expect(mark.x).toBeGreaterThanOrEqual(0)
      expect(mark.y).toBeGreaterThanOrEqual(0)
      expect(mark.x + mark.width).toBeLessThanOrEqual(layout.width)
      expect(mark.y + mark.height).toBeLessThanOrEqual(layout.height)
    }
    // The crop was taken around them: the badge is the top-left of the image,
    // at the same padding as everything else, with nothing cut off.
    expect(badge.x).toBe(16)
    expect(badge.y).toBe(16)
    for (const row of rows) expect(row.x).toBe(badge.x)
  })

  it('draws the badge and the row labels inside the SVG that is exported', () => {
    const { result } = drawn(LOAD_EXAMPLE)
    const html = renderToStaticMarkup(<OwnershipChart result={result} countries={uae(result)} />)
    const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>'))

    expect(svg).toMatch(/<g data-layers-badge="">.*>Layers: 2<\/text><\/g>/)
    expect(svg).toMatch(/data-layer-row="0"[^>]*>Meydan FZ company<\/text>/)
    expect(svg).toMatch(/data-layer-row="1"[^>]*>Layer 1<\/text>/)
    expect(svg).toMatch(/data-layer-row="2"[^>]*>Layer 2<\/text>/)
    expect(svg).not.toContain('data-layer-row="3"')

    // Literal hex, like the rest of the chart, so the export matches the screen.
    expect(svg).toMatch(/fill="#D2F0FC" stroke="#6A9DBF"/)
    expect(svg).toMatch(/fill="#1F3F76">Layers: 2</)
    expect(svg).toMatch(/data-layer-row="1"[^>]*fill="#5B6B7C"/)

    // The SVG is exactly the layout's crop, so nothing above is clipped.
    const layout = layoutChart(result, uae(result))
    expect(svg).toContain(`width="${layout.width}" height="${layout.height}"`)
    expect(svg).toContain(`viewBox="0 0 ${layout.width} ${layout.height}"`)
  })

  it('reads Layers: 3 for the trust and nominee structure', () => {
    const { result } = drawn(TRUST_AND_NOMINEE_CASE)
    const html = renderToStaticMarkup(<OwnershipChart result={result} countries={uae(result)} />)
    expect(html).toContain('>Layers: 3<')
    for (const text of ['Meydan FZ company', 'Layer 1', 'Layer 2', 'Layer 3']) {
      expect(html).toMatch(new RegExp(`data-layer-row="\\d"[^>]*>${text}</text>`))
    }
  })
})

describe('the Summary\u2019s closing line', () => {
  it('reads as Compliance asked, with the layer count', () => {
    expect(closingLine(run(LOAD_EXAMPLE))).toBe(
      'Considered 5 entities and 3 ownership paths across 2 layers. Multiple paths for the same owner are aggregated.',
    )
  })

  it('counts three layers for the trust and nominee structure', () => {
    expect(closingLine(run(TRUST_AND_NOMINEE_CASE))).toContain('across 3 layers.')
  })

  it('says "1 layer", not "1 layers"', () => {
    const single = run({ links: [owns('Masood', 'individual', 100, 'ABC LTD')], targetKey: 'abc ltd' })
    expect(closingLine(single)).toContain('ownership paths across 1 layer. Multiple')
  })

  it('is the line the Summary renders', () => {
    const result = run(LOAD_EXAMPLE)
    const html = renderToStaticMarkup(<SummaryBlock result={result} countries={new Map()} />)
    expect(html).toContain(`>${closingLine(result)}</p>`)
  })
})
