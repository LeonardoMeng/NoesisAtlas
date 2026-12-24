import { common, createLowlight } from 'lowlight'

/**
 * highlight.js with a small AST wrapper. The `common` bundle is ~40 languages
 * including Python, at a fraction of the full build. Grammars are registered
 * statically so highlighting never waits on a network request.
 */
export const lowlight = createLowlight(common)
