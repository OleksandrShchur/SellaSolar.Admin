import { useCallback, useState, type ReactNode } from 'react'
import { Box, type BoxProps } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { brandColors } from '../theme'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type SpotlightSurfaceProps = BoxProps & {
  children: ReactNode
  /** Spotlight radius in px. */
  radius?: number
  intensity?: number
}

/** Lights the exact spot under the mouse on a surface. */
export default function SpotlightSurface({
  children,
  radius = 220,
  intensity = 0.14,
  sx,
  ...rest
}: SpotlightSurfaceProps) {
  const reduced = usePrefersReducedMotion()
  const [pos, setPos] = useState<{ x: number; y: number; on: boolean }>({
    x: 0,
    y: 0,
    on: false,
  })

  const onMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (reduced) return
      const rect = e.currentTarget.getBoundingClientRect()
      setPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        on: true,
      })
    },
    [reduced],
  )

  return (
    <Box
      {...rest}
      onMouseMove={onMove}
      onMouseLeave={() => setPos((p) => ({ ...p, on: false }))}
      sx={[
        {
          position: 'relative',
          overflow: 'hidden',
          '&::before': reduced
            ? undefined
            : {
                content: '""',
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                opacity: pos.on ? 1 : 0,
                transition: 'opacity 180ms ease',
                background: `radial-gradient(${radius}px circle at ${pos.x}px ${pos.y}px, ${alpha(
                  brandColors.primary,
                  intensity,
                )}, transparent 70%)`,
                zIndex: 0,
              },
          '& > *': { position: 'relative', zIndex: 1 },
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      {children}
    </Box>
  )
}
