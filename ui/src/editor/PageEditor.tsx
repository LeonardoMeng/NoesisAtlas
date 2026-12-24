import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import { createEditorExtensions } from './extensions'
import { docToMarkdown, markdownToHtml } from './markdown'
import { useAppStore } from '../store-context'
import { setCurrentEditor } from './current'
import { dedupePastedSlice } from './pasteIds'
import { convertPastedMath } from './pasteMath'
import { SelectionMenu, SlashMenu } from './Menus'
import type { DocumentClient } from '../documents'
import type { Node as PMNode } from '@tiptap/pm/model'
import { useT } from '../i18n'

const REMOTE_SRC = /^(?:https?:|data:)/i
const importsInFlight = new Set<string>()

/**
 * Remote images are pulled into `images/` in the background; until the download
 * finishes the node keeps its original URL, so the picture shows immediately.
 */
async function localizeRemoteImages(editor: Editor, documents: DocumentClient): Promise<void> {
  if (!editor.isEditable) return
  const targets: string[] = []
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'image') {
      const src = String(node.attrs.src ?? '')
      if (REMOTE_SRC.test(src) && !importsInFlight.has(src)) targets.push(src)
    }
    return true
  })

  for (const url of targets) {
    importsInFlight.add(url)
    try {
      const relPath = await documents.importImage(url)
      // Re-locate the node: the document may have changed meanwhile.
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'image' && node.attrs.src === url) {
          editor
            .chain()
            .command(({ tr }) => {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: relPath })
              return true
            })
            .run()
        }
        return true
      })
    } catch (error) {
      console.error('[image:import]', error)
    } finally {
      importsInFlight.delete(url)
    }
  }
}

interface OutlineEntry {
  level: number
  text: string
}

interface PageEditorProps {
  relPath: string
  reloadCount: number
  markdown: string
  onChange: (markdown: string) => void
  onBlocks?: (count: number) => void
  onOutline?: (items: OutlineEntry[]) => void
}

/**
 * Outline text of a heading.
 *
 * `textContent` skips leaf nodes, and sub-page links are leaf atoms — without
 * this their outline rows would be blank.
 */
function headingText(node: any): string {
  let text = ''
  node.forEach((child: any) => {
    if (child.type?.name === 'pageLink') text += `📄 ${String(child.attrs?.title ?? '')}`
    else text += child.text ?? ''
  })
  return text.trim()
}

function collectOutline(editor: { state: { doc: { forEach: (fn: (node: any) => void) => void; childCount: number } } }): OutlineEntry[] {
  const items: OutlineEntry[] = []
  editor.state.doc.forEach((node: any) => {
    if (node.type?.name === 'heading') {
      items.push({ level: Number(node.attrs?.level ?? 2), text: headingText(node) })
    }
  })
  return items
}

