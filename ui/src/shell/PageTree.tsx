import { Fragment, useEffect, useState } from 'react'
import type { JSX } from 'react'
import { findPage, type DocStructure, type PageNode } from '../notes'
import { useApp } from '../store'
import { useT } from '../i18n'
import { ChevronRightIcon, LevelIcon, PageGlyphIcon, PageLevelIcon } from './Icons'

interface OutlineItem {
  level: number
  text: string
  href?: string
}

interface PageRow {
  kind: 'page'
  node: PageNode
  depth: number
  /** Heading level this page hangs under (drives indent + the H chip). */
  anchorLevel?: number
  /** Rendered as an outline entry: no chevron, no nested children. */
  leaf?: boolean
}

interface HeadingRow {
  kind: 'heading'
  item: OutlineItem
  depth: number
  ownerRel: string
  /** Index within the owner's heading list (for scroll-to). */
  index: number
  /** Resolved page this heading links to (a subpage rendered as a heading). */
  pageRel?: string
  pageTitle?: string
  pageIcon?: string
  /** The linked page has headings or children, so its icon can expand it. */
  expandable?: boolean
  /** One level of the linked page's own outline, when expanded. */
  children?: HeadingRow[]
}

type Row = PageRow | HeadingRow

function parentOf(relPath: string): string | null {
  return relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : null
}

interface BuildContext {
  levels: number[]
  pages: PageNode[]
  expanded: Record<string, boolean>
  activeRel: string | null
  liveOutline: OutlineItem[]
  outlines: Record<string, OutlineItem[]>
  structures: Record<string, DocStructure>
}

