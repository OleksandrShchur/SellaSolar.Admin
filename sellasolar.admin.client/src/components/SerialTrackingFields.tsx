import { Checkbox, FormControlLabel, Stack, TextField, Typography } from '@mui/material'
import { inventoryLabels } from '../utils/labels'

type SerialTrackingFieldsProps = {
  trackSerialNumber: boolean
  hasManufacturerWarranty: boolean
  warrantyYears: string
  serialNumbers: string[]
  quantity: number
  onTrackSerialNumber: (value: boolean) => void
  onHasManufacturerWarranty: (value: boolean) => void
  onWarrantyYears: (value: string) => void
  onSerialNumbers: (value: string[]) => void
  showSerialInputs?: boolean
  serialNumberErrors?: Array<string | null>
  warrantyYearsError?: string | null
}

export const MAX_TRACKED_QUANTITY_PER_ADD = 10

export function resizeSerials(current: string[], quantity: number): string[] {
  const rawCount = Number.isFinite(quantity) && quantity > 0 && Number.isInteger(quantity) ? quantity : 0
  const count = Math.min(rawCount, MAX_TRACKED_QUANTITY_PER_ADD)
  if (count === current.length) return current
  if (count < current.length) return current.slice(0, count)
  return [...current, ...Array.from({ length: count - current.length }, () => '')]
}

export default function SerialTrackingFields({
  trackSerialNumber,
  hasManufacturerWarranty,
  warrantyYears,
  serialNumbers,
  quantity,
  onTrackSerialNumber,
  onHasManufacturerWarranty,
  onWarrantyYears,
  onSerialNumbers,
  showSerialInputs = true,
  serialNumberErrors = [],
  warrantyYearsError = null,
}: SerialTrackingFieldsProps) {
  const wholeQty = Number.isInteger(quantity) && quantity > 0
  const exceedsMaxQty = Number.isFinite(quantity) && quantity > MAX_TRACKED_QUANTITY_PER_ADD

  return (
    <Stack spacing={1.25}>
      <FormControlLabel
        control={
          <Checkbox
            checked={trackSerialNumber}
            onChange={(e) => onTrackSerialNumber(e.target.checked)}
          />
        }
        label={inventoryLabels.trackSerialNumber}
      />
      {trackSerialNumber && showSerialInputs && (
        <Stack spacing={1.25}>
          <Typography variant="body2" color="text.secondary">
            Серійні номери можна вказати зараз або пізніше на картці складу чи проекту.
          </Typography>
          {exceedsMaxQty ? (
            <Typography variant="body2" color="error">
              {inventoryLabels.trackedQuantityLimitExceeded}
            </Typography>
          ) : !wholeQty && quantity > 0 ? (
            <Typography variant="body2" color="error">
              Для серійних позицій кількість має бути цілим числом.
            </Typography>
          ) : (
            serialNumbers.map((value, index) => {
              const error = serialNumberErrors[index] ?? null
              return (
                <TextField
                  key={index}
                  label={`${inventoryLabels.serialNumber} ${index + 1}`}
                  fullWidth
                  value={value}
                  onChange={(e) => {
                    const next = [...serialNumbers]
                    next[index] = e.target.value
                    onSerialNumbers(next)
                  }}
                  error={!!error}
                  helperText={error || 'До 100 символів.'}
                />
              )
            })
          )}
        </Stack>
      )}
      <FormControlLabel
        control={
          <Checkbox
            checked={hasManufacturerWarranty}
            onChange={(e) => onHasManufacturerWarranty(e.target.checked)}
          />
        }
        label={inventoryLabels.manufacturerWarranty}
      />
      {hasManufacturerWarranty && (
        <TextField
          label={inventoryLabels.warrantyYears}
          type="number"
          required
          fullWidth
          value={warrantyYears}
          onChange={(e) => onWarrantyYears(e.target.value)}
          inputProps={{ min: 1, max: 50, step: 1 }}
          error={!!warrantyYearsError}
          helperText={warrantyYearsError || 'Від 1 до 50 років.'}
        />
      )}
    </Stack>
  )
}
