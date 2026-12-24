import { createMemoryApi } from './memory-api'

const ROOT = '../../fixtures/notes/'

const modules = import.meta.glob<string>('../../fixtures/notes/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export const fixtureNotes = Object.fromEntries(
  Object.entries(modules).map(([path, source]) => [path.slice(ROOT.length), source]),
)

// The store reads `window.api` while it loads, so this module must be imported
// before any other UI module.
window.api = createMemoryApi('Test notes', fixtureNotes)
