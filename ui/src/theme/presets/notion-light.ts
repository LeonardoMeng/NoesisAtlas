import type { Theme } from '../types'

/**
 * Default preset — a pixel-faithful replica of the reference screenshot,
 * which was captured with Notion's "small text" typography.
 *
 * Every number below was measured from `docs/ref/notion-reference.webp`
 * (2300x1822 @ 1.5646 DPR → 1470x1164 CSS px).
 */
export const notionLight: Theme = {
  name: 'Notion Light',
  color: {
    bg: '#FFFFFF',
    bgSecondary: '#FAF8F6',
    text: '#2C2C2C',
    textMuted: '#979895',
    textFaint: '#C4C2C0',
    border: '#EBE9E7',
    borderStrong: '#DFDDDB',
    hover: '#EFEDE9',
    active: '#E7E5E3',
    accent: '#2383E2',
    field: '#F7F5F3',
    codeBg: '#F1F1EF',
    codeText: '#EB5757',
    selection: 'rgba(35, 131, 226, 0.20)',
    quoteBar: '#2C2C2C',
    overlay: 'rgba(15, 15, 15, 0.18)',
    danger: '#EB5757',
    masteryLearning: '#84B9F3',
    masteryMastered: '#2370CD',
    masteryReview: '#D9730D',
    masteryReviewText: '#C2590A',
    syntaxKeyword: '#AD3E9B',
    syntaxString: '#448361',
    syntaxComment: '#B0AEAB',
    syntaxNumber: '#D9730D',
    syntaxFunction: '#337EA9',
    syntaxType: '#9A6BB5',
    syntaxOperator: '#787774',
  },
  layout: {
    sidebarWidth: 240,
    contentWidth: 708,
    titleBarHeight: 40,
    tabStripHeight: 30,
    pageHeaderHeight: 48,
    pageGutterRight: 4,
  },
  type: {
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, "Apple Color Emoji", sans-serif',
    fontMono: 'SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
    bodySize: 14, // measured: 21.1px line pitch / 1.5
    lineHeight: 1.5,
    h1: 36, // fitted: title width 533px vs 472px @32
    h2: 23, // fitted from two H2 runs (scale 1.157)
    h3: 20, // to verify
    ui: 13,
    small: 12,
    micro: 11,
    medium: 15,
  },
  shape: {
    radiusSm: 4,
    radiusMd: 6,
    radiusLg: 10,
    shadowMenu: '0 10px 30px rgba(15, 15, 15, 0.14)',
  },
  density: {
    blockGap: 14,
    listIndent: 26,
    sidebarRow: 27,
  },
}
