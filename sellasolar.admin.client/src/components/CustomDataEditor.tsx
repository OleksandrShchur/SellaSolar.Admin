import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  IconButton,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import { AnimatePresence, Reorder, useDragControls } from 'framer-motion'
import type { CustomData } from '../api/types'
import { brandColors, nestedCardPad } from '../theme'
import { springLayout } from '../motion/springs'
import { usePrefersReducedMotion } from '../motion/usePrefersReducedMotion'

export type CustomDataRow = CustomData

export const emptyCustomDataRow = (): CustomDataRow => ({ key: '', value: '' })

/** True when every row has non-empty trimmed key and value (or there are no rows). */
export const isCustomDataValid = (rows: CustomDataRow[]) =>
  rows.every((row) => row.key.trim().length > 0 && row.value.trim().length > 0)

export const normalizeCustomData = (rows: CustomDataRow[]): CustomDataRow[] =>
  rows.map((row) => ({ key: row.key.trim(), value: row.value.trim() }))

const INVALID_ROW_MESSAGE = 'Заповніть ключ і значення або видаліть рядок'

type RowWithId = CustomDataRow & { _id: string }

type CustomDataEditorProps = {
  rows: CustomDataRow[]
  onChange: (rows: CustomDataRow[]) => void
  /** When true, highlight incomplete rows. */
  showErrors?: boolean
  disabled?: boolean
}

function stripIds(rows: RowWithId[]): CustomDataRow[] {
  return rows.map(({ key, value }) => ({ key, value }))
}

function DragRow({
  row,
  index,
  showErrors,
  disabled,
  onUpdate,
  onRemove,
}: {
  row: RowWithId
  index: number
  showErrors: boolean
  disabled: boolean
  onUpdate: (index: number, patch: Partial<CustomDataRow>) => void
  onRemove: (index: number) => void
}) {
  const controls = useDragControls()
  const reduced = usePrefersReducedMotion()
  const keyEmpty = row.key.trim().length === 0
  const valueEmpty = row.value.trim().length === 0
  const rowInvalid = showErrors && (keyEmpty || valueEmpty)

  return (
    <Reorder.Item
      value={row}
      id={row._id}
      dragListener={false}
      dragControls={controls}
      as="div"
      transition={springLayout}
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -24, scale: 0.96, height: 0, marginBottom: 0 }}
      style={{ listStyle: 'none', originY: 0 }}
      whileDrag={reduced ? undefined : { scale: 1.02, boxShadow: `0 8px 24px -12px ${brandColors.softShadow}`, zIndex: 2 }}
    >
      <Box
        sx={{
          p: nestedCardPad,
          borderRadius: 2,
          bgcolor: brandColors.morningBg,
          border: `1px solid ${rowInvalid ? brandColors.secondary : brandColors.border}`,
          mb: 1.5,
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          alignItems={{ xs: 'stretch', sm: 'flex-start' }}
        >
          {!disabled && (
            <Box
              onPointerDown={(e) => controls.start(e)}
              sx={{
                display: 'flex',
                alignItems: 'center',
                cursor: 'grab',
                color: 'text.secondary',
                pt: { sm: 1 },
                touchAction: 'none',
                '&:active': { cursor: 'grabbing' },
              }}
              aria-label="Перетягнути рядок"
            >
              <DragIndicatorIcon fontSize="small" />
            </Box>
          )}
          <TextField
            label="Ключ"
            required
            fullWidth
            value={row.key}
            onChange={(e) => onUpdate(index, { key: e.target.value })}
            disabled={disabled}
            error={showErrors && keyEmpty}
            helperText={showErrors && keyEmpty ? INVALID_ROW_MESSAGE : undefined}
            sx={{ bgcolor: brandColors.cream }}
          />
          <TextField
            label="Значення"
            required
            fullWidth
            value={row.value}
            onChange={(e) => onUpdate(index, { value: e.target.value })}
            disabled={disabled}
            error={showErrors && valueEmpty}
            helperText={
              showErrors && valueEmpty && !keyEmpty ? INVALID_ROW_MESSAGE : undefined
            }
            sx={{ bgcolor: brandColors.cream }}
          />
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              pt: { sm: rowInvalid ? 0.5 : 0.75 },
              alignSelf: { xs: 'flex-end', sm: 'flex-start' },
            }}
          >
            <IconButton
              aria-label="Видалити рядок"
              onClick={() => onRemove(index)}
              disabled={disabled}
              size="small"
            >
              <DeleteOutlineIcon />
            </IconButton>
          </Box>
        </Stack>
      </Box>
    </Reorder.Item>
  )
}

