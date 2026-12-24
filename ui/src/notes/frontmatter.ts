/**
 * Frontmatter handling.
 *
 * Deliberately a small YAML subset (flat `key: value` pairs) instead of a full
 * parser: page metadata is a handful of scalars, and keeping it dependency-free
 * means the format stays readable and diff-friendly for years.
 */

export interface PageFrontmatter {
  title?: string
  icon?: string
  cover?: string
  order?: number
  created?: string
  updated?: string
  collapsed?: boolean
  type?: 'note' | 'folder'
  [key: string]: string | number | boolean | undefined
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

export function splitFrontmatter(source: string): { raw: string; body: string } {
  const match = FRONTMATTER_RE.exec(source)
  if (!match) return { raw: '', body: source }
  return { raw: match[1]!, body: source.slice(match[0].length) }
}

function parseScalar(raw: string): string | number | boolean {
  const value = raw.trim()
  if (value === '') return ''
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length > 1) ||
    (value.startsWith("'") && value.endsWith("'") && value.length > 1)
  ) {
    return value.slice(1, -1)
  }
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)
  return value
}

function formatScalar(value: string | number | boolean): string {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  const text = String(value)
  if (text === '') return '""'
  // Quote anything that could be misread as YAML structure or trimmed.
  if (/^\s|\s$/.test(text) || /[:#\n]/.test(text) || /^[-?*&!|>%@`'"]/.test(text)) {
    return JSON.stringify(text)
  }
  return text
}

export function parseYamlLite(raw: string): PageFrontmatter {
  const data: PageFrontmatter = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (!match) continue
    data[match[1]!] = parseScalar(match[2]!)
  }
  return data
}

export function stringifyYamlLite(data: PageFrontmatter): string {
  return Object.entries(data)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}: ${formatScalar(value as string | number | boolean)}`)
    .join('\n')
}

export function parseDocument(source: string): { frontmatter: PageFrontmatter; body: string } {
  const { raw, body } = splitFrontmatter(source)
  return { frontmatter: parseYamlLite(raw), body }
}

export function serializeDocument(frontmatter: PageFrontmatter, body: string): string {
  const yaml = stringifyYamlLite(frontmatter)
  const trimmedBody = body.replace(/^\n+/, '')
  if (!yaml) return trimmedBody
  return `---\n${yaml}\n---\n\n${trimmedBody}`
}
