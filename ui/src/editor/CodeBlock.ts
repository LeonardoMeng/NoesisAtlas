import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { common, createLowlight } from 'lowlight'
import { CodeBlockView } from './CodeBlockView'

/**
 * Fenced code with syntax highlighting.
 *
 * `lowlight` is highlight.js with a small AST wrapper; the `common` bundle is
 * ~40 languages including Python, at a fraction of the full build. Grammars are
 * registered statically so highlighting never waits on a network request.
 *
 * The language is stored as the info string of the fence, so the Markdown stays
 * ordinary: ```python.
 */
const lowlight = createLowlight(common)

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
