import { describe, expect, it } from 'vitest'
import { calculate, type CalculationResult, type OwnershipLinkInput } from '../engine'
import { asNominee, owns, trust } from '../engine/layerCases'
import { layoutChart } from './chartLayout'

/**
 * Every party on its own row, and every row label true, across a few hundred
 * generated structures: chains of companies, nominees (some for a company),
 * trusts with people behind them, companies whose owners were never entered,
 * and a second company nobody connects to the Meydan FZ company — the case
 * that can pull a party off its row if the ranked arrows are not held (see
 * rankingFor in chartLayout).
 *
 * Seeded, so a failure names a structure that can be rebuilt exactly.
 */

/** A small deterministic generator (LCG), so every run builds the same cases. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/**
 * Co0 is the Meydan FZ company and Co1 a second company nobody needs to
 * connect to it. Each company is owned only by people and by companies later
 * in the list, so the structure never loops.
 */
function randomStructure(seed: number): OwnershipLinkInput[] {
  const random = seeded(seed)
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)]!
  const companies = Array.from({ length: 3 + Math.floor(random() * 6) }, (_, i) => `Co${i}`)
  const people = Array.from({ length: 3 + Math.floor(random() * 5) }, (_, i) => `P${i}`)
  const links: OwnershipLinkInput[] = []
  const trusts = new Set<string>()

  for (let index = companies.length - 1; index >= 0; index -= 1) {
    const company = companies[index]!
    if (index > 1 && random() < 0.15) continue // owners never entered
    const above = companies.slice(Math.max(2, index + 1))
    const owners = new Set<string>()
    const count = 1 + Math.floor(random() * 3)
    for (let k = 0; k < count; k += 1) {
      owners.add(random() < 0.5 && above.length > 0 ? pick(above) : pick(people))
    }

    let left = 100
    ;[...owners].forEach((owner, position, all) => {
      const last = position === all.length - 1
      const percent = last ? left : Math.max(1, Math.floor((left / (all.length - position)) * 0.9))
      left -= percent
      const isCompany = owner.startsWith('Co')
      if (!isCompany && random() < 0.15) {
        const nominator = random() < 0.4 ? 'company' : 'individual'
        links.push(
          asNominee(owner, percent, company, `Nominator ${seed}-${position}`, { nominator }),
        )
      } else if (isCompany && random() < 0.15 && !trusts.has(owner)) {
        trusts.add(owner)
        links.push(trust(`Trust ${owner}`, percent, company, [[`Settlor ${owner}`, 'Settlor']]))
      } else {
        links.push(owns(owner, isCompany ? 'company' : 'individual', percent, company))
      }
    })
  }
  return links
}

describe('rows and layers on generated structures', () => {
  it('puts every party on its own row, and every label is true for its row', () => {
    const misplaced: string[] = []
    let checked = 0

    for (let seed = 1; seed <= 300; seed += 1) {
      const links = randomStructure(seed)
      if (!links.some((link) => link.entityName === 'Co0')) continue
      let result: CalculationResult
      try {
        result = calculate(links, { targetKey: 'co0', threshold: 25 })
      } catch {
        continue
      }
      checked += 1

      const layout = layoutChart(result)
      const { rows } = layout.layers
      const topRow = Math.max(...layout.nodes.map((node) => node.row ?? 0))
      if (rows.length !== topRow + 1) {
        misplaced.push(`seed ${seed}: ${rows.length} rows listed for ${topRow + 1} drawn`)
        continue
      }
      if (layout.layers.total !== result.layerCount) {
        misplaced.push(`seed ${seed}: badge ${layout.layers.total}, result ${result.layerCount}`)
      }
      for (const node of layout.nodes) {
        if (node.row === null) continue
        const row = rows.find((candidate) => candidate.row === node.row)!
        if (Math.abs(node.y + node.height / 2 - row.centreY) > 1) {
          misplaced.push(`seed ${seed}: ${node.name} off row ${node.row}`)
        }
      }
      for (const row of rows) {
        if (row.row === 0) continue
        const legal = layout.nodes.filter((node) => node.row === row.row && node.layer !== null)
        const layersHere = new Set(legal.map((node) => node.layer))
        const expected =
          legal.length === 0
            ? 'Natural persons'
            : layersHere.size === 1
              ? `Layer ${legal[0]!.layer}`
              : null
        if (row.text !== expected) {
          misplaced.push(`seed ${seed}: row ${row.row} reads ${row.text}, expected ${expected}`)
        }
      }
    }

    expect(checked).toBeGreaterThan(250)
    expect(misplaced).toEqual([])
  })
})
