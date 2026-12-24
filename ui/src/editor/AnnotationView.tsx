import { useState } from 'react'
import type { JSX } from 'react'
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'

/**
 * 解析 block: a one-line summary bar when collapsed, the real content when
 * expanded. The body stays mounted (only clipped) so ProseMirror keeps a valid
 * contentDOM; `:focus-within` expands it when the caret moves in.
 */
export function AnnotationView({ node }: NodeViewProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const title = String(node.attrs.title ?? '解析')
  const preview = node.textContent.slice(0, 40)

  return (
    <NodeViewWrapper
      className={`nb-annotation${open ? ' is-open' : ''}`}
      data-title={title}
      data-anchor={node.attrs.anchor ? String(node.attrs.anchor) : undefined}
    >
      <button
        className="nb-annotation__bar"
        type="button"
        contentEditable={false}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="nb-annotation__chev" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
        <span className="nb-annotation__title">{title}</span>
        {!open && <span className="nb-annotation__preview">{preview || '空'}</span>}
      </button>
      <div className="nb-annotation__body">
        <NodeViewContent />
      </div>
    </NodeViewWrapper>
  )
}
