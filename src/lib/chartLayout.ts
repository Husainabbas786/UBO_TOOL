import * as dagre from 'dagre'
import {
  countLayers,
  entityKindLabel,
  formatPercent,
  isNonCommercial,
  partyDepths,
  partyLayers,
  type CalculationResult,
  type EntityKind,
  type PartyType,
} from '../engine'
import type { DisplayRisk } from '../risk/countryRisk'
import { countryRiskOf, type CountryMap } from '../risk/jurisdiction'

/** How an edge is drawn and coloured. */
export type EdgeTone = 'ownership' | 'control' | 'role' | 'nominee'

export interface ChartNode {
  key: string
  name: string
  /** The full name, wrapped to fit the box. Never abbreviated or truncated. */
  nameLines: string[]
  type: PartyType
  entityKind: EntityKind
  isTarget: boolean
  isUbo: boolean
  /**
   * An officer of the Meydan FZ company rather than a party to the ownership.
   * Drawn beside the target and joined to it by a connector, never by an arrow.
   */
  isManagement: boolean
  /** Short words along the top edge: a role, or "Control". */
  badges: string[]
  /**
   * The party's country, wrapped like the name, with its risk rating. Display
   * only — set from the country list, never from anything the engine worked out.
   * Null when no country was entered, and the box is then drawn as it always was.
   */
  country: string | null
  countryLines: string[]
  risk: DisplayRisk | null
  /** Second line in the box: the target's label, the kind, or the effective %. */
  subLabel: string | null
  /**
   * The row this party is drawn on: the most steps from it down to the Meydan
   * FZ company (engine/layers, `partyDepths`), people included, so that every
   * arrow runs downwards. Null for management, and for a party with no route to
   * the company.
   */
  row: number | null
  /**
   * The party's layer, for a legal person: how many legal persons stand on the
   * longest chain from it down to the Meydan FZ company, itself included
   * (engine/layers, `partyLayers`). Null for natural persons, who are never a
   * layer, for the Meydan FZ company itself, and for management.
   */
  layer: number | null
  x: number
  y: number
  width: number
  height: number
}

export interface ChartEdge {
  id: string
  /** The boxes this arrow joins, so an edge can be identified by its ends. */
  ownerKey: string
  entityKey: string
  points: Array<{ x: number; y: number }>
  label: string
  labelWidth: number
  tone: EdgeTone
  /** Anything that is not a shareholding is drawn dashed. */
  dashed: boolean
  labelX: number
  labelY: number
}

/**
 * The line joining a management box to the Meydan FZ company.
 *
 * Deliberately not a ChartEdge: an edge is an ownership relationship, with a
 * tone, an arrowhead and a percentage, and holding an office is none of those
 * things. Keeping them apart in the types is what stops a director being drawn
 * into the ownership flow by a later change.
 */
export interface ChartConnector {
  id: string
  points: Array<{ x: number; y: number }>
}

/** A box on the chart that is not a party: the layers badge, or a row label. */
export interface ChartRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * One row of the chart, with the label at its left: "Layer 2", "Natural
 * persons", or "Meydan FZ company" on the bottom one.
 */
export interface ChartRowLabel extends ChartRect {
  /** Which row: 0 is the Meydan FZ company's, counting up (see ChartNode.row). */
  row: number
  /**
   * The layer every legal person on this row shares. Null on the bottom row, on
   * a row of natural persons only, and on a row whose legal persons are on
   * different layers.
   */
  layer: number | null
  /**
   * What the label says, or null when the row gets no label because its legal
   * persons are on different layers. Such a row is still listed, with no width,
   * so every party can be matched to its row.
   */
  text: string | null
  /** The row's centre line, where every party on the row is centred too. */
  centreY: number
}

export interface ChartLayers {
  /** The structure's total — the highest layer of any legal person, or 0. */
  total: number
  /** "Layers: 2", top left of the chart. */
  badge: ChartRect & { text: string }
  /**
   * One entry per row, bottom row first. Empty only if the drawing could not
   * put every party on its own row (a loop in the drawn arrows): a label is
   * never drawn unless it is true for everybody on its row.
   */
  rows: ChartRowLabel[]
}

export interface ChartLayout {
  width: number
  height: number
  nodes: ChartNode[]
  edges: ChartEdge[]
  connectors: ChartConnector[]
  layers: ChartLayers
}

/** Dagre returns fractional positions; snapping to whole pixels keeps strokes
 *  and text crisp instead of straddling a pixel boundary and blurring. */
