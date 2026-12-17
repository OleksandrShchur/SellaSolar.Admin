import { useRef, type ReactNode } from 'react'
import { motion, useMotionValue, useSpring } from 'framer-motion'
import { springSoft } from './springs'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type MagneticProps = {
  children: ReactNode
  /** Max lean in px from center. */
  strength?: number
  className?: string
  style?: React.CSSProperties
}

/** Subtle lean toward the pointer — desktop only; disabled for reduced motion / touch. */
export default function Magnetic({ children, strength = 10, style }: MagneticProps) {
  const reduced = usePrefersReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const sx = useSpring(x, springSoft)
  const sy = useSpring(y, springSoft)

  if (reduced) {
    return <div style={style}>{children}</div>
  }

  return (
    <motion.div
      ref={ref}
      style={{ x: sx, y: sy, display: 'inline-flex', width: style?.width, ...style }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return
        const el = ref.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        const dx = e.clientX - (rect.left + rect.width / 2)
        const dy = e.clientY - (rect.top + rect.height / 2)
        x.set((dx / (rect.width / 2)) * strength)
        y.set((dy / (rect.height / 2)) * strength)
      }}
      onPointerLeave={() => {
        x.set(0)
        y.set(0)
      }}
    >
      {children}
    </motion.div>
  )
}
