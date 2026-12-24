import { expect, it } from 'vitest'
import { diffLines } from '../src/chat/NoteDiff'
import { acceptNoteEdit, proposeNoteEdit } from '../src/notes/note-edit'

async function edit(source: string | Uint8Array, oldText: string, newText: string): Promise<string> {
  let bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source
  const files = {
    read: async () => ({ bytes, revision: '1' }),
    write: async (_path: string, next: Uint8Array) => {
      bytes = new Uint8Array(next)
      return '2'
    },
  }
  const proposal = await proposeNoteEdit(files, { path: 'a.md', oldText, newText })
  expect(await acceptNoteEdit(files, proposal)).toBe(true)
  return new TextDecoder().decode(bytes)
}

it('changes only the given text', async () => {
  expect(await edit('---\ntitle: RAG\n---\n\n# RAG\n\nOld.\n', 'RAG', 'Retrieval')).toBe(
    '---\ntitle: RAG\n---\n\n# Retrieval\n\nOld.\n',
  )
  expect(await edit('a\r\nb\r\nc', 'a\nb', 'a\nx\nb')).toBe('a\r\nx\r\nb\r\nc')
})

it('adds to the end after a blank line', async () => {
  expect(await edit('One\n', '', '\nTwo\n')).toBe('One\n\nTwo\n')
  expect(await edit('---\ntitle: A\n---\n', '', 'Two')).toBe('---\ntitle: A\n---\nTwo\n')
})

it('refuses edits that do not fit exactly one place', async () => {
  await expect(edit('One', 'Two', 'x')).rejects.toThrow('not in the note')
  await expect(edit('One One', 'One', 'x')).rejects.toThrow('more than once')
  await expect(edit('One', '', '')).rejects.toThrow('changes nothing')
  await expect(edit(new Uint8Array([0xff, 0x41]), 'A', 'x')).rejects.toThrow()
})

it('shows the changed lines with some context', () => {
  expect(diffLines('1\n2\n3\n4', '1\n2\n3\nnew\n4')).toEqual([
    { kind: 'same', text: '2' },
    { kind: 'same', text: '3' },
    { kind: 'added', text: 'new' },
    { kind: 'same', text: '4' },
  ])
  expect(diffLines('', 'a').map(({ kind }) => kind)).toEqual(['added'])
})
