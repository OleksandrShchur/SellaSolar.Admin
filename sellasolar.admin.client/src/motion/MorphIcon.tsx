import { Box } from '@mui/material'
import { AnimatePresence, motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { springSnappy } from './springs'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type MorphIconProps = {
  /** Stable key per icon state — swaps morph when this changes. */
  stateKey: string
  children: ReactNode
  size?: number
}

/** Crossfades + scales one icon into the next. */
export default function MorphIcon({ stateKey, children, size = 24 }: MorphIconProps) {
  const reduced = usePrefersReducedMotion()

  if (reduced) {
    return (
      <Box sx={{ width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </Box>
    )
  }

  return (
    <Box
      sx={{
        position: 'relative',
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
      }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={stateKey}
          initial={{ opacity: 0, scale: 0.55, rotate: -12 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.55, rotate: 12 }}
          transition={springSnappy}
          style={{
            position: 'absolute',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </Box>
  )
}
