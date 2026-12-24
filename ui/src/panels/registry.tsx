import type { PanelDefinition } from './types'
import { CommentIcon } from '../shell/Icons'
import { AnnotationsPanel } from './AnnotationsPanel'

/**
 * Panels available in the right rail.
 *
 * Keep this a plain data array: the rail renders whatever is registered, and
 * nothing in the shell should branch on a panel id.
 */
export const PANELS: PanelDefinition[] = [
  {
    id: 'annotations',
    titleKey: 'panel.annotations.title',
    icon: <CommentIcon />,
    requires: ['workspace:read'],
    Component: AnnotationsPanel,
  },
]
