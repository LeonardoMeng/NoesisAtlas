import { expect, it } from 'vitest'
import { createMemoryClient } from '../src/dev/memory-client'

const client = createMemoryClient('Notes', {
  'B.md': '---\ntitle: Second\norder: 2\n---\n\nborrow checker',
  'A/_index.md': '---\ntitle: First\norder: 1\n---\n\n# One',
  'A/Child.md': 'no frontmatter',
  'Bare/Deep/Leaf.md': '---\ntitle: Leaf\n---\n',
})

it('builds the page tree in order, folders included', async () => {
  const pages = await client.list()
  expect(pages.map((page) => [page.relPath, page.title, page.type])).toEqual([
    ['Bare', 'Bare', 'folder'],
    ['A', 'First', 'folder'],
    ['B.md', 'Second', 'note'],
  ])
  expect(pages[1]?.children.map((page) => page.title)).toEqual(['Child'])
  expect(pages[0]?.children[0]?.children[0]?.title).toBe('Leaf')
})

it('searches titles before bodies', async () => {
  expect((await client.search('BORROW')).map((hit) => hit.relPath)).toEqual(['B.md'])
  expect((await client.search('first')).map((hit) => hit.relPath)).toEqual(['A'])
})

it('refuses every write', async () => {
  await expect(client.save('B.md', { frontmatter: {}, markdown: '' }, '')).rejects.toThrow('read-only')
  await expect(client.trash('B.md')).rejects.toThrow('read-only')
})
