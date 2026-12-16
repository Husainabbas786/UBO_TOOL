/**
 * Meydan Free Zone design tokens — the single source of truth for colour,
 * type and shape in this tool. Every value comes from BRAND.md; nothing here
 * is invented. Tailwind reads this file (see tailwind.config.ts) and
 * src/index.css mirrors the same values as CSS custom properties.
 *
 * Keep this module pure data with no imports: Tailwind loads it through jiti,
 * outside Vite, so Vite-only syntax (`?url`, `import.meta`) would break the build.
 */

/** Core brand colours. */
export const brand = {
  mfzBlue: '#00518C',
  mfzGreen: '#62A830',
  lightGreen: '#029956',
  darkGreen: '#06603A',
} as const

/** Accents. BRAND.md gives each one job; `lime` and `magenta` are reserved. */
export const accent = {
  navy: '#1F3F76',
  deepTeal: '#0B7A9E',
  teal: '#64BEC7',
  steelBlue: '#6A9DBF',
  paleSky: '#D2F0FC',
  sage: '#75B677',
  purple: '#8B65A4',
  coral: '#D26153',
} as const

/**
 * Neutrals, derived from the cool blue-grey field rather than pure grey.
 * `#0F1F33` is the body text near-navy; pure black is never used.
 */
export const neutral = {
  ink: '#0F1F33',
  muted: '#6A7C8F',
  line: '#E3EBF2',
  field: '#F4F8FB',
  fieldBorder: '#D6E0E8',
  disabled: '#C9D3DC',
  white: '#FFFFFF',
} as const

/** State fills and tints, straight from the states table in BRAND.md. */
export const state = {
  uboTint: '#ECF6E4',
  gapTint: '#FBE9E6',
  infoTint: '#D2F0FC',
} as const

/**
 * Country risk, from Compliance's country risk list. Display only — a rating
 * never changes a calculation, and never blocks it. High reuses `accent.coral`, the existing caution
 * colour; the other tiers need colours of their own:
 *
 * - `riskLow` — neutral grey on the field fill, the quietest chip on the page.
 *   Most parties are Low, so the chip has to be there without competing with
 *   the ones that matter. The text is `neutral.muted` taken one step darker:
 *   muted itself is about 4.0:1 on the field fill, short of AA at chip size;
 *   this is about 5.1:1. The border is lighter still, so the pill reads as a
 *   pill without drawing the eye.
 * - `riskMedium` — a dark amber. Dark enough to read as text on its own tint
 *   (AA at chip size), and clearly apart from coral so Medium and High never
 *   blur together.
 * - `riskBlacklisted` — crimson, for a party that cannot be onboarded (the
 *   list's Override tier, resolved by party type). A solid fill with white text
 *   on chips, and the colour of every "onboarding not permitted" warning, so it
 *   is the loudest thing on the page without touching a node's border.
 *
 * Risk is always shown as a chip, never as a node border or fill: borders
 * already say UBO, company and Meydan FZ company.
 */
export const risk = {
  riskLow: '#5B6B7C',
  riskLowBorder: '#AEBBC8',
  riskLowTint: neutral.field,
  riskMedium: '#9A6200',
  riskMediumTint: '#FDF3DC',
  riskBlacklisted: '#A4161A',
  /** Background of the Summary's blacklisted-parties banner. */
  riskBlacklistedTint: '#FBE7E8',
} as const

/**
 * Tint ramp. BRAND.md says to mix each primary with white at 80/60/40/20/10%;
 * we read those as the strength of the colour, so `t80` is 80% colour and 20%
 * white and `t10` is the palest step.
 */
const TINT_STEPS = [80, 60, 40, 20, 10] as const

