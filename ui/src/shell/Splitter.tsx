import { useRef } from 'react'
import type { JSX, PointerEvent as ReactPointerEvent } from 'react'

interface SplitterProps {
  /** Current size of the pane this splitter resizes. */
  value: number
  min: number
  max: number
  /** True when the pane sits to the right of the splitter (drag left = bigger). */
  invert?: boolean
  label: string
  onChange: (next: number) => void
  onReset?: () => void
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round(value)))

const STEP = 16

/**
 * Vertical drag handle between two panes.
 *
 * Pointer capture keeps the drag alive even when the cursor leaves the handle,
 * which is what makes it feel like a real split view.
 */
export function Splitter({
  value,
  min,
  max,
  invert = false,
  label,
  onChange,
  onReset,
}: SplitterProps): JSX.Element {
  const drag = useRef<{ startX: number; startValue: number } | null>(null)

  const handleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { startX: event.clientX, startValue: value }
    document.body.classList.add('is-resizing')
  }

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    const delta = event.clientX - drag.current.startX
    onChange(clamp(drag.current.startValue + (invert ? -delta : delta), min, max))
  }

  const handleUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current = null
    document.body.classList.remove('is-resizing')
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const sign = invert ? -1 : 1
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          onChange(clamp(value - STEP * sign, min, max))
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          onChange(clamp(value + STEP * sign, min, max))
        }
      }}
    />
  )
}
