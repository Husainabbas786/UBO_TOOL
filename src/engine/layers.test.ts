import { describe, expect, it } from 'vitest'
import { buildGraph, calculate, countLayers, partyDepths, partyLayers, validate } from './index'
import {
  ALTHAF_CASE,
  asNominee,
  CORPORATE_NOMINATOR_CASE,
  CORPORATE_NOMINEE_CASE,
  CORPORATE_TRUSTEE_CASE,
  LIFTED_CASE,
  MANUAL_CASE,
  MIXED_ROW_CASE,
  NOMINEE_CASE,
  owns,
  PEOPLE_ONLY_CASE,
  THREE_LEVEL_CHAIN,
  TRUST_AND_NOMINEE_CASE,
  TRUST_CASE,
  TWO_PATHS_CASE,
  type LayerCase,
} from './layerCases'
import { SAMPLE_LINKS } from './sample'

const LOAD_EXAMPLE: LayerCase = { links: SAMPLE_LINKS, targetKey: 'abc ltd' }

/** Each legal person's layer, by display name, for readable assertions. */
function layersOf({ links, targetKey }: Pick<LayerCase, 'links' | 'targetKey'>) {
  const graph = buildGraph(links)
  const layers = partyLayers(graph, targetKey)
  const byName: Record<string, number> = {}
  for (const node of graph.nodes) {
    const layer = layers.get(node.key)
    if (layer !== undefined) byName[node.name] = layer
  }
  return { byName, total: countLayers(layers) }
}

/** Each party's row on the chart: steps down to the target, people included. */
function depthsOf({ links, targetKey }: Pick<LayerCase, 'links' | 'targetKey'>) {
  const graph = buildGraph(links)
  const depths = partyDepths(graph, targetKey)
  const byName: Record<string, number> = {}
  for (const node of graph.nodes) {
    const depth = depths.get(node.key)
    if (depth !== undefined) byName[node.name] = depth
  }
  return byName
}

function calculated({ links, targetKey, management }: LayerCase) {
  return calculate(links, { targetKey, threshold: 25, management })
}