function mixWithWhite(hex: string, strength: number): string {
  const value = hex.replace('#', '')
  const channel = (offset: number) => {
    const raw = Number.parseInt(value.slice(offset, offset + 2), 16)
    return Math.round(raw * strength + 255 * (1 - strength))
  }
  return `#${[0, 2, 4].map((o) => channel(o).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

/** `tints('#00518C')` -> `{ t80, t60, t40, t20, t10 }`, palest last. */
export function tints(hex: string): Record<`t${(typeof TINT_STEPS)[number]}`, string> {
  return Object.fromEntries(
    TINT_STEPS.map((step) => [`t${step}`, mixWithWhite(hex, step / 100)]),
  ) as Record<`t${(typeof TINT_STEPS)[number]}`, string>
}

/** Brand gradients. Buttons use the teal→navy and green pairs. */
export const gradient = {
  hero: [accent.navy, accent.paleSky],
  tealGreen: [accent.deepTeal, brand.darkGreen, brand.mfzGreen],
  green: [brand.darkGreen, brand.mfzGreen],
  buttonPrimary: [accent.deepTeal, accent.navy],
  /**
   * The green CTA runs dark-to-light. BRAND.md lists `#62A830 → #06603A`, but
   * white SemiBold text does not reach AA over the lighter end, so the dark
   * green leads and holds most of the button.
   */
  buttonGreen: [brand.darkGreen, brand.mfzGreen],
  /** The 3px keyline under the masthead: the band's anchor, full bleed. */
  headerKeyline: [accent.deepTeal, brand.mfzBlue, brand.mfzGreen],
} as const

export const font = {
  sans: '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
  weights: { light: 300, regular: 400, medium: 500, semibold: 600, bold: 700 },
} as const

/** Type scale from BRAND.md, with the on-screen legibility adjustments it allows. */
export const typeScale = {
  /** The masthead sits slightly under H1 so the logo leads the composition. */
  masthead: { size: '34px', lineHeight: '38px', weight: 600, tracking: '-0.01em' },
  mastheadSub: { size: '15px', lineHeight: '20px', weight: 500, tracking: '0' },
  /** Card titles, a step up from H3 so sections read at a glance. */
  cardTitle: { size: '20px', lineHeight: '26px', weight: 600, tracking: '0' },
  h1: { size: '36px', lineHeight: '38px', weight: 600, tracking: '-0.01em' },
  h2: { size: '24px', lineHeight: '28px', weight: 600, tracking: '-0.01em' },
  h3: { size: '18px', lineHeight: '21px', weight: 600, tracking: '0' },
  h4: { size: '14px', lineHeight: '18px', weight: 500, tracking: '0' },
  body: { size: '14px', lineHeight: '20px', weight: 400, tracking: '0' },
  small: { size: '13px', lineHeight: '18px', weight: 400, tracking: '0' },
  cta: { size: '14px', lineHeight: '20px', weight: 600, tracking: '0' },
} as const

/** Buttons are pills; everything else is gently rounded. Inputs are 6px. */
export const radius = {
  input: '6px',
  card: '10px',
  pill: '9999px',
} as const

/** Table rows sit at the generous end of the 44–48px range in BRAND.md. */
export const table = {
  rowHeight: '46px',
} as const

/**
 * Page geometry. The input column stays comfortable to read across, while the
 * results run wider so a deep ownership chart has somewhere to go.
 */
export const layout = {
  pageWidth: '1320px',
  resultsWidth: '1440px',
  headerHeight: '112px',
  logoHeight: '64px',
  /**
   * Below this the ownership row is allowed to wrap onto a second line. With
   * the country picker on the row, 1440 is the narrowest width it fits on one.
   */
  rowNoWrapFrom: '1440px',
  /**
   * Below this the masthead drops its right-hand label and quietens the rings:
   * at that width the two halves would collide rather than balance.
   */
  bandLabelFrom: '900px',
} as const

/**
 * Chart colours. These are written straight into the SVG as hex so that an
 * exported PNG or PDF renders identically to the screen — never CSS variables.
 */