const snap = (value: number): number => Math.round(value)

const NODE_MIN_WIDTH = 168
const NODE_MAX_WIDTH = 248
/** Left inset of the text column: icon gutter. Right inset is the padding. */
const TEXT_X = 38
const TEXT_PAD_RIGHT = 12
const NODE_MIN_HEIGHT = 58
const NODE_PAD_Y = 12
const LINE_HEIGHT = 16
const SUB_HEIGHT = 16
export const SUB_FONT_SIZE = 11

/** The country line sits under the name, at the sub-label's size. */
export const COUNTRY_FONT_SIZE = SUB_FONT_SIZE
export const COUNTRY_LINE_HEIGHT = LINE_HEIGHT

/** A risk chip at the end of the country line, for every tier, Low included. */
export const RISK_CHIP_FONT_SIZE = 9.5
export const RISK_CHIP_HEIGHT = 14
const RISK_CHIP_PAD_X = 6
export const RISK_CHIP_GAP = 6

/** 0 only when there is no rating to show (no country, or one not on the list). */
export function riskChipWidth(risk: DisplayRisk | null): number {
  if (risk === null) return 0
  return Math.ceil(textWidth(risk, RISK_CHIP_FONT_SIZE) + RISK_CHIP_PAD_X * 2)
}

export const NAME_FONT_SIZE = 12.5
export const NAME_LINE_HEIGHT = LINE_HEIGHT
export const NODE_TEXT_X = TEXT_X

/** Management boxes: narrower than a party, and set out in a lane of their own. */
const MGMT_MAX_WIDTH = 200
/** Clearance between the lane and the furthest-right thing in the structure. */
const MGMT_LANE_GAP = 72
/** Length of the stub leaving the company before the lane's spine. */
const MGMT_STUB = 36
const MGMT_GAP_Y = 10
/** Drop below the drawing when something sits beside the company on its rank. */
const MGMT_DROP = 44

const LABEL_MIN_WIDTH = 58
const LABEL_FONT_SIZE = 11
const LABEL_PAD_X = 9
export const LABEL_HEIGHT = 20
/** Uniform breathing room around the cropped drawing. */
const PADDING = 16

/** Badges sit astride the top edge of their node, right to left. */
export const BADGE_FONT_SIZE = 10
export const BADGE_HEIGHT = 18
const BADGE_PAD_X = 9
const BADGE_GAP = 4
const BADGE_RIGHT_INSET = 4
const BADGE_OVERHANG = 9

/*
 * Layers. The badge gets a band of its own above the drawing: role badges
 * overhang the top row, so it cannot share that space. The row labels get a
 * gutter of their own to the left of everything, so they can never touch a
 * box, an arrow or a percentage, and the management lane is on the far side.
 */
export const LAYERS_BADGE_FONT_SIZE = 12
export const LAYERS_BADGE_HEIGHT = 22
const LAYERS_BADGE_PAD_X = 11
const LAYERS_BADGE_GAP = 14
export const ROW_LABEL_FONT_SIZE = 11
/** The row label's text box, for clearance: cap height plus descenders. */
export const ROW_LABEL_HEIGHT = 14
const ROW_LABEL_GAP = 24

/**
 * The label at the left of a row, from the layers of the legal persons on it.
 *
 * The bottom row is the Meydan FZ company's. A row with no legal person on it
 * holds natural persons only, who are never a layer. Otherwise the row is
 * "Layer N" when every legal person on it is on Layer N, and gets no label when
 * they disagree — a corporate nominator behind a human nominee can share a row
 * with a company one layer up — because a label must be true for the whole row.
 */
export function rowLabel(
  row: number,
  legalLayers: readonly number[],
): { text: string | null; layer: number | null } {
  if (row === 0) return { text: 'Meydan FZ company', layer: null }
  if (legalLayers.length === 0) return { text: 'Natural persons', layer: null }
  const layer = legalLayers[0]!
  if (legalLayers.some((other) => other !== layer)) return { text: null, layer: null }
  return { text: `Layer ${layer}`, layer }
}

