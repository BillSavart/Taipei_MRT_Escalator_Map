import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

/** screen = world × k + (x, y) */
export interface View {
  x: number
  y: number
  k: number
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

interface FitOptions {
  padding?: number
  minK?: number
  maxK?: number
  animate?: boolean
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Mouse / touch pan and zoom for an SVG scene. Dragging only captures the pointer once it has
 * moved a few pixels, so taps and clicks still reach the elements underneath.
 */
export function usePanZoom(ref: RefObject<HTMLElement | null>, minK = 0.25, maxK = 3) {
  const [view, setViewState] = useState<View>({ x: 0, y: 0, k: 1 })
  const viewRef = useRef(view)
  const frame = useRef<number | null>(null)
  /** True while (and right after) the user drags, so a drag doesn't count as a click. */
  const dragged = useRef(false)

  const setView = useCallback((v: View) => {
    viewRef.current = v
    setViewState(v)
  }, [])

  const stopAnimation = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
  }, [])

  const size = useCallback(() => {
    const rect = ref.current?.getBoundingClientRect()
    return { width: rect?.width ?? 0, height: rect?.height ?? 0 }
  }, [ref])

  /**
   * Moves the view so that world point (cx, cy) is at the centre at zoom k. The screen size is read
   * on every frame, so the target stays centred while the element is being resized (mobile sheet).
   */
  const animateTo = useCallback(
    (cx: number, cy: number, k: number, animate = true) => {
      stopAnimation()
      const place = (wx: number, wy: number, zk: number) => {
        const { width, height } = size()
        setView({ k: zk, x: width / 2 - wx * zk, y: height / 2 - wy * zk })
      }
      if (!animate || reducedMotion()) {
        place(cx, cy, k)
        return
      }
      const { width, height } = size()
      const from = viewRef.current
      // Interpolate the world point at the screen centre and log(k), which looks natural.
      const c0 = { x: (width / 2 - from.x) / from.k, y: (height / 2 - from.y) / from.k }
      const start = performance.now()
      const duration = 450
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration)
        const e = 1 - (1 - t) ** 3
        const zk = Math.exp(Math.log(from.k) + (Math.log(k) - Math.log(from.k)) * e)
        place(c0.x + (cx - c0.x) * e, c0.y + (cy - c0.y) * e, zk)
        frame.current = t < 1 ? requestAnimationFrame(step) : null
      }
      frame.current = requestAnimationFrame(step)
    },
    [setView, size, stopAnimation],
  )

  const fitBounds = useCallback(
    (b: Bounds, opts: FitOptions = {}) => {
      const { width, height } = size()
      if (!width || !height) return
      const pad = opts.padding ?? 40
      const k = clamp(
        Math.min((width - 2 * pad) / Math.max(b.maxX - b.minX, 1), (height - 2 * pad) / Math.max(b.maxY - b.minY, 1)),
        opts.minK ?? minK,
        opts.maxK ?? maxK,
      )
      animateTo((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, k, opts.animate ?? true)
    },
    [animateTo, maxK, minK, size],
  )

  const centerOn = useCallback(
    (wx: number, wy: number, k?: number) => {
      animateTo(wx, wy, clamp(k ?? viewRef.current.k, minK, maxK))
    },
    [animateTo, maxK, minK],
  )

  /** Zoom by `factor` keeping the screen point (sx, sy) fixed; defaults to the centre. */
  const zoomAt = useCallback(
    (factor: number, sx?: number, sy?: number, animate = false) => {
      const { width, height } = size()
      const v = viewRef.current
      const px = sx ?? width / 2
      const py = sy ?? height / 2
      const k = clamp(v.k * factor, minK, maxK)
      const f = k / v.k
      const target = { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f }
      if (animate) animateTo((width / 2 - target.x) / k, (height / 2 - target.y) / k, k)
      else {
        stopAnimation()
        setView(target)
      }
    },
    [animateTo, maxK, minK, setView, size, stopAnimation],
  )

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const pointers = new Map<number, { x: number; y: number }>()
    let downAt: { x: number; y: number } | null = null

    const local = (e: { clientX: number; clientY: number }) => {
      const rect = el.getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = local(e)
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      stopAnimation()
      pointers.set(e.pointerId, local(e))
      if (pointers.size === 1) {
        downAt = local(e)
        dragged.current = false
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId)
      if (!prev) return
      const cur = local(e)
      pointers.set(e.pointerId, cur)

      if (pointers.size === 1) {
        if (!dragged.current) {
          if (!downAt || Math.hypot(cur.x - downAt.x, cur.y - downAt.y) < 5) return
          dragged.current = true
          el.setPointerCapture(e.pointerId)
          el.classList.add('is-dragging')
        }
        const v = viewRef.current
        setView({ ...v, x: v.x + cur.x - prev.x, y: v.y + cur.y - prev.y })
      } else if (pointers.size === 2) {
        dragged.current = true
        const other = [...pointers].find(([id]) => id !== e.pointerId)![1]
        const d0 = Math.hypot(prev.x - other.x, prev.y - other.y)
        const d1 = Math.hypot(cur.x - other.x, cur.y - other.y)
        const m0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 }
        const m1 = { x: (cur.x + other.x) / 2, y: (cur.y + other.y) / 2 }
        const v = viewRef.current
        const k = clamp(v.k * (d0 > 0 ? d1 / d0 : 1), minK, maxK)
        const f = k / v.k
        setView({ k, x: m1.x - (m0.x - v.x) * f, y: m1.y - (m0.y - v.y) * f })
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      if (pointers.size === 0) {
        el.classList.remove('is-dragging')
        downAt = null
        // Let the click that follows this pointerup see `dragged`, then reset.
        window.setTimeout(() => {
          dragged.current = false
        }, 0)
      }
    }

    const onDoubleClick = (e: MouseEvent) => {
      const p = local(e)
      zoomAt(e.shiftKey ? 1 / 1.8 : 1.8, p.x, p.y, true)
    }

    // Keep the same world point at the centre when the element is resized.
    let last = el.getBoundingClientRect()
    const resize = new ResizeObserver(() => {
      const now = el.getBoundingClientRect()
      const v = viewRef.current
      setView({ ...v, x: v.x + (now.width - last.width) / 2, y: v.y + (now.height - last.height) / 2 })
      last = now
    })
    resize.observe(el)

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerUp)
    el.addEventListener('dblclick', onDoubleClick)
    return () => {
      resize.disconnect()
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerUp)
      el.removeEventListener('dblclick', onDoubleClick)
    }
  }, [maxK, minK, ref, setView, stopAnimation, zoomAt])

  useEffect(() => stopAnimation, [stopAnimation])

  return { view, fitBounds, centerOn, zoomAt, dragged }
}
