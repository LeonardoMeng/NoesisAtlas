import type { DocumentClient } from './documents'

type ReadSide = Pick<
  DocumentClient,
  'workspace' | 'chooseWorkspace' | 'watch' | 'list' | 'read' | 'search' | 'imageUrl'
>

async function rejectWrite(): Promise<never> {
  throw new Error('This workspace is read-only')
}

/** Completes a client that can only read; every write is refused. */
export function readOnlyClient(reads: ReadSide): DocumentClient {
  return {
    ...reads,
    readOnly: true,
    save: rejectWrite,
    create: rejectWrite,
    createChild: rejectWrite,
    createFolder: rejectWrite,
    rename: rejectWrite,
    move: rejectWrite,
    trash: rejectWrite,
    saveImage: rejectWrite,
    importImage: rejectWrite,
    history: { list: async () => [], read: rejectWrite, restore: rejectWrite },
  }
}
