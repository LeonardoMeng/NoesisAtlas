import type { ComponentType, ReactNode } from 'react'
import type { PageNode } from '../notes'
import type { PageDocument } from '../documents'
import type { MessageKey } from '../shared/i18n'

/** Capabilities a panel declares; enforced by the host (docs/PLUGIN-PROTOCOL.md). */
export type Capability = 'workspace:read' | 'workspace:write' | 'exec:js'

export interface PanelAnchor {
  relPath: string
  headingText?: string
  /** Block id (`<!-- ^id -->` in the markdown). */
  blockId?: string
}

export interface AnnotationItem {
  /** Position in document order — stable between a list and an immediate action. */
  index: number
  anchor: string | null
  title: string
  preview: string
  orphan: boolean
  canReanchor: boolean
}

/** What a panel may do. Everything privileged goes through the host. */
export interface PanelApi {
  pages: {
    list(): Promise<PageNode[]>
    read(relPath: string): Promise<PageDocument>
  }
  editor: {
    current(): { relPath: string | null; selectionText: string }
    reveal(anchor: PanelAnchor): Promise<void>
    /** Subscribe to document/selection changes; returns an unsubscribe. */
    subscribe(listener: () => void): () => void
  }
  annotations: {
    list(): AnnotationItem[]
    /** Point an orphan at the block above it. */
    reanchor(index: number): boolean
    remove(index: number): boolean
  }
  nav: { openPage(relPath: string): Promise<void> }
  ui: { notify(message: string): void }
}

export interface PanelDefinition {
  id: string
  titleKey: MessageKey
  icon: ReactNode
  requires: Capability[]
  Component: ComponentType<{ api: PanelApi }>
}
