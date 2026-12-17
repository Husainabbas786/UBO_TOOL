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
 * Every step, in the same shape the chart draws its arrows — which is what the
 * rows (`partyDepths`) are ranked on:
 *
 * - every link from its owner to the entity — a shareholding, a control-only
 *   row (drawn as a dashed arrow into the company), and a role in a trust,
 *   foundation or NPO;
 * - for a shareholding held as nominee, the extra step from the nominator down
 *   to the nominee who holds the shares for them.
 *
 * This deliberately does not use the beneficial view (`holdingsOf`), which
 * hands the nominee's parcel straight to the nominator: that would give the
 * nominee no row of their own, and put the nominator on the nominee's row.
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
 * A step for the walk: `from` sits above `to`, and passing between them costs
 * `through` on top of what the two parties themselves are worth.
 */
interface WalkStep extends LayerStep {
  through: number
}

/**
 * The longest chain from each party down to the target, where each party on
 * the chain is worth `weight(key)`, each step adds its `through`, and the
 * target is worth 0.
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
  steps: WalkStep[],
  weight: (key: string) => number,
): Map<string, number> {
  const below = new Map<string, WalkStep[]>()
  for (const step of steps) below.set(step.from, [...(below.get(step.from) ?? []), step])

  const lengths = new Map<string, number>([[targetKey, 0]])
  const settled = new Set<string>([targetKey])
  const walking = new Set<string>()

  // Recursion depth is bounded by the number of parties (50 links at most).
  const visit = (key: string): number | undefined => {
    if (settled.has(key)) return lengths.get(key)
    if (walking.has(key)) return undefined
    walking.add(key)
    let longest: number | undefined
    for (const step of below.get(key) ?? []) {
      const rest = visit(step.to)
      if (rest === undefined) continue
      const length = rest + step.through
      if (longest === undefined || length > longest) longest = length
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
  const steps = layerSteps(graph).map((step) => ({ ...step, through: 0 }))
  return longestChains(graph, targetKey, steps, () => 1)
}

/**
 * Each legal person's layer, keyed by party key (see the definition at the top
 * of this file). Only legal persons with a route to the Meydan FZ company are
 * listed: natural persons have no layer, and nor does the company itself.
 *
 * A nominator is unwrapped through the one parcel held for it, not through
 * everything its nominee holds: its step runs to the company that parcel is
 * in, and costs what the nominee is worth on the way — nothing for a person, a
 * layer for a company. So a corporate nominator behind a human nominee is
 * Layer 1 however much else that nominee owns in their own right, and one
 * behind a corporate nominee is a layer above it.
 */
export function partyLayers(graph: OwnershipGraph, targetKey: string): Map<string, number> {
  const isLegalPerson = (key: string) => graph.nodeByKey.get(key)?.type === 'company'
  const worth = (key: string) => (isLegalPerson(key) ? 1 : 0)
  const steps: WalkStep[] = []
  for (const link of graph.links) {
    steps.push({ from: link.ownerKey, to: link.entityKey, through: 0 })
    if (link.nominatorKey !== null) {
      steps.push({ from: link.nominatorKey, to: link.entityKey, through: worth(link.ownerKey) })
    }
  }
  const chains = longestChains(graph, targetKey, steps, worth)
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
