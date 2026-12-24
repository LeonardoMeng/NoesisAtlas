import type { DocumentClient } from '../documents'

/**
 * Images are stored relative to the workspace (`images/ab12cd.png`) so the
 * Markdown stays portable; the client knows where the bytes are.
 */
export function resolveImageSrc(documents: DocumentClient, src: string): string {
  if (!src || /^[a-z][a-z\d+.-]*:/i.test(src)) return src
  return documents.imageUrl(src.replace(/^\.?\//, ''))
}
