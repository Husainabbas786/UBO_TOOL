import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CompanyTotals } from '../components/CompanyTotals'
import { buildGraph, calculate, validate, type RoleHolderInput } from '../engine'
import {
  blankRow,
  exampleRows,
  nextCompanyToComplete,
  withPercentText,
  type LinkRowState,
} from './rows'
import { unresolvedParties, type UnresolvedParty } from './unresolved'

/** A completed builder row, the way the UI would hold it. */
function row(
  ownerName: string,
  percent: number,
  entityName: string,
  extra: Partial<LinkRowState> = {},
): LinkRowState {
  return {
    ...blankRow(),
    ownerName,
    percent,
    percentText: String(percent),
    entityName,
    ...extra,
  }
}

const company = { ownerType: 'company' as const }

function person(
  name: string,
  role: RoleHolderInput['role'],
  type: 'individual' | 'company' = 'individual',
): RoleHolderInput {
  return { id: `p-${name}`, name, type, role, isUbo: type === 'individual' }
}

/** A trust row with the people behind it (none by default). */
function trustRow(
  name: string,
  percent: number,
  entityName: string,
  people: RoleHolderInput[] = [],
) {
  return row(name, percent, entityName, { ...company, ownerKind: 'trust', roleHolders: people })
}

/** Everything the page works out from the rows, as App does it. */
function check(rows: LinkRowState[], targetKey: string) {
  const graph = buildGraph(rows)
  const validation = validate(rows, graph, [], targetKey)
  const unresolved = unresolvedParties(rows, graph, targetKey, validation.errors)
  return {
    graph,
    validation,
    unresolved,
    shown: unresolved.filter((party) => party.shown),
    /** What App's canCalculate says, leaving countries aside. */
    canCalculate: validation.ok && unresolved.length === 0,
  }
}

const reasons = (parties: UnresolvedParty[]) => parties.map((party) => party.reason)

/** A company holding shares in its own name as nominee for a person. */
function companyNominee(percent: number, entityName: string): LinkRowState {
  return row('Nominee Services Ltd', percent, entityName, {
    ...company,
    ownerIsNominee: true,
    nominatorName: 'Dinesh Perera',
    nominatorType: 'individual',
  })
}

