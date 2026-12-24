import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { CodeBlockView } from './CodeBlockView'
import { lowlight } from './highlight'

/**
 * Fenced code with syntax highlighting.
 *
 * The language is stored as the info string of the fence, so the Markdown stays
 * ordinary: ```python.
 */
/** Languages offered in the picker; any other info string still renders. */
export const CODE_LANGUAGES = [
  'python',
  'javascript',
  'typescript',
  'json',
  'bash',
  'sql',
  'yaml',
  'markdown',
  'html',
  'css',
] as const

export const CodeBlock = CodeBlockLowlight.configure({
  lowlight,
  defaultLanguage: null,
  languageClassPrefix: 'language-',
  HTMLAttributes: { class: 'nb-code' },
}).extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
})
