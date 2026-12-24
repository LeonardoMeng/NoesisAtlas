import { beforeEach, expect, it } from 'vitest'
import { createMemoryClient } from '../src/dev/memory-client'
import type { DocumentClient } from '../src/documents'
import { createAppStore } from '../src/store'

let files: Record<string, string>

/** The memory client with real saves; writing to `files` is an outside edit. */
function writableClient(overrides: Partial<DocumentClient> = {}): DocumentClient {
  return {
    ...createMemoryClient('Notes', files),
    readOnly: false,
    save: async (relPath, { markdown }, ifRevision) => {
      if (files[relPath] !== ifRevision) return { status: 'conflict' }
      files[relPath] = markdown
      return { status: 'saved', revision: markdown, mtime: 1 }
    },
    ...overrides,
  }
}

async function openStore(client = writableClient()) {
  const store = createAppStore(client)
  await store.getState().boot()
  await store.getState().openPage('A.md')
  return store
}

beforeEach(() => {
  localStorage.clear()
  files = { 'A.md': 'one', 'B.md': 'other' }
})

it('saves edits one after another', async () => {
  const store = await openStore()
  store.getState().updateMarkdown('two')
  const first = store.getState().flushSave()
  store.getState().updateMarkdown('three')
  await Promise.all([first, store.getState().flushSave()])
  expect(files['A.md']).toBe('three')
  expect(store.getState()).toMatchObject({ conflict: false, saveState: 'saved' })
})

it('does not overwrite an outside edit', async () => {
  const store = await openStore()
  files['A.md'] = 'outside'
  store.getState().updateMarkdown('mine')
  await store.getState().flushSave()
  expect(files['A.md']).toBe('outside')
  expect(store.getState().conflict).toBe(true)
})

it('lets the user keep either side of a conflict', async () => {
  const store = await openStore()
  files['A.md'] = 'outside'
  store.getState().updateMarkdown('mine')
  await store.getState().flushSave()
  await store.getState().overwriteExternal()
  expect(files['A.md']).toBe('mine')

  files['A.md'] = 'outside again'
  store.getState().updateMarkdown('mine again')
  await store.getState().reloadActive()
  await store.getState().flushSave()
  expect(files['A.md']).toBe('outside again')
  expect(store.getState()).toMatchObject({ conflict: false, doc: { markdown: 'outside again' } })
})

it('offers conflicting edits as a draft after leaving the page', async () => {
  const store = await openStore()
  files['A.md'] = 'outside'
  store.getState().updateMarkdown('mine')
  await store.getState().openPage('B.md')
  expect(store.getState()).toMatchObject({ activeRel: 'B.md', conflict: false })
  await store.getState().openPage('A.md')
  expect(store.getState()).toMatchObject({ doc: { markdown: 'outside' }, draft: { markdown: 'mine' } })
})

it('reloads an untouched page after an outside edit, but not after its own save', async () => {
  const store = await openStore()
  store.getState().updateMarkdown('two')
  const saving = store.getState().flushSave()
  const { reloadCount } = store.getState()
  await Promise.all([saving, store.getState().handleExternal()])
  expect(store.getState().reloadCount).toBe(reloadCount)

  files['A.md'] = 'outside'
  await store.getState().handleExternal()
  expect(store.getState()).toMatchObject({ conflict: false, doc: { markdown: 'outside' } })
})

it('keeps edits made during an outside change until the user decides', async () => {
  const store = await openStore()
  store.getState().updateMarkdown('mine')
  files['A.md'] = 'outside'
  await store.getState().handleExternal()
  expect(store.getState()).toMatchObject({ conflict: true, doc: { markdown: 'mine' } })
})

it('retries a save that failed', async () => {
  let offline = true
  const client = writableClient()
  const store = await openStore({
    ...client,
    save: (...args) => (offline ? Promise.reject(new Error('disk full')) : client.save(...args)),
  })
  store.getState().updateMarkdown('two')
  await store.getState().flushSave()
  offline = false
  await store.getState().flushSave()
  expect(files['A.md']).toBe('two')
})

it('follows the open page when its folder moves', async () => {
  files = { 'Dir/_index.md': '', 'Dir/A.md': 'one' }
  const store = await openStore(
    writableClient({
      move: async () => {
        files['New/Dir/A.md'] = files['Dir/A.md'] ?? ''
        files['New/Dir/_index.md'] = ''
        delete files['Dir/A.md']
        delete files['Dir/_index.md']
        return 'New/Dir'
      },
    }),
  )
  await store.getState().openPage('Dir/A.md')
  store.getState().updateMarkdown('two')
  await store.getState().movePage('Dir', 'New', 0)
  expect(store.getState()).toMatchObject({ activeRel: 'New/Dir/A.md', tabs: ['New/Dir/A.md'] })
  store.getState().updateMarkdown('three')
  await store.getState().flushSave()
  expect(files['New/Dir/A.md']).toBe('three')
})

it('ignores edits in a read-only workspace', async () => {
  const store = await openStore(createMemoryClient('Notes', files))
  store.getState().updateMarkdown('two')
  expect(store.getState().doc?.markdown).toBe('one')
})