describe('a legal person with nobody entered behind it blocks Calculate', () => {
  it('a company shareholder with no owners, at 5%, blocks and is named', () => {
    const { unresolved, shown, canCalculate, validation } = check(
      [row('althaf', 95, 'abc ltd'), row('husain ltd', 5, 'abc ltd', company)],
      'abc ltd',
    )
    expect(validation.ok).toBe(true) // the engine has nothing to say
    expect(canCalculate).toBe(false)
    expect(unresolved).toHaveLength(1)
    expect(shown[0]).toMatchObject({
      key: 'husain ltd',
      missing: 'owners',
      chip: 'husain ltd: owners not entered',
      reason: 'husain ltd: owners not entered. Add who owns husain ltd.',
    })
  })

  it('the same at 75%', () => {
    const { shown, canCalculate } = check(
      [row('althaf', 25, 'abc ltd'), row('husain ltd', 75, 'abc ltd', company)],
      'abc ltd',
    )
    expect(canCalculate).toBe(false)
    expect(reasons(shown)).toEqual(['husain ltd: owners not entered. Add who owns husain ltd.'])
  })

  it('adding owners to 100% unblocks', () => {
    const base = [row('althaf', 25, 'abc ltd'), row('husain ltd', 75, 'abc ltd', company)]
    const { unresolved, canCalculate } = check(
      [...base, row('husain', 100, 'husain ltd')],
      'abc ltd',
    )
    expect(unresolved).toEqual([])
    expect(canCalculate).toBe(true)

    // Owners entered across two rows count the same way.
    const split = check(
      [...base, row('husain', 60, 'husain ltd'), row('sara', 40, 'husain ltd')],
      'abc ltd',
    )
    expect(split.canCalculate).toBe(true)
  })

  it('a company at 60% still gets the existing 100% error, not this one', () => {
    const { unresolved, validation, canCalculate } = check(
      [
        row('althaf', 25, 'abc ltd'),
        row('husain ltd', 75, 'abc ltd', company),
        row('husain', 60, 'husain ltd'),
      ],
      'abc ltd',
    )
    expect(unresolved).toEqual([])
    expect(validation.errors.map((issue) => issue.message)).toContain(
      'husain ltd: owners total 60%, 40% missing',
    )
    expect(canCalculate).toBe(false)
  })

  it('a trust with no people blocks, and one person unblocks', () => {
    // A new trust arrives with one empty line to type into; that is not a person.
    const emptyLine = { id: 'blank', name: '', type: 'individual' as const, role: null }
    const blank = check(
      [row('althaf', 65, 'abc ltd'), trustRow('XYZ TRUST', 35, 'abc ltd', [emptyLine])],
      'abc ltd',
    )
    expect(blank.canCalculate).toBe(false)
    expect(blank.shown).toHaveLength(1)
    expect(blank.shown[0]).toMatchObject({
      key: 'xyz trust',
      missing: 'people',
      chip: 'XYZ TRUST: nobody entered behind it',
      reason: 'XYZ TRUST: nobody entered behind it. Add the people behind XYZ TRUST.',
    })

    const sara = person('Sara Ali', 'Settlor')
    const one = check(
      [row('althaf', 65, 'abc ltd'), trustRow('XYZ TRUST', 35, 'abc ltd', [sara])],
      'abc ltd',
    )
    expect(one.unresolved).toEqual([])
    expect(one.canCalculate).toBe(true)
  })

  it('the same for a foundation and an NPO', () => {
    for (const ownerKind of ['foundation', 'npo'] as const) {
      const { shown } = check(
        [row('althaf', 50, 'abc ltd'), row('Noor', 50, 'abc ltd', { ...company, ownerKind })],
        'abc ltd',
      )
      expect(reasons(shown)).toEqual([
        'Noor: nobody entered behind it. Add the people behind Noor.',
      ])
    }
  })

  it('a company nominator with no owners blocks', () => {
    const nomineeRow = row('Akshay', 40, 'abc ltd', {
      ownerIsNominee: true,
      nominatorName: 'Perera Holdings',
      nominatorType: 'company',
    })
    const blocked = check([row('althaf', 60, 'abc ltd'), nomineeRow], 'abc ltd')
    expect(blocked.canCalculate).toBe(false)
    expect(reasons(blocked.shown)).toEqual([
      'Perera Holdings (beneficial owner behind nominee Akshay): owners not entered. Add who owns Perera Holdings.',
    ])
    expect(blocked.shown[0]!.chip).toBe('Perera Holdings: owners not entered')

    const owned = check(
      [row('althaf', 60, 'abc ltd'), nomineeRow, row('Dinesh Perera', 100, 'Perera Holdings')],
      'abc ltd',
    )
    expect(owned.canCalculate).toBe(true)
  })

  it('a company nominee with no owners, holding for a person, does not block', () => {
    const { unresolved, validation, canCalculate } = check(
      [row('althaf', 80, 'abc ltd'), companyNominee(20, 'abc ltd')],
      'abc ltd',
    )
    expect(validation.ok).toBe(true)
    expect(unresolved).toEqual([])
    expect(canCalculate).toBe(true)
    // Nor does the next row get pointed at it.
    const rows = [row('althaf', 80, 'abc ltd'), companyNominee(20, 'abc ltd')]
    expect(nextCompanyToComplete(rows, 'abc ltd')).toBeNull()
  })

  it('the same company also holding 10% in its own right does block', () => {
    const { shown, canCalculate } = check(
      [
        row('althaf', 70, 'abc ltd'),
        companyNominee(20, 'abc ltd'),
        row('Nominee Services Ltd', 10, 'abc ltd', company),
      ],
      'abc ltd',
    )
    expect(canCalculate).toBe(false)
    expect(reasons(shown)).toEqual([
      'Nominee Services Ltd: owners not entered. Add who owns Nominee Services Ltd.',
    ])
  })

  it('a company nominee that is also a nominator or a role-holder does block', () => {
    const alsoNominator = check(
      [
        row('althaf', 60, 'abc ltd'),
        companyNominee(20, 'abc ltd'),
        row('Akshay', 20, 'abc ltd', {
          ownerIsNominee: true,
          nominatorName: 'Nominee Services Ltd',
          nominatorType: 'company',
        }),
      ],
      'abc ltd',
    )
    expect(alsoNominator.unresolved.map((party) => party.key)).toEqual(['nominee services ltd'])

    const alsoTrustee = check(
      [
        row('althaf', 50, 'abc ltd'),
        companyNominee(20, 'abc ltd'),
        trustRow('XYZ TRUST', 30, 'abc ltd', [
          person('Nominee Services Ltd', 'Trustee', 'company'),
        ]),
      ],
      'abc ltd',
    )
    expect(alsoTrustee.unresolved.map((party) => party.key)).toEqual(['nominee services ltd'])
  })

  it('a company nominee whose owners are entered anyway still answers to the 100% rule', () => {
    const rows = [
      row('althaf', 80, 'abc ltd'),
      companyNominee(20, 'abc ltd'),
      row('Zed', 60, 'Nominee Services Ltd'),
    ]
    const { unresolved, validation, canCalculate } = check(rows, 'abc ltd')
    expect(unresolved).toEqual([])
    expect(validation.errors.map((issue) => issue.message)).toContain(
      'Nominee Services Ltd: owners total 60%, 40% missing',
    )
    expect(canCalculate).toBe(false)
    expect(nextCompanyToComplete(rows, 'abc ltd')).toBe('Nominee Services Ltd')
  })

  it('a corporate trustee with no owners blocks', () => {
    const trust = trustRow('XYZ TRUST', 35, 'abc fz llc', [
      person('Sara Ali', 'Settlor'),
      person('Fiduciary Ltd', 'Trustee', 'company'),
    ])
    const blocked = check([row('althaf', 65, 'abc fz llc'), trust], 'abc fz llc')
    expect(blocked.canCalculate).toBe(false)
    expect(reasons(blocked.shown)).toEqual([
      'Fiduciary Ltd (Trustee of XYZ TRUST): owners not entered. Add who owns Fiduciary Ltd.',
    ])

    const owned = check(
      [row('althaf', 65, 'abc fz llc'), trust, row('Zara', 100, 'Fiduciary Ltd')],
      'abc fz llc',
    )
    expect(owned.unresolved).toEqual([])
    expect(owned.canCalculate).toBe(true)
  })

  it('never flags the Meydan FZ company', () => {
    // Its only row is a controller holding no shares: no owners entered at all.
    const controlOnly = check(
      [row('Nadia', 0, 'abc ltd', { ownerIsController: true, percentText: '' })],
      'abc ltd',
    )
    expect(controlOnly.unresolved).toEqual([])

    const loadExample = check(exampleRows(), 'abc ltd')
    expect(loadExample.unresolved).toEqual([])
    expect(loadExample.canCalculate).toBe(true)
  })

  it('treats a company with only a controller over it as having no owners', () => {
    const { shown } = check(
      [
        row('althaf', 25, 'abc ltd'),
        row('husain ltd', 75, 'abc ltd', company),
        row('Nadia', 0, 'husain ltd', { ownerIsController: true, percentText: '' }),
      ],
      'abc ltd',
    )
    expect(reasons(shown)).toEqual(['husain ltd: owners not entered. Add who owns husain ltd.'])
  })
})