export const chart = {
  individual: { fill: '#FFFFFF', stroke: '#6A9DBF', text: '#0F1F33', icon: '#6A9DBF' },
  individualUbo: { fill: '#ECF6E4', stroke: '#62A830', text: '#06603A', icon: '#62A830' },
  company: { fill: '#F4F8FB', stroke: '#00518C', text: '#0F1F33', icon: '#00518C' },
  /** A trust, foundation or NPO: an entity, but one with no shares. */
  nonCommercial: { fill: '#F4F8FB', stroke: '#0B7A9E', text: '#0F1F33', icon: '#0B7A9E' },
  target: { fill: '#1F3F76', stroke: '#1F3F76', text: '#FFFFFF', icon: '#FFFFFF' },
  ownershipEdge: { stroke: '#6A9DBF', label: '#0F1F33', chip: '#FFFFFF' },
  controlEdge: { stroke: '#8B65A4', label: '#8B65A4', chip: '#FFFFFF' },
  /** A role in a non-commercial structure — manual, like control, but distinct. */
  roleEdge: { stroke: '#0B7A9E', label: '#0B7A9E', chip: '#FFFFFF' },
  /** Shares held on paper for somebody else: drawn in the caution colour. */
  nomineeEdge: { stroke: '#D26153', label: '#D26153', chip: '#FFFFFF' },
  /*
   * Management sits beside the ownership structure, not inside it, so it is
   * drawn in plain greys: present and legible, but never competing with the
   * shareholding chain or reading as a stake in it.
   */
  management: { fill: '#FFFFFF', stroke: '#C3CDD8', text: '#3D4E60', icon: '#8B9AAB' },
  managementConnector: '#C3CDD8',
  controlBadge: { fill: '#8B65A4', text: '#FFFFFF' },
  roleBadge: { fill: '#0B7A9E', text: '#FFFFFF' },
  nomineeBadge: { fill: '#D26153', text: '#FFFFFF' },
  /** The country line under a party's name. */
  country: { text: '#6A7C8F', onTarget: '#FFFFFF' },
  /**
   * Country risk chips, one per tier: every country shows one, Low included.
   * Literal hex mirroring `risk` and `accent.coral`, for the same export reason
   * as the rest of this block.
   */
  riskChip: {
    /* Field fill, a light grey border and muted text one step darker (AA). */
    Low: { fill: '#F4F8FB', stroke: '#AEBBC8', text: '#5B6B7C' },
    Medium: { fill: '#FDF3DC', stroke: '#9A6200', text: '#9A6200' },
    /*
     * Coral border on the coral tint. The text is coral darkened one step:
     * plain #D26153 on its own tint is about 3.3:1, too faint at chip size.
     */
    High: { fill: '#FBE9E6', stroke: '#D26153', text: '#B4473A' },
    Blacklisted: { fill: '#A4161A', stroke: '#A4161A', text: '#FFFFFF' },
  },
  /**
   * Layers. The badge takes the Summary's information styling — steel-blue
   * border, pale-sky fill, navy text (8.7:1) — so it reads as a fact about the
   * structure, not a risk chip. Row labels are muted one step darker, the Low
   * chip's text colour: quiet beside the party names, still AA on white (5.5:1).
   */
  layers: {
    badge: { fill: '#D2F0FC', stroke: '#6A9DBF', text: '#1F3F76' },
    rowLabel: '#5B6B7C',
  },
  surface: '#FFFFFF',
} as const

/**
 * The one decorative moment: concentric rings in the header band, echoing the
 * ring in the logo. Anchored to the right edge with the widest ring running off
 * it, so the motif reads as deliberate rather than as a stray watermark — held
 * at a fifth strength, which is enough to see and too little to compete with
 * the masthead. Narrow screens take the quieter setting.
 */
export const pattern = {
  ring: accent.steelBlue,
  ringAlt: accent.deepTeal,
  opacity: 0.2,
  opacityCompact: 0.12,
} as const

/**
 * The masthead wash: clean white under the logo, easing to the palest sky at
 * roughly a third strength on the right. Light enough that navy and MFZ blue
 * hold AA over every part of it.
 */
export const headerWash = {
  from: neutral.white,
  /** paleSky at ~35% strength over white. */
  to: mixWithWhite(accent.paleSky, 0.35),
  /** The logo sits on flat white; the wash starts after it. */
  holdWhiteTo: '38%',
} as const
