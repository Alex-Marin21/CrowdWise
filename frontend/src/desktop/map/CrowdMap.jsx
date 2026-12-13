import { useEffect, useMemo, useRef, useState } from 'react'
import { Compass, Minus, Plus, RotateCcw } from 'lucide-react'
import { walkLine } from '../../map/paths.js'
import { useText } from '../text.js'
import { createParkPicture } from './parkPicture.js'
import { createParkScene } from './parkScene.js'
import { HOME, NORTH_UP } from './space.js'
import spots from './spots.json'

const MINUTES = [0, 15, 30, 60]
const LABEL_HEIGHT = { nibiru_arena: 8, central_stage: 8, amusement_park: 8, planet_park: 6, entrance_nw: 6, entrance_se: 6 }

// The route of people leaving a zone starts where the public stands, not on the stage.
const flowLine = (path, byId) => {
  const line = walkLine(path, byId)
  return path[0] === 'nibiru_arena' ? line.slice(1) : line
}

/**
 * states: { zone_id: { count, density, level } }
 * flows: [[zone ids], ...] drawn as moving arrows
 * focus: zones that stay bright (null = all), selected: zone with the column of light
 * notes: { zone_id: text } instead of the percentage
 */
export default function CrowdMap({ hidden, zones, states, flows, focus, selected, notes, raining, onSelect, minutes, onMinutes, timeAt, caption }) {
  const { t, percent } = useText()
  const holder = useRef(null)
  const labels = useRef({})
  const view = useRef(null)
  const paused = useRef(hidden)
  useEffect(() => { paused.current = hidden }, [hidden])
  const [ready, setReady] = useState(null) // null | '3d' | 'picture' | 'failed'
  const [northUp, setNorthUp] = useState(false)
  const byId = useMemo(() => Object.fromEntries(zones.map((z) => [z.id, z])), [zones])

  useEffect(() => {
    if (!zones.length) return
    let alive = true
    let frame
    // a new canvas every time: a closed WebGL canvas cannot be used again
    const canvas = document.createElement('canvas')
    holder.current.append(canvas)
    const start = async () => {
      let v
      try {
        v = await createParkScene(canvas, zones, spots)
      } catch (e) {
        if (!alive) return
        console.warn('3D map not available, using the picture:', e.message)
        try {
          // a canvas that failed as WebGL can still be used for 2D
          v = await createParkPicture(canvas, zones, spots)
        } catch {
          if (alive) setReady('failed')
          return
        }
      }
      if (!alive) return v.dispose()
      view.current = v
      setReady(v.movable ? '3d' : 'picture')
      let last = performance.now()
      const loop = (now) => {
        frame = requestAnimationFrame(loop)
        const dt = Math.min((now - last) / 1000, 0.1)
        last = now
        if (paused.current) return
        v.frame(now / 1000, dt)
        placeLabels(v)
      }
      frame = requestAnimationFrame(loop)
    }
    const placeLabels = (v) => {
      const { clientWidth: w, clientHeight: h } = canvas
      // the buttons over the map come first, labels never go under them
      const origin = canvas.getBoundingClientRect()
      const boxes = [...holder.current.parentElement.querySelectorAll('[data-over]')].map((el) => {
        const r = el.getBoundingClientRect()
        return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }
      })
      const items = Object.values(labels.current).filter(Boolean).sort((a, b) => b.dataset.rank - a.dataset.rank)
      for (const el of items) {
        const z = byId[el.dataset.zone]
        const at = v.project([z.x, z.y], LABEL_HEIGHT[z.id] ?? 3.2)
        const [bw, bh] = [el.offsetWidth, el.offsetHeight]
        const box = at && { x: at[0] - bw / 2, y: at[1] - bh - 6, w: bw, h: bh }
        const out = !box || box.x < 4 || box.y < 4 || box.x + bw > w - 4 || box.y + bh > h - 4
        const covered = !out && boxes.some((b) => box.x < b.x + b.w + 3 && b.x < box.x + bw + 3 && box.y < b.y + b.h + 3 && b.y < box.y + bh + 3)
        el.style.visibility = out || covered ? 'hidden' : 'visible'
        if (out || covered) continue
        boxes.push(box)
        el.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`
      }
    }
    start()
    return () => {
      alive = false
      cancelAnimationFrame(frame)
      view.current?.dispose()
      view.current = null
      canvas.remove()
    }
  }, [zones, byId])

  useEffect(() => { if (states) view.current?.setZones(states, focus) }, [ready, states, focus])
  useEffect(() => { view.current?.setRain(Boolean(raining)) }, [ready, raining])
  const flowKey = JSON.stringify(flows ?? [])
  useEffect(() => { view.current?.setFlows(JSON.parse(flowKey).map((p) => flowLine(p, byId))) }, [ready, flowKey, byId])
  const level = selected && states?.[selected]?.level
  useEffect(() => { view.current?.setBeam(byId[selected] ?? null, level) }, [ready, selected, level, byId])

  const turn = (up) => {
    setNorthUp(up)
    view.current?.flyTo(up ? NORTH_UP : HOME)
  }

  return (
    <section className="stage" hidden={hidden} aria-label={t('cc.nav.map')}>
      <div ref={holder} className="stage-canvas" />
      {ready === null && <p className="stage-wait">{t('cc.map.loading')}</p>}
      {ready === 'failed' && <p className="stage-wait">{t('cc.map.failed')}</p>}

      {ready && states && zones.map((z) => {
        const s = states[z.id]
        if (!s) return null
        const rank = (z.id === selected ? 10 : 0) + (focus?.includes(z.id) ? 5 : 0) + (notes?.[z.id] ? 4 : 0) + s.density
        return (
          <button
            key={z.id}
            ref={(el) => { labels.current[z.id] = el }}
            data-zone={z.id}
            data-rank={rank}
            className={`tag is-${s.level}`}
            aria-pressed={z.id === selected}
            onClick={() => onSelect?.(z.id)}
          >
            <span>{t(`zones.${z.id}`)}</span>
            <b>{notes?.[z.id] ?? percent(s.density)}</b>
          </button>
        )
      })}

      {onMinutes && (
        <div className="stage-time" data-over role="group" aria-label={t('cc.map.when')}>
          {MINUTES.map((m) => (
            <button key={m} aria-pressed={m === minutes} onClick={() => onMinutes(m)}>
              {m ? t('cc.in_min', { n: m }) : t('time.now')}
              <small>{timeAt?.(m)}</small>
            </button>
          ))}
        </div>
      )}
      {caption && <p className="stage-caption" data-over>{caption}</p>}

      {ready === '3d' && (
        <div className="stage-tools" data-over>
          <button onClick={() => view.current.zoom(0.72)} aria-label={t('cc.map.zoom_in')} title={t('cc.map.zoom_in')}><Plus size={18} /></button>
          <button onClick={() => view.current.zoom(1.38)} aria-label={t('cc.map.zoom_out')} title={t('cc.map.zoom_out')}><Minus size={18} /></button>
          <button onClick={() => turn(!northUp)} aria-pressed={northUp} aria-label={t('cc.map.north')} title={t('cc.map.north')}><Compass size={18} /></button>
          <button onClick={() => turn(northUp)} aria-label={t('cc.map.reset')} title={t('cc.map.reset')}><RotateCcw size={17} /></button>
        </div>
      )}
      <div className="stage-legend" data-over>
        <span className="is-low">{t('cc.level.low')}</span>
        <span className="is-medium">{t('cc.level.medium')}</span>
        <span className="is-high">{t('cc.level.high')}</span>
        <em>{t(ready === 'picture' ? 'cc.map.dot_picture' : 'cc.map.dot')}</em>
      </div>
    </section>
  )
}
