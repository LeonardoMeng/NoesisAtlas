const ROOT = '../../fixtures/notes/'

const modules = import.meta.glob<string>('../../fixtures/notes/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export const fixtureNotes = Object.fromEntries(
  Object.entries(modules).map(([path, source]) => [path.slice(ROOT.length), source]),
)
