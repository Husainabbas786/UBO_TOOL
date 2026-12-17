import type { ManagementPersonInput, OwnershipLinkInput, PartyType, RoleHolderInput } from './types'

/**
 * Structures for the layer tests, shared by the engine tests and the chart
 * tests so both are checked against exactly the same cases. Test data only:
 * nothing in the app imports this.
 */

let seq = 0
const nextId = () => `layer-${(seq += 1)}`

export function owns(
  ownerName: string,
  ownerType: PartyType,
  percent: number,
  entityName: string,
  extra: Partial<OwnershipLinkInput> = {},
): OwnershipLinkInput {
  return {
    id: nextId(),
    ownerName,
    ownerType,
    ownerIsController: false,
    percent,
    entityName,
    ...extra,
  }
}

/**
 * Shares held on paper by `nomineeName` for `nominatorName`. Both are people
 * unless said otherwise: a company can be either.
 */
export function asNominee(
  nomineeName: string,
  percent: number,
  entityName: string,
  nominatorName: string,
  types: { nominee?: PartyType; nominator?: PartyType } = {},
): OwnershipLinkInput {
  return owns(nomineeName, types.nominee ?? 'individual', percent, entityName, {
    ownerIsNominee: true,
    nominatorName,
    nominatorType: types.nominator ?? 'individual',
  })
}

/**
 * A trust shareholder with the people behind it. Each is a natural person
 * marked a UBO unless given a third entry, 'company', for a corporate trustee
 * and the like, which is never marked one.
 */
export function trust(
  name: string,
  percent: number,
  entityName: string,
  people: Array<[string, RoleHolderInput['role']] | [string, RoleHolderInput['role'], PartyType]>,
): OwnershipLinkInput {
  return owns(name, 'company', percent, entityName, {
    ownerKind: 'trust',
    roleHolders: people.map(([person, role, type = 'individual']) => ({
      id: nextId(),
      name: person,
      type,
      role,
      isUbo: type === 'individual',
    })),
  })
}

export interface LayerCase {
  links: OwnershipLinkInput[]
  targetKey: string
  management?: ManagementPersonInput[]
}

/** Alpha → Holdco → Opco → the Meydan FZ company: three layers in a line. */
export const THREE_LEVEL_CHAIN: LayerCase = {
  targetKey: 'target fz llc',
  links: [
    owns('Opco Ltd', 'company', 100, 'Target FZ LLC'),
    owns('Holdco Ltd', 'company', 100, 'Opco Ltd'),
    owns('Alpha', 'individual', 100, 'Holdco Ltd'),
  ],
}

/** A trust holding directly, with its settlor and beneficiary behind it. */
export const TRUST_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    trust('Family Trust', 60, 'ABC FZ LLC', [
      ['Sara Ali', 'Settlor'],
      ['Omar Khan', 'Beneficiary'],
    ]),
    owns('Akshay', 'individual', 40, 'ABC FZ LLC'),
  ],
}

/**
 * A nominee holding between two people: the nominator is drawn one row above
 * the nominee, and neither is a layer.
 */
export const NOMINEE_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    asNominee('White Johnson', 20, 'ABC FZ LLC', 'Dinesh Perera'),
    owns('Akshay', 'individual', 80, 'ABC FZ LLC'),
  ],
}

/**
 * Husain holds directly (one step) and through XYZ Ltd (two), so he is drawn
 * two rows up. XYZ Ltd is the only legal person: one layer.
 */
export const TWO_PATHS_CASE: LayerCase = {
  targetKey: 'abc ltd',
  links: [
    owns('Husain', 'individual', 30, 'ABC LTD'),
    owns('XYZ Ltd', 'company', 70, 'ABC LTD'),
    owns('Husain', 'individual', 50, 'XYZ Ltd'),
    owns('Dinesh', 'individual', 50, 'XYZ Ltd'),
  ],
}

/**
 * A trust and a nominee: a holding company owned by a trust with its people
 * behind it, and a nominee shareholder beside it. Four rows, two layers — the
 * holding company and the trust.
 */
export const TRUST_AND_NOMINEE_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    owns('XYZ Holdings', 'company', 60, 'ABC FZ LLC'),
    asNominee('Akshay', 40, 'ABC FZ LLC', 'Dinesh Perera'),
    trust('Family Trust', 100, 'XYZ Holdings', [
      ['Sara Ali', 'Settlor'],
      ['Omar Khan', 'Beneficiary'],
    ]),
  ],
}

/** The training manual's worked example: ABC FZ LLC, with management. */
export const MANUAL_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    owns('James Taylor', 'individual', 25, 'ABC FZ LLC'),
    owns('John Lewis', 'individual', 5, 'ABC FZ LLC'),
    trust('XYZ TRUST COMPANY', 35, 'ABC FZ LLC', [
      ['Mohamed Althaf', 'Settlor'],
      ['Abdul Rahman', 'Trustee'],
      ['Husain Abbas', 'Beneficiary'],
    ]),
    asNominee('White Johnson', 20, 'ABC FZ LLC', 'Dinesh Perera'),
    owns('Akshay', 'individual', 15, 'ABC FZ LLC'),
  ],
  management: [
    { id: 'manual-m1', name: 'James Taylor', designation: 'Director' },
    { id: 'manual-m2', name: 'John Lewis', designation: 'Manager' },
  ],
}