describe('layers count legal persons only', () => {
  it('Load example: 1 — XYZ Ltd is Layer 1; Masood, Husain and Dinesh have no layer', () => {
    expect(layersOf(LOAD_EXAMPLE)).toEqual({ byName: { 'XYZ Ltd': 1 }, total: 1 })
  })

  it('Althaf’s structure: 2 — Anji Ltd, behind Dinesh Ltd, is Layer 2', () => {
    expect(layersOf(ALTHAF_CASE)).toEqual({
      byName: {
        'Ruchira ltd': 1,
        'STEVE LTD': 1,
        'Althaf Ltd': 1,
        'Dinesh Ltd': 1,
        'Anji Ltd': 2,
      },
      total: 2,
    })
  })

  it('a company owned directly by individuals only: 0', () => {
    expect(layersOf(PEOPLE_ONLY_CASE)).toEqual({ byName: {}, total: 0 })
    expect(calculated(PEOPLE_ONLY_CASE).layerCount).toBe(0)
  })

  it('the training manual’s ABC FZ LLC case: 1 — the trust, and nobody else', () => {
    expect(layersOf(MANUAL_CASE)).toEqual({ byName: { 'XYZ TRUST COMPANY': 1 }, total: 1 })
  })

  it('a trust owning the Meydan FZ company with people behind it: 1', () => {
    expect(layersOf(TRUST_CASE)).toEqual({ byName: { 'Family Trust': 1 }, total: 1 })
  })

  it('a corporate trustee behind that trust: 2', () => {
    expect(layersOf(CORPORATE_TRUSTEE_CASE)).toEqual({
      byName: { 'Family Trust': 1, 'Fiduciary Ltd': 2 },
      total: 2,
    })
  })

  it('a human nominee holding for a human nominator: 0', () => {
    expect(layersOf(NOMINEE_CASE)).toEqual({ byName: {}, total: 0 })
  })

  it('a human nominee holding for a corporate nominator that a human owns: 1', () => {
    expect(layersOf(CORPORATE_NOMINATOR_CASE)).toEqual({
      byName: { 'Perera Holdings': 1 },
      total: 1,
    })
  })

  it('a corporate nominator is unwrapped through its own parcel, not all its nominee holds', () => {
    // Nadia holds C Ltd's parcel as nominee, and owns D Ltd in her own right.
    // C Ltd has nothing to do with D Ltd, so it stays Layer 1.
    const links = [
      asNominee('Nadia', 50, 'T Co', 'C Ltd', { nominator: 'company' }),
      owns('D Ltd', 'company', 50, 'T Co'),
      owns('Nadia', 'individual', 100, 'D Ltd'),
      owns('Xavier', 'individual', 100, 'C Ltd'),
    ]
    expect(layersOf({ links, targetKey: 't co' })).toEqual({
      byName: { 'C Ltd': 1, 'D Ltd': 1 },
      total: 1,
    })
    // The chart still draws C Ltd above Nadia, who is above D Ltd.
    expect(depthsOf({ links, targetKey: 't co' })['C Ltd']).toBe(3)

    // The same when the nominee's other holding is control, or a role.
    const control = [
      asNominee('Nadia', 50, 'T Co', 'C Ltd', { nominator: 'company' }),
      owns('D Ltd', 'company', 50, 'T Co'),
      owns('Omar', 'individual', 100, 'D Ltd'),
      owns('Nadia', 'individual', 0, 'D Ltd', { ownerIsController: true }),
      owns('Xavier', 'individual', 100, 'C Ltd'),
    ]
    expect(layersOf({ links: control, targetKey: 't co' }).byName['C Ltd']).toBe(1)
  })

  it('a corporate nominee for a corporate nominator: both are layers, nominator above', () => {
    expect(layersOf(CORPORATE_NOMINEE_CASE)).toEqual({
      byName: { 'Nominee Services Ltd': 1, 'Perera Holdings': 2 },
      total: 2,
    })
  })

  it('a party with two chains takes the longer', () => {
    // Alpha Ltd holds directly (Layer 1 that way) and through Beta Ltd (Layer 2).
    const links = [
      owns('Alpha Ltd', 'company', 30, 'T Co'),
      owns('Beta Ltd', 'company', 70, 'T Co'),
      owns('Alpha Ltd', 'company', 50, 'Beta Ltd'),
      owns('Rami', 'individual', 50, 'Beta Ltd'),
      owns('Rami', 'individual', 100, 'Alpha Ltd'),
    ]
    expect(layersOf({ links, targetKey: 't co' })).toEqual({
      byName: { 'Alpha Ltd': 2, 'Beta Ltd': 1 },
      total: 2,
    })
    // A person on two chains is still not a layer, whichever is longer.
    expect(layersOf(TWO_PATHS_CASE)).toEqual({ byName: { 'XYZ Ltd': 1 }, total: 1 })
  })

  it('management adds nothing, and never gets a layer', () => {
    const without = calculated({ ...MANUAL_CASE, management: [] })
    const withBoard = calculated(MANUAL_CASE)
    expect(withBoard.layerCount).toBe(1)
    expect(withBoard.layerCount).toBe(without.layerCount)

    // A director who is nobody's shareholder is not in the graph at all.
    const outsider = calculated({
      ...MANUAL_CASE,
      management: [{ id: 'm-x', name: 'Outside Director', designation: 'Director' }],
    })
    expect(outsider.layerCount).toBe(1)
    expect(partyLayers(outsider.graph, outsider.target.key).has('outside director')).toBe(false)
  })

  it('a controller is a natural person, and adds nothing', () => {
    const links = [
      ...SAMPLE_LINKS,
      owns('Rashid', 'individual', 0, 'XYZ Ltd', { ownerIsController: true }),
    ]
    expect(layersOf({ links, targetKey: 'abc ltd' })).toEqual({
      byName: { 'XYZ Ltd': 1 },
      total: 1,
    })
  })

  it('counts every kind of legal person: a foundation behind a company', () => {
    const links = [
      owns('Holdco Ltd', 'company', 100, 'T Co'),
      owns('Noor Foundation', 'company', 100, 'Holdco Ltd', {
        ownerKind: 'foundation',
        roleHolders: [{ id: 'f1', name: 'Layla', type: 'individual', role: 'Founder', isUbo: true }],
      }),
    ]
    expect(layersOf({ links, targetKey: 't co' })).toEqual({
      byName: { 'Holdco Ltd': 1, 'Noor Foundation': 2 },
      total: 2,
    })
  })

  it('leaves out a legal person with no route to the Meydan FZ company', () => {
    const links = [
      owns('Masood', 'individual', 100, 'ABC LTD'),
      owns('Other Co', 'company', 100, 'Unrelated Ltd'),
      owns('Layla', 'individual', 100, 'Other Co'),
    ]
    expect(layersOf({ links, targetKey: 'abc ltd' })).toEqual({ byName: {}, total: 0 })
  })

  it('gives the Meydan FZ company itself no layer', () => {
    const graph = buildGraph(SAMPLE_LINKS)
    expect(partyLayers(graph, 'abc ltd').has('abc ltd')).toBe(false)
  })

  it('is on the calculation result, and leaves the Load example figures alone', () => {
    const result = calculate(SAMPLE_LINKS, { targetKey: 'abc ltd', threshold: 25 })
    expect(result.layerCount).toBe(1)
    expect(result.entityCount).toBe(5)
    expect(result.pathCount).toBe(3)
    expect(Object.fromEntries(result.ubos.map((ubo) => [ubo.name, ubo.totalPercent]))).toEqual({
      Masood: 25,
      Husain: 37.5,
      Dinesh: 37.5,
    })
    expect(result.intermediaries).toEqual([
      { key: 'xyz ltd', name: 'XYZ Ltd', effectivePercent: 75 },
    ])
  })

  it('agrees with the calculation for every shared case', () => {
    const expected: Array<[LayerCase, number]> = [
      [LOAD_EXAMPLE, 1],
      [ALTHAF_CASE, 2],
      [PEOPLE_ONLY_CASE, 0],
      [THREE_LEVEL_CHAIN, 2],
      [TRUST_CASE, 1],
      [CORPORATE_TRUSTEE_CASE, 2],
      [NOMINEE_CASE, 0],
      [CORPORATE_NOMINATOR_CASE, 1],
      [CORPORATE_NOMINEE_CASE, 2],
      [TWO_PATHS_CASE, 1],
      [TRUST_AND_NOMINEE_CASE, 2],
      [MANUAL_CASE, 1],
      [MIXED_ROW_CASE, 2],
      [LIFTED_CASE, 3],
    ]
    for (const [layerCase, total] of expected) {
      expect(layersOf(layerCase).total).toBe(total)
      expect(calculated(layerCase).layerCount).toBe(total)
    }
  })
})

