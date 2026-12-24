type IconProps = { size?: number; className?: string }

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
})

export function PanelLeftIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2" />
      <path d="M6.2 2.8v10.4" />
    </svg>
  )
}

export function SearchIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="7.2" cy="7.2" r="4.2" />
      <path d="m10.4 10.4 2.8 2.8" />
    </svg>
  )
}

export function InboxIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M2.4 3.6A1.6 1.6 0 0 1 4 2h8a1.6 1.6 0 0 1 1.6 1.6v8.8A1.6 1.6 0 0 1 12 14H4a1.6 1.6 0 0 1-1.6-1.6z" />
      <path d="M2.6 9.4h2.8l.8 1.6h3.6l.8-1.6h2.8" />
    </svg>
  )
}

export function ComposeIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M8.6 2.6H4A1.6 1.6 0 0 0 2.4 4.2v7.8A1.6 1.6 0 0 0 4 13.6h7.8a1.6 1.6 0 0 0 1.6-1.6V7.4" />
      <path d="M11.9 2.3a1.3 1.3 0 0 1 1.8 1.8l-5 5-2.3.5.5-2.3z" />
    </svg>
  )
}

export function HomeIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M2.6 6.6 8 2.4l5.4 4.2v6.2a1.2 1.2 0 0 1-1.2 1.2H3.8a1.2 1.2 0 0 1-1.2-1.2z" />
    </svg>
  )
}

export function CalendarIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="2.4" y="3.4" width="11.2" height="10.2" rx="1.8" />
      <path d="M2.4 6.6h11.2M5.6 2v2.6M10.4 2v2.6" />
    </svg>
  )
}

export function PlusIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  )
}

export function CloseIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="m4.4 4.4 7.2 7.2M11.6 4.4l-7.2 7.2" />
    </svg>
  )
}

export function DotsIcon({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <circle cx="3.2" cy="8" r="1.15" />
      <circle cx="8" cy="8" r="1.15" />
      <circle cx="12.8" cy="8" r="1.15" />
    </svg>
  )
}

export function ShareIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M8 10.4V2.6M5.4 5.2 8 2.6l2.6 2.6" />
      <path d="M3.4 9.2v3a1.4 1.4 0 0 0 1.4 1.4h6.4a1.4 1.4 0 0 0 1.4-1.4v-3" />
    </svg>
  )
}

export function LinkIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M6.6 9.4a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-1 1" />
      <path d="M9.4 6.6a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l1-1" />
    </svg>
  )
}

export function CheckIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="m4 8.3 2.7 2.7L12 5.4" />
    </svg>
  )
}

export function ReviewIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M12.6 8a4.6 4.6 0 1 1-1.5-3.4M11.4 2.2v2.7H8.7" />
    </svg>
  )
}

export function StarIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="m8 2.4 1.7 3.5 3.8.5-2.8 2.7.7 3.8L8 11.1l-3.4 1.8.7-3.8L2.5 6.4l3.8-.5z" />
    </svg>
  )
}

export function GearIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="8" cy="8" r="2.1" />
      <path d="M8 1.9v1.5M8 12.6v1.5M2.7 8h1.5M11.8 8h1.5M4.2 4.2l1.1 1.1M10.7 10.7l1.1 1.1M11.8 4.2l-1.1 1.1M5.3 10.7l-1.1 1.1" />
    </svg>
  )
}

export function PersonIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="8" cy="5.6" r="2.6" />
      <path d="M3.2 13.2a4.8 4.8 0 0 1 9.6 0" />
    </svg>
  )
}

export function ChevronDownIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="m4.6 6.4 3.4 3.4 3.4-3.4" />
    </svg>
  )
}

export function PageGlyphIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className} strokeWidth={1.15}>
      <path d="M3.1 1.7h6l3.9 3.9v8.7H3.1z" />
      <path d="M9.1 1.7v3.9H13" />
    </svg>
  )
}

export function ChevronLeftIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M9.6 3.6 5.2 8l4.4 4.4" />
    </svg>
  )
}

export function ChevronRightIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M6.4 3.6 10.8 8l-4.4 4.4" />
    </svg>
  )
}

export function ClockIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M8 4.8V8l2.2 1.4" />
    </svg>
  )
}

export function ListIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M5.4 3.6h8M5.4 8h8M5.4 12.4h8" />
      <circle cx="2.8" cy="3.6" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="2.8" cy="8" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="2.8" cy="12.4" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function ChatIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M8 2.9c3.1 0 5.6 2.1 5.6 4.8S11.1 12.5 8 12.5c-.6 0-1.2-.1-1.7-.2l-2.4 1.1.3-2.1c-1.1-.9-1.8-2.1-1.8-3.6C2.4 5 4.9 2.9 8 2.9z" />
    </svg>
  )
}

