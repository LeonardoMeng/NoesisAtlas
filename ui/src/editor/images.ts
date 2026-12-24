/**
 * Images are stored relative to the workspace (`images/ab12cd.png`) so the
 * markdown stays portable, and displayed through the `nlfile://` scheme.
 */
export function resolveImageSrc(src: string): string {
  if (!src) return src
  if (/^(?:https?:|data:|blob:|nlfile:|file:)/i.test(src)) return src
  return `nlfile://local/${encodeURI(src.replace(/^\.?\//, ''))}`
}
