import { useSwipe } from '../hooks/useSwipe.js'

// White bottom card with a drag handle. Swipe the handle down to close.
export default function Sheet({ children, onClose, className = '' }) {
  const { dy, handlers } = useSwipe({ onDown: onClose })
  return (
    <div
      className={`sheet-in absolute inset-x-0 bottom-0 z-[1000] rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.15)] ${className}`}
      style={{ transform: dy > 0 ? `translateY(${dy}px)` : undefined, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
    >
      <div {...handlers} className="flex cursor-grab justify-center pt-2 pb-3">
        <div className="h-1.5 w-10 rounded-full bg-gray-300" />
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-3 right-4 grid h-8 w-8 place-items-center rounded-full bg-gray-100 text-gray-500"
          aria-label="close"
        >
          ✕
        </button>
      )}
      <div className="px-4">{children}</div>
    </div>
  )
}
