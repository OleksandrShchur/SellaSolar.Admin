import { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type AnimatedNumberProps = {
  value: number
  durationMs?: number
  format?: (n: number) => string
}

/**
 * Counts from the previous value up/down to the new one.
 * Instant when reduced-motion is preferred; interrupts mid-flight on new values.
 */
export default function AnimatedNumber({
  value,
  durationMs = 520,
  format = (n) => String(Math.round(n)),
}: AnimatedNumberProps) {
  const reduced = usePrefersReducedMotion()
  const [display, setDisplay] = useState(value)
  const displayRef = useRef(value)
  const frameRef = useRef<number | null>(null)

  useEffect(() => {
    if (reduced) {
      displayRef.current = value
      setDisplay(value)
      return
    }

    if (value === displayRef.current) return

    const from = displayRef.current
    const start = performance.now()

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - t) ** 3
      const next = from + (value - from) * eased
      displayRef.current = next
      setDisplay(next)
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick)
      } else {
        displayRef.current = value
        setDisplay(value)
      }
    }

    if (frameRef.current != null) cancelAnimationFrame(frameRef.current)
    frameRef.current = requestAnimationFrame(tick)

    return () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current)
    }
  }, [value, durationMs, reduced])

  return <>{format(display)}</>
}