/**
 * How dagre should rank one arrow.
 *
 * `minlen` is the number of rows the arrow spans, so every arrow between two
 * parties with a row can be drawn at exactly that length and every party
 * lands on its own row. An arrow touching a party with no row (a company
 * nobody connects to the Meydan FZ company) has no such claim and keeps
 * dagre's default.
 *
 * `weight` makes those ranked arrows the ones dagre will not stretch. Its
 * ranking shortens the total length of all arrows, so an unconnected company
 * owned from two different rows would otherwise pull the lower owner up off
 * its row to shorten its own arrows. Weighted above the number of arrows in
 * the chart, stretching a ranked arrow always costs more than everything the
 * others could save. When every arrow is ranked they all carry the same
 * weight, which leaves dagre's ordering exactly as it was.
 */
function rankingFor(
  depths: ReadonlyMap<string, number>,
  from: string,
  to: string,
  arrowCount: number,
): { minlen: number; weight: number } {
  const top = depths.get(from)
  const bottom = depths.get(to)
  if (top === undefined || bottom === undefined) return { minlen: 1, weight: 1 }
  return { minlen: Math.max(1, top - bottom), weight: arrowCount + 1 }
}

export function badgeWidth(text: string): number {
  return Math.ceil(textWidth(text, BADGE_FONT_SIZE) + BADGE_PAD_X * 2)
}

/** Badge boxes for one node, right-aligned along its top edge. */
export function badgeBoxes(
  node: Pick<ChartNode, 'badges' | 'x' | 'y' | 'width'>,
): Array<{ text: string; x: number; y: number; width: number }> {
  const boxes: Array<{ text: string; x: number; y: number; width: number }> = []
  let right = node.x + node.width - BADGE_RIGHT_INSET
  for (const text of node.badges) {
    const width = badgeWidth(text)
    boxes.push({ text, x: right - width, y: node.y - BADGE_OVERHANG, width })
    right -= width + BADGE_GAP
  }
  return boxes
}

/*
 * Text is measured from a character-width table rather than from the canvas.
 *
 * A canvas measurement would be exact, but only once the brand face has
 * loaded — measure a moment too early and the chart wraps against a fallback
 * font, then never re-wraps. The table gives the same answer on every render
 * and in every export, and is rounded up slightly so a line always fits the
 * box it was measured for.
 */
const WIDE_CHARS = 'MW@%'
const NARROW_CHARS = "iljtfrI.,:;'`|!()[]{}-"

function charWidth(char: string, fontSize: number): number {
  if (char === ' ') return fontSize * 0.28
  if (WIDE_CHARS.includes(char)) return fontSize * 0.86
  if (NARROW_CHARS.includes(char)) return fontSize * 0.34
  // Capitals and digits run wider than lower case in Plus Jakarta Sans.
  if (char >= 'A' && char <= 'Z') return fontSize * 0.68
  if (char >= '0' && char <= '9') return fontSize * 0.62
  return fontSize * 0.58
}

export function textWidth(text: string, fontSize = NAME_FONT_SIZE): number {
  let total = 0
  for (const char of text) total += charWidth(char, fontSize)
  return total
}

/** Splits a word that is longer than a whole line, so nothing is ever cut off. */
function breakLongWord(word: string, maxWidth: number, fontSize: number): string[] {
  const pieces: string[] = []
  let current = ''
  for (const char of word) {
    if (current !== '' && textWidth(current + char, fontSize) > maxWidth) {
      pieces.push(current)
      current = char
    } else {
      current += char
    }
  }
  if (current !== '') pieces.push(current)
  return pieces
}

/**
 * Greedy word wrap. A name that will not fit the box on three lines is given as
 * many lines as it needs: the full name has to stay readable, on screen and in
 * the exported file, so truncation is never an option.
 */
export function wrapName(name: string, maxWidth: number, fontSize = NAME_FONT_SIZE): string[] {
  const lines: string[] = []
  let current = ''

  for (const word of name.split(' ').filter((part) => part !== '')) {
    const candidate = current === '' ? word : `${current} ${word}`
    if (textWidth(candidate, fontSize) <= maxWidth) {
      current = candidate
      continue
    }
    if (current !== '') lines.push(current)
    if (textWidth(word, fontSize) <= maxWidth) {
      current = word
      continue
    }
    const pieces = breakLongWord(word, maxWidth, fontSize)
    lines.push(...pieces.slice(0, -1))
    current = pieces[pieces.length - 1] ?? ''
  }

  if (current !== '') lines.push(current)
  return lines.length > 0 ? lines : ['']
}

interface MeasuredNode {
  nameLines: string[]
  country: string | null
  countryLines: string[]
  risk: DisplayRisk | null
  subLabel: string | null
  badges: string[]
  width: number
  height: number
}

