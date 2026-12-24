import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import katex from 'katex'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { translate } from '../shared/i18n'
import { useApp } from '../store-context'

/**
 * Renders a formula with KaTeX; clicking the formula swaps in a source editor.
 * A broken formula shows the raw LaTeX plus the error instead of throwing.
 */
export function MathView({ editor, node, updateAttributes, selected }: NodeViewProps): JSX.Element {
  const latex = String(node.attrs.latex ?? '')
  const block = node.type.name === 'mathBlock'
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(latex)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const locale = useApp((state) => state.locale)

  useEffect(() => {
    setDraft(latex)
  }, [latex])

  useEffect(() => {
    if (editing) areaRef.current?.focus()
  }, [editing])

  // Derived, not state: calling setState while rendering is what used to send
  // React into "too many re-renders" on pages with several formulas.
  let html = ''
  let failure: string | null = null
  try {
    html = katex.renderToString(latex || '\\;', {
      displayMode: block,
      throwOnError: true,
      strict: false,
    })
  } catch (error_) {
    failure = error_ instanceof Error ? error_.message : String(error_)
  }

  if (editing) {
    return (
      <NodeViewWrapper
        as={block ? 'div' : 'span'}
        className={block ? 'nb-math-block is-editing' : 'nb-math-inline is-editing'}
      >
        <textarea
          ref={areaRef}
          className="nb-math__input"
          style={{ caretColor: 'var(--nb-color-text)' }}
          value={draft}
          spellCheck={false}
          rows={block ? 3 : 1}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            setEditing(false)
            if (draft !== latex) updateAttributes({ latex: draft.trim() })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (block ? event.metaKey : true)) {
              event.preventDefault()
              setEditing(false)
              if (draft !== latex) updateAttributes({ latex: draft.trim() })
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              setDraft(latex)
              setEditing(false)
            }
          }}
        />
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      as={block ? 'div' : 'span'}
      className={`${block ? 'nb-math-block' : 'nb-math-inline'}${selected ? ' is-selected' : ''}`}
      data-math={latex}
      title={editor.isEditable ? translate(locale, 'editor.math.edit') : undefined}
      onClick={() => {
        if (editor.isEditable) setEditing(true)
      }}
    >
      {failure ? (
        <span className="nb-math__error">
          ${latex}$ — {failure}
        </span>
      ) : (
        <span dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </NodeViewWrapper>
  )
}
