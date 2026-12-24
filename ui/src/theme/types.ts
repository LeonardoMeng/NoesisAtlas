/**
 * Theme model.
 *
 * Every visual constant of the app lives here — nothing is hardcoded in components.
 * A theme is plain JSON so it can be stored, diffed, exported and shared:
 *   builtin preset → workspace `.notion-lite/theme.json` → runtime overrides
 */

export interface ThemeColor {
  /** app background (main pane) */
  bg: string
  /** sidebar / title bar background */
  bgSecondary: string
  text: string
  textMuted: string
  textFaint: string
  border: string
  borderStrong: string
  hover: string
  active: string
  accent: string
  field: string
  codeBg: string
  codeText: string
  selection: string
  quoteBar: string
  overlay: string
  danger: string
  /** Mastery of a layer; one with no evidence uses codeBg. */
  masteryLearning: string
  masteryMastered: string
  masteryReview: string
  /** masteryReview, dark enough for small text. */
  masteryReviewText: string
  /** Syntax highlighting for fenced code. */
  syntaxKeyword: string
  syntaxString: string
  syntaxComment: string
  syntaxNumber: string
  syntaxFunction: string
  syntaxType: string
  syntaxOperator: string
}

export interface ThemeLayout {
  sidebarWidth: number
  contentWidth: number
  titleBarHeight: number
  tabStripHeight: number
  pageHeaderHeight: number
  /** right gutter of the document area (scrollbar + outline rail) */
  pageGutterRight: number
}

export interface ThemeType {
  fontFamily: string
  fontMono: string
  /** body text */
  bodySize: number
  lineHeight: number
  h1: number
  h2: number
  h3: number
  /** sidebar / UI chrome */
  ui: number
  small: number
  micro: number
  medium: number
}

export interface ThemeShape {
  radiusSm: number
  radiusMd: number
  radiusLg: number
  shadowMenu: string
}

export interface ThemeDensity {
  /** vertical gap between top-level blocks */
  blockGap: number
  listIndent: number
  sidebarRow: number
}

export interface Theme {
  name: string
  color: ThemeColor
  layout: ThemeLayout
  type: ThemeType
  shape: ThemeShape
  density: ThemeDensity
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K]
}
