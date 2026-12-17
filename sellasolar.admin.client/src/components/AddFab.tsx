import { Box, Fab, Typography, useMediaQuery, useTheme } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import { motion } from 'framer-motion'
import { bottomNavClearance } from '../layout/bottomNav'
import Magnetic from '../motion/Magnetic'
import { springSnappy } from '../motion/springs'
import { usePrefersReducedMotion } from '../motion/usePrefersReducedMotion'

type AddFabProps = {
  label: string
  onClick: () => void
}

/**
 * Mobile / tablet primary "add" action. Hidden from `lg` up —
 * those breakpoints keep the inline header button instead.
 * Label expands on hover/focus; magnetic lean on desktop pointer.
 */
export default function AddFab({ label, onClick }: AddFabProps) {
  const theme = useTheme()
  const showFab = useMediaQuery(theme.breakpoints.down('lg'))
  const reduced = usePrefersReducedMotion()

  if (!showFab) return null

  return (
    <Box
      sx={{
        position: 'fixed',
        right: { xs: 16, sm: 20 },
        bottom: {
          xs: bottomNavClearance(16),
          md: 24,
        },
        zIndex: (t) => t.zIndex.speedDial,
      }}
    >
      <Magnetic strength={8}>
        <motion.div
          initial="closed"
          animate="closed"
          whileHover={reduced ? undefined : 'open'}
          whileFocus={reduced ? undefined : 'open'}
        >
          <Fab
            color="primary"
            aria-label={label}
            onClick={onClick}
            sx={{
              px: 1.75,
              minHeight: 56,
              borderRadius: 28,
              overflow: 'hidden',
              justifyContent: 'flex-start',
              gap: 0,
            }}
          >
            <AddIcon sx={{ flexShrink: 0 }} />
            <motion.span
              variants={{
                closed: { width: 0, opacity: 0, marginLeft: 0 },
                open: { width: 'auto', opacity: 1, marginLeft: 8 },
              }}
              transition={springSnappy}
              style={{
                display: 'inline-flex',
                overflow: 'hidden',
                whiteSpace: 'nowrap',
              }}
            >
              <Typography component="span" variant="button" fontWeight={700} noWrap>
                {label}
              </Typography>
            </motion.span>
          </Fab>
        </motion.div>
      </Magnetic>
    </Box>
  )
}