/**
 * Box size for one party: as narrow as its longest line allows.
 *
 * The sub-label is measured too. It is set smaller than the name but can run
 * longer than it — "Trust · 100.00% effective" under a short name — and a box
 * sized to the name alone would let it run into its own right-hand edge.
 */
function measureNode(
  nameLines: string[],
  subLabel: string | null,
  country: CountryText = NO_COUNTRY,
): { width: number; height: number } {
  let longest = nameLines.reduce(
    (max, line) => Math.max(max, textWidth(line)),
    subLabel === null ? 0 : textWidth(subLabel, SUB_FONT_SIZE),
  )
  // The chip rides on the last country line, so that line is measured with it.
  country.lines.forEach((line, index) => {
    const chip =
      index === country.lines.length - 1 && country.chipWidth > 0
        ? RISK_CHIP_GAP + country.chipWidth
        : 0
    longest = Math.max(longest, textWidth(line, COUNTRY_FONT_SIZE) + chip)
  })
  const width = Math.min(
    NODE_MAX_WIDTH,
    Math.max(NODE_MIN_WIDTH, Math.ceil(TEXT_X + longest + TEXT_PAD_RIGHT)),
  )
  const content =
    nameLines.length * LINE_HEIGHT +
    country.lines.length * COUNTRY_LINE_HEIGHT +
    (subLabel === null ? 0 : SUB_HEIGHT)
  return { width, height: Math.max(NODE_MIN_HEIGHT, content + NODE_PAD_Y * 2) }
}

interface CountryText {
  country: string | null
  lines: string[]
  risk: DisplayRisk | null
  chipWidth: number
}

const NO_COUNTRY: CountryText = { country: null, lines: [], risk: null, chipWidth: 0 }

/**
 * A party's country line, wrapped to the box. Every line leaves room for the
 * chip, so "North Korea - Democratic People's Republic of Korea (DPRK)" wraps
 * without the Blacklisted chip ever running out of the box.
 */
function countryText(
  countries: CountryMap,
  key: string,
  partyType: PartyType,
  maxWidth: number,
): CountryText {
  const { country, risk } = countryRiskOf(countries, key, partyType)
  if (country === null) return NO_COUNTRY
  const chipWidth = riskChipWidth(risk)
  const room = maxWidth - (chipWidth > 0 ? chipWidth + RISK_CHIP_GAP : 0)
  return { country, lines: wrapName(country, room, COUNTRY_FONT_SIZE), risk, chipWidth }
}

/**
 * One drawn arrow. Links between the same pair collapse into one *per tone*:
 * settlor and beneficiary of one trust are one arrow, but shares held as a
 * nominee and shares held outright in the same company are two.
 */
interface PairEdge {
  id: string
  ownerKey: string
  entityKey: string
  labels: string[]
  tone: EdgeTone
  /** Dagre edge name, so two arrows can join the same pair of boxes. */
  name: string
}

/**
 * The arrows to draw.
 *
 * Links that say the same kind of thing about the same pair are merged —
 * settlor *and* beneficiary of one trust is one arrow reading both, not two
 * arrows on top of each other. Links that say different kinds of thing stay
 * apart, which is what keeps a nominee-held parcel distinct from shares the
 * same person owns outright in the same company.
 *
 * A nominee arrangement also adds an arrow that is not in the graph at all:
 * from the nominator down to the nominee who holds the shares for them.
 * Without it the nominator would float unattached, and which of the two is the
 * beneficial owner would be left to guesswork.
 */
