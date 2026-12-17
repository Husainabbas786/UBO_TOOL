import { MAX_LINKS, type EntityKind, type ValidationIssue } from '../engine'
import type { LinkRowState } from '../lib/rows'
import type { CountryMap } from '../risk/jurisdiction'
import { CompanyTotals, type CompanyTotal, type MissingBehind } from './CompanyTotals'
import { LinkRow } from './LinkRow'
import { Button } from './ui'

interface LinksBuilderProps {
  rows: LinkRowState[]
  /** Row-level issues, already filtered to rows the user has touched. */
  issuesByRow: Map<string, ValidationIssue[]>
  /** Row ids the user has not touched yet, shown as a neutral note. */
  incompleteRowIds: Set<string>
  companyTotals: CompanyTotal[]
  /** Legal persons with nobody entered behind them, once their row is finished. */
  missingBehind: MissingBehind[]
  /** Issues that belong to a party rather than a row, e.g. type conflicts. */
  partyIssues: ValidationIssue[]
  /** What an empty company field should ask for, given what is entered so far. */
  entityPlaceholder: string
  /** The resolved legal type of each row's shareholder, keyed by row id. */
  ownerKinds: Map<string, EntityKind>
  countries: CountryMap
  onChangeCountry: (partyName: string, country: string) => void
  onChangeRow: (row: LinkRowState) => void
  onChangeOwnerKind: (row: LinkRowState, kind: EntityKind) => void
  onRemoveRow: (id: string) => void
  onAddRow: () => void
}

export function LinksBuilder({
  rows,
  issuesByRow,
  incompleteRowIds,
  companyTotals,
  missingBehind,
  partyIssues,
  entityPlaceholder,
  ownerKinds,
  countries,
  onChangeCountry,
  onChangeRow,
  onChangeOwnerKind,
  onRemoveRow,
  onAddRow,
}: LinksBuilderProps) {
  const atCap = rows.length >= MAX_LINKS

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        {rows.map((row, index) => (
          <LinkRow
            key={row.id}
            row={row}
            index={index}
            issues={issuesByRow.get(row.id) ?? []}
            hint={incompleteRowIds.has(row.id) ? 'Complete this row or remove it.' : undefined}
            entityPlaceholder={entityPlaceholder}
            ownerKind={ownerKinds.get(row.id) ?? 'company'}
            canRemove={rows.length > 1}
            countries={countries}
            onChangeCountry={onChangeCountry}
            onChange={onChangeRow}
            onChangeOwnerKind={(kind) => onChangeOwnerKind(row, kind)}
            onRemove={() => onRemoveRow(row.id)}
          />
        ))}
      </div>

      <div className="flex items-center gap-3">
        <Button variant="secondary" onClick={onAddRow} disabled={atCap}>
          Add ownership link
        </Button>
        <span className="text-small text-muted">
          {rows.length} of {MAX_LINKS} links
          {atCap ? ' (recommended maximum reached)' : ''}
        </span>
      </div>

      <div className="border-t border-line pt-5">
        <p className="mb-2 text-h4 font-medium text-navy">Owner totals per company</p>
        <CompanyTotals totals={companyTotals} missing={missingBehind} />
        {partyIssues.length > 0 ? (
          <ul className="mt-3 space-y-1">
            {partyIssues.map((issue) => (
              <li
                key={`${issue.code}-${issue.nodeKey ?? issue.message}`}
                className="text-small text-coral"
              >
                {issue.message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
