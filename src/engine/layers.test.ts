import { describe, expect, it } from 'vitest'
import { buildGraph, calculate, countLayers, partyLayers, validate } from './index'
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
  type LayerCase,
} from './layerCases'
import { SAMPLE_LINKS } from './sample'

/** Each party's layer, by display name, for readable assertions. */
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

function calculated({ links, targetKey, management }: LayerCase) {
  return calculate(links, { targetKey, threshold: 25, management })
}

describe('layers', () => {
  it('Load example: 2 layers — Masood and XYZ Ltd 1, Husain and Dinesh 2', () => {
    expect(layersOf({ links: SAMPLE_LINKS, targetKey: 'abc ltd' })).toEqual({
      byName: { Masood: 1, 'XYZ Ltd': 1, Husain: 2, Dinesh: 2, 'ABC LTD': 0 },
      total: 2,
    })
  })

  it('a three-level chain is 3 layers', () => {
    expect(layersOf(THREE_LEVEL_CHAIN)).toEqual({
      byName: { 'Opco Ltd': 1, 'Holdco Ltd': 2, Alpha: 3, 'Target FZ LLC': 0 },
      total: 3,
    })
  })

  it('the people behind a trust sit one layer above the trust', () => {
    const { byName, total } = layersOf(TRUST_CASE)
    expect(byName['Family Trust']).toBe(1)
    expect(byName['Sara Ali']).toBe(2)
    expect(byName['Omar Khan']).toBe(2)
    expect(byName.Akshay).toBe(1)
    expect(total).toBe(2)
  })

  it('a nominator sits one layer above its nominee', () => {
    const { byName, total } = layersOf(NOMINEE_CASE)
    expect(byName['White Johnson']).toBe(1)
    expect(byName['Dinesh Perera']).toBe(2)
    expect(total).toBe(2)
  })

  it('a party with two paths of different length takes the longer', () => {
    const { byName, total } = layersOf(TWO_PATHS_CASE)
    expect(byName.Husain).toBe(2)
    expect(byName.Dinesh).toBe(2)
    expect(total).toBe(2)
  })

  it('stacks a trust and a nominee into three layers', () => {
    expect(layersOf(TRUST_AND_NOMINEE_CASE)).toEqual({
      byName: {
        'XYZ Holdings': 1,
        Akshay: 1,
        'Dinesh Perera': 2,
        'Family Trust': 2,
        'Sara Ali': 3,
        'Omar Khan': 3,
        'ABC FZ LLC': 0,
      },
      total: 3,
    })
  })

  it('management adds nothing, and never gets a layer', () => {
    const without = calculated({ ...MANUAL_CASE, management: [] })
    const withBoard = calculated(MANUAL_CASE)
    expect(withBoard.layerCount).toBe(2)
    expect(withBoard.layerCount).toBe(without.layerCount)

    // A director who is nobody's shareholder is not in the graph at all.
    const outsider = calculated({
      ...MANUAL_CASE,
      management: [{ id: 'm-x', name: 'Outside Director', designation: 'Director' }],
    })
    expect(outsider.layerCount).toBe(2)
    expect(partyLayers(outsider.graph, outsider.target.key).has('outside director')).toBe(false)
  })

  it('counts the training manual case as 2', () => {
    const { byName, total } = layersOf(MANUAL_CASE)
    expect(total).toBe(2)
    for (const name of ['James Taylor', 'John Lewis', 'XYZ TRUST COMPANY', 'White Johnson', 'Akshay']) {
      expect(byName[name], name).toBe(1)
    }
    for (const name of ['Mohamed Althaf', 'Abdul Rahman', 'Husain Abbas', 'Dinesh Perera']) {
      expect(byName[name], name).toBe(2)
    }
  })

  it('counts a control-only row as a step, like the arrow the chart draws for it', () => {
    const links = [
      ...SAMPLE_LINKS,
      owns('Rashid', 'individual', 0, 'XYZ Ltd', { ownerIsController: true }),
    ]
    expect(layersOf({ links, targetKey: 'abc ltd' }).byName.Rashid).toBe(2)
  })

  it('leaves out a party with no route to the Meydan FZ company', () => {
    const links = [
      owns('Masood', 'individual', 100, 'ABC LTD'),
      owns('Other Co', 'company', 100, 'Unrelated Ltd'),
      owns('Layla', 'individual', 100, 'Other Co'),
    ]
    const { byName, total } = layersOf({ links, targetKey: 'abc ltd' })
    expect(byName).toEqual({ Masood: 1, 'ABC LTD': 0 })
    expect(total).toBe(1)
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
    const layers = partyLayers(graph, 'x co')
    expect(layers.get('x co')).toBe(0)
    expect(layers.get('ali')).toBeGreaterThanOrEqual(1)
    expect(layers.get('bilal')).toBeGreaterThanOrEqual(1)
  })

  it('is on the calculation result, and leaves the Load example figures alone', () => {
    const result = calculate(SAMPLE_LINKS, { targetKey: 'abc ltd', threshold: 25 })
    expect(result.layerCount).toBe(2)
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
    for (const layerCase of [
      THREE_LEVEL_CHAIN,
      TRUST_CASE,
      NOMINEE_CASE,
      TWO_PATHS_CASE,
      TRUST_AND_NOMINEE_CASE,
      MANUAL_CASE,
      LIFTED_CASE,
    ]) {
      expect(calculated(layerCase).layerCount).toBe(layersOf(layerCase).total)
    }
    expect(layersOf(LIFTED_CASE).byName['C Co']).toBe(1)
    expect(layersOf(LIFTED_CASE).total).toBe(4)
  })
})