/**
 * A second company, Other Co, that nobody connects to the Meydan FZ company,
 * owned by parties on two different layers. It has no layer of its own, but
 * its three arrows still pull on the drawing: lifting P1 a row would shorten
 * them, at the cost of stretching P1's own arrow into T Co.
 */
export const UNREACHABLE_PULL_CASE: LayerCase = {
  targetKey: 't co',
  links: [
    owns('P1', 'individual', 50, 'T Co'),
    owns('X1', 'company', 50, 'T Co'),
    owns('A', 'individual', 50, 'X1'),
    owns('B', 'individual', 50, 'X1'),
    owns('P1', 'individual', 20, 'Other Co'),
    owns('A', 'individual', 40, 'Other Co'),
    owns('B', 'individual', 40, 'Other Co'),
  ],
}

/**
 * The structure dagre's own ranking gets wrong. C Co is a direct shareholder
 * (Layer 1), but its three owners also own F Co three layers up; left to
 * itself dagre shortens their three arrows by lifting C Co onto F Co's row.
 */
export const LIFTED_CASE: LayerCase = {
  targetKey: 't co',
  links: [
    owns('D Co', 'company', 50, 'T Co'),
    owns('C Co', 'company', 50, 'T Co'),
    owns('E Co', 'company', 100, 'D Co'),
    owns('F Co', 'company', 100, 'E Co'),
    owns('G', 'individual', 33.33, 'F Co'),
    owns('H', 'individual', 33.33, 'F Co'),
    owns('I', 'individual', 33.34, 'F Co'),
    owns('G', 'individual', 33.33, 'C Co'),
    owns('H', 'individual', 33.33, 'C Co'),
    owns('I', 'individual', 33.34, 'C Co'),
  ],
}

/**
 * Althaf's structure (Compliance, 17 Dec): four companies hold 25% each of
 * ABC LTD. Three are owned outright by a person; the fourth, Dinesh Ltd, by
 * another company, Anji Ltd, which Anji owns. Two layers: Anji Ltd is Layer 2.
 */
export const ALTHAF_CASE: LayerCase = {
  targetKey: 'abc ltd',
  links: [
    owns('Ruchira ltd', 'company', 25, 'ABC LTD'),
    owns('STEVE LTD', 'company', 25, 'ABC LTD'),
    owns('Althaf Ltd', 'company', 25, 'ABC LTD'),
    owns('Dinesh Ltd', 'company', 25, 'ABC LTD'),
    owns('Ruchira', 'individual', 100, 'Ruchira ltd'),
    owns('steve', 'individual', 100, 'STEVE LTD'),
    owns('Althaf', 'individual', 100, 'Althaf Ltd'),
    owns('Anji Ltd', 'company', 100, 'Dinesh Ltd'),
    owns('Anji', 'individual', 100, 'Anji Ltd'),
  ],
}

/** A company held by people alone, one as a controller: no layers at all. */
export const PEOPLE_ONLY_CASE: LayerCase = {
  targetKey: 'abc ltd',
  links: [
    owns('Masood', 'individual', 60, 'ABC LTD'),
    owns('Husain', 'individual', 40, 'ABC LTD'),
    owns('Rashid', 'individual', 0, 'ABC LTD', { ownerIsController: true }),
  ],
}

/** TRUST_CASE with a company as its trustee, owned by a person: two layers. */
export const CORPORATE_TRUSTEE_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    trust('Family Trust', 60, 'ABC FZ LLC', [
      ['Sara Ali', 'Settlor'],
      ['Fiduciary Ltd', 'Trustee', 'company'],
      ['Omar Khan', 'Beneficiary'],
    ]),
    owns('Akshay', 'individual', 40, 'ABC FZ LLC'),
    owns('Zara Fiduciary', 'individual', 100, 'Fiduciary Ltd'),
  ],
}

/**
 * A person holding shares as nominee for a company that a person owns. The
 * nominee is not a layer; the company behind them is Layer 1.
 */
export const CORPORATE_NOMINATOR_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    asNominee('White Johnson', 20, 'ABC FZ LLC', 'Perera Holdings', { nominator: 'company' }),
    owns('Akshay', 'individual', 80, 'ABC FZ LLC'),
    owns('Dinesh Perera', 'individual', 100, 'Perera Holdings'),
  ],
}

/**
 * A company holding shares as nominee for another company: both are legal
 * persons to unwrap, so the nominator sits one layer above its nominee.
 */
export const CORPORATE_NOMINEE_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    asNominee('Nominee Services Ltd', 20, 'ABC FZ LLC', 'Perera Holdings', {
      nominee: 'company',
      nominator: 'company',
    }),
    owns('Akshay', 'individual', 80, 'ABC FZ LLC'),
    owns('Dinesh Perera', 'individual', 100, 'Perera Holdings'),
  ],
}

/**
 * A row whose legal persons are on different layers. Perera Holdings is
 * behind a person holding as its nominee, so it is drawn two rows up but is
 * only Layer 1; Crest Ltd, on the same row, owns a Layer 1 company and is
 * Layer 2. That row gets no label.
 */
export const MIXED_ROW_CASE: LayerCase = {
  targetKey: 't co',
  links: [
    asNominee('Akshay', 50, 'T Co', 'Perera Holdings', { nominator: 'company' }),
    owns('Dinesh Perera', 'individual', 100, 'Perera Holdings'),
    owns('B Ltd', 'company', 50, 'T Co'),
    owns('Crest Ltd', 'company', 100, 'B Ltd'),
    owns('Yan', 'individual', 100, 'Crest Ltd'),
  ],
}
