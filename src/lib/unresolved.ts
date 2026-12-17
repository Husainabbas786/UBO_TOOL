import {
  isNonCommercial,
  ownersOf,
  resolveOwnerKinds,
  roleLinks,
  toKey,
  type OwnershipGraph,
  type ValidationIssue,
} from '../engine'
import { holdsOnlyAsNominee, isRowDirty, type LinkRowState } from './rows'

/**
 * A legal person nobody has been entered behind.
 *
 * Every legal person in the structure has to be drilled down to the people
 * behind it, or the chart ends in a dead end and the beneficial owners are
 * simply unknown. A company needs its owners entered (and, through the
 * engine's existing rule, totalling 100%); a trust, foundation or NPO needs at
 * least one named person in its "People behind" panel.
 *
 * This is a check on the builder, not on the structure's arithmetic, so it
 * lives here beside missingCountries() rather than in engine validate(): the
 * engine still calculates whatever it is given, and only Calculate is held.
 */
export interface UnresolvedParty {
  key: string
  name: string
  /** What is missing: a company's owners, or the people behind a structure. */
  missing: 'owners' | 'people'
  /** The red chip under "Owner totals per company". */
  chip: string
  /** The line in the list under Calculate, saying what to do about it. */
  reason: string
  /**
   * A row naming this party is complete, so the error is shown. Until then the
   * row being typed keeps its own neutral hint; Calculate is held either way.
   */
  shown: boolean
}

/**
 * Every legal person except the Meydan FZ company with nobody behind it, in
 * the order the parties were first entered — the order the "Add ownership
 * link" prefill works through them too (see nextCompanyToComplete).
 *
 * A company counts as having owners as soon as one shareholding into it is
 * entered, whatever the percentage: from there the engine's 100% rule and the
 * row's own errors take over, so a company at 60% is never reported here too.
 * A control-only row or a role is not a shareholding, so neither counts.
 *
 * A company that only ever appears as a nominee is not asked for its owners:
 * the people behind a nominee holding are found through its nominator, who is
 * checked in their own right (see holdsOnlyAsNominee).
 *
 * `errors` is the engine's validation, used only to tell a finished row from
 * one still being typed.
 */
export function unresolvedParties(
  rows: LinkRowState[],
  graph: OwnershipGraph,
  targetKey: string | null,
  errors: ValidationIssue[],
): UnresolvedParty[] {
  const peopleBehind = new Set(roleLinks(graph).map((link) => link.entityKey))
  const complete = completeRowsNaming(rows, errors)
  const unresolved: UnresolvedParty[] = []

  for (const node of graph.nodes) {
    if (node.type !== 'company' || node.key === targetKey) continue
    const shown = complete.has(node.key)

    if (isNonCommercial(node.entityKind)) {
      if (peopleBehind.has(node.key)) continue
      unresolved.push({
        key: node.key,
        name: node.name,
        missing: 'people',
        chip: `${node.name}: nobody entered behind it`,
        reason: `${node.name}: nobody entered behind it. Add the people behind ${node.name}.`,
        shown,
      })
      continue
    }

    if (ownersOf(graph, node.key).length > 0) continue
    if (holdsOnlyAsNominee(graph, node.key)) continue
    const context = shareholderRow(rows, node.key) ? '' : roleContext(graph, node.key)
    unresolved.push({
      key: node.key,
      name: node.name,
      missing: 'owners',
      chip: `${node.name}: owners not entered`,
      reason: `${node.name}${context}: owners not entered. Add who owns ${node.name}.`,
      shown,
    })
  }

  return unresolved
}

/**
 * The parties named on at least one finished row: one the agent has touched
 * and that validation has nothing to say about. A party can be named as the
 * shareholder, the company, the nominator, or one of the people behind a
 * trust — wherever the engine reads a name from, and nowhere else.
 */
function completeRowsNaming(rows: LinkRowState[], errors: ValidationIssue[]): Set<string> {
  const kinds = resolveOwnerKinds(rows)
  const rowsWithErrors = new Set(errors.flatMap((issue) => (issue.linkId ? [issue.linkId] : [])))
  const named = new Set<string>()

  for (const row of rows) {
    if (!isRowDirty(row) || rowsWithErrors.has(row.id)) continue
    const ownerKey = toKey(row.ownerName)
    named.add(ownerKey)
    named.add(toKey(row.entityName))
    if (row.ownerIsNominee) named.add(toKey(row.nominatorName))
    if (row.ownerType === 'company' && isNonCommercial(kinds.get(ownerKey) ?? 'company')) {
      for (const holder of row.roleHolders) named.add(toKey(holder.name))
    }
  }

  named.delete('')
  return named
}

/** The party is a shareholder on a row of its own, so needs no introduction. */
function shareholderRow(rows: LinkRowState[], key: string): boolean {
  return rows.some((row) => toKey(row.ownerName) === key)
}

/**
 * Where a party that is not anybody's shareholder comes from, so the agent can
 * find it: " (Trustee of XYZ TRUST)" for a corporate role-holder, and
 * " (beneficial owner behind nominee Akshay)" for a company shares are held
 * for — the Summary's own words for a nominee arrangement.
 */
function roleContext(graph: OwnershipGraph, key: string): string {
  const nameOf = (other: string) => graph.nodeByKey.get(other)?.name ?? other
  const places: string[] = []
  const add = (place: string) => {
    if (!places.includes(place)) places.push(place)
  }
  for (const link of graph.links) {
    if (link.isRole && link.ownerKey === key) {
      add(`${link.role ?? 'Role-holder'} of ${nameOf(link.entityKey)}`)
    }
    if (link.nominatorKey === key) {
      add(`beneficial owner behind nominee ${nameOf(link.ownerKey)}`)
    }
  }
  return places.length === 0 ? '' : ` (${places.join(', ')})`
}
