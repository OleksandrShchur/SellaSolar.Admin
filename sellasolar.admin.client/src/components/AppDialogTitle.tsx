import type { ReactNode } from 'react'
import CloseIcon from '@mui/icons-material/Close'
import { DialogTitle, IconButton, type DialogTitleProps } from '@mui/material'

type Props = Omit<DialogTitleProps, 'children'> & {
  children: ReactNode
  onClose: () => void
  closeDisabled?: boolean
}

export default function AppDialogTitle({
  children,
  onClose,
  closeDisabled = false,
  sx,
  ...props
}: Props) {
  return (
    <DialogTitle
      {...props}
      sx={[
        {
          position: 'relative',
          pr: 7,
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      {children}
      <IconButton
        aria-label="Закрити"
        onClick={onClose}
        disabled={closeDisabled}
        size="small"
        sx={{
          position: 'absolute',
          right: 12,
          top: '50%',
          transform: 'translateY(-50%)',
          color: 'text.secondary',
        }}
      >
        <CloseIcon />
      </IconButton>
    </DialogTitle>
  )
}
