import { useEffect, useRef, useState } from 'react'
import { useSwipe } from '../hooks/useSwipe.js'

const ANIMATION_DURATION = 260

export default function Sheet({ children, onClose, className = '' }) {
  const [entered, setEntered] = useState(false)
  const [closing, setClosing] = useState(false)

  const closingRef = useRef(false)
  const timerRef = useRef(null)

  // Opening animation
  useEffect(() => {
    let secondFrame

    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        setEntered(true)
      })
    })

    return () => {
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
      clearTimeout(timerRef.current)
    }
  }, [])

  // Closing animation
  const closeSheet = () => {
    if (!onClose || closingRef.current) return

    closingRef.current = true
    setClosing(true)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    timerRef.current = setTimeout(() => {
      onClose()
    }, reducedMotion ? 0 : ANIMATION_DURATION)
  }

  // Swipe gesture
  const { dy, handlers } = useSwipe({
    onDown: closeSheet,
    threshold: 70,
  })

  const dragging = dy !== 0 && !closing

  const transform = closing || !entered
    ? 'translateY(100%)'
    : `translateY(${Math.max(0, dy)}px)`

  return (
    <div
      className={`absolute inset-x-0 bottom-0 z-[1000] rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.15)] ${
        dragging
          ? 'transition-none'
          : 'transition-transform duration-[260ms] ease-out motion-reduce:transition-none'
      } ${className}`}
      style={{ transform, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
    >

      {/* Drag handle */}
      <div {...(onClose ? handlers : {})} className="flex cursor-grab select-none justify-center pt-2 pb-3 active:cursor-grabbing">

        <div className="h-1.5 w-10 rounded-full bg-gray-300" />

      </div>

      {/* Close button */}
      {onClose && (
        <button onClick={closeSheet} disabled={closing} className="absolute top-3 right-4 grid h-8 w-8 place-items-center rounded-full bg-gray-100 text-gray-500 transition-colors hover:bg-gray-200 active:scale-95" aria-label="close">
          ✕
        </button>
      )}

      {/* Sheet content */}
      <div className="px-4">
        {children}
      </div>

    </div>
  )
}