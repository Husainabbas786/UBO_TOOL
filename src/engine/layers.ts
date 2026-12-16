import type { OwnershipGraph } from './types'

/**
 * Layers: how many steps a party sits above the Meydan FZ company.
 *
 * Compliance counts layers to rate the structure in the ERP, and people
 * miscount them by eye on complex charts, so the count is worked out here and
 * the chart is drawn to match it rather than the other way round.
 *
 * A party's layer is the *longest* chain of steps from it down to the target.
 * Direct shareholders of the target are Layer 1; the target itself is 0. The
 * total for a structure is the highest layer of any party.
 *
 * Management never enters the graph, so it never counts and never has a layer.
 */

/** One step down: `from` sits directly above `to`. */
export interface LayerStep {
  from: string
  to: string
}

/**
 * Every step, in the same shape the chart draws its arrows:
 *
 * - every link from its owner to the entity — a shareholding, a control-only
 *   row (drawn as a dashed arrow into the company, so its person has to sit on
 *   a row like anybody else), and a role in a trust, foundation or NPO;
 * - for a shareholding held as nominee, the extra step from the nominator down
 *   to the nominee who holds the shares for them.
 *
 * This deliberately does not use the beneficial view (`holdingsOf`), which
 * hands the nominee's parcel straight to the nominator: that would give the
 * nominee no layer at all, and put the nominator on the nominee's row.
 */
export function layerSteps(graph: OwnershipGraph): LayerStep[] {
  const steps: LayerStep[] = []
  for (const link of graph.links) {
    steps.push({ from: link.ownerKey, to: link.entityKey })
    if (link.nominatorKey !== null) steps.push({ from: link.nominatorKey, to: link.ownerKey })
  }
  return steps
}

/**
 * Each party's layer, keyed by party key, with the target at 0.
 *
 * A party with no route down to the target (a second company nobody connects
 * to it, say) has no layer and is left out of the map, and so out of the total.
 *
 * Validation rejects circular shareholdings, but only along beneficial
 * ownership, so the drawn steps can still loop — two people each holding a
 * parcel as nominee for the other. A step back onto the chain being walked is
 * ignored, so this always finishes.
 */
export function partyLayers(graph: OwnershipGraph, targetKey: string): Map<string, number> {
  const below = new Map<string, string[]>()
  for (const step of layerSteps(graph)) {
    const list = below.get(step.from) ?? []
    if (!list.includes(step.to)) list.push(step.to)
    below.set(step.from, list)
  }

  const layers = new Map<string, number>([[targetKey, 0]])
  const settled = new Set<string>([targetKey])
  const walking = new Set<string>()

  // Recursion depth is bounded by the number of parties (50 links at most).
  const visit = (key: string): number | undefined => {
    if (settled.has(key)) return layers.get(key)
    if (walking.has(key)) return undefined
    walking.add(key)
    let longest: number | undefined
    for (const next of below.get(key) ?? []) {
      const layer = visit(next)
      if (layer !== undefined && (longest === undefined || layer + 1 > longest)) {
        longest = layer + 1
      }
    }
    walking.delete(key)
    settled.add(key)
    if (longest !== undefined) layers.set(key, longest)
    return longest
  }

  for (const node of graph.nodes) visit(node.key)
  return layers
}

/** The structure's total: the highest layer of any party, 0 if nobody owns it. */
export function countLayers(layers: ReadonlyMap<string, number>): number {
  let total = 0
  for (const layer of layers.values()) total = Math.max(total, layer)
  return total
}
