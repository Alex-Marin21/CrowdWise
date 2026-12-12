import { useRef, useState } from 'react'

// Vertical swipe for touch and mouse. Returns handlers to spread on an element
// and the live drag offset (dy) so the element can follow the finger.
export function useSwipe({ onUp, onDown, threshold = 70 }) {
  const start = useRef(null)
  const [dy, setDy] = useState(0)

  return {
    dy,
    handlers: {
      onPointerDown: (e) => {
        start.current = e.clientY
        e.currentTarget.setPointerCapture?.(e.pointerId)
      },
      onPointerMove: (e) => {
        if (start.current !== null) setDy(e.clientY - start.current)
      },
      onPointerUp: (e) => {
        if (start.current === null) return
        const d = e.clientY - start.current
        start.current = null
        setDy(0)
        if (d < -threshold) onUp?.()
        else if (d > threshold) onDown?.()
      },
      onPointerCancel: () => {
        start.current = null
        setDy(0)
      },
      style: { touchAction: 'none' },
    },
  }
}
