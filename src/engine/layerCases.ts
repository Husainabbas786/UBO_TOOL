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

/** Shares held on paper by `nomineeName` for `nominatorName`. */
export function asNominee(
  nomineeName: string,
  percent: number,
  entityName: string,
  nominatorName: string,
): OwnershipLinkInput {
  return owns(nomineeName, 'individual', percent, entityName, {
    ownerIsNominee: true,
    nominatorName,
    nominatorType: 'individual',
  })
}

/** A trust shareholder with the people behind it, each marked a UBO. */
export function trust(
  name: string,
  percent: number,
  entityName: string,
  people: Array<[string, RoleHolderInput['role']]>,
): OwnershipLinkInput {
  return owns(name, 'company', percent, entityName, {
    ownerKind: 'trust',
    roleHolders: people.map(([person, role]) => ({
      id: nextId(),
      name: person,
      type: 'individual',
      role,
      isUbo: true,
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

/** A nominee holding: the nominator is drawn one row above the nominee. */
export const NOMINEE_CASE: LayerCase = {
  targetKey: 'abc fz llc',
  links: [
    asNominee('White Johnson', 20, 'ABC FZ LLC', 'Dinesh Perera'),
    owns('Akshay', 'individual', 80, 'ABC FZ LLC'),
  ],
}

/** Husain holds directly (one step) and through XYZ Ltd (two): he is Layer 2. */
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
 * Three layers, with a trust and a nominee in it: a holding company owned by
 * a trust with its people behind it, and a nominee shareholder beside it.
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
