import type { OwnershipGraph } from './types'

/**
 * Layers: how many legal persons stand between the Meydan FZ company and the
 * natural persons behind it.
 *
 * Compliance counts layers to rate the structure in the ERP, and people
 * miscount them by eye on complex charts, so the count is worked out here.
 *
 * A layer is a legal person — a company, trust, foundation or NPO, in any role:
 * shareholder, nominator, or corporate role-holder in a trust — that has to be
 * unwrapped to reach the people behind it. Natural persons are never a layer.
 * A legal person's layer is the number of legal persons on the *longest* chain
 * from it down to the Meydan FZ company, itself included: one owning the
 * company directly is Layer 1, one owning a Layer N legal person is Layer N+1.
 * The structure's total is the highest layer of any legal person, and 0 when
 * every chain reaches a natural person without passing through one.
 *
 * The chart's rows are a different measure (see `partyDepths`): every step
 * counts there, people included, so that each arrow runs down one row.
 *
 * Management never enters the graph, so it never counts.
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
 *   row (drawn as a dashed arrow into the company), and a role in a trust,
 *   foundation or NPO;
 * - for a shareholding held as nominee, the extra step from the nominator down
 *   to the nominee who holds the shares for them.
 *
 * This deliberately does not use the beneficial view (`holdingsOf`), which
 * hands the nominee's parcel straight to the nominator: a corporate nominator
 * behind a human nominee is still reached through the nominee, and a corporate
 * nominee is a legal person on the chain like any other shareholder.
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
 * The longest chain from each party down to the target, where each party on
 * the chain is worth `weight(key)` and the target is worth 0.
 *
 * A party with no route down to the target (a second company nobody connects
 * to it, say) has no chain and is left out of the map.
 *
 * Validation rejects circular shareholdings, but only along beneficial
 * ownership, so the drawn steps can still loop — two people each holding a
 * parcel as nominee for the other. A step back onto the chain being walked is
 * ignored, so this always finishes.
 */
function longestChains(
  graph: OwnershipGraph,
  targetKey: string,
  weight: (key: string) => number,
): Map<string, number> {
  const below = new Map<string, string[]>()
  for (const step of layerSteps(graph)) {
    const list = below.get(step.from) ?? []
    if (!list.includes(step.to)) list.push(step.to)
    below.set(step.from, list)
  }

  const lengths = new Map<string, number>([[targetKey, 0]])
  const settled = new Set<string>([targetKey])
  const walking = new Set<string>()

  // Recursion depth is bounded by the number of parties (50 links at most).
  const visit = (key: string): number | undefined => {
    if (settled.has(key)) return lengths.get(key)
    if (walking.has(key)) return undefined
    walking.add(key)
    let longest: number | undefined
    for (const next of below.get(key) ?? []) {
      const length = visit(next)
      if (length !== undefined && (longest === undefined || length > longest)) longest = length
    }
    walking.delete(key)
    settled.add(key)
    if (longest !== undefined) lengths.set(key, longest + weight(key))
    return lengths.get(key)
  }

  for (const node of graph.nodes) visit(node.key)
  return lengths
}

/**
 * Each party's depth: the number of steps on the longest chain from it down to
 * the target, which sits at 0. Every party counts, people included.
 *
 * This is the chart's row, not its layer: drawing each party at its depth is
 * what makes every arrow run downwards, one row or more, and keeps the rows
 * level. The "Layer N" labels are then read off the legal persons on each row.
 */
export function partyDepths(graph: OwnershipGraph, targetKey: string): Map<string, number> {
  return longestChains(graph, targetKey, () => 1)
}

/**
 * Each legal person's layer, keyed by party key (see the definition at the top
 * of this file). Only legal persons with a route to the Meydan FZ company are
 * listed: natural persons have no layer, and nor does the company itself.
 *
 * People on a chain are walked through but not counted, so a corporate
 * nominator behind a human nominee is still Layer 1.
 */
export function partyLayers(graph: OwnershipGraph, targetKey: string): Map<string, number> {
  const isLegalPerson = (key: string) => graph.nodeByKey.get(key)?.type === 'company'
  const chains = longestChains(graph, targetKey, (key) => (isLegalPerson(key) ? 1 : 0))
  const layers = new Map<string, number>()
  for (const [key, layer] of chains) {
    if (key !== targetKey && isLegalPerson(key)) layers.set(key, layer)
  }
  return layers
}

/** The structure's total: the highest layer of any legal person, 0 if none. */
export function countLayers(layers: ReadonlyMap<string, number>): number {
  let total = 0
  for (const layer of layers.values()) total = Math.max(total, layer)
  return total
}