/** Map each child to the heading it was created under, if any. */
function anchorMap(node: PageNode, structure: DocStructure | undefined): Map<string, number> {
  const result = new Map<string, number>()
  if (!structure) return result

  for (const child of node.children) {
    let anchor = -1
    for (const [href, index] of Object.entries(structure.anchors)) {
      const clean = decodeURIComponent(href).replace(/^\.\//, '').replace(/^\//, '')
      if (clean === child.relPath || `${node.relPath}/${clean}` === child.relPath) {
        anchor = index
        break
      }
    }
    result.set(child.relPath, anchor)
  }
  return result
}

function buildRows(
  nodes: PageNode[],
  depth: number,
  ctx: BuildContext,
  anchorLevel?: number,
): Row[] {
  const rows: Row[] = []

  for (const node of nodes) {
    rows.push({ kind: 'page', node, depth, anchorLevel })

    const isActive = node.relPath === ctx.activeRel
    const structure = ctx.structures[node.relPath]
    const open = ctx.expanded[node.relPath] === true
    if (!open && !isActive) continue

    // Prefer the live editor outline (instant while typing), but fall back to
    // the parsed one so the first paint after launch is already correct.
    const stored = structure?.headings ?? ctx.outlines[node.relPath] ?? []
    // The live outline comes from the editor and carries no link targets, so
    // merge them back in from the parsed structure — otherwise a heading that
    // is a page link is not recognised while its page is open.
    const headings: OutlineItem[] =
      isActive && ctx.liveOutline.length > 0
        ? ctx.liveOutline.map((item, index) => ({
            ...item,
            href: item.href ?? stored[index]?.href,
          }))
        : stored

    // A leaf page shows its outline too, but only children of an expanded
    // page are rendered.
    /**
     * A heading that is only a page link still renders as a heading (clicking
     * scrolls to it); the page it points at is shown by that heading, so it
     * must not appear a second time as a tree row.
     */
    const resolveHref = (href: string): PageNode | undefined => {
      const clean = decodeURIComponent(href).replace(/^\.\//, '')
      // `X.md` may have become the folder `X` when the page got children;
      // resolve it to the folder page instead of treating the link as broken.
      const withoutExt = clean.replace(/\.md$/i, '')
      const direct =
        findPage(ctx.pages, clean) ??
        findPage(ctx.pages, withoutExt) ??
        findPage(ctx.pages, `${clean}.md`) ??
        findPage(ctx.pages, `${node.relPath}/${clean}`) ??
        findPage(ctx.pages, `${node.relPath}/${withoutExt}`) ??
        findPage(ctx.pages, `${node.relPath}/${clean}.md`) ??
        undefined
      if (direct) return direct

      // Stale links (a rename that did not rewrite every target) still name the
      // right file; match on the file name so the page is not listed twice.
      const base = withoutExt.slice(withoutExt.lastIndexOf('/') + 1)
      let byName: PageNode | undefined
      const walk = (nodes: PageNode[]): void => {
        for (const entry of nodes) {
          if (byName) return
          if (entry.relPath === base || entry.relPath.endsWith(`/${base}`)) {
            byName = entry
            return
          }
          walk(entry.children)
        }
      }
      walk(ctx.pages)
      return byName
    }

    /**
     * One level of a linked page's outline.
     *
     * Deliberately one level: expanding a sub-page shows what is inside it, but
     * sub-pages listed there stay collapsed, so the tree cannot unroll itself.
     */
    const nestedHeadings = (page: PageNode): HeadingRow[] => {
      const pageStructure = ctx.structures[page.relPath]
      const pageHeadings = pageStructure?.headings ?? ctx.outlines[page.relPath] ?? []
      return pageHeadings
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => ctx.levels.includes(item.level))
        .map(({ item, index }) => {
          const linked = item.href ? resolveHref(item.href) : undefined
          return {
            kind: 'heading' as const,
            item,
            depth: depth + 1,
            ownerRel: page.relPath,
            index,
            // Nested links can still be opened, but they never expand further:
            // one level is the whole point.
            pageRel: linked?.relPath,
            pageTitle: linked?.title,
            expandable: false,
          }
        })
    }

    /** A linked page can always be expanded; its outline is loaded on demand. */
    const canExpand = (page: PageNode | undefined): boolean => Boolean(page)

    const linkedRow = (item: OutlineItem, index: number): Row => {
      const page = item.href ? resolveHref(item.href) : undefined
      return {
        kind: 'heading',
        item,
        depth,
        ownerRel: node.relPath,
        index,
        pageRel: page?.relPath,
        pageTitle: page?.title,
        expandable: canExpand(page),
        children:
          page && ctx.expanded[page.relPath] === true ? nestedHeadings(page) : undefined,
      }
    }

    if (node.children.length === 0) {
      headings.forEach((item, index) => {
        if (!ctx.levels.includes(item.level)) return
        rows.push(linkedRow(item, index))
      })
      continue
    }

    // A child page that is already shown as a heading row must not appear a
    // second time as a tree row.
    const headingPages = new Set(
      headings
        .map((item) => (item.href ? resolveHref(item.href)?.relPath : undefined))
        .filter((relPath): relPath is string => Boolean(relPath)),
    )
    const treeChildren = node.children.filter((child) => !headingPages.has(child.relPath))

    const anchors = anchorMap(node, structure)
    const byAnchor = new Map<number, PageNode[]>()
    for (const child of treeChildren) {
      const anchor = anchors.get(child.relPath) ?? -1
      const bucket = byAnchor.get(anchor) ?? []
      bucket.push(child)
      byAnchor.set(anchor, bucket)
    }

    if (headings.length === 0) {
      // No outline: list the children straight under the page.
      rows.push(...buildRows(node.children, depth + 1, ctx))
      continue
    }

    // Assign every subpage to the heading it sits under; when that heading's
    // level is hidden, the child falls back to the nearest visible heading
    // above it (or to page level) so it never disappears.
    const nearestVisible: number[] = []
    let lastVisible = -1
    headings.forEach((item, index) => {
      if (ctx.levels.includes(item.level)) lastVisible = index
      nearestVisible[index] = lastVisible
    })

    const grouped = new Map<number, PageNode[]>()
    byAnchor.forEach((children, anchor) => {
      if (anchor < 0) return
      const key = ctx.levels.includes(headings[anchor]?.level ?? 0)
        ? anchor
        : nearestVisible[anchor] ?? -1
      grouped.set(key, [...(grouped.get(key) ?? []), ...children])
    })

    headings.forEach((item, index) => {
      if (!ctx.levels.includes(item.level)) return
      rows.push(linkedRow(item, index))
      const nested = grouped.get(index)
      if (nested) rows.push(...buildRows(nested, depth + 1, ctx, item.level))
    })

    // Children that are not linked from the body stay at page level.
    const loose = byAnchor.get(-1)
    if (loose) rows.push(...buildRows(loose, depth + 1, ctx))
  }

  return rows
}

export function PageTree(): JSX.Element {
  const pages = useApp((s) => s.pages)
  const activeRel = useApp((s) => s.activeRel)
  const expanded = useApp((s) => s.expanded)
  const dragging = useApp((s) => s.dragging)
  const dropTarget = useApp((s) => s.dropTarget)
  const openPage = useApp((s) => s.openPage)
  const toggleExpanded = useApp((s) => s.toggleExpanded)
  const movePage = useApp((s) => s.movePage)
  const setDragging = useApp((s) => s.setDragging)
  const setDropTarget = useApp((s) => s.setDropTarget)
  const createPage = useApp((s) => s.createPage)
  const createSubpage = useApp((s) => s.createSubpage)
  const outline = useApp((s) => s.outline)
  const outlines = useApp((s) => s.outlines)
  const structures = useApp((s) => s.structures)
  const loadOutline = useApp((s) => s.loadOutline)
  const loadStructure = useApp((s) => s.loadStructure)
  const scrollToHeading = useApp((s) => s.scrollToHeading)
  const docVersion = useApp((s) => s.docVersion)
  const levels = useApp((s) => s.outlineLevels)
  const t = useT()
  const { readOnly } = window.api

  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const renamePage = useApp((s) => s.renamePage)
  const trashPage = useApp((s) => s.trashPage)
  const [menu, setMenu] = useState<{ x: number; y: number; node: PageNode } | null>(null)

  const rows = buildRows(pages, 0, {
    levels,
    pages,
    expanded,
    activeRel,
    liveOutline: outline,
    outlines,
    structures,
  })

  // Expanded pages keep their outline (and link map) visible, even when a
  // child page is the one currently open.
  useEffect(() => {
    const targets = new Set<string>()
    for (const [relPath, isOpen] of Object.entries(expanded)) {
      if (isOpen) targets.add(relPath)
    }
    // The open page shows its outline even when it is not expanded, so its
    // structure (the link → heading map) must be loaded too.
    if (activeRel) {
      targets.add(activeRel)
      const parts = activeRel.split('/')
      parts.pop()
      let prefix = ''
      for (const part of parts) {
        prefix = prefix ? `${prefix}/${part}` : part
        targets.add(prefix)
      }
    }

    for (const relPath of targets) {
      void loadOutline(relPath)
      void loadStructure(relPath)
    }
  }, [expanded, activeRel, docVersion, loadOutline, loadStructure])

  const isDescendant = (candidate: string, ancestor: string): boolean =>
    candidate === ancestor || candidate.startsWith(`${ancestor}/`)

  const handleDragOver = (event: React.DragEvent, node: PageNode) => {
    if (!dragging || isDescendant(node.relPath, dragging)) return
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    const offset = event.clientY - rect.top
    const ratio = offset / rect.height
    let position: 'before' | 'after' | 'inside'
    if (node.type === 'folder' && ratio > 0.3 && ratio < 0.7) position = 'inside'
    else position = ratio < 0.5 ? 'before' : 'after'
    setDropTarget({ relPath: node.relPath, position })
  }

  const handleDrop = async (event: React.DragEvent, node: PageNode) => {
    event.preventDefault()
    const target = dropTarget
    setDropTarget(null)
    setDragging(null)
    if (!dragging || !target || target.relPath !== node.relPath) return

    if (target.position === 'inside') {
      await movePage(dragging, node.relPath, 0)
      return
    }

    const parentRel = parentOf(node.relPath)
    const siblings = parentRel ? pages.find((p) => p.relPath === parentRel)?.children ?? [] : pages
    const index = siblings.findIndex((p) => p.relPath === node.relPath)
    await movePage(dragging, parentRel, target.position === 'after' ? index + 1 : index)
  }

  const commitRename = async (node: PageNode) => {
    const next = draft.trim()
    setRenaming(null)
    if (!next || next === node.title) return
    await renamePage(node.relPath, next)
  }

  const renderHeading = (row: HeadingRow): JSX.Element => {
    const isActive = row.ownerRel === activeRel
    const paddingLeft = 8 + row.depth * 14 + 7 + (row.item.level - 1) * 7
    const expandedRow = row.pageRel ? expanded[row.pageRel] === true : false

    return (
      <Fragment key={`h-${row.ownerRel}-${row.index}`}>
        <div
          className={`toc-heading toc-heading--h${Math.min(row.item.level, 4)}`}
          data-level={row.item.level}
          style={{ paddingLeft }}
          title={row.item.text}
          role="button"
          tabIndex={0}
          onClick={() => {
            if (isActive) scrollToHeading(row.index)
            else void openPage(row.ownerRel)
          }}
          onDoubleClick={() => {
            if (row.pageRel) void openPage(row.pageRel)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              if (isActive) scrollToHeading(row.index)
              else void openPage(row.ownerRel)
            }
          }}
        >
          {row.pageRel ? (
            <span
              className="toc-heading__icon"
              data-expanded={expandedRow}
              data-expandable={row.expandable ?? false}
              aria-hidden={!row.expandable}
              onClick={(event) => {
                if (!row.expandable || !row.pageRel) return
                // The icon toggles the sub-page's own outline; the row itself
                // keeps its scroll behaviour.
                event.stopPropagation()
                void loadStructure(row.pageRel)
                toggleExpanded(row.pageRel)
              }}
            >
              <PageLevelIcon level={row.item.level} />
            </span>
          ) : (
            <LevelIcon level={row.item.level} />
          )}
          <span className="toc-heading__text">{row.pageTitle ?? row.item.text}</span>
        </div>
        {(row.children ?? []).map((child) => renderHeading(child))}
      </Fragment>
    )
  }

  return (
    <div className="tree" role="tree">
      {rows.map((row) => {
        if (row.kind === 'heading') return renderHeading(row)

        const { node, depth, anchorLevel: rowAnchorLevel } = row
        const isActive = node.relPath === activeRel
        const isDropTarget = dropTarget?.relPath === node.relPath
        const hasChildren = node.children.length > 0
        return (
          <Fragment key={node.relPath}>
            <div
              role="treeitem"
              data-relpath={node.relPath}
              data-level={rowAnchorLevel ?? undefined}
              aria-selected={isActive}
              className={[
                'treerow',
                isActive ? 'is-active' : '',
                dragging === node.relPath ? 'is-dragging' : '',
                isDropTarget ? `is-drop-${dropTarget?.position}` : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                // Anchored subpages are positioned purely by their heading
                // level: one slot below the heading they hang under.
                paddingLeft: rowAnchorLevel
                  ? 8 + 7 + (rowAnchorLevel - 1) * 7
                  : 8 + depth * 14,
              }}
              draggable={!readOnly && renaming !== node.relPath}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                setDragging(node.relPath)
              }}
              onDragOver={(event) => handleDragOver(event, node)}
              onDragLeave={() => {
                if (dropTarget?.relPath === node.relPath) setDropTarget(null)
              }}
              onDrop={(event) => void handleDrop(event, node)}
              onDragEnd={() => {
                setDragging(null)
                setDropTarget(null)
              }}
              onClick={() => void openPage(node.relPath)}
              onContextMenu={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (readOnly) return
                setMenu({ x: event.clientX, y: event.clientY, node })
              }}
              onDoubleClick={() => {
                if (readOnly) return
                setRenaming(node.relPath)
                setDraft(node.title)
              }}
            >
              <span className="treerow__lead">
                {rowAnchorLevel ? (
                  <span className="treerow__icon">
                    <PageLevelIcon level={rowAnchorLevel} />
                  </span>
                ) : (
                  <span className="treerow__icon">{node.icon ?? <PageGlyphIcon size={15} />}</span>
                )}
                <button
                  className={`treerow__chevron${expanded[node.relPath] ? ' is-open' : ''}${
                    hasChildren && !row.leaf ? '' : ' is-hidden'
                  }`}
                  type="button"
                  tabIndex={-1}
                  aria-label={t('tree.expand')}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggleExpanded(node.relPath)
                  }}
                >
                  <ChevronRightIcon size={12} />
                </button>
              </span>

              {renaming === node.relPath ? (
                <input
                  className="treerow__input"
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={() => void commitRename(node)}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void commitRename(node)
                    if (event.key === 'Escape') setRenaming(null)
                  }}
                />
              ) : (
                <>
                  <span className={`treerow__title${rowAnchorLevel ? ' treerow__title--page' : ''}`}>
                    {node.title}
                  </span>
                </>
              )}

              {!readOnly && (
                <button
                  className="treerow__action"
                  type="button"
                  tabIndex={-1}
                  title={t('tree.newSubpage')}
                  onClick={(event) => {
                    event.stopPropagation()
                    if (event.detail > 1) return
                    void createSubpage(node.relPath)
                  }}
                >
                  +
                </button>
              )}
            </div>
          </Fragment>
        )
      })}

      {menu && (
        <>
          <div className="blockmenu__scrim" onMouseDown={() => setMenu(null)} />
          <div
            className="blockmenu treemenu"
            style={{ left: menu.x, top: menu.y }}
            onMouseDown={(event) => event.preventDefault()}
          >
            <button
              type="button"
              className="blockmenu__item"
              onClick={() => {
                setRenaming(menu.node.relPath)
                setDraft(menu.node.title)
                setMenu(null)
              }}
            >
              {t('tree.rename')}
            </button>
            <button
              type="button"
              className="blockmenu__item"
              onClick={() => {
                void createSubpage(menu.node.relPath)
                setMenu(null)
              }}
            >
              {t('tree.newSubpage')}
            </button>
            <button
              type="button"
              className="blockmenu__item blockmenu__item--danger"
              onClick={() => {
                void trashPage(menu.node.relPath)
                setMenu(null)
              }}
            >
              {t('tree.deletePage')}
            </button>
          </div>
        </>
      )}

      {rows.length === 0 && !readOnly && (
        <button className="tree__empty" type="button" onClick={() => void createPage(null)}>
          {t('tree.createFirst')}
        </button>
      )}
    </div>
  )
}
