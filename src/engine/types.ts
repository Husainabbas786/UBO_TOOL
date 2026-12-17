import type { EntityKind, RoleName } from './kinds'

export type { EntityKind, RoleName }

/** A party is either a natural person or a legal entity. */
export type PartyType = 'individual' | 'company'

/**
 * One person behind a trust, foundation or NPO: a name and the role they hold.
 * No percentage — these structures have no share capital to apportion.
 */
export interface RoleHolderInput {
  /** Stable id, used to attach a validation error back to the inline entry. */
  id: string
  name: string
  /**
   * A natural person, or a company acting in the role — a corporate trustee is
   * an ordinary arrangement. A company is never a beneficial owner itself: its
   * own ownership is entered as normal rows and the engine drills through it.
   */
  type?: PartyType
  role: RoleName | null
  /**
   * The compliance agent has read the constitutional document and decided this
   * person is a beneficial owner.
   *
   * Holding a role is not the same as being a beneficial owner — not every
   * council member of a foundation is one, and the deed is what says which are.
   * The tool must not make that call, so it is recorded rather than inferred,
   * and defaults to off. Only meaningful for an individual: a company routes
   * through its own ownership instead.
   */
  isUbo?: boolean
}

/**
 * One row of the Ownership Links builder: `owner` owns `percent` % of `entity`.
 * This is the only shape the UI has to produce; everything else is derived.
 *
 * Everything past `entityName` is optional, so a plain commercial shareholding
 * is still written exactly as it always was.
 */
export interface OwnershipLinkInput {
  /** Stable row id, used to attach validation errors back to the row. */
  id: string
  ownerName: string
  ownerType: PartyType
  /** Manual compliance flag: this person is a UBO by control, whatever they own. */
  ownerIsController: boolean
  percent: number
  /**
   * What the shareholder is, when it is not a natural person. Defaults to
   * 'company' and is only read when `ownerType` is 'company'. Declared per row
   * but resolved per shareholder *name*: marking "Smith Family Trust" a trust
   * on one row makes it a trust on every row it appears on, the same way the
   * controller flag follows a person.
   */
  ownerKind?: EntityKind
  /**
   * The people behind a trust, foundation or NPO shareholder, captured inline
   * on its row. Only read when the resolved `ownerKind` is non-commercial;
   * those structures have no shares, so their beneficial owners are the people
   * holding roles in them rather than anyone holding a percentage.
   */
  roleHolders?: RoleHolderInput[]
  /** Entities are commercial companies — an individual cannot be owned. */
  entityName: string
  /**
   * This shareholding is held on paper by the owner for someone else. The
   * percentage still counts towards the entity's 100%, but the ownership is
   * attributed to the nominator for every UBO purpose.
   *
   * Unlike the controller flag this is a property of the *shareholding*, not of
   * the person: the same person can hold one parcel as nominee and another in
   * their own right, and only the first is attributed away.
   */
  ownerIsNominee?: boolean
  /** The actual shareholder behind a nominee holding. */
  nominatorName?: string
  nominatorType?: PartyType
}

/**
 * Two or more parties the compliance agent has decided to assess together —
 * family members, or parties acting in concert. Their effective stakes are
 * summed against the threshold. Links chain: A–B and B–C form one group.
 */
export interface RelatedPartyLinkInput {
  id: string
  /** Names as entered; matched to parties case-insensitively. */
  memberNames: string[]
  /** Free text, e.g. "Spouses". May be empty. */
  label: string
}

/**
 * What somebody does for the Meydan FZ company, as opposed to what they own.
 *
 * Management and ownership are separate questions. A director runs the company
 * without necessarily holding a share of it, and holding shares does not make
 * anyone a director — so these are captured apart from the ownership rows and
 * never enter the graph.
 */
export type Designation = 'Director' | 'Manager' | 'Authorized Person'

export const DESIGNATIONS: readonly Designation[] = ['Director', 'Manager', 'Authorized Person']

/** One management row as the builder holds it. */
export interface ManagementPersonInput {
  id: string
  name: string
  designation: Designation
}

