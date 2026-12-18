import { AnimatePresence, LayoutGroup, motion, Reorder } from 'framer-motion'
import type { ReactNode } from 'react'
import { springLayout, springSnappy } from './springs'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type AnimatedListProps = {
  children: ReactNode
}

/** Enables shared layout animations for sorting / reordering children. */
export function AnimatedList({ children }: AnimatedListProps) {
  return <LayoutGroup>{children}</LayoutGroup>
}

type AnimatedListItemProps = {
  id: string | number
  children: ReactNode
  style?: React.CSSProperties
}

/** Card/row that moves into place when order changes (animated sorting). */
export function AnimatedListItem({ id, children, style }: AnimatedListItemProps) {
  const reduced = usePrefersReducedMotion()

  if (reduced) {
    return <div style={style}>{children}</div>
  }

  return (
    <motion.div
      layout
      layoutId={String(id)}
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.97 }}
      transition={springLayout}
      style={style}
    >
      {children}
    </motion.div>
  )
}

type AnimatedExitItemProps = {
  id: string | number
  children: ReactNode
}

/** Leave / return animation used by animated undo. */
export function AnimatedExitItem({ id, children }: AnimatedExitItemProps) {
  const reduced = usePrefersReducedMotion()

  if (reduced) {
    return <>{children}</>
  }

  return (
    <motion.div
      key={id}
      layout
      initial={{ opacity: 0, height: 0, scale: 0.96 }}
      animate={{ opacity: 1, height: 'auto', scale: 1 }}
      exit={{ opacity: 0, height: 0, scale: 0.96, marginBottom: 0 }}
      transition={springSnappy}
      style={{ overflow: 'hidden' }}
    >
      {children}
    </motion.div>
  )
}

export { AnimatePresence, Reorder }
