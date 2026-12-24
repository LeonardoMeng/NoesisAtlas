import type { VaultEntry } from '@noesis/core'
import type { DocumentClient } from '../documents'
import { createVaultNotes } from '../notes/vault-notes'
import { readOnlyClient } from '../read-only'

/** A read-only workspace held in memory. Keys are workspace-relative paths. */
export function createMemoryClient(name: string, files: Record<string, string>): DocumentClient {
  const notes = createVaultNotes({
    read: async (path) => {
      const source = files[path]
      // The text is its own revision: equal exactly when the content is.
      return source === undefined ? null : { bytes: new TextEncoder().encode(source), revision: source }
    },
    list: async (dir) => {
      const prefix = dir ? `${dir}/` : ''
      const entries = new Map<string, VaultEntry>()
      for (const path of Object.keys(files)) {
        if (!path.startsWith(prefix)) continue
        const [entry = '', ...rest] = path.slice(prefix.length).split('/')
        entries.set(entry, { name: entry, kind: rest.length > 0 ? 'directory' : 'file' })
      }
      return [...entries.values()]
    },
  })

  return readOnlyClient({
    ...notes,
    workspace: async () => ({ root: name, name }),
    chooseWorkspace: async () => null,
    watch: () => () => {},
    imageUrl: (relPath) => relPath,
  })
}
