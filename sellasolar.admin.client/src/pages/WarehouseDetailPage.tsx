import { useEffect, useState } from 'react'
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import DeleteIcon from '@mui/icons-material/Delete'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import AddIcon from '@mui/icons-material/Add'
import AddBoxOutlinedIcon from '@mui/icons-material/AddBoxOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { warehouseApi } from '../api'
import type { InventoryCurrency, WarehouseItemDetail, WarehouseStockLot } from '../api/types'
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  getCurrencyLabel,
  INVENTORY_CURRENCIES,
  inventoryLabels,
  renderInventoryCurrencySelectValue,
} from '../utils/labels'
import AppDialogTitle from '../components/AppDialogTitle'
import SerialTrackingFields, {
  MAX_TRACKED_QUANTITY_PER_ADD,
  resizeSerials,
} from '../components/SerialTrackingFields'
import ConfirmDialog from '../components/ConfirmDialog'
import { DetailField, DetailFieldGrid, DetailPanel, nestedCardPad } from '../components/DetailPanel'
import { DetailPageSkeleton } from '../components/PageSkeletons'
import RowActionsMenu, { type RowActionItem } from '../components/RowActionsMenu'
import { ProjectStatusChip } from '../components/StatusChips'

export default function WarehouseDetailPage() {
  const { id } = useParams()
  const itemId = Number(id)
  const navigate = useNavigate()
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const isSmUp = useMediaQuery(theme.breakpoints.up('sm'))
  const phoneDialog = !isSmUp
  const [item, setItem] = useState<WarehouseItemDetail | null>(null)
  const [categories, setCategories] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [lotPendingDelete, setLotPendingDelete] = useState<WarehouseStockLot | null>(null)
  const [lotInUse, setLotInUse] = useState<WarehouseStockLot | null>(null)
  const [lotEditSell, setLotEditSell] = useState<WarehouseStockLot | null>(null)
  const [lotViewId, setLotViewId] = useState<number | null>(null)
  const [lotSellPrice, setLotSellPrice] = useState('')
  const [deletingLot, setDeletingLot] = useState(false)
  const [itemDeleteOpen, setItemDeleteOpen] = useState(false)
  const [deletingItem, setDeletingItem] = useState(false)
  const [currencyChangeOpen, setCurrencyChangeOpen] = useState(false)
  const [lotSerialPage, setLotSerialPage] = useState(1)
  const [form, setForm] = useState({
    name: '',
    category: '',
    unit: '',
    currency: '' as '' | InventoryCurrency,
    supplier: '',
    notes: '',
    lowStockThreshold: '',
    trackSerialNumber: false,
    hasManufacturerWarranty: false,
    warrantyYears: '10',
  })
  const [receiveForm, setReceiveForm] = useState({
    quantity: '1',
    unitCost: '',
    unitSellPrice: '',
    supplier: '',
    notes: '',
    serialNumbers: [''] as string[],
  })

  useEffect(() => {
    setLotSerialPage(1)
  }, [lotViewId, isSmUp])
  const [unitEdit, setUnitEdit] = useState<{
    id: number
    serialNumber: string
    originalSerialNumber: string
  } | null>(null)

  const load = async () => {
    setError(null)
    try {
      setItem(await warehouseApi.get(itemId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити')
    }
  }

  useEffect(() => {
    if (!Number.isFinite(itemId)) return
    setItem(null)
    void load()
  }, [itemId])

  const openEdit = async () => {
    if (!item) return
    setForm({
      name: item.name,
      category: item.category,
      unit: item.unit,
      currency: (item.currency as InventoryCurrency | null | undefined) ?? '',
      supplier: item.supplier ?? '',
      notes: item.notes ?? '',
      lowStockThreshold: item.lowStockThreshold?.toString() ?? '',
      trackSerialNumber: Boolean(item.trackSerialNumber),
      hasManufacturerWarranty: Boolean(item.hasManufacturerWarranty),
      warrantyYears: item.warrantyYears?.toString() ?? '10',
    })
    setOpen(true)
    try {
      setCategories(await warehouseApi.categories())
    } catch {
      setCategories([])
    }
  }

  const openReceive = () => {
    if (!item) return
    if (!item.currency) {
      setError('Спочатку вкажіть валюту позиції (Редагувати).')
      return
    }
    setReceiveForm({
      quantity: '1',
      unitCost: '',
      unitSellPrice: '',
      supplier: item.supplier ?? '',
      notes: '',
      serialNumbers: item.trackSerialNumber ? [''] : [],
    })
    setReceiveOpen(true)
  }

  const openEditSellPrice = (lot: WarehouseStockLot) => {
    setLotEditSell(lot)
    setLotSellPrice(lot.unitSellPrice != null ? String(lot.unitSellPrice) : '')
  }

  const openLotView = (lot: WarehouseStockLot) => {
    setLotViewId(lot.lotId)
  }

  const persistEdit = async () => {
    if (!form.currency) {
      setError(inventoryLabels.currencyRequired)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await warehouseApi.update(itemId, {
        name: form.name,
        category: form.category,
        unit: form.unit,
        currency: form.currency,
        supplier: form.supplier || null,
        notes: form.notes || null,
        lowStockThreshold: form.lowStockThreshold === '' ? null : Number(form.lowStockThreshold),
        trackSerialNumber: form.trackSerialNumber,
        hasManufacturerWarranty: form.hasManufacturerWarranty,
        warrantyYears: form.hasManufacturerWarranty ? Number(form.warrantyYears) : null,
      })
      setItem(updated ?? null)
      setOpen(false)
      setCurrencyChangeOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти')
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    if (!form.currency) {
      setError(inventoryLabels.currencyRequired)
      return
    }
    const previous = item?.currency?.toUpperCase() ?? ''
    const next = form.currency.toUpperCase()
    if (previous && previous !== next) {
      setCurrencyChangeOpen(true)
      return
    }
    await persistEdit()
  }

  const money = (value?: number | null) => formatMoney(value, item?.currency ?? undefined)

  const saveReceive = async () => {
    if (!item?.currency) {
      setError(inventoryLabels.currencyRequired)
      return
    }
    const quantity = Number(receiveForm.quantity)
    const unitCost = Number(receiveForm.unitCost)
    const unitSellPrice = Number(receiveForm.unitSellPrice)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError('Кількість повинна бути більшою за нуль')
      return
    }
    if ((item.trackSerialNumber || item.hasManufacturerWarranty) && quantity > MAX_TRACKED_QUANTITY_PER_ADD) {
      setError(inventoryLabels.trackedQuantityLimitExceeded)
      return
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      setError('Вкажіть коректну закупівельну ціну')
      return
    }
    if (!Number.isFinite(unitSellPrice) || unitSellPrice < 0) {
      setError('Вкажіть коректну ціну продажу')
      return
    }
    if (unitSellPrice < unitCost) {
      setError(inventoryLabels.sellPriceBelowCost)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await warehouseApi.receive(itemId, {
        quantity,
        unitCost,
        unitSellPrice,
        supplier: receiveForm.supplier || null,
        notes: receiveForm.notes || null,
        serialNumbers: item.trackSerialNumber ? receiveForm.serialNumbers : undefined,
      })
      setItem(updated ?? null)
      setReceiveOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося додати партію')
    } finally {
      setSaving(false)
    }
  }

  const saveLotSellPrice = async () => {
    if (!lotEditSell) return
    const unitSellPrice = Number(lotSellPrice)
    if (!Number.isFinite(unitSellPrice) || unitSellPrice < 0) {
      setError('Вкажіть коректну ціну продажу')
      return
    }
    if (unitSellPrice < lotEditSell.unitCost) {
      setError(inventoryLabels.sellPriceBelowCost)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated = await warehouseApi.updateLot(itemId, lotEditSell.lotId, { unitSellPrice })
      setItem(updated ?? null)
      setLotEditSell(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти ціну продажу')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    setDeletingItem(true)
    setError(null)
    try {
      await warehouseApi.remove(itemId)
      setItemDeleteOpen(false)
      navigate('/warehouse')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося видалити')
    } finally {
      setDeletingItem(false)
    }
  }

  const requestDeleteLot = (lot: WarehouseStockLot) => {
    if ((lot.usedInProjects?.length ?? 0) > 0) {
      setLotInUse(lot)
      return
    }
    setLotPendingDelete(lot)
  }

  const confirmDeleteLot = async () => {
    if (!lotPendingDelete) return
    setDeletingLot(true)
    setError(null)
    try {
      const updated = await warehouseApi.removeLot(itemId, lotPendingDelete.lotId)
      setItem(updated ?? null)
      setLotPendingDelete(null)
    } catch (err) {
      setLotPendingDelete(null)
      setError(err instanceof Error ? err.message : 'Не вдалося видалити партію')
      await load()
    } finally {
      setDeletingLot(false)
    }
  }

  if (!item) {
    if (error) return <Alert severity="error">{error}</Alert>
    return <DetailPageSkeleton panels={3} fieldsPerPanel={4} />
  }

  const lotView = lotViewId == null ? null : (item.lots.find((lot) => lot.lotId === lotViewId) ?? null)
  const lotSerialUnits = lotView
    ? (item.units ?? []).filter(
        (unit) => unit.lotId === lotView.lotId && unit.projectStatus !== 'Completed',
      )
    : []
  const lotSerialPageSize = 5
  const lotSerialPageCount = Math.max(1, Math.ceil(lotSerialUnits.length / lotSerialPageSize))
  const currentLotSerialPage = Math.min(lotSerialPage, lotSerialPageCount)
  const lotSerialPageStart = (currentLotSerialPage - 1) * lotSerialPageSize
  const visibleLotSerialUnits = lotSerialUnits.slice(
    lotSerialPageStart,
    lotSerialPageStart + lotSerialPageSize,
  )
  const receiveQty = Number(receiveForm.quantity)
  const receiveTrackedLimitExceeded =
    (item.trackSerialNumber || item.hasManufacturerWarranty) &&
    Number.isFinite(receiveQty) &&
    receiveQty > MAX_TRACKED_QUANTITY_PER_ADD

  const headerMenuItems: RowActionItem[] = [
    {
      key: 'receive',
      label: inventoryLabels.receive,
      icon: <AddBoxOutlinedIcon fontSize="small" />,
      onClick: openReceive,
    },
    {
      key: 'edit',
      label: 'Редагувати',
      icon: <EditOutlinedIcon fontSize="small" />,
      onClick: () => void openEdit(),
    },
    { kind: 'divider', key: 'danger-divider' },
    {
      key: 'delete',
      label: 'Видалити',
      icon: <DeleteOutlinedIcon fontSize="small" />,
      onClick: () => setItemDeleteOpen(true),
      tone: 'danger',
    },
  ]

  return (
    <Stack spacing={2.5}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        alignItems={{ sm: 'flex-start' }}
        justifyContent="space-between"
      >
        <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ minWidth: 0, flex: 1 }}>
          <IconButton onClick={() => navigate('/warehouse')} sx={{ mt: -0.5 }}>
            <ArrowBackIcon />
          </IconButton>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="h6" fontWeight={700} noWrap>
                {item.name}
              </Typography>
              {item.isLowStock && <Chip size="small" color="warning" label="Низький" />}
            </Stack>
            <Typography variant="body2" color="text.secondary" mt={0.5} fontWeight={600}>
              {item.category}
            </Typography>
          </Box>
          {isMobile && (
            <RowActionsMenu trigger="icon" size="medium" items={headerMenuItems} />
          )}
        </Stack>
        {!isMobile && (
          <RowActionsMenu trigger="button" size="medium" items={headerMenuItems} />
        )}
      </Stack>

      <DetailPanel>
        <DetailFieldGrid>
          <DetailField
            label={inventoryLabels.onHand}
            value={`${formatNumber(item.quantityInStock)} ${item.unit}`}
          />
          <DetailField
            label={inventoryLabels.available}
            value={`${formatNumber(item.quantityAvailable)} ${item.unit}`}
          />
          <DetailField label="Поріг низького запасу" value={formatNumber(item.lowStockThreshold)} />
          <DetailField label={inventoryLabels.currency} value={getCurrencyLabel(item.currency)} />
          <DetailField fullWidth label="Примітки" value={item.notes || '—'} />
          <DetailField
            label={inventoryLabels.trackSerialNumber}
            value={item.trackSerialNumber ? 'Так' : 'Ні'}
          />
          <DetailField
            label={inventoryLabels.manufacturerWarranty}
            value={
              item.hasManufacturerWarranty && item.warrantyYears
                ? `${item.warrantyYears} р.`
                : 'Ні'
            }
          />
        </DetailFieldGrid>
      </DetailPanel>

      <DetailPanel>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.75} gap={1}>
          <Typography variant="subtitle1" fontWeight={800} sx={{ letterSpacing: '-0.01em' }}>
            {inventoryLabels.lots}
          </Typography>
          <Button
            variant="contained"
            color="primary"
            size={isSmUp ? 'medium' : 'small'}
            onClick={openReceive}
            aria-label={inventoryLabels.receive}
            sx={!isSmUp ? { minWidth: 0, px: 1, flexShrink: 0, borderRadius: 1.5 } : undefined}
          >
            {isSmUp ? inventoryLabels.receive : <AddIcon />}
          </Button>
        </Stack>
        {item.lots.length === 0 ? (
          <Typography color="text.secondary">{inventoryLabels.noLots}</Typography>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Дата додавання</TableCell>
                  <TableCell align="right">{inventoryLabels.available}</TableCell>
                  <TableCell align="right">{inventoryLabels.unitCost}</TableCell>
                  <TableCell align="right">{inventoryLabels.unitSellPrice}</TableCell>
                  <TableCell align="right" width={56} />
                </TableRow>
              </TableHead>
              <TableBody>
                {item.lots.map((lot) => (
                  <TableRow
                    key={lot.lotId}
                    hover
                    onClick={() => openLotView(lot)}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell>{formatDateTime(lot.receivedAt)}</TableCell>
                    <TableCell align="right">{formatNumber(lot.quantityFree)}</TableCell>
                    <TableCell align="right">{money(lot.unitCost)}</TableCell>
                    <TableCell align="right">{money(lot.unitSellPrice)}</TableCell>
                    <TableCell align="right">
                      <RowActionsMenu
                        items={[
                          {
                            key: 'view',
                            label: 'Переглянути',
                            icon: <VisibilityOutlinedIcon fontSize="small" />,
                            onClick: () => openLotView(lot),
                          },
                          {
                            key: 'edit-sell',
                            label: inventoryLabels.editSellPrice,
                            icon: <EditOutlinedIcon fontSize="small" />,
                            onClick: () => openEditSellPrice(lot),
                          },
                          { kind: 'divider', key: 'del-div' },
                          {
                            key: 'delete',
                            label: 'Видалити',
                            icon: <DeleteIcon fontSize="small" />,
                            onClick: () => requestDeleteLot(lot),
                            tone: 'danger',
                          },
                        ]}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        )}
      </DetailPanel>

      <DetailPanel>
        <Typography variant="subtitle1" fontWeight={800} mb={1.75} sx={{ letterSpacing: '-0.01em' }}>
          Використання у проектах
        </Typography>
        <Stack spacing={1.5}>
          {item.projects.map((p) => (
            <Box
              key={p.projectId}
              component={RouterLink}
              to={`/projects/${p.projectId}`}
              sx={{
                p: nestedCardPad,
                borderRadius: 2,
                bgcolor: 'rgba(243, 235, 220, 0.55)',
                border: '1.5px solid',
                borderColor: 'divider',
                textDecoration: 'none',
                color: 'inherit',
                '&:hover': {
                  boxShadow: 1,
                  borderColor: 'primary.dark',
                },
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography fontWeight={700} flex={1} sx={{ minWidth: 0 }} noWrap>
                  {p.projectName}
                </Typography>
                <ProjectStatusChip status={p.projectStatus} />
                <Typography variant="body2" fontWeight={600}>
                  Потрібно: {formatNumber(p.quantityNeeded)} · {inventoryLabels.reserved}:{' '}
                  {formatNumber(p.quantityFromStock)}
                </Typography>
                {p.needsPurchase && (
                  <Chip size="small" color="warning" label={inventoryLabels.needsPurchase} />
                )}
              </Stack>
            </Box>
          ))}
          {item.projects.length === 0 && (
            <Typography color="text.secondary">
              Не використовується в активних проектах (очікує / у роботі)
            </Typography>
          )}
        </Stack>
      </DetailPanel>

      <Dialog
        open={open}
        onClose={() => !saving && setOpen(false)}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="sm"
        slotProps={{
          paper: {
            sx: phoneDialog
              ? { display: 'flex', flexDirection: 'column', height: '100%' }
              : undefined,
          },
        }}
      >
        <AppDialogTitle
          onClose={() => setOpen(false)}
          closeDisabled={saving}
          sx={phoneDialog ? { flexShrink: 0 } : undefined}
        >
          Редагувати позицію
        </AppDialogTitle>
        <DialogContent sx={phoneDialog ? { flex: 1, minHeight: 0, overflow: 'auto' } : undefined}>
          <Stack spacing={2} mt={1}>
            <TextField
              label="Назва"
              fullWidth
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Autocomplete
              freeSolo
              options={categories}
              inputValue={form.category}
              onInputChange={(_, value) => setForm({ ...form, category: value })}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Категорія"
                  required
                  fullWidth
                  helperText="Оберіть існуючу або введіть нову"
                />
              )}
            />
            <TextField
              label="Одиниця"
              fullWidth
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
            />
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ sm: 'flex-start' }}
            >
              <FormControl fullWidth required>
                <InputLabel id="warehouse-edit-currency-label">{inventoryLabels.currency}</InputLabel>
                <Select
                  labelId="warehouse-edit-currency-label"
                  label={inventoryLabels.currency}
                  value={form.currency}
                  displayEmpty
                  renderValue={renderInventoryCurrencySelectValue}
                  onChange={(e) =>
                    setForm({ ...form, currency: e.target.value as '' | InventoryCurrency })
                  }
                >
                  {INVENTORY_CURRENCIES.map((c) => (
                    <MenuItem key={c.code} value={c.code}>
                      {c.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                label="Поріг низького запасу"
                type="number"
                fullWidth
                value={form.lowStockThreshold}
                onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
              />
            </Stack>
            <TextField
              label="Постачальник"
              fullWidth
              value={form.supplier}
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
            />
            <TextField
              label="Примітки"
              multiline
              minRows={2}
              fullWidth
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
            <SerialTrackingFields
              trackSerialNumber={form.trackSerialNumber}
              hasManufacturerWarranty={form.hasManufacturerWarranty}
              warrantyYears={form.warrantyYears}
              serialNumbers={[]}
              quantity={0}
              showSerialInputs={false}
              onTrackSerialNumber={(trackSerialNumber) => setForm({ ...form, trackSerialNumber })}
              onHasManufacturerWarranty={(hasManufacturerWarranty) =>
                setForm({ ...form, hasManufacturerWarranty })
              }
              onWarrantyYears={(warrantyYears) => setForm({ ...form, warrantyYears })}
              onSerialNumbers={() => undefined}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={phoneDialog ? { flexShrink: 0 } : undefined}>
          <Button variant="text" onClick={() => setOpen(false)} disabled={saving}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={() => void save()}
            disabled={saving || !form.currency}
          >
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={receiveOpen}
        onClose={() => !saving && setReceiveOpen(false)}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="sm"
        slotProps={{
          paper: {
            sx: phoneDialog
              ? { display: 'flex', flexDirection: 'column', height: '100%' }
              : undefined,
          },
        }}
      >
        <AppDialogTitle
          onClose={() => setReceiveOpen(false)}
          closeDisabled={saving}
          sx={phoneDialog ? { flexShrink: 0 } : undefined}
        >
          {inventoryLabels.receiveStock}
        </AppDialogTitle>
        <DialogContent sx={phoneDialog ? { flex: 1, minHeight: 0, overflow: 'auto' } : undefined}>
          <Stack spacing={2} mt={1}>
            <Typography variant="body2" color="text.secondary">
              {inventoryLabels.receiveHint}
            </Typography>
            <TextField
              label="Кількість"
              type="number"
              required
              fullWidth
              value={receiveForm.quantity}
              onChange={(e) => {
                const quantity = e.target.value
                setReceiveForm({
                  ...receiveForm,
                  quantity,
                  serialNumbers: item.trackSerialNumber
                    ? resizeSerials(receiveForm.serialNumbers, Number(quantity))
                    : [],
                })
              }}
              inputProps={{
                min: 0.01,
                max:
                  item.trackSerialNumber || item.hasManufacturerWarranty
                    ? MAX_TRACKED_QUANTITY_PER_ADD
                    : undefined,
                step: 'any',
              }}
              error={receiveTrackedLimitExceeded}
              helperText={
                receiveTrackedLimitExceeded
                  ? inventoryLabels.trackedQuantityLimitExceeded
                  : undefined
              }
            />
            <TextField
              label={inventoryLabels.currency}
              value={getCurrencyLabel(item.currency)}
              fullWidth
              InputProps={{ readOnly: true }}
            />
            <TextField
              label={inventoryLabels.unitCost}
              type="number"
              required
              fullWidth
              value={receiveForm.unitCost}
              onChange={(e) => setReceiveForm({ ...receiveForm, unitCost: e.target.value })}
              inputProps={{ min: 0, step: 'any' }}
            />
            <TextField
              label={inventoryLabels.unitSellPrice}
              type="number"
              required
              fullWidth
              value={receiveForm.unitSellPrice}
              onChange={(e) => setReceiveForm({ ...receiveForm, unitSellPrice: e.target.value })}
              inputProps={{
                min: receiveForm.unitCost === '' ? 0 : Number(receiveForm.unitCost),
                step: 'any',
              }}
              error={
                receiveForm.unitSellPrice !== '' &&
                receiveForm.unitCost !== '' &&
                Number(receiveForm.unitSellPrice) < Number(receiveForm.unitCost)
              }
              helperText={
                receiveForm.unitSellPrice !== '' &&
                receiveForm.unitCost !== '' &&
                Number(receiveForm.unitSellPrice) < Number(receiveForm.unitCost)
                  ? inventoryLabels.sellPriceBelowCost
                  : undefined
              }
            />
            <TextField
              label="Постачальник"
              fullWidth
              value={receiveForm.supplier}
              onChange={(e) => setReceiveForm({ ...receiveForm, supplier: e.target.value })}
            />
            <TextField
              label="Примітки"
              multiline
              minRows={2}
              fullWidth
              value={receiveForm.notes}
              onChange={(e) => setReceiveForm({ ...receiveForm, notes: e.target.value })}
            />
            {item.trackSerialNumber &&
              (receiveTrackedLimitExceeded ? (
                <Typography variant="body2" color="error">
                  {inventoryLabels.trackedQuantityLimitExceeded}
                </Typography>
              ) : (
                receiveForm.serialNumbers.map((value, index) => (
                  <TextField
                    key={index}
                    label={`${inventoryLabels.serialNumber} ${index + 1}`}
                    fullWidth
                    value={value}
                    onChange={(e) => {
                      const serialNumbers = [...receiveForm.serialNumbers]
                      serialNumbers[index] = e.target.value
                      setReceiveForm({ ...receiveForm, serialNumbers })
                    }}
                  />
                ))
              ))}
          </Stack>
        </DialogContent>
        <DialogActions sx={phoneDialog ? { flexShrink: 0 } : undefined}>
          <Button variant="text" onClick={() => setReceiveOpen(false)} disabled={saving}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={() => void saveReceive()}
            disabled={
              saving ||
              !receiveForm.quantity ||
              receiveTrackedLimitExceeded ||
              receiveForm.unitCost === '' ||
              receiveForm.unitSellPrice === '' ||
              Number(receiveForm.unitSellPrice) < Number(receiveForm.unitCost)
            }
          >
            {inventoryLabels.receive}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={lotView != null}
        onClose={() => setLotViewId(null)}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="sm"
        slotProps={{
          paper: {
            sx: phoneDialog
              ? { display: 'flex', flexDirection: 'column', height: '100%' }
              : undefined,
          },
        }}
      >
        <AppDialogTitle
          onClose={() => setLotViewId(null)}
          sx={phoneDialog ? { flexShrink: 0 } : undefined}
        >
          Партія
        </AppDialogTitle>
        <DialogContent sx={phoneDialog ? { flex: 1, minHeight: 0, overflow: 'auto' } : undefined}>
          {lotView ? (
            <Stack spacing={2} mt={1}>
              <TextField
                label="Дата додавання"
                value={formatDateTime(lotView.receivedAt)}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <TextField
                label={inventoryLabels.onHand}
                value={`${formatNumber(lotView.quantityOnHand)} ${item.unit}`}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <TextField
                label={inventoryLabels.reserved}
                value={`${formatNumber(lotView.quantityReserved)} ${item.unit}`}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <TextField
                label={inventoryLabels.available}
                value={`${formatNumber(lotView.quantityFree)} ${item.unit}`}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                <TextField
                  label={inventoryLabels.unitCost}
                  value={money(lotView.unitCost)}
                  fullWidth
                  InputProps={{ readOnly: true }}
                />
                <TextField
                  label={inventoryLabels.unitSellPrice}
                  value={money(lotView.unitSellPrice)}
                  fullWidth
                  InputProps={{ readOnly: true }}
                />
              </Box>
              <TextField
                label="Постачальник"
                value={lotView.supplier || '—'}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <TextField
                label="Примітки"
                value={lotView.notes || '—'}
                multiline
                minRows={2}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              {item.trackSerialNumber && (
                <Box>
                  <Typography variant="subtitle2" fontWeight={800} mb={1}>
                    {inventoryLabels.serialNumbers}
                  </Typography>
                  {lotSerialUnits.length === 0 ? (
                    <Typography color="text.secondary">&#8212;</Typography>
                  ) : (
                    <Stack spacing={0.5}>
                      {visibleLotSerialUnits.map((unit, index) => {
                        const missingSerial = !unit.serialNumber?.trim()
                        return (
                          <Stack
                            key={unit.id}
                            direction="row"
                            spacing={1}
                            alignItems="center"
                            justifyContent="space-between"
                            sx={{
                              p: missingSerial ? 0.75 : 0,
                              py: missingSerial ? 0.75 : 0.5,
                              border: missingSerial ? '1px solid rgba(237, 108, 2, 0.45)' : 'none',
                              borderBottom: missingSerial
                                ? undefined
                                : index < visibleLotSerialUnits.length - 1
                                  ? '1px solid rgba(21, 18, 14, 0.12)'
                                  : 'none',
                              borderRadius: missingSerial ? 1 : 0,
                              bgcolor: missingSerial ? 'rgba(237, 108, 2, 0.08)' : 'transparent',
                            }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                                <Typography fontWeight={700} color={missingSerial ? 'warning.dark' : undefined}>
                                  {unit.serialNumber?.trim() || `№ ${lotSerialPageStart + index + 1}`}
                                </Typography>
                                {missingSerial && (
                                  <Chip size="small" color="warning" label="Не вказано" />
                                )}
                              </Stack>
                              <Typography variant="body2" color="text.secondary">
                                {unit.projectName || inventoryLabels.onHand}
                              </Typography>
                            </Box>
                            <RowActionsMenu
                              items={[
                                ...(unit.projectId
                                  ? [
                                      {
                                        key: 'view-project',
                                        label: 'Переглянути',
                                        icon: <VisibilityOutlinedIcon fontSize="small" />,
                                        onClick: () => navigate(`/projects/${unit.projectId}`),
                                      },
                                    ]
                                  : []),
                                {
                                  key: 'edit-serial',
                                  label: unit.serialNumber ? 'Змінити' : 'Вказати',
                                  onClick: () =>
                                    setUnitEdit({
                                      id: unit.id,
                                      serialNumber: unit.serialNumber ?? '',
                                      originalSerialNumber: unit.serialNumber ?? '',
                                    }),
                                },
                              ]}
                            />
                          </Stack>
                        )
                      })}
                    </Stack>
                  )}
                  {lotSerialUnits.length > lotSerialPageSize && (
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      justifyContent="space-between"
                      alignItems="center"
                      spacing={1}
                      sx={{ mt: 1.5 }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        Показано {lotSerialPageStart + 1}-{Math.min(lotSerialPageStart + lotSerialPageSize, lotSerialUnits.length)} із {lotSerialUnits.length}
                      </Typography>
                      <Pagination
                        count={lotSerialPageCount}
                        page={currentLotSerialPage}
                        onChange={(_, page) => setLotSerialPage(page)}
                        size={isSmUp ? 'medium' : 'small'}
                        siblingCount={0}
                        boundaryCount={1}
                        aria-label="Lot serial number pages"
                      />
                    </Stack>
                  )}
                </Box>
              )}
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={phoneDialog ? { flexShrink: 0 } : undefined}>
          <Button variant="contained" color="primary" onClick={() => setLotViewId(null)}>
            Закрити
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(lotEditSell)}
        onClose={() => !saving && setLotEditSell(null)}
        fullWidth
        maxWidth="xs"
      >
        <AppDialogTitle onClose={() => setLotEditSell(null)} closeDisabled={saving}>
          {inventoryLabels.editSellPrice}
        </AppDialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField
              label={inventoryLabels.unitSellPrice}
              type="number"
              required
              fullWidth
              value={lotSellPrice}
              onChange={(e) => setLotSellPrice(e.target.value)}
              inputProps={{
                min: lotEditSell?.unitCost ?? 0,
                step: 'any',
              }}
              error={
                lotEditSell != null &&
                lotSellPrice !== '' &&
                Number(lotSellPrice) < lotEditSell.unitCost
              }
              helperText={
                lotEditSell == null
                  ? undefined
                  : lotSellPrice !== '' && Number(lotSellPrice) < lotEditSell.unitCost
                    ? inventoryLabels.sellPriceBelowCost
                    : `${inventoryLabels.unitCost}: ${money(lotEditSell.unitCost)}`
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setLotEditSell(null)} disabled={saving}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={() => void saveLotSellPrice()}
            disabled={
              saving ||
              lotSellPrice === '' ||
              (lotEditSell != null && Number(lotSellPrice) < lotEditSell.unitCost)
            }
          >
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(unitEdit)} onClose={() => !saving && setUnitEdit(null)} fullWidth maxWidth="xs">
        <AppDialogTitle onClose={() => setUnitEdit(null)} closeDisabled={saving}>
          {inventoryLabels.serialNumber}
        </AppDialogTitle>
        <DialogContent>
          <TextField
            label={inventoryLabels.serialNumber}
            fullWidth
            sx={{ mt: 1 }}
            value={unitEdit?.serialNumber ?? ''}
            error={Boolean(
              unitEdit?.originalSerialNumber.trim() && !unitEdit.serialNumber.trim(),
            )}
            helperText={
              unitEdit?.originalSerialNumber.trim() && !unitEdit.serialNumber.trim()
                ? 'Вкажіть серійний номер або скасуйте зміни.'
                : undefined
            }
            onChange={(e) =>
              setUnitEdit((prev) => (prev ? { ...prev, serialNumber: e.target.value } : prev))
            }
          />
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setUnitEdit(null)} disabled={saving}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            disabled={
              saving ||
              !unitEdit ||
              Boolean(unitEdit.originalSerialNumber.trim() && !unitEdit.serialNumber.trim())
            }
            onClick={() => {
              if (!unitEdit) return
              void (async () => {
                setSaving(true)
                setError(null)
                try {
                  const updated = await warehouseApi.updateUnitSerial(
                    itemId,
                    unitEdit.id,
                    unitEdit.serialNumber.trim() || null,
                  )
                  setItem(updated ?? null)
                  setUnitEdit(null)
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Не вдалося зберегти серійний номер')
                } finally {
                  setSaving(false)
                }
              })()
            }}
          >
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={currencyChangeOpen}
        title={inventoryLabels.currencyChangeWarningTitle}
        message={inventoryLabels.currencyChangeWarning}
        confirmLabel="Змінити валюту"
        confirmingLabel="Збереження…"
        confirmColor="warning"
        confirming={saving}
        onCancel={() => setCurrencyChangeOpen(false)}
        onConfirm={() => void persistEdit()}
      />

      <ConfirmDialog
        open={itemDeleteOpen}
        title="Видалити позицію складу?"
        message={item ? `Видалити «${item.name}» зі складу?` : null}
        confirming={deletingItem}
        onCancel={() => setItemDeleteOpen(false)}
        onConfirm={() => void remove()}
      />

      <ConfirmDialog
        open={Boolean(lotPendingDelete)}
        title={inventoryLabels.deleteLotConfirm}
        confirming={deletingLot}
        onCancel={() => setLotPendingDelete(null)}
        onConfirm={() => void confirmDeleteLot()}
      />

      <Dialog open={Boolean(lotInUse)} onClose={() => setLotInUse(null)} fullWidth maxWidth="sm">
        <AppDialogTitle onClose={() => setLotInUse(null)}>
          {inventoryLabels.deleteLotInUseTitle}
        </AppDialogTitle>
        <DialogContent>
          <Stack spacing={1.5} mt={0.5}>
            <Typography variant="body2" color="text.secondary">
              {inventoryLabels.deleteLotInUseHint}
            </Typography>
            <Stack spacing={1.5}>
              {(lotInUse?.usedInProjects ?? []).map((p) => (
                <Box
                  key={p.projectId}
                  component={RouterLink}
                  to={`/projects/${p.projectId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{
                    p: nestedCardPad,
                    borderRadius: 2,
                    bgcolor: 'rgba(243, 235, 220, 0.55)',
                    border: '1.5px solid',
                    borderColor: 'divider',
                    textDecoration: 'none',
                    color: 'inherit',
                    '&:hover': {
                      boxShadow: 1,
                      borderColor: 'primary.dark',
                    },
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography fontWeight={700} flex={1} sx={{ minWidth: 0 }} noWrap>
                      {p.projectName}
                    </Typography>
                    <ProjectStatusChip status={p.projectStatus} />
                    <Typography variant="body2" fontWeight={600}>
                      {inventoryLabels.used}: {formatNumber(p.quantityAllocated)}
                      {item ? ` ${item.unit}` : ''}
                    </Typography>
                  </Stack>
                </Box>
              ))}
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setLotInUse(null)}>
            Зрозуміло
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(error)}
        autoHideDuration={4000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          severity="error"
          variant="outlined"
          onClose={() => setError(null)}
          sx={{
            width: '100%',
            bgcolor: 'background.paper',
            borderColor: 'error.main',
            color: 'error.main',
            boxShadow: 2,
            '& .MuiAlert-icon': { color: 'error.main' },
          }}
        >
          {error}
        </Alert>
      </Snackbar>
    </Stack>
  )
}