function pairEdges(result: CalculationResult): PairEdge[] {
  const byPair = new Map<string, PairEdge>()

  const add = (edge: Omit<PairEdge, 'name'>) => {
    /*
     * Keyed by tone as well as by endpoints. Two links between the same pair
     * are the same arrow only when they say the same kind of thing: a person
     * who holds one parcel in a company as a nominee and another in their own
     * right holds two different things, and merging them would put one
     * percentage on the other's arrow.
     */
    const name = `${edge.ownerKey}>${edge.entityKey}>${edge.tone}`
    const existing = byPair.get(name)
    if (existing) existing.labels.push(...edge.labels)
    else byPair.set(name, { ...edge, labels: [...edge.labels], name })
  }

  for (const link of result.graph.links) {
    if (link.isRole) {
      add({
        id: link.id,
        ownerKey: link.ownerKey,
        entityKey: link.entityKey,
        labels: [link.role ?? 'Role'],
        tone: 'role',
      })
      continue
    }

    /*
     * Held as a nominee, or held outright?
     *
     * The distinction belongs to the shareholding, never to the person. The
     * same person can be a nominee in one company and a real shareholder in
     * another — or even in the same one — and marking the *person* as a
     * nominee says the shares they genuinely own are somebody else's too.
     * So the arrow carries it: this parcel is held for someone else.
     */
    const heldAsNominee = link.nominatorKey !== null
    add({
      id: link.id,
      ownerKey: link.ownerKey,
      entityKey: link.entityKey,
      labels: [
        link.isControl
          ? 'Control'
          : heldAsNominee
            ? `${formatPercent(link.percent)}% as nominee`
            : `${formatPercent(link.percent)}%`,
      ],
      tone: link.isControl ? 'control' : heldAsNominee ? 'nominee' : 'ownership',
    })

    if (link.nominatorKey !== null) {
      add({
        id: `${link.id}-nominator`,
        ownerKey: link.nominatorKey,
        entityKey: link.ownerKey,
        labels: ['via nominee'],
        tone: 'nominee',
      })
    }
  }

  return [...byPair.values()]
}

/**
 * Positions the ownership graph top-down with dagre, one row per step: the
 * Meydan FZ company on the bottom row, its direct shareholders on the row
 * above, and so on up. Each party's row is its depth, worked out by the engine
 * (engine/layers), and each row's label is read off the layers of the legal
 * persons on it, so a label is true for everybody drawn on its row.
 *
 * No ownership maths happens here: every percentage comes from the engine's
 * result, and every node comes from the engine's de-duplicated graph.
 */