export function PageEditor({
  relPath,
  reloadCount,
  markdown,
  onChange,
  onBlocks,
  onOutline,
}: PageEditorProps): JSX.Element {
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  const blocksRef = useRef(onBlocks)
  blocksRef.current = onBlocks
  const outlineRef = useRef(onOutline)
  outlineRef.current = onOutline
  const editorRef = useRef<Editor | null>(null)
  const store = useAppStore()
  const { documents } = store.getState()
  const t = useT()

  // The block under the drag handle, for the right-click menu.
  const [hoveredBlock, setHoveredBlock] = useState<{ node: PMNode; pos: number } | null>(null)
  const [blockMenu, setBlockMenu] = useState<{ x: number; y: number } | null>(null)

  /** Paste or drop an image → store it under `images/` and insert a reference. */
  const insertImages = (files: FileList | null | undefined): boolean => {
    const images = Array.from(files ?? []).filter((file) => file.type.startsWith('image/'))
    if (images.length === 0) return false
    void (async () => {
      for (const file of images) {
        try {
          const data = await file.arrayBuffer()
          const relPath = await documents.saveImage(data, file.type || 'image/png')
          editorRef.current?.chain().focus().setImage({ src: relPath }).run()
        } catch (error) {
          console.error('[image]', error)
        }
      }
    })()
    return true
  }

  const editor = useEditor(
    {
      extensions: createEditorExtensions(store),
      editable: !documents.readOnly,
      content: markdownToHtml(markdown),
      editorProps: {
        attributes: { class: 'doc__body nb-editor', spellcheck: 'true' },
        handleClick: (_view, _pos, event) => {
          // Page links handle their own clicks (the node view waits for a
          // possible double-click before navigating).
          const anchor = (event.target as HTMLElement | null)?.closest?.('a')
          const href = anchor?.getAttribute('href') ?? ''
          if (!href || /^[a-z]+:/i.test(href) || !href.endsWith('.md')) return false
          void store.getState().openPage(decodeURIComponent(href).replace(/^\.\//, ''))
          return true
        },
        handlePaste: (_view, event) => insertImages(event.clipboardData?.files),
        transformPasted: (slice, view) =>
          dedupePastedSlice(
            convertPastedMath(slice, view.state.schema),
            view.state.doc,
          ),
        handleDrop: (_view, event) => insertImages((event as DragEvent).dataTransfer?.files),
      },
      onCreate: ({ editor: instance }) => {
        blocksRef.current?.(instance.state.doc.childCount + 1)
        outlineRef.current?.(collectOutline(instance))
        void localizeRemoteImages(instance, documents)
      },
      onUpdate: ({ editor: instance }) => {
        changeRef.current(docToMarkdown(instance.getJSON()))
        blocksRef.current?.(instance.state.doc.childCount + 1)
        outlineRef.current?.(collectOutline(instance))
        void localizeRemoteImages(instance, documents)
      },
    },
    [],
  )

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  /** Resolve the block at a point and open the block menu there. */
  const openBlockMenu = (
    probeX: number,
    probeY: number,
    menuX: number,
    menuY: number,
  ): void => {
    if (!editor) return
    const position = editor.view.posAtCoords({ left: probeX, top: probeY })
    if (!position) return
    const $pos = editor.state.doc.resolve(position.pos)
    let depth = $pos.depth
    while (depth > 1) depth -= 1
    setHoveredBlock({ node: $pos.node(depth), pos: $pos.before(depth) })
    setBlockMenu({ x: menuX, y: menuY })
  }

  // Right-click a block → menu with "delete".
  useEffect(() => {
    const dom = editor?.view.dom
    if (!dom || !editor.isEditable) return
    const onContext = (event: MouseEvent) => {
      event.preventDefault()
      openBlockMenu(event.clientX, event.clientY, event.clientX, event.clientY)
    }
    dom.addEventListener('contextmenu', onContext)
    return () => dom.removeEventListener('contextmenu', onContext)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  // Load a different page into the same editor instance.
  useEffect(() => {
    if (!editor) return
    const html = markdownToHtml(markdown)
    editor.commands.setContent(html, { emitUpdate: false })
    blocksRef.current?.(editor.state.doc.childCount + 1)
    outlineRef.current?.(collectOutline(editor))
    // Re-run when the page changes, or when the document was reloaded from disk.
    // Edits themselves must not clobber the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relPath, reloadCount, editor])

  // Commands triggered from the title bar / shortcuts need the live editor.
  useEffect(() => {
    setCurrentEditor(editor)
    return () => setCurrentEditor(null)
  }, [editor])

  return (
    <>
      <EditorContent editor={editor} />
      {editor?.isEditable && (
        <DragHandle
          editor={editor}
          className="drag-handle-wrap"
          // `left` centres the handle vertically against the hovered block.
          computePositionConfig={{ placement: 'left', strategy: 'absolute' }}
        >
          <div
            className="drag-handle"
            title="拖拽移动区块，右键更多"
            onContextMenu={(event) => {
              event.preventDefault()
              if (!editor) return
              // The handle sits left of the text, so probe slightly to its right.
              const rect = event.currentTarget.getBoundingClientRect()
              openBlockMenu(rect.right + 24, rect.top + rect.height / 2, event.clientX, event.clientY)
            }}
          >
            <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden>
              <circle cx="3" cy="3" r="1.2" />
              <circle cx="7" cy="3" r="1.2" />
              <circle cx="3" cy="8" r="1.2" />
              <circle cx="7" cy="8" r="1.2" />
              <circle cx="3" cy="13" r="1.2" />
              <circle cx="7" cy="13" r="1.2" />
            </svg>
          </div>
        </DragHandle>
      )}
      {blockMenu && hoveredBlock && editor && (
        <div
          className="blockmenu"
          style={{ left: blockMenu.x, top: blockMenu.y }}
          onMouseDown={(event) => event.preventDefault()}
        >
          <button
            type="button"
            className="blockmenu__item"
            onClick={() => {
              const { from, to } = { from: hoveredBlock.pos, to: hoveredBlock.pos + hoveredBlock.node.nodeSize }
              editor.chain().focus().deleteRange({ from, to }).run()
              setBlockMenu(null)
            }}
          >
            {t('editor.block.delete')}
          </button>
          <button
            type="button"
            className="blockmenu__item"
            onClick={() => setBlockMenu(null)}
          >
            {t('editor.block.cancel')}
          </button>
        </div>
      )}
      {blockMenu && (
        <div className="blockmenu__scrim" onMouseDown={() => setBlockMenu(null)} />
      )}
      <SelectionMenu editor={editor} />
      <SlashMenu editor={editor} />
    </>
  )
}
