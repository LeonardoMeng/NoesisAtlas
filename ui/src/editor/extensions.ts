import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import Image, { type ImageOptions } from '@tiptap/extension-image'
import Highlight from '@tiptap/extension-highlight'
import { TableKit } from '@tiptap/extension-table'
import { Callout } from './Callout'
import { Styling } from './Styling'
import { Annotation } from './Annotation'
import { BlockId } from './BlockId'
import { FlashHighlight } from './FlashHighlight'
import { UniqueBlockIds } from './UniqueBlockIds'
import { PageLink } from './PageLink'
import { CodeBlock } from './CodeBlock'
import { PageLinkStyle } from './PageLinkStyle'
import { InlineMath, MathBlock } from './Math'
import { mergeAttributes, type Extensions } from '@tiptap/core'
import { resolveImageSrc } from './images'
import { translate } from '../shared/i18n'
import type { AppStore } from '../store'

/**
 * Shows workspace images; the doc keeps the relative path, so saving never
 * bakes in a machine-specific address.
 */
const LocalImage = Image.extend<ImageOptions & { store: AppStore | null }>({
  renderHTML({ HTMLAttributes }) {
    const src = String(HTMLAttributes.src ?? '')
    const { store } = this.options
    return [
      'img',
      mergeAttributes(HTMLAttributes, {
        src: store ? resolveImageSrc(store.getState().documents, src) : src,
      }),
    ]
  },
})

/**
 * The block model. StarterKit gives us the primitives; everything that makes it
 * feel like Notion (DOM shape, task lists, images, placeholders) is configured
 * or added here.
 */
export function createEditorExtensions(store: AppStore): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: 'noreferrer', target: '_blank' },
      },
      codeBlock: false, // replaced by CodeBlock (syntax highlighting)
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    LocalImage.configure({ store, inline: false, allowBase64: true }),
    Highlight,
    Styling,
    BlockId,
    UniqueBlockIds,
    PageLink.configure({ store }),
    CodeBlock,
    PageLinkStyle,
    FlashHighlight,
    Annotation,
    InlineMath,
    MathBlock,
    Callout,
    TableKit.configure({ table: { resizable: false } }),
    Placeholder.configure({
      placeholder: ({ node }) => {
        const locale = store.getState().locale
        if (node.type.name === 'heading') return translate(locale, 'editor.placeholderHeading')
        return translate(locale, 'editor.placeholder')
      },
      includeChildren: true,
    }),
  ]
}