describe('shown only once the row naming the party is complete', () => {
  it('stays quiet while the row is still being typed, and Calculate is held anyway', () => {
    const typing = withPercentText(row('husain ltd', 0, 'abc ltd', company), '')
    const { unresolved, shown, validation } = check(
      [row('althaf', 25, 'abc ltd'), typing],
      'abc ltd',
    )
    expect(unresolved.map((party) => party.key)).toEqual(['husain ltd'])
    expect(shown).toEqual([])
    // The row's own error is what holds Calculate and what the agent sees.
    expect(validation.errors.some((issue) => issue.linkId === typing.id)).toBe(true)
  })

  it('a prefilled row naming the company does not count, and keeps its neutral hint', () => {
    const rows = [
      row('althaf', 25, 'abc ltd'),
      row('husain ltd', 75, 'abc ltd', company),
      blankRow('husain ltd'),
    ]
    const { shown } = check(rows, 'abc ltd')
    // Shown because row 2 is complete, not because of the untouched row 3.
    expect(reasons(shown)).toEqual(['husain ltd: owners not entered. Add who owns husain ltd.'])
    const onlyPrefilled = check([row('althaf', 100, 'abc ltd'), blankRow('husain ltd')], 'abc ltd')
    expect(onlyPrefilled.unresolved).toEqual([])
  })

  it('a corporate trustee waits until its role is chosen', () => {
    const trust = trustRow('XYZ TRUST', 35, 'abc fz llc', [
      person('Fiduciary Ltd', null, 'company'),
    ])
    const { unresolved, shown } = check([row('althaf', 65, 'abc fz llc'), trust], 'abc fz llc')
    expect(unresolved.map((party) => party.key)).toEqual(['fiduciary ltd'])
    expect(shown).toEqual([])
  })
})

