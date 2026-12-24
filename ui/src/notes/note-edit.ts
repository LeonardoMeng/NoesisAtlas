import type { Vault } from '@noesis/core'
import { splitFrontmatter } from './frontmatter'

export interface NoteEdit {
  /** The Markdown file to change. */
  path: string
  /** Text to replace; empty to add `newText` at the end. */
  oldText: string
  newText: string
}

/** An edit that can be applied to one revision of a note, and only to that one. */
export interface NoteEditProposal extends NoteEdit {
  id: string
  baseRevision: string
}

type Files = Pick<Vault, 'read' | 'write'>

function applyEdit(source: string, { oldText, newText }: NoteEdit): string {
  if (oldText === newText) throw new Error('The edit changes nothing')
  const { body } = splitFrontmatter(source)
  const head = source.slice(0, source.length - body.length)
  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  const [from, to] = [oldText, newText].map((text) => text.replace(/\r?\n/g, eol)) as [string, string]

  if (!from) {
    const end = body.trimEnd()
    return `${head}${end}${end ? eol + eol : ''}${to.replace(/^[\r\n]+|\s+$/g, '')}${eol}`
  }
  const at = body.indexOf(from)
  if (at < 0) throw new Error('The old text is not in the note. Copy it exactly as read_note shows it')
  if (body.indexOf(from, at + 1) >= 0) throw new Error('The old text appears more than once. Include more of the text around it')
  return `${head}${body.slice(0, at)}${to}${body.slice(at + from.length)}`
}

async function prepare(files: Files, edit: NoteEdit): Promise<{ revision: string; text: string }> {
  const file = await files.read(edit.path)
  if (!file) throw new Error(`Page not found: ${edit.path}`)
  // Fails on a file that is not UTF-8, which writing back would damage.
  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file.bytes)
  return { revision: file.revision, text: applyEdit(source, edit) }
}

/** Checks that the edit fits the note as it is now. Writes nothing. */
export async function proposeNoteEdit(files: Files, edit: NoteEdit): Promise<NoteEditProposal> {
  const { revision } = await prepare(files, edit)
  return { ...edit, id: crypto.randomUUID(), baseRevision: revision }
}

/** Writes an accepted proposal; false when the note has changed since. */
export async function acceptNoteEdit(files: Files, proposal: NoteEditProposal): Promise<boolean> {
  const file = await files.read(proposal.path)
  if (file?.revision !== proposal.baseRevision) return false
  const { text } = await prepare(files, proposal)
  await files.write(proposal.path, new TextEncoder().encode(text), proposal.baseRevision)
  return true
}
