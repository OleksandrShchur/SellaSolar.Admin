/** Shared press-shrink styles — spring back via CSS transition. */
export const pressableSx = {
  transition:
    'transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 200ms ease-in-out, border-color 200ms ease-in-out, box-shadow 200ms ease-in-out, color 200ms ease-in-out',
  '&:active:not(.Mui-disabled)': {
    transform: 'scale(0.96)',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
    '&:active:not(.Mui-disabled)': {
      transform: 'none',
    },
  },
} as const

export const pressableIconSx = {
  transition:
    'transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 150ms ease-in-out, color 150ms ease-in-out',
  '&:active:not(.Mui-disabled)': {
    transform: 'scale(0.9)',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'background-color 120ms ease, color 120ms ease',
    '&:active:not(.Mui-disabled)': {
      transform: 'none',
    },
  },
} as const
