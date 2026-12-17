import { useMemo, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { springLayout } from './springs'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type PageTransitionProps = {
  children: ReactNode
  /** Ordered nav paths used to decide forward vs back. */
  navOrder?: string[]
}

function sectionKey(pathname: string) {
  const parts = pathname.split('/').filter(Boolean)
  return parts[0] ? `/${parts[0]}` : '/'
}

function navIndex(pathname: string, order: string[]) {
  const key = sectionKey(pathname)
  const idx = order.findIndex((p) => key === p || pathname.startsWith(p))
  return idx
}

/**
 * Forward → slide in from the right. Back → from the left.
 * Interruptible: a new route cancels the previous exit/enter mid-flight.
 */
export default function PageTransition({ children, navOrder = [] }: PageTransitionProps) {
  const location = useLocation()
  const reduced = usePrefersReducedMotion()
  const prevIndex = useRef(navIndex(location.pathname, navOrder))
  const direction = useMemo(() => {
    const next = navIndex(location.pathname, navOrder)
    const prev = prevIndex.current
    prevIndex.current = next
    if (next < 0 || prev < 0) return 1
    return next >= prev ? 1 : -1
  }, [location.pathname, navOrder])

  if (reduced) {
    return <>{children}</>
  }

  const key = sectionKey(location.pathname)

  return (
    <AnimatePresence mode="popLayout" initial={false} custom={direction}>
      <motion.div
        key={key}
        custom={direction}
        initial={{ opacity: 0, x: direction * 28 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: direction * -22 }}
        transition={springLayout}
        style={{ width: '100%' }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}
