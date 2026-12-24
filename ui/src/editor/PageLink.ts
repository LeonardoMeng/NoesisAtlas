import { Node } from '@tiptap/core'
import type { AppStore } from '../store'

/**
 * A sub-page link, as an inline atom.
 *
 * It used to be a `link` mark on the title text, which meant selecting the text
 * and typing replaced it — the mark went away, the heading stayed, and the page
 * became an orphan. As an atom the title cannot be edited piecemeal: renaming
 * happens in the page tree, where every reference is rewritten.
 *
 * Markdown form stays readable and git-friendly: `📄 [Title](path/to/Page.md)`.
 */
export interface PageLinkAttrs {
  relPath: string
  title: string
}

export const PageLink = Node.create<{ store: AppStore | null }>({
  name: 'pageLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return { store: null }
  },

  addAttributes() {
    return {
      relPath: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-rel-path') ?? '',
        renderHTML: (attributes) => ({ 'data-rel-path': attributes.relPath }),
      },
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-title') ?? '',
        renderHTML: (attributes) => ({ 'data-title': attributes.title }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-page-link]' }]
  },

  renderHTML({ node }) {
    return [
      'span',
      {
        'data-page-link': '',
        'data-rel-path': String(node.attrs.relPath),
        'data-title': String(node.attrs.title),
        class: 'nb-pagelink-node',
        title: String(node.attrs.title),
      },
      `📄 ${String(node.attrs.title)}`,
    ]
  },

  renderText({ node }) {
    return `📄 ${String(node.attrs.title)}`
  },

  /**
   * Double-click renames the page in place, the way the page tree does it:
   * the file is renamed, every reference is rewritten, and the atom follows.
   */
  addNodeView() {
    const { store } = this.options
    if (!store) throw new Error('PageLink needs the app store')
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span')
      dom.className = 'nb-pagelink-node'
      dom.contentEditable = 'false'
      dom.dataset.pageLink = ''
      dom.spellcheck = false
      dom.dataset.nv = '1'

      const paint = (attrs: { relPath: string; title: string }): void => {
        dom.dataset.relPath = attrs.relPath
        dom.dataset.title = attrs.title
        dom.title = attrs.title
        dom.textContent = `📄 ${attrs.title}`
      }
      paint(node.attrs as { relPath: string; title: string })

      let editing = false

      const commit = async (value: string): Promise<void> => {
        if (editing) return
        editing = true
        const current = node.attrs as { relPath: string; title: string }
        const title = value.trim()
        try {
          if (title && title !== current.title) {
            const nextRel = await store.getState().renamePage(current.relPath, title)
            const pos = typeof getPos === 'function' ? getPos() : null
            if (typeof pos === 'number') {
              editor.view.dispatch(
                editor.state.tr.setNodeMarkup(pos, undefined, { relPath: nextRel, title }),
              )
            }
          }
        } finally {
          editing = false
          const pos = typeof getPos === 'function' ? (getPos() as number | undefined) : undefined
          const doc = editor.state.doc
          const node = typeof pos === 'number' && pos < doc.content.size ? doc.nodeAt(pos) : null
          paint(
            (node?.attrs as { relPath: string; title: string } | undefined) ?? {
              relPath: current.relPath,
              title,
            },
          )
        }
      }

      const startEditing = (): void => {
        if (editing) return
        const current = node.attrs as { relPath: string; title: string }
        const input = document.createElement('input')
        input.className = 'nb-pagelink-input'
        input.value = current.title
        // Size to the text: a fixed-width input clipped the caret and drew the
        // selection box outside the heading.
        const fit = (): void => {
          input.style.width = `${Math.max(4, input.value.length + 1)}ch`
        }
        fit()
        input.addEventListener('input', fit)
        dom.textContent = ''
        dom.appendChild(input)
        input.focus()
        input.select()

        let settled = false
        const finish = (save: boolean): void => {
          if (settled) return
          settled = true
          const value = input.value
          input.remove()
          if (save) void commit(value)
          else paint(current)
        }

        // While editing, the node view owns its events. ProseMirror never sees
        // them: a mousedown reselected the atom (destroying the input) and a
        // paste replaced the atom with plain text.
        for (const type of [
          'mousedown',
          'pointerdown',
          'mouseup',
          'click',
          'paste',
          'copy',
          'cut',
          'input',
          'beforeinput',
        ] as const) {
          input.addEventListener(type, (event) => event.stopPropagation())
        }

        input.addEventListener('keydown', (event) => {
          // Select-all belongs to the field while it is open; the editor's
          // shortcut would otherwise select the whole document.
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault()
            event.stopPropagation()
            input.select()
            return
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            finish(true)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            finish(false)
          }
        })
        input.addEventListener('blur', () => finish(true))
        input.addEventListener('click', (event) => event.stopPropagation())
        input.addEventListener('dblclick', (event) => event.stopPropagation())
      }

      // Single click opens, double-click renames: the open is delayed just long
      // enough for a second click to cancel it.
      let clickTimer: number | null = null
      const open = (): void => {
        const current = node.attrs as { relPath: string; title: string }
        void store.getState().openPage(decodeURIComponent(current.relPath).replace(/^\.\//, ''))
      }

      dom.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        if (clickTimer !== null) return
        clickTimer = window.setTimeout(() => {
          clickTimer = null
          open()
        }, 230)
      })

      dom.addEventListener('dblclick', (event) => {
        event.preventDefault()
        event.stopPropagation()
        if (clickTimer !== null) {
          window.clearTimeout(clickTimer)
          clickTimer = null
        }
        if (editor.isEditable) startEditing()
      })

      // While the input is open it owns every event: letting ProseMirror see a
      // click reselected the atom and destroyed the node view, and a paste
      // replaced the atom with plain text.
      return {
        dom,
        stopEvent: (event) =>
          editing && event.target instanceof Element && dom.contains(event.target),
      }
    }
  },
})