/**
 * A director, manager or authorised person of the Meydan FZ company.
 *
 * Recorded and displayed, never calculated with: holding one of these offices
 * is not in itself beneficial ownership, so nothing here touches the UBO list,
 * the paths, the intermediaries or the 100% totals. Somebody who is both a
 * director and a shareholder is a UBO because of the shares, and appears here
 * as well because of the office.
 */
export interface ManagementPerson {
  key: string
  name: string
  designation: Designation
}

/** A de-duplicated party in the ownership graph. */
export interface PartyNode {
  /** Normalised identity: trimmed, whitespace-collapsed, lower-cased. */
  key: string
  /** Display name, in the spelling it was first entered with. */
  name: string
  type: PartyType
  isController: boolean
  /** Only meaningful when `type` is 'company'; individuals are always 'company'. */
  entityKind: EntityKind
  /** Holds at least one parcel of shares on paper for someone else. */
  isNominee: boolean
}

/** A link after name normalisation, pointing at node keys rather than names. */
export interface GraphLink {
  id: string
  ownerKey: string
  entityKey: string
  percent: number
  /**
   * A 0% link from a flagged individual: control without ownership. It carries
   * no economic interest, so it is excluded from ownership maths and from the
   * "owners must total 100%" rule, and drawn as a dashed edge on the chart.
   */
  isControl: boolean
  /** The Controller box was ticked on this row, whatever the percentage. */
  declaredController: boolean
  /**
   * A role in a trust, foundation or NPO. Like a control link it carries no
   * economic interest, so it is excluded from ownership maths and from the
   * 100% rule.
   */
  isRole: boolean
  role: RoleName | null
  /**
   * On a role link: the agent marked this role-holder a beneficial owner. A
   * role alone never qualifies anybody — see `RoleHolderInput.isUbo`.
   */
  roleMarkedUbo: boolean
  /**
   * Set when the owner holds this parcel as a nominee: the shares are legally
   * theirs and still count towards the entity's 100%, but every ownership
   * calculation treats the nominator as the holder.
   */
  nominatorKey: string | null
}

export interface OwnershipGraph {
  nodes: PartyNode[]
  nodeByKey: ReadonlyMap<string, PartyNode>
  links: GraphLink[]
  /** Company nodes that own nothing — the candidates for "target entity". */
  targetCandidates: PartyNode[]
}

export type ValidationCode =
  | 'no-links'
  | 'too-many-links'
  | 'empty-owner-name'
  | 'empty-entity-name'
  | 'invalid-percent'
  | 'percent-precision'
  | 'self-ownership'
  | 'duplicate-link'
  | 'individual-owned'
  | 'type-conflict'
  | 'totals-not-100'
  | 'circular-ownership'
  | 'no-target'
  | 'role-required'
  | 'role-holder-name-required'
  | 'owner-kind-conflict'
  | 'non-commercial-owned'
  | 'nominator-required'
  | 'self-nomination'
  | 'related-party-too-few'
  | 'related-party-unknown'
  | 'related-party-target'

export interface ValidationIssue {
  code: ValidationCode
  message: string
  /** Set when the issue belongs to a single builder row. */
  linkId?: string
  /** Set when the issue belongs to one inline role-holder on a row. */
  roleHolderId?: string
  /** Set when the issue belongs to a party rather than a row. */
  nodeKey?: string
  /** Set when the issue belongs to a related-party link. */
  relatedId?: string
}

export interface ValidationResult {
  ok: boolean
  /** Blocking problems — Calculate stays disabled while any exist. */
  errors: ValidationIssue[]
  /** Non-blocking notes, e.g. the 50-link soft cap. */
  warnings: ValidationIssue[]
}

/**
 * A beneficial owner is always a natural person, so a company is never labelled
 * 'UBO'. A company only reaches the end of a chain when its own owners were
 * never entered, and that is what 'No owners entered' says.
 */
export type UboStatus =
  | 'UBO'
  | 'Below threshold'
  | 'No owners entered'
  /** A trust, foundation or NPO whose role-holders have been captured instead. */
  | 'Role holders identified'
  /**
   * This path is below the threshold on its own, but the party is a UBO all the
   * same: a related-party group they belong to clears it between them.
   */
  | 'Below threshold (UBO via group)'

/**
 * The ways a person can qualify. A person can qualify on more than one, so
 * `UboBasis` is these parts joined with ' + ' in this order — "Ownership",
 * "Ownership + Control", "Role", and so on.
 */