export function layoutChart(
  result: CalculationResult,
  countries: CountryMap = new Map(),
): ChartLayout {
  // Multigraph: two arrows can join the same pair of boxes — see pairEdges.
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: 'TB', ranksep: 74, nodesep: 40, edgesep: 16, marginx: 8, marginy: 8 })
  graph.setDefaultEdgeLabel(() => ({}))

  const uboKeys = new Set(result.ubos.map((ubo) => ubo.key))
  const ownerPercent = new Map(result.owners.map((owner) => [owner.key, owner.totalPercent]))

  /*
 * Every role anybody was entered as, for the badge along the top of the box.
 * The badge says what they hold, not whether they qualify — a role-holder who
 * was not marked a beneficial owner still carries their role, and simply does
 * not get the green UBO treatment that comes from `isUbo`.
 */
  const rolesByOwner = new Map<string, string[]>()
  for (const link of result.graph.links) {
    if (!link.isRole || link.role === null) continue
    const list = rolesByOwner.get(link.ownerKey) ?? []
    if (!list.includes(link.role)) list.push(link.role)
    rolesByOwner.set(link.ownerKey, list)
  }

  const edgeList = pairEdges(result)

  /*
   * Each party's row and layer, worked out from the graph — never read back
   * from the drawing. The drawing is then made to agree with the rows (see
   * rankingFor). Left to its own ranking, dagre will lift a direct shareholder
   * up to the row of a party three steps up when that shortens enough arrows,
   * and the row labels would then be wrong.
   */
  const depths = partyDepths(result.graph, result.target.key)
  const layers = partyLayers(result.graph, result.target.key)
  const totalLayers = countLayers(layers)

  // Measure first: dagre needs each box's real size to space the ranks.
  const nameWidth = NODE_MAX_WIDTH - TEXT_X - TEXT_PAD_RIGHT
  const measured = new Map<string, MeasuredNode>()
  for (const node of result.graph.nodes) {
    const percent = ownerPercent.get(node.key)

    /*
     * The second line of the box.
     *
     * Someone who holds every one of their parcels for other people has no
     * stake of their own, and the arrows out of them would otherwise read as
     * their shareholdings — so their box says so outright. Someone who also
     * owns shares in their own right does not get that line: their effective
     * percentage is real, and which parcel is held for whom is said on the
     * arrows, one at a time.
     */
    let subLabel: string | null
    if (node.key === result.target.key) {
      subLabel = 'Meydan FZ company'
    } else if (node.isNominee && percent === undefined) {
      subLabel = 'Nominee — not a UBO'
    } else {
      const bits: string[] = []
      if (isNonCommercial(node.entityKind)) bits.push(entityKindLabel(node.entityKind))
      if (percent !== undefined) bits.push(`${formatPercent(percent)}% effective`)
      subLabel = bits.length > 0 ? bits.join(' · ') : null
    }

    const badges = [...(rolesByOwner.get(node.key) ?? [])]
    if (node.isController) badges.push('Control')

    const nameLines = wrapName(node.name, nameWidth)
    const place = countryText(countries, node.key, node.type, nameWidth)
    measured.set(node.key, {
      nameLines,
      country: place.country,
      countryLines: place.lines,
      risk: place.risk,
      subLabel,
      badges,
      ...measureNode(nameLines, subLabel, place),
    })
  }

  /*
   * The officers of the Meydan FZ company, measured here and positioned once
   * dagre has placed the target. They are never handed to dagre: putting them
   * in the graph would let the layout treat them as parties and rank them
   * among the shareholders, which is exactly what they are not.
   */
  const mgmtNameWidth = MGMT_MAX_WIDTH - TEXT_X - TEXT_PAD_RIGHT
  const mgmtBoxes = result.management.map((person) => {
    const nameLines = wrapName(person.name, mgmtNameWidth)
    const place = countryText(countries, person.key, 'individual', mgmtNameWidth)
    const sized = measureNode(nameLines, person.designation, place)
    return {
      person,
      nameLines,
      place,
      width: Math.min(MGMT_MAX_WIDTH, sized.width),
      height: sized.height,
    }
  })

  for (const node of result.graph.nodes) {
    const box = measured.get(node.key)!
    graph.setNode(node.key, { width: box.width, height: box.height })
  }
  const labelWidths = new Map<string, number>()
  for (const edge of edgeList) {
    const label = edge.labels.join(', ')
    const width = Math.max(
      LABEL_MIN_WIDTH,
      Math.ceil(textWidth(label, LABEL_FONT_SIZE) + LABEL_PAD_X * 2),
    )
    labelWidths.set(edge.name, width)
    graph.setEdge(
      edge.ownerKey,
      edge.entityKey,
      {
        width,
        height: LABEL_HEIGHT,
        labelpos: 'c',
        ...rankingFor(depths, edge.ownerKey, edge.entityKey, edgeList.length),
      },
      edge.name,
    )
  }

  dagre.layout(graph)

  /*
   * Crop to what is actually drawn.
   *
   * Dagre's own graph width covers the space it reserved for routing, which can
   * run wider than the drawing on one side and leave the chart sitting off to
   * the left with an empty gutter beside it — visible on screen, and baked into
   * an exported PNG. Measuring the real extents of every box, edge point, edge
   * label chip and badge, then shifting the whole drawing to sit at a uniform
   * padding from the top left, gives a tight and balanced image.
   */
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  const extend = (x1: number, y1: number, x2: number, y2: number) => {
    minX = Math.min(minX, x1)
    minY = Math.min(minY, y1)
    maxX = Math.max(maxX, x2)
    maxY = Math.max(maxY, y2)
  }

  for (const node of result.graph.nodes) {
    const positioned = graph.node(node.key)
    const box = measured.get(node.key)!
    const left = positioned.x - box.width / 2
    const top = positioned.y - box.height / 2
    extend(left, top, left + box.width, top + box.height)
    for (const badge of badgeBoxes({ badges: box.badges, x: left, y: top, width: box.width })) {
      extend(badge.x, badge.y, badge.x + badge.width, badge.y + BADGE_HEIGHT)
    }
  }

  /*
   * The management branch, placed once the structure has been measured.
   *
   * It goes in a lane of its own, clear to the right of the furthest-right
   * thing in the drawing — not merely to the right of the company. Measuring
   * against the company alone is what let a box or a connector sit on top of a
   * shareholding edge or its percentage chip on a wide structure, which is the
   * overlap Compliance reported.
   *
   * The stub normally leaves the company's right-hand side, because everything
   * that owns the company arrives at its top and a reader can tell the two
   * apart at a glance. When something else shares the company's rank and sits
   * to its right — a second company nobody owns, say — that horizontal run
   * would cross it, so the stub drops below the drawing and crosses there
   * instead.
   */
  const targetBox = graph.node(result.target.key)
  const targetRight = targetBox.x + targetBox.width / 2
  const bandTop = targetBox.y - targetBox.height / 2
  const bandBottom = targetBox.y + targetBox.height / 2

  /** Is anything else sitting beside the company, in its own horizontal band? */
  const besideTarget = result.graph.nodes.some((node) => {
    if (node.key === result.target.key) return false
    const box = measured.get(node.key)!
    const positioned = graph.node(node.key)
    const left = positioned.x - box.width / 2
    const top = positioned.y - box.height / 2
    return left + box.width > targetRight && top < bandBottom && top + box.height > bandTop
  })

  const stubY = besideTarget ? maxY + MGMT_DROP : targetBox.y
  const stubStart = besideTarget
    ? { x: targetBox.x, y: bandBottom }
    : { x: targetRight, y: targetBox.y }

  const laneX = Math.max(targetRight + MGMT_STUB, maxX + MGMT_LANE_GAP)
  const spineX = laneX - MGMT_STUB / 2
  const stackHeight =
    mgmtBoxes.reduce((total, box) => total + box.height, 0) +
    Math.max(0, mgmtBoxes.length - 1) * MGMT_GAP_Y

  const placed: Array<{
    person: (typeof mgmtBoxes)[number]['person']
    nameLines: string[]
    place: CountryText
    x: number
    y: number
    width: number
    height: number
  }> = []
  let cursorY = stubY - stackHeight / 2
  for (const box of mgmtBoxes) {
    placed.push({
      person: box.person,
      nameLines: box.nameLines,
      place: box.place,
      x: laneX,
      y: cursorY,
      width: box.width,
      height: box.height,
    })
    cursorY += box.height + MGMT_GAP_Y
  }

  const rawConnectors: ChartConnector[] = placed.map((box) => ({
    id: `mgmt-line:${box.person.key}:${box.person.designation}`,
    points: [
      stubStart,
      { x: stubStart.x, y: stubY },
      { x: spineX, y: stubY },
      { x: spineX, y: box.y + box.height / 2 },
      { x: box.x, y: box.y + box.height / 2 },
    ].filter(
      (point, index, all) =>
        index === 0 || point.x !== all[index - 1]!.x || point.y !== all[index - 1]!.y,
    ),
  }))

  for (const box of placed) extend(box.x, box.y, box.x + box.width, box.y + box.height)
  for (const connector of rawConnectors) {
    for (const point of connector.points) extend(point.x, point.y, point.x, point.y)
  }
  for (const edge of edgeList) {
    const routed = graph.edge(edge.ownerKey, edge.entityKey, edge.name)
    for (const point of routed.points) extend(point.x, point.y, point.x, point.y)
    const labelX = routed.x ?? 0
    const labelY = routed.y ?? 0
    const width = labelWidths.get(edge.name) ?? LABEL_MIN_WIDTH
    extend(labelX - width / 2, labelY - LABEL_HEIGHT / 2, labelX + width / 2, labelY + LABEL_HEIGHT / 2)
  }

  /*
   * The row labels, at the centre line dagre gave each row.
   *
   * Read from where the parties actually landed and checked, not assumed:
   * every party on a row must share one centre line, and each row must sit
   * above the one below it. If the drawing ever disagrees — which rankingFor
   * rules out unless the drawn arrows loop, as with two people each holding
   * shares as nominee for the other — the labels are left off rather than
   * drawn wrong. The badge's count still stands.
   */
  const rowCentre = new Map<number, number>()
  const rowLayers = new Map<number, number[]>()
  let rowsTrue = true
  let topRow = 0
  for (const node of result.graph.nodes) {
    const row = depths.get(node.key)
    if (row === undefined) continue
    topRow = Math.max(topRow, row)
    const centre = graph.node(node.key).y
    const seen = rowCentre.get(row)
    if (seen === undefined) rowCentre.set(row, centre)
    else if (Math.abs(seen - centre) > 0.5) rowsTrue = false
    const layer = layers.get(node.key)
    if (layer !== undefined) rowLayers.set(row, [...(rowLayers.get(row) ?? []), layer])
  }
  for (let row = 1; row <= topRow; row += 1) {
    const here = rowCentre.get(row)
    const below = rowCentre.get(row - 1)
    if (here === undefined || below === undefined || here >= below) rowsTrue = false
  }

  const rawRows = rowsTrue
    ? [...rowCentre.entries()]
        .sort(([a], [b]) => a - b)
        .map(([row, centre]) => {
          const { text, layer } = rowLabel(row, rowLayers.get(row) ?? [])
          const width = text === null ? 0 : Math.ceil(textWidth(text, ROW_LABEL_FONT_SIZE))
          return { row, layer, text, centre, width }
        })
    : []
  const labelled = rawRows.filter((row) => row.text !== null)
  const labelColumn = labelled.reduce((widest, row) => Math.max(widest, row.width), 0)
  const labelLeft = Number.isFinite(minX)
    ? minX - (labelled.length > 0 ? labelColumn + ROW_LABEL_GAP : 0)
    : 0
  for (const row of labelled) {
    extend(
      labelLeft,
      row.centre - ROW_LABEL_HEIGHT / 2,
      labelLeft + row.width,
      row.centre + ROW_LABEL_HEIGHT / 2,
    )
  }

  const badgeText = `Layers: ${totalLayers}`
  const layersBadgeWidth = Math.ceil(
    textWidth(badgeText, LAYERS_BADGE_FONT_SIZE) + LAYERS_BADGE_PAD_X * 2,
  )
  const badgeTop = (Number.isFinite(minY) ? minY : 0) - LAYERS_BADGE_GAP - LAYERS_BADGE_HEIGHT
  extend(labelLeft, badgeTop, labelLeft + layersBadgeWidth, badgeTop + LAYERS_BADGE_HEIGHT)

  const shiftX = Number.isFinite(minX) ? PADDING - minX : PADDING
  const shiftY = Number.isFinite(minY) ? PADDING - minY : PADDING

  const nodes: ChartNode[] = result.graph.nodes.map((node): ChartNode => {
    const positioned = graph.node(node.key)
    const box = measured.get(node.key)!
    return {
      key: node.key,
      name: node.name,
      nameLines: box.nameLines,
      type: node.type,
      entityKind: node.entityKind,
      isTarget: node.key === result.target.key,
      isUbo: uboKeys.has(node.key),
      isManagement: false,
      row: depths.get(node.key) ?? null,
      layer: layers.get(node.key) ?? null,
      badges: box.badges,
      country: box.country,
      countryLines: box.countryLines,
      risk: box.risk,
      subLabel: box.subLabel,
      x: snap(positioned.x - box.width / 2 + shiftX),
      y: snap(positioned.y - box.height / 2 + shiftY),
      width: box.width,
      height: box.height,
    }
  })

  for (const box of placed) {
    nodes.push({
      key: `mgmt:${box.person.key}:${box.person.designation}`,
      name: box.person.name,
      nameLines: box.nameLines,
      type: 'individual',
      entityKind: 'company',
      isTarget: false,
      isUbo: false,
      isManagement: true,
      row: null,
      layer: null,
      badges: [],
      country: box.place.country,
      countryLines: box.place.lines,
      risk: box.place.risk,
      subLabel: box.person.designation,
      x: snap(box.x + shiftX),
      y: snap(box.y + shiftY),
      width: box.width,
      height: box.height,
    })
  }

  const connectors: ChartConnector[] = rawConnectors.map((connector) => ({
    id: connector.id,
    points: connector.points.map((point) => ({
      x: snap(point.x + shiftX),
      y: snap(point.y + shiftY),
    })),
  }))

  const edges: ChartEdge[] = edgeList.map((edge) => {
    const routed = graph.edge(edge.ownerKey, edge.entityKey, edge.name)
    return {
      id: edge.id,
      ownerKey: edge.ownerKey,
      entityKey: edge.entityKey,
      points: routed.points.map((point) => ({
        x: snap(point.x + shiftX),
        y: snap(point.y + shiftY),
      })),
      label: edge.labels.join(', '),
      labelWidth: labelWidths.get(edge.name) ?? LABEL_MIN_WIDTH,
      tone: edge.tone,
      dashed: edge.tone !== 'ownership',
      labelX: snap((routed.x ?? 0) + shiftX),
      labelY: snap((routed.y ?? 0) + shiftY),
    }
  })

  const rows: ChartRowLabel[] = rawRows.map((row) => ({
    row: row.row,
    layer: row.layer,
    text: row.text,
    x: snap(labelLeft + shiftX),
    y: snap(row.centre - ROW_LABEL_HEIGHT / 2 + shiftY),
    width: row.width,
    height: ROW_LABEL_HEIGHT,
    centreY: snap(row.centre + shiftY),
  }))

  return {
    width: Number.isFinite(maxX) ? Math.ceil(maxX - minX + PADDING * 2) : PADDING * 2,
    height: Number.isFinite(maxY) ? Math.ceil(maxY - minY + PADDING * 2) : PADDING * 2,
    nodes,
    edges,
    connectors,
    layers: {
      total: totalLayers,
      badge: {
        text: badgeText,
        x: snap(labelLeft + shiftX),
        y: snap(badgeTop + shiftY),
        width: layersBadgeWidth,
        height: LAYERS_BADGE_HEIGHT,
      },
      rows,
    },
  }
}
