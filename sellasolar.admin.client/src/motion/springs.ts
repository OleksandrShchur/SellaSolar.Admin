import type { Transition } from 'framer-motion'

/** Snappy spring — button press, small UI chrome. Interruptible by default. */
export const springSnappy: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 28,
  mass: 0.7,
}

/** Layout spring — cards, rows, tab panels sliding into place. */
export const springLayout: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 34,
  mass: 0.85,
}

/** Soft spring — magnetic lean, spotlight follow. */
export const springSoft: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 22,
  mass: 0.9,
}

export const tweenFast: Transition = {
  type: 'tween',
  duration: 0.18,
  ease: [0.22, 1, 0.36, 1],
}