export default function CustomDataEditor({
  rows,
  onChange,
  showErrors = false,
  disabled = false,
}: CustomDataEditorProps) {
  const idSeq = useRef(0)
  const makeId = () => {
    idSeq.current += 1
    return `cd-${idSeq.current}`
  }

  const [internal, setInternal] = useState<RowWithId[]>(() =>
    rows.map((row) => ({ ...row, _id: makeId() })),
  )
  const [undo, setUndo] = useState<{ row: RowWithId; index: number } | null>(null)

  // Sync from parent when length/content changes externally (e.g. form reset).
  const rowsSignature = useMemo(
    () => rows.map((r) => `${r.key}\0${r.value}`).join('\n'),
    [rows],
  )
  const lastSig = useRef(rowsSignature)
  useEffect(() => {
    if (rowsSignature === lastSig.current) return
    lastSig.current = rowsSignature
    setInternal(rows.map((row) => ({ ...row, _id: makeId() })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsSignature])

  const commit = (next: RowWithId[]) => {
    setInternal(next)
    const stripped = stripIds(next)
    lastSig.current = stripped.map((r) => `${r.key}\0${r.value}`).join('\n')
    onChange(stripped)
  }

  const updateRow = (index: number, patch: Partial<CustomDataRow>) => {
    commit(internal.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  const removeRow = (index: number) => {
    const row = internal[index]
    if (!row) return
    setUndo({ row, index })
    commit(internal.filter((_, i) => i !== index))
  }

  const undoRemove = () => {
    if (!undo) return
    const next = [...internal]
    next.splice(Math.min(undo.index, next.length), 0, undo.row)
    commit(next)
    setUndo(null)
  }

  const addRow = () => {
    commit([...internal, { ...emptyCustomDataRow(), _id: makeId() }])
  }

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2" fontWeight={700}>
        Додаткові дані
      </Typography>

      {internal.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Немає рядків. Додайте пару ключ–значення за потреби.
        </Typography>
      ) : (
        <Reorder.Group
          as="div"
          axis="y"
          values={internal}
          onReorder={(next) => {
            if (disabled) return
            commit(next)
          }}
          style={{ margin: 0, padding: 0 }}
        >
          <AnimatePresence initial={false}>
            {internal.map((row, index) => (
              <DragRow
                key={row._id}
                row={row}
                index={index}
                showErrors={showErrors}
                disabled={disabled}
                onUpdate={updateRow}
                onRemove={removeRow}
              />
            ))}
          </AnimatePresence>
        </Reorder.Group>
      )}

      <Box>
        <Button
          variant="outlined"
          color="inherit"
          size="small"
          startIcon={<AddIcon />}
          onClick={addRow}
          disabled={disabled}
        >
          Додати рядок
        </Button>
      </Box>

      <Snackbar
        open={Boolean(undo)}
        autoHideDuration={5000}
        onClose={(_, reason) => {
          if (reason === 'clickaway') return
          setUndo(null)
        }}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          severity="info"
          variant="outlined"
          onClose={() => setUndo(null)}
          sx={{
            width: '100%',
            alignItems: 'center',
            bgcolor: '#E8F1FE',
            borderColor: 'rgba(47, 111, 237, 0.28)',
            color: 'text.primary',
            boxShadow: 2,
            '& .MuiAlert-icon': { color: 'info.dark' },
            '& .MuiAlert-action': { pt: 0, alignItems: 'center' },
          }}
          action={
            <Button
              color="primary"
              size="small"
              variant="text"
              onClick={undoRemove}
              sx={{ fontWeight: 700 }}
            >
              Скасувати
            </Button>
          }
        >
          Рядок видалено
        </Alert>
      </Snackbar>
    </Stack>
  )
}