export type UboBasisPart = 'Ownership' | 'Control' | 'Role' | 'Related-party aggregation'
export type UboBasis = string

/** A role held in a non-commercial entity, as captured on its shareholder row. */
export interface RoleClaim {
  entityKey: string
  entityName: string
  entityKind: EntityKind
  role: RoleName
  /** The entity's own effective % of the target — what the gate was applied to. */
  effectivePercent: number
  /**
   * Set when the role is held by a company rather than by this person.
   *
   * A corporate trustee cannot be a beneficial owner, so the tool looks through
   * it to whoever owns it: this names the company and how much of it this
   * person holds. Absent when the person holds the role in their own name.
   */
  via?: {
    key: string
    name: string
    /** This person's effective % of the company holding the role. */
    percentOfHolder: number
  }
}

/**
 * A role-holder recorded on the file whom the agent did not mark as a
 * beneficial owner.
 *
 * The record has to be complete — a council member who was considered and
 * excluded is a different thing from one who was never entered — so they are
 * reported, plainly separated from anybody who qualifies.
 */
export interface RecordedRoleHolder {
  key: string
  name: string
  entities: Array<{ name: string; kindLabel: string; role: RoleName }>
}

/**
 * A party to be screened in the ERP for sanctions, PEP and adverse media.
 *
 * Screening scope and beneficial ownership are separate questions: a 1%
 * shareholder is not a UBO but still has to be screened, and so does a nominee
 * who owns nothing. Every party in the structure appears here, whatever they
 * hold.
 */
export interface ScreeningParty {
  key: string
  name: string
  type: PartyType
  /** Effective % of the target; 0 for a party with no stake of their own. */
  effectivePercent: number
}

/** One route from an ultimate owner down to the target entity. */
export interface OwnershipPath {
  ownerKey: string
  ownerName: string
  ownerType: PartyType
  /**
   * Display names from the ultimate owner through to the target, inclusive. A
   * step held through a nominee is annotated "Husain (via nominee Ali Khan)",
   * so the paths table stays the full audit trail.
   */
  chain: string[]
  /** Product of the percentages along the chain, rounded to 2 decimals. */
  effectivePercent: number
  status: UboStatus
}

/** One ultimate owner, with their paths aggregated. */
export interface UboSummaryEntry {
  key: string
  name: string
  type: PartyType
  /** Sum of this owner's path percentages, rounded to 2 decimals. */
  totalPercent: number
  basis: UboBasis
  /**
   * The Controller box was ticked for this person somewhere. Whether that
   * control actually qualifies them as a UBO of the target is said by `basis`:
   * control of an intermediary only counts when the intermediary itself holds
   * a qualifying stake.
   */
  isController: boolean
  /**
   * The companies whose control qualifies this person, in display spelling —
   * the target itself, and any intermediary at or above the threshold.
   */
  controls: string[]
  /**
   * The roles that qualify this person, gated exactly like control: a role in
   * the Meydan FZ company itself always counts, a role in a non-commercial
   * intermediary only when that intermediary's own stake clears the threshold.
   */
  roles: RoleClaim[]
  /**
   * Ids of the qualifying related-party groups this person belongs to. Set for
   * every individual member of a qualifying group, including those who are
   * already UBOs in their own right — aggregation only ever adds.
   */
  relatedGroupIds: string[]
  pathCount: number
}

/**
 * A set of parties the agent linked together, with their stakes summed. Groups
 * are connected components: linking A–B and B–C yields one group of three.
 */
export interface RelatedPartyGroup {
  /** Stable id derived from the member keys. */
  id: string
  /** The relationship labels from the links that formed this group. */
  label: string
  members: Array<{ key: string; name: string; type: PartyType; effectivePercent: number }>
  /** Sum of the members' effective stakes, rounded once at the end. */
  totalPercent: number
  qualifies: boolean
  /**
   * The group only reaches the threshold because a company member's stake was
   * counted. The natural-person rule still applies, so the company itself is
   * not labelled a UBO — flagged here so a reviewer can see what carried it.
   */
  qualifiedViaCompanyMember: boolean
  /**
   * A company member sits on an individual member's own chain, so their stakes
   * overlap and the sum counts the same shares twice. Reported, not corrected.
   */
  overlaps: boolean
}