export function SlidersIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M2.6 5h2.2M7.2 5h6.2M2.6 11h6.2M11.8 11h1.6" />
      <circle cx="6" cy="5" r="1.5" />
      <circle cx="10.8" cy="11" r="1.5" />
    </svg>
  )
}

export function ChatPlusIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M13.4 8.2c0 2.8-2.4 5-5.4 5-.6 0-1.2-.1-1.8-.3l-2.4 1.1c-.3.1-.6-.1-.5-.4l.2-1.9c-1-1-1.6-2.2-1.6-3.5 0-2.8 2.4-5 6.1-5 3 0 5.4 2.2 5.4 5z" />
      <path d="M8 5.9v4.4M5.8 8.1h4.4" />
    </svg>
  )
}

export function AgentIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M2.9 5.6h6.6l3.1-1.9v8.2L9.5 10H2.9z" />
      <path d="M5.2 14.1v-2.2M13 11.9l1 1.6M13 5.3l1-1.6" />
      <circle cx="6.2" cy="7.4" r="0.7" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** Noesis mark: the logo's branching growth, reduced to three branches. */
export function NoesisMark({ size = 26, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 26 26"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="0.5" y="0.5" width="25" height="25" rx="7.5" fill="var(--nb-color-text)" />
      <path
        d="M8 18.4C11.4 15.6 8.6 11 10.4 7.6M8 18.4C11.6 15.4 13.2 11 18.2 10.2M8 18.4C11.8 16.4 14.6 17 17.6 18.2"
        stroke="var(--nb-color-bg-secondary)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="8" cy="18.4" r="2.4" fill="var(--nb-color-bg-secondary)" />
      <circle cx="10.4" cy="7.4" r="1.7" fill="var(--nb-color-bg-secondary)" />
      <circle cx="18.4" cy="10.2" r="1.7" fill="var(--nb-color-bg-secondary)" />
      <circle cx="17.8" cy="18.2" r="1.7" fill="var(--nb-color-bg-secondary)" />
    </svg>
  )
}

/** Speech bubble — used for the annotations panel tab. */
export function CommentIcon({ size = 14, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />
    </svg>
  )
}

/**
 * Level markers for the outline.
 *
 * Two shapes share one 16×16 box so headings and page-linked headings line up
 * on the same left edge: a bare level badge, and the same level fused into a
 * page glyph (page as the base, level sitting on it).
 */

export function LevelIcon({ level, size = 16 }: { level: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="0.75"
        y="3.75"
        width="14.5"
        height="8.5"
        rx="2"
        fill="var(--nb-color-field)"
        stroke="var(--nb-color-border-strong)"
        strokeWidth="0.9"
      />
      <text
        x="8"
        y="8.2"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="6.4"
        fontWeight="600"
        letterSpacing="0.1"
        fill="var(--nb-color-text-muted)"
      >
        H{level}
      </text>
    </svg>
  )
}

export function PageLevelIcon({ level, size = 16 }: { level: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {/* page — same silhouette as PageGlyphIcon so the column stays even */}
      <path
        d="M3.1 1.7h6l3.9 3.9v8.7H3.1z"
        fill="var(--nb-color-bg)"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <path d="M9.1 1.7v3.9H13" stroke="currentColor" strokeWidth="1.15" />
      {/* level sits on the page itself */}
      <text
        x="8.1"
        y="10.4"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="5.6"
        fontWeight="600"
        letterSpacing="0.05"
        fill="currentColor"
      >
        H{level}
      </text>
    </svg>
  )
}

/** Open book — the study plugin's mark. */
export function BookOpenIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className} strokeWidth={1.1}>
      <path d="M2.5 3.4h4.2c.8 0 1.3.5 1.3 1.2v8.1c0-.7-.5-1.2-1.3-1.2H2.5z" />
      <path d="M13.5 3.4H9.3c-.8 0-1.3.5-1.3 1.2v8.1c0-.7.5-1.2 1.3-1.2h4.2z" />
    </svg>
  )
}

/** Funnel — the table's filter toggle. */
export function FilterIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className} strokeWidth={1.15}>
      <path d="M2.6 3.4h10.8L9.2 8.6v4.2l-2.4-1.2V8.6z" strokeLinejoin="round" />
    </svg>
  )
}

/** Folder outline — the sidebar's "new folder" action. */
export function FolderIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size)} className={className} strokeWidth={1.1}>
      <path d="M2 4.3c0-.6.4-1 1-1h3l1.3 1.4H13c.6 0 1 .4 1 1v5.8c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1z" />
    </svg>
  )
}
