import type { DeepPartial, Theme } from './types'

type VarDef = { name: string; path: string; unit?: 'px' }

/**
 * The single source of truth for `--nb-*` custom properties.
 * Adding a token here is the only way to expose it to CSS.
 */
export const VAR_MAP: readonly VarDef[] = [
  // color
  { name: '--nb-color-bg', path: 'color.bg' },
  { name: '--nb-color-bg-secondary', path: 'color.bgSecondary' },
  { name: '--nb-color-text', path: 'color.text' },
  { name: '--nb-color-text-muted', path: 'color.textMuted' },
  { name: '--nb-color-text-faint', path: 'color.textFaint' },
  { name: '--nb-color-border', path: 'color.border' },
  { name: '--nb-color-border-strong', path: 'color.borderStrong' },
  { name: '--nb-color-hover', path: 'color.hover' },
  { name: '--nb-color-active', path: 'color.active' },
  { name: '--nb-color-accent', path: 'color.accent' },
  { name: '--nb-color-field', path: 'color.field' },
  { name: '--nb-color-code-bg', path: 'color.codeBg' },
  { name: '--nb-color-code-text', path: 'color.codeText' },
  { name: '--nb-color-selection', path: 'color.selection' },
  { name: '--nb-color-quote-bar', path: 'color.quoteBar' },
  { name: '--nb-color-overlay', path: 'color.overlay' },
  { name: '--nb-color-danger', path: 'color.danger' },
  { name: '--nb-color-mastery-learning', path: 'color.masteryLearning' },
  { name: '--nb-color-mastery-mastered', path: 'color.masteryMastered' },
  { name: '--nb-color-mastery-review', path: 'color.masteryReview' },
  { name: '--nb-color-mastery-review-text', path: 'color.masteryReviewText' },
  { name: '--nb-color-syntax-keyword', path: 'color.syntaxKeyword' },
  { name: '--nb-color-syntax-string', path: 'color.syntaxString' },
  { name: '--nb-color-syntax-comment', path: 'color.syntaxComment' },
  { name: '--nb-color-syntax-number', path: 'color.syntaxNumber' },
  { name: '--nb-color-syntax-function', path: 'color.syntaxFunction' },
  { name: '--nb-color-syntax-type', path: 'color.syntaxType' },
  { name: '--nb-color-syntax-operator', path: 'color.syntaxOperator' },

  // layout
  { name: '--nb-sidebar-width', path: 'layout.sidebarWidth', unit: 'px' },
  { name: '--nb-content-width', path: 'layout.contentWidth', unit: 'px' },
  { name: '--nb-titlebar-height', path: 'layout.titleBarHeight', unit: 'px' },
  { name: '--nb-tabstrip-height', path: 'layout.tabStripHeight', unit: 'px' },
  { name: '--nb-page-header-height', path: 'layout.pageHeaderHeight', unit: 'px' },
  { name: '--nb-page-gutter-right', path: 'layout.pageGutterRight', unit: 'px' },

  // type
  { name: '--nb-font-family', path: 'type.fontFamily' },
  { name: '--nb-font-mono', path: 'type.fontMono' },
  { name: '--nb-font-size', path: 'type.bodySize', unit: 'px' },
  { name: '--nb-line-height', path: 'type.lineHeight' },
  { name: '--nb-h1-size', path: 'type.h1', unit: 'px' },
  { name: '--nb-h2-size', path: 'type.h2', unit: 'px' },
  { name: '--nb-h3-size', path: 'type.h3', unit: 'px' },
  { name: '--nb-font-ui', path: 'type.ui', unit: 'px' },
  { name: '--nb-font-small', path: 'type.small', unit: 'px' },
  { name: '--nb-font-micro', path: 'type.micro', unit: 'px' },
  { name: '--nb-font-medium', path: 'type.medium', unit: 'px' },

  // shape
  { name: '--nb-radius-sm', path: 'shape.radiusSm', unit: 'px' },
  { name: '--nb-radius-md', path: 'shape.radiusMd', unit: 'px' },
  { name: '--nb-radius-lg', path: 'shape.radiusLg', unit: 'px' },
  { name: '--nb-shadow-menu', path: 'shape.shadowMenu' },

  // density
  { name: '--nb-block-gap', path: 'density.blockGap', unit: 'px' },
  { name: '--nb-list-indent', path: 'density.listIndent', unit: 'px' },
  { name: '--nb-sidebar-row', path: 'density.sidebarRow', unit: 'px' },
] as const

function readPath(source: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (acc, key) =>
        acc !== null && typeof acc === 'object'
          ? (acc as Record<string, unknown>)[key]
          : undefined,
      source,
    )
}

export function themeToCssVars(theme: Theme): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const def of VAR_MAP) {
    const value = readPath(theme, def.path)
    if (value === undefined || value === null) continue
    vars[def.name] = def.unit ? `${String(value)}${def.unit}` : String(value)
  }
  return vars
}

export function themeToCssText(theme: Theme, selector = ':root'): string {
  const vars = themeToCssVars(theme)
  const body = Object.entries(vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n')
  return `${selector} {\n${body}\n}\n`
}

export function applyTheme(theme: Theme, root?: HTMLElement): void {
  const target = root ?? (typeof document !== 'undefined' ? document.documentElement : undefined)
  if (!target) return
  for (const [name, value] of Object.entries(themeToCssVars(theme))) {
    target.style.setProperty(name, value)
  }
}

export function mergeThemes(base: Theme, override: DeepPartial<Theme>): Theme {
  const merge = <T extends object>(target: T, patch: Partial<T> | undefined): T => {
    if (!patch) return target
    const out = { ...target } as Record<string, unknown>
    for (const [key, value] of Object.entries(patch)) {
      const current = out[key]
      if (value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object') {
        out[key] = merge(current as object, value as object)
      } else if (value !== undefined) {
        out[key] = value
      }
    }
    return out as T
  }
  return merge(base, override as Partial<Theme>)
}