describe('the prefill and the check agree', () => {
  it('the next row is pointed at the company the check names', () => {
    const cases: Array<[LinkRowState[], string]> = [
      [[row('althaf', 25, 'abc ltd'), row('husain ltd', 75, 'abc ltd', company)], 'abc ltd'],
      [
        [
          row('althaf', 60, 'abc ltd'),
          row('Akshay', 40, 'abc ltd', {
            ownerIsNominee: true,
            nominatorName: 'Perera Holdings',
            nominatorType: 'company',
          }),
        ],
        'abc ltd',
      ],
      [
        [
          row('althaf', 65, 'abc fz llc'),
          trustRow('XYZ TRUST', 35, 'abc fz llc', [person('Fiduciary Ltd', 'Trustee', 'company')]),
        ],
        'abc fz llc',
      ],
    ]
    for (const [rows, targetKey] of cases) {
      const { unresolved } = check(rows, targetKey)
      expect(unresolved).toHaveLength(1)
      expect(nextCompanyToComplete(rows, targetKey)).toBe(unresolved[0]!.name)
    }
  })

  it('both name nothing once every company has its owners', () => {
    const rows = exampleRows()
    expect(check(rows, 'abc ltd').unresolved).toEqual([])
    expect(nextCompanyToComplete(rows, 'abc ltd')).toBeNull()
  })
})

describe('engine guardrails unchanged', () => {
  it('the engine still validates and calculates a structure with a dead-end company', () => {
    const rows = [row('althaf', 25, 'abc ltd'), row('husain ltd', 75, 'abc ltd', company)]
    const graph = buildGraph(rows)
    expect(validate(rows, graph, [], 'abc ltd').ok).toBe(true)
    const result = calculate(rows, { targetKey: 'abc ltd', threshold: 25 })
    expect(result.unidentified).toEqual([
      { key: 'husain ltd', name: 'husain ltd', effectivePercent: 75 },
    ])
    expect(result.paths.find((path) => path.ownerKey === 'husain ltd')?.status).toBe(
      'No owners entered',
    )
  })

  it('the Load example calculates unchanged', () => {
    const result = calculate(exampleRows(), { targetKey: 'abc ltd', threshold: 25 })
    expect(Object.fromEntries(result.ubos.map((ubo) => [ubo.name, ubo.totalPercent]))).toEqual({
      Masood: 25,
      Husain: 37.5,
      Dinesh: 37.5,
    })
    expect(result.entityCount).toBe(5)
    expect(result.pathCount).toBe(3)
  })
})

describe('the red chip under "Owner totals per company"', () => {
  it('shows the company with no owners beside the totals, in red', () => {
    const html = renderToStaticMarkup(
      <CompanyTotals
        totals={[{ key: 'abc ltd', name: 'abc ltd', total: 100, ok: true }]}
        missing={[{ key: 'husain ltd', name: 'husain ltd', chip: 'husain ltd: owners not entered' }]}
      />,
    )
    expect(html).toMatch(/border-mfzGreen[^>]*><span class="font-semibold">abc ltd<\/span>/)
    expect(html).toMatch(/border-coral[^"]*" data-missing-behind="">husain ltd: owners not entered</)
  })

  it('shows a trust with nobody behind it even before any company has a total', () => {
    const html = renderToStaticMarkup(
      <CompanyTotals
        totals={[]}
        missing={[{ key: 'xyz trust', name: 'XYZ TRUST', chip: 'XYZ TRUST: nobody entered behind it' }]}
      />,
    )
    expect(html).toContain('XYZ TRUST: nobody entered behind it')
    expect(html).not.toContain('Owner totals appear here')
  })
})