/**
 * A role-holder in a non-commercial entity whose role does not reach the target:
 * the trust or foundation they hold a role in sits below the threshold. The
 * mirror of ExcludedController, and shown the same way.
 */
export interface ExcludedRoleHolder {
  key: string
  name: string
  entities: Array<{ name: string; kindLabel: string; role: RoleName; effectivePercent: number }>
}

/**
 * One parcel of shares held on paper by somebody other than its real owner.
 *
 * The nominator is already reported as the beneficial owner. This records the
 * arrangement itself, which is a fact the file has to carry in its own right:
 * a reviewer needs to see whose name is on the register and who is actually
 * behind it, not just the conclusion.
 */
export interface NomineeArrangement {
  /** The person or company whose name is on the shares. */
  nomineeKey: string
  nomineeName: string
  /** The company whose shares are held. */
  entityKey: string
  entityName: string
  /** The actual shareholder, assessed as the beneficial owner. */
  nominatorKey: string
  nominatorName: string
  /** The size of the parcel, as entered. */
  percent: number
}

/** A company on a path to the target, to be screened in the ERP. */
export interface IntermediaryCompany {
  key: string
  name: string
  /** Effective % of the target held by this company, rounded to 2 decimals. */
  effectivePercent: number
}

/**
 * A qualifying stake that runs into a company whose own owners were never
 * entered — the chain stops there and the real beneficial owner is unknown.
 */
export interface UnidentifiedOwnerGap {
  key: string
  name: string
  /** Effective % of the target held by the company with no owners entered. */
  effectivePercent: number
}

/**
 * A person flagged as a controller whose control does not reach the target: the
 * companies they control all sit below the threshold, and they hold no
 * qualifying stake of their own. The chart still badges them, so the Summary
 * has to say why they were not counted.
 */
export interface ExcludedController {
  key: string
  name: string
  /** Each company they were flagged as controlling, with its share of the target. */
  companies: Array<{ name: string; effectivePercent: number }>
}

export interface CalculationResult {
  target: PartyNode
  /** The de-duplicated graph the result was computed from, for the chart. */
  graph: OwnershipGraph
  threshold: number
  /** Every route from every ultimate owner to the target, highest % first. */
  paths: OwnershipPath[]
  /** Every ultimate owner, highest % first — UBO and below-threshold alike. */
  owners: UboSummaryEntry[]
  /** The subset of `owners` that qualifies, by ownership or by control. */
  ubos: UboSummaryEntry[]
  /** Companies at or above the threshold that sit between owners and target. */
  intermediaries: IntermediaryCompany[]
  /** Every party in the structure, for ERP screening — no threshold applied. */
  screening: ScreeningParty[]
  /** Companies at or above the threshold whose own owners are missing. */
  unidentified: UnidentifiedOwnerGap[]
  /** Flagged controllers whose control does not reach the target, and why. */
  excludedControllers: ExcludedController[]
  /** Role-holders whose non-commercial entity sits below the threshold. */
  excludedRoleHolders: ExcludedRoleHolder[]
  /** Role-holders the agent recorded but did not mark as beneficial owners. */
  recordedRoleHolders: RecordedRoleHolder[]
  /** Every related-party group, qualifying or not, highest total first. */
  relatedGroups: RelatedPartyGroup[]
  /** Every shareholding held through a nominee, for the summary. */
  nominees: NomineeArrangement[]
  /** The Meydan FZ company's directors and managers — displayed, never counted. */
  management: ManagementPerson[]
  /** Total parties considered, for the summary note. */
  entityCount: number
  /** Total paths considered, for the summary note. */
  pathCount: number
  /**
   * How many layers the structure has: the most legal persons on any chain
   * from the natural persons down to the target (see engine/layers). 0 when
   * the target is held by people alone. Feeds the ERP risk rating; natural
   * persons and management never count.
   */
  layerCount: number
}

/** Thrown when calculate() is handed a structure that does not validate. */
export class EngineError extends Error {
  readonly issues: ValidationIssue[]
  constructor(message: string, issues: ValidationIssue[] = []) {
    super(message)
    this.name = 'EngineError'
    this.issues = issues
  }
}