/*
 * The chart's rows: every step counts, people included, so each arrow runs
 * down one row. These are the old layer numbers, and the layout still uses
 * them unchanged.
 */
describe('rows on the chart (depth)', () => {
  it('Load example: Masood and XYZ Ltd one row up, Husain and Dinesh two', () => {
    expect(depthsOf(LOAD_EXAMPLE)).toEqual({
      Masood: 1,
      'XYZ Ltd': 1,
      Husain: 2,
      Dinesh: 2,
      'ABC LTD': 0,
    })
  })

  it('a three-level chain is three rows up', () => {
    expect(depthsOf(THREE_LEVEL_CHAIN)).toEqual({
      'Opco Ltd': 1,
      'Holdco Ltd': 2,
      Alpha: 3,
      'Target FZ LLC': 0,
    })
  })

  it('the people behind a trust sit one row above the trust', () => {
    const byName = depthsOf(TRUST_CASE)
    expect(byName['Family Trust']).toBe(1)
    expect(byName['Sara Ali']).toBe(2)
    expect(byName['Omar Khan']).toBe(2)
    expect(byName.Akshay).toBe(1)
  })

  it('a nominator sits one row above its nominee', () => {
    const byName = depthsOf(NOMINEE_CASE)
    expect(byName['White Johnson']).toBe(1)
    expect(byName['Dinesh Perera']).toBe(2)
  })

  it('a party with two paths of different length takes the longer', () => {
    const byName = depthsOf(TWO_PATHS_CASE)
    expect(byName.Husain).toBe(2)
    expect(byName.Dinesh).toBe(2)
  })

  it('stacks a trust and a nominee four rows deep', () => {
    expect(depthsOf(TRUST_AND_NOMINEE_CASE)).toEqual({
      'XYZ Holdings': 1,
      Akshay: 1,
      'Dinesh Perera': 2,
      'Family Trust': 2,
      'Sara Ali': 3,
      'Omar Khan': 3,
      'ABC FZ LLC': 0,
    })
  })

  it('Althaf’s structure is three rows above the company', () => {
    const byName = depthsOf(ALTHAF_CASE)
    expect(byName['Dinesh Ltd']).toBe(1)
    expect(byName['Anji Ltd']).toBe(2)
    expect(byName.Ruchira).toBe(2)
    expect(byName.Anji).toBe(3)
  })

  it('draws a control-only row as a step, like the arrow the chart draws for it', () => {
    const links = [
      ...SAMPLE_LINKS,
      owns('Rashid', 'individual', 0, 'XYZ Ltd', { ownerIsController: true }),
    ]
    expect(depthsOf({ links, targetKey: 'abc ltd' }).Rashid).toBe(2)
  })

  it('leaves out a party with no route to the Meydan FZ company', () => {
    const links = [
      owns('Masood', 'individual', 100, 'ABC LTD'),
      owns('Other Co', 'company', 100, 'Unrelated Ltd'),
      owns('Layla', 'individual', 100, 'Other Co'),
    ]
    expect(depthsOf({ links, targetKey: 'abc ltd' })).toEqual({ Masood: 1, 'ABC LTD': 0 })
  })

  it('keeps a direct shareholder one row up, whatever else its owners hold', () => {
    expect(depthsOf(LIFTED_CASE)['C Co']).toBe(1)
    expect(depthsOf(LIFTED_CASE)['F Co']).toBe(3)
  })

  it('finishes on a loop that only exists in the drawing', () => {
    // Each holds a parcel as nominee for the other: valid beneficial
    // ownership, but the drawn steps run A → B → A.
    const links = [
      asNominee('Ali', 60, 'X Co', 'Bilal'),
      asNominee('Bilal', 40, 'X Co', 'Ali'),
    ]
    const graph = buildGraph(links)
    expect(validate(links, graph, [], 'x co').errors.map((e) => e.code)).not.toContain(
      'circular-ownership',
    )
    const depths = partyDepths(graph, 'x co')
    expect(depths.get('x co')).toBe(0)
    expect(depths.get('ali')).toBeGreaterThanOrEqual(1)
    expect(depths.get('bilal')).toBeGreaterThanOrEqual(1)
    expect(countLayers(partyLayers(graph, 'x co'))).toBe(0)
  })
})
