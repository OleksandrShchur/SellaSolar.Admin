import { useEffect, useRef, useState } from 'react'
import { IconButton, InputAdornment, TextField, type TextFieldProps } from '@mui/material'
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined'
import { formatDate } from '../utils/labels'

type Props = Omit<TextFieldProps, 'type' | 'value' | 'onChange'> & {
  value: string
  onChange: (value: string) => void
}

const parseDateInput = (input: string): string | null => {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(input.trim())
  if (!match) return null

  const day = Number(match[1])
  const month = Number(match[2])
  const year = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null

  return `${match[3]}-${match[2]}-${match[1]}`
}

export default function DateField({ value, onChange, onBlur, ...textFieldProps }: Props) {
  const pickerRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value ? formatDate(value) : '')

  useEffect(() => {
    setDraft(value ? formatDate(value) : '')
  }, [value])

  const handleTextChange = (input: string) => {
    setDraft(input)
    const parsed = parseDateInput(input)
    if (parsed) onChange(parsed)
    else if (!input) onChange('')
  }

  const openPicker = () => {
    const picker = pickerRef.current
    if (!picker) return
    if (typeof picker.showPicker === 'function') picker.showPicker()
    else picker.click()
  }

  return (
    <TextField
      {...textFieldProps}
      type="text"
      placeholder="dd.MM.yyyy"
      value={draft}
      onChange={(event) => handleTextChange(event.target.value)}
      onBlur={(event) => {
        if (draft && !parseDateInput(draft)) setDraft(value ? formatDate(value) : '')
        onBlur?.(event)
      }}
      inputProps={{ ...textFieldProps.inputProps, inputMode: 'numeric' }}
      InputProps={{
        ...textFieldProps.InputProps,
        endAdornment: (
          <InputAdornment position="end">
            <IconButton aria-label="Open date picker" edge="end" onClick={openPicker}>
              <CalendarTodayOutlinedIcon fontSize="small" />
            </IconButton>
            <input
              ref={pickerRef}
              type="date"
              aria-label={typeof textFieldProps.label === 'string' ? textFieldProps.label : 'Date picker'}
              tabIndex={-1}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
            />
          </InputAdornment>
        ),
      }}
    />
  )
}
