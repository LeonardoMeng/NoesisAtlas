/**
 * English messages — the source of truth for message keys.
 * Every other locale must provide exactly these keys (`satisfies` enforces it).
 */
export const en = {
  // ---- app chrome -------------------------------------------------------
  'app.name': 'NoesisAtlas',
  'titlebar.toggleSidebar': 'Toggle sidebar',
  'titlebar.newPage': 'New page',
  'titlebar.back': 'Back',
  'titlebar.forward': 'Forward',
  'titlebar.newTab': 'New tab',
  'titlebar.closeTab': 'Close tab',

  // ---- sidebar ----------------------------------------------------------
  'sidebar.search': 'Search or ask',
  'sidebar.home': 'Home',
  'sidebar.private': 'Private',
  'sidebar.empty': 'This workspace is empty — press ⌘N to create a page.',

  // ---- page tree --------------------------------------------------------
  'tree.rename': 'Rename',
  'tree.newPage': 'New page',
  'tree.newFolder': 'New folder',
  'tree.newSubpage': 'New subpage',
  'tree.deletePage': 'Delete page',
  'tree.expand': 'Expand',
  'tree.createFirst': 'Create your first page',

  // ---- page header ------------------------------------------------------
  'page.editedJustNow': 'Edited just now',
  'page.editedMinutes': 'Edited {n}m ago',
  'page.editedHours': 'Edited {n}h ago',
  'page.editedDays': 'Edited {n}d ago',
  'page.saving': 'Saving…',
  'page.favorite': 'Favorite',
  'page.more': 'More',
  'page.empty.title': 'No page is open',
  'page.empty.new': 'New page',
  'page.empty.open': 'Open folder',

  // ---- banners ----------------------------------------------------------
  'banner.draft': 'This page has an unsaved draft (the app quit unexpectedly)',
  'banner.restoreDraft': 'Restore draft',
  'banner.discard': 'Discard',
  'banner.external': 'This page was changed on disk',
  'banner.loadDisk': 'Load disk version',
  'banner.keepMine': 'Keep my edits',

  // ---- overflow menu ----------------------------------------------------
  'menu.appearance': 'Appearance & layout',
  'menu.versionHistory': 'Version history',
  'menu.outline': 'Table of contents',
  'menu.fontSize': 'Text size',
  'menu.outlineLevels': 'Outline levels',
  'menu.language': 'Language',
  'size.small': 'Small',
  'size.default': 'Default',
  'size.large': 'Large',

  // ---- right rail -------------------------------------------------------
  'rail.close': 'Close panel',
  'rail.resizeSidebar': 'Resize sidebar',
  'rail.resizeRail': 'Resize panel',
  'menu.rightRail': 'Right panel',

  // ---- right-rail panels ------------------------------------------------
  'panel.annotations.title': 'Annotations',
  'panel.annotations.empty': 'No annotations on this page yet. Select a block and press ⌘⇧M.',
  'panel.annotations.count': '{n} annotation(s)',
  'panel.annotations.orphan': 'anchor missing',
  'panel.annotations.reanchor': 'Attach to block above',
  'panel.annotations.delete': 'Delete annotation',

  // ---- outline column ---------------------------------------------------
  'toc.title': 'On this page',
  'toc.collapse': 'Hide outline',
  'toc.noPage': 'No page open',
  'toc.empty': 'Add H1–H3 headings and they will show up here.',

  // ---- version history --------------------------------------------------
  'history.title': 'Version history',
  'history.close': 'Close',
  'history.empty': 'No versions yet. Old content shows up here after you edit.',
  'history.restore': 'Restore this version',

  // ---- search palette ---------------------------------------------------
  'search.placeholder': 'Search pages…',
  'search.empty': 'No matching pages',
  'search.escape': 'esc',

  // ---- keyboard settings ------------------------------------------------
  'settings.title': 'Keyboard shortcuts',
  'settings.subtitle': 'Click a key to rebind. A modifier (⌘ / ⌃ / ⌥) is required.',
  'settings.reset': 'Restore defaults',
  'settings.done': 'Done',
  'settings.recording': 'Press keys…',
  'settings.errorModifier': 'Shortcuts need at least one modifier (⌘ / ⌃ / ⌥)',
  'settings.errorConflict': 'Already used by “{name}” — change that one first',

  // ---- commands (menus + settings share these) --------------------------
  'command.newPage': 'New page',
  'command.newSubpage': 'New subpage',
  'command.newTab': 'New tab',
  'command.closeTab': 'Close tab',
  'command.openWorkspace': 'Open folder…',
  'command.search': 'Search pages',
  'command.toggleSidebar': 'Show/hide sidebar',
  'command.toggleOutline': 'Show/hide outline',
  'command.toggleRail': 'Show/hide right panel',
  'command.insertAnnotation': 'Insert annotation',
  'editor.slash.annotation': 'Annotation',
  'editor.slash.annotationHint': 'Explain this block in a collapsible note',
  'command.settings': 'Keyboard shortcuts…',

  // ---- inline styles ----------------------------------------------------
  'style.mark': 'Highlight (red on yellow)',
  'style.note': 'Note (blue)',
  'style.done': 'Done (green)',
  'style.muted': 'Muted (grey)',
  'style.sample': 'Highlight text',

  // ---- editor -----------------------------------------------------------
  'editor.placeholder': "Type '/' for blocks",
  'editor.placeholderHeading': 'Heading',
  'editor.linkPrompt': 'Paste a link and press Enter',
  'editor.slash.group': 'Basic blocks',
  'editor.slash.text': 'Text',
  'editor.slash.textHint': 'Just start writing',
  'editor.slash.h1': 'Heading 1',
  'editor.slash.h1Hint': 'Big section heading',
  'editor.slash.h2': 'Heading 2',
  'editor.slash.h2Hint': 'Medium section heading',
  'editor.slash.h3': 'Heading 3',
  'editor.slash.h3Hint': 'Small section heading',
  'editor.slash.bullet': 'Bulleted list',
  'editor.slash.bulletHint': 'Simple list with dots',
  'editor.slash.ordered': 'Numbered list',
  'editor.slash.orderedHint': 'List with numbers',
  'editor.slash.task': 'To-do list',
  'editor.slash.taskHint': 'Track tasks with checkboxes',
  'editor.slash.quote': 'Quote',
  'editor.slash.quoteHint': 'Capture a quote',
  'editor.slash.callout': 'Callout',
  'editor.slash.calloutHint': 'Box with an icon',
  'editor.slash.code': 'Code block',
  'editor.slash.codeHint': 'Monospaced code',
  'editor.slash.page': 'Page',
  'editor.slash.pageHint': 'Create a subpage',
  'editor.slash.styleHint': 'Insert a styled paragraph',
  'editor.slash.divider': 'Divider',
  'editor.slash.dividerHint': 'Horizontal rule',
  'editor.bold': 'Bold ⌘B',
  'editor.italic': 'Italic ⌘I',
  'editor.underline': 'Underline ⌘U',
  'editor.strike': 'Strikethrough',
  'editor.code': 'Inline code',
  'editor.link': 'Link',
  'editor.math.edit': 'Click to edit the formula',
  'editor.math.inline': 'Inline formula',
  'editor.slash.math': 'Formula',
  'editor.slash.mathHint': 'Block formula ($$…$$)',
  'editor.block.delete': 'Delete block',
  'editor.block.cancel': 'Cancel',

  'native.about': 'About {name}',
  'native.hide': 'Hide',
  'native.hideOthers': 'Hide Others',
  'native.unhide': 'Show All',
  'native.quit': 'Quit',
  'native.file': 'File',
  'native.edit': 'Edit',
  'native.view': 'View',
  'native.window': 'Window',
  'native.closeWindow': 'Close window',
  'native.actualSize': 'Actual Size',
  'native.zoomIn': 'Zoom In',
  'native.zoomOut': 'Zoom Out',
  'native.fullscreen': 'Toggle Full Screen',
  'native.language': 'Language',
  'native.openDialogTitle': 'Open notes folder',
} as const

export type MessageKey = keyof typeof en
