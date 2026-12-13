import { useRef } from 'react'

const HOLD_MS = 800

// Button props: a normal click calls onClick, holding it down calls onHold instead.
export function useHold(onHold, onClick) {
  const timer = useRef(null)
  const held = useRef(false)
  const stop = () => clearTimeout(timer.current)

  return {
    onPointerDown: () => {
      held.current = false
      stop()
      timer.current = setTimeout(() => {
        held.current = true
        onHold?.()
      }, HOLD_MS)
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e) => e.preventDefault(), // long press menu on phones
    onClick: () => {
      if (!held.current) onClick?.()
      held.current = false
    },
  }
}
