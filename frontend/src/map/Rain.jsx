import { useEffect, useRef } from 'react'

// Rain over the flat map, seen from above: grey light, short drops and rings where they land.
const DROPS = 1 / 3200 // per px² of the screen
const RINGS = 1 / 6000

/** paused = keep the last picture (the 3D map covers this one and has its own rain). */
export default function Rain({ paused }) {
  const ref = useRef(null)

  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const ratio = Math.min(window.devicePixelRatio, 2)
    let frame
    let w = 0
    let h = 0
    let drops = []
    let rings = []

    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * ratio
      canvas.height = h * ratio
      const many = (n, make) => Array.from({ length: Math.round(w * h * n) }, make)
      drops = many(DROPS, () => ({ x: Math.random() * 1.1, y: Math.random(), speed: 0.9 + Math.random() * 0.6, size: 9 + Math.random() * 11 }))
      rings = many(RINGS, () => ({ x: Math.random(), y: Math.random(), age: Math.random(), size: 5 + Math.random() * 6 }))
    }
    const watch = new ResizeObserver(resize)
    watch.observe(canvas)

    let last = performance.now()
    const draw = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, w, h)

      ctx.strokeStyle = 'rgba(255, 255, 255, .75)'
      ctx.lineWidth = 1.4
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (const d of drops) {
        d.y += d.speed * dt
        d.x -= d.speed * dt * 0.12
        if (d.y > 1.03) Object.assign(d, { x: Math.random() * 1.1, y: -0.03 })
        const [x, y] = [d.x * w, d.y * h]
        ctx.moveTo(x, y)
        ctx.lineTo(x + d.size * 0.2, y - d.size)
      }
      ctx.stroke()

      ctx.lineWidth = 1.2
      for (const r of rings) {
        r.age += dt * 1.5
        if (r.age > 1) Object.assign(r, { x: Math.random(), y: Math.random(), age: 0 })
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * (1 - r.age)})`
        ctx.beginPath()
        ctx.ellipse(r.x * w, r.y * h, r.size * r.age, r.size * r.age * 0.8, 0, 0, 7)
        ctx.stroke()
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      watch.disconnect()
    }
  }, [paused])

  return <canvas ref={ref} className="rain" />
}
