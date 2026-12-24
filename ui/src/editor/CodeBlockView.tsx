import type { JSX } from 'react'
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { CODE_LANGUAGES } from './CodeBlock'

/**
 * A fenced code block with a language picker.
 *
 * The picker writes the fence info string (`attrs.language`), which is what the
 * Markdown serialiser emits and what lowlight uses to pick a grammar.
 */
export function CodeBlockView({ editor, node, updateAttributes }: NodeViewProps): JSX.Element {
  const language = String(node.attrs.language ?? '')
  const known = (CODE_LANGUAGES as readonly string[]).includes(language)

  return (
    <NodeViewWrapper className="nb-code-wrap">
      <select
        className="nb-code__lang"
        contentEditable={false}
        value={language}
        aria-label="Language"
        disabled={!editor.isEditable}
        onChange={(event) => updateAttributes({ language: event.target.value || null })}
      >
        <option value="">plain</option>
        {CODE_LANGUAGES.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        {language && !known && <option value={language}>{language}</option>}
      </select>
      <pre className="nb-code">
        <NodeViewContent />
      </pre>
    </NodeViewWrapper>
  )
}
