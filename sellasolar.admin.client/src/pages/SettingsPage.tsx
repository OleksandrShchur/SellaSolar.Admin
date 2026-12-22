import {
  lazy,
  Suspense,
  useState,
  type FormEvent,
} from 'react'
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  IconButton,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf'
import DownloadIcon from '@mui/icons-material/Download'
import { useSettings } from '../settings/SettingsContext'
import { settingsApi } from '../api'
import type { UpdateAppSettingsRequest } from '../api/types'
import AppDialogTitle from '../components/AppDialogTitle'
import ConfirmDialog from '../components/ConfirmDialog'
import {
  DetailField,
  DetailFieldGrid,
  panelPad,
  surfaceSx,
} from '../components/DetailPanel'
import {
  digitsOnly,
  formatContactPhoneInput,
  getContactPhoneValidationError,
  inventoryLabels,
} from '../utils/labels'

const PdfPreview = lazy(() => import('../components/PdfPreview'))

const SETTINGS_EDIT_FORM_ID = 'settings-edit-form'

/** Invisible placeholder that still occupies one FormHelperText line. */
const FIELD_HELPER_SPACE = '\u00a0'
const REQUIRED_FIELD_MESSAGE = "Обов'язкове поле"

type SettingsTextField = Exclude<keyof UpdateAppSettingsRequest, 'currency' | 'installationWarrantyYears'>

const SETTINGS_TEXT_FIELDS: SettingsTextField[] = [
  'companyName',
  'sellerName',
  'bankName',
  'iban',
  'edrpou',
  'mfo',
  'phone',
  'email',
  'address',
]

/** Keeps one error-line under every field so the layout never jumps. */
const fieldHelperSx = {
  '& .MuiFormHelperText-root': {
    marginTop: '0px',
    marginBottom: '10px',
    minHeight: 20,
    lineHeight: '20px',
    overflow: 'hidden',
  },
} as const

const DEFAULT_SETTINGS: UpdateAppSettingsRequest = {
  companyName: 'SELLA SOLAR',
  sellerName: 'ФОП Карлічук Я.В.',
  bankName: 'АТ «УНІВЕРСАЛ БАНК»',
  iban: 'UA233220010000026000350064724',
  edrpou: '3695303673',
  mfo: '322001',
  phone: '068 66 96 774',
  address: 'селище Товсте, вул.С.Наливайка 67',
  email: 'sella.solarix@gmail.com',
  currency: 'USD',
  installationWarrantyYears: 1,
}

function toForm(settings: Partial<UpdateAppSettingsRequest> | null | undefined): UpdateAppSettingsRequest {
  return {
    companyName: settings?.companyName || DEFAULT_SETTINGS.companyName,
    sellerName: settings?.sellerName || DEFAULT_SETTINGS.sellerName,
    bankName: settings?.bankName || DEFAULT_SETTINGS.bankName,
    iban: settings?.iban || DEFAULT_SETTINGS.iban,
    edrpou: digitsOnly(settings?.edrpou || DEFAULT_SETTINGS.edrpou),
    mfo: digitsOnly(settings?.mfo || DEFAULT_SETTINGS.mfo),
    phone: formatContactPhoneInput(settings?.phone || DEFAULT_SETTINGS.phone),
    address: settings?.address || DEFAULT_SETTINGS.address,
    email: settings?.email || DEFAULT_SETTINGS.email,
    currency: settings?.currency || DEFAULT_SETTINGS.currency,
    installationWarrantyYears:
      settings?.installationWarrantyYears && settings.installationWarrantyYears > 0
        ? settings.installationWarrantyYears
        : DEFAULT_SETTINGS.installationWarrantyYears,
  }
}

export default function SettingsPage() {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const phoneDialog = useMediaQuery(theme.breakpoints.down('sm'))
  const { settings, updateSettingsState } = useSettings()

  const [form, setForm] = useState<UpdateAppSettingsRequest>(DEFAULT_SETTINGS)
  const [editSnapshot, setEditSnapshot] = useState<UpdateAppSettingsRequest | null>(null)
  const [editing, setEditing] = useState(false)
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [touched, setTouched] = useState<Partial<Record<SettingsTextField, boolean>>>({})

  // PDF Preview dialog state
  const [pdfGenerating, setPdfGenerating] = useState(false)
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null)
  const [pdfFileName, setPdfFileName] = useState<string | null>(null)

  const [snackbar, setSnackbar] = useState<{
    open: boolean
    message: string
    severity: 'success' | 'error' | 'info'
  }>({
    open: false,
    message: '',
    severity: 'success',
  })

  const viewForm = toForm(settings)

  const handleFieldChange = (field: keyof UpdateAppSettingsRequest, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const markTouched = (field: SettingsTextField) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }))
  }

  const getFieldError = (field: SettingsTextField): string | null => {
    if (field === 'phone') return getContactPhoneValidationError(form.phone)
    if (!form[field].trim()) return REQUIRED_FIELD_MESSAGE
    return null
  }

  const fieldErrorProps = (field: SettingsTextField) => {
    const message = getFieldError(field)
    const show = !!touched[field] && !!message
    return {
      error: show,
      helperText: show && message ? message : FIELD_HELPER_SPACE,
      onBlur: () => markTouched(field),
    }
  }

  const handleStartEdit = () => {
    const next = toForm(settings)
    setForm(next)
    setEditSnapshot(next)
    setTouched({})
    setDiscardConfirmOpen(false)
    setEditing(true)
  }

  const closeEditor = () => {
    setForm(toForm(settings))
    setEditSnapshot(null)
    setTouched({})
    setDiscardConfirmOpen(false)
    setEditing(false)
  }

  const isDirty =
    editSnapshot != null && JSON.stringify(form) !== JSON.stringify(editSnapshot)
  const formValid =
    SETTINGS_TEXT_FIELDS.every((field) => getFieldError(field) === null) &&
    Number.isInteger(form.installationWarrantyYears) &&
    form.installationWarrantyYears >= 1 &&
    form.installationWarrantyYears <= 50
  const canSave = isDirty && formValid

  const handleRequestClose = () => {
    if (saving) return
    if (isDirty) {
      setDiscardConfirmOpen(true)
      return
    }
    closeEditor()
  }

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return

    const allTouched = Object.fromEntries(SETTINGS_TEXT_FIELDS.map((field) => [field, true])) as Record<
      SettingsTextField,
      boolean
    >
    setTouched(allTouched)
    if (!canSave) return

    setSaving(true)
    try {
      const updated = await settingsApi.update(form)
      updateSettingsState(updated)
      setForm(toForm(updated))
      setEditSnapshot(null)
      setTouched({})
      setDiscardConfirmOpen(false)
      setEditing(false)
      setSnackbar({
        open: true,
        message: 'Налаштування успішно збережено!',
        severity: 'success',
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Помилка збереження налаштувань'
      setSnackbar({
        open: true,
        message,
        severity: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleOpenPdfPreview = async () => {
    setPdfGenerating(true)
    try {
      const { blob, fileName } = await settingsApi.sampleReport(viewForm)
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl)
      const pdfBlob = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' })
      const url = URL.createObjectURL(pdfBlob)
      setPdfPreviewUrl(url)
      setPdfFileName(fileName || 'akt-sample.pdf')
      setPdfPreviewOpen(true)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Не вдалося згенерувати зразок PDF'
      setSnackbar({ open: true, message, severity: 'error' })
    } finally {
      setPdfGenerating(false)
    }
  }

  const handleClosePdfPreview = () => {
    setPdfPreviewOpen(false)
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl)
      setPdfPreviewUrl(null)
    }
  }

  const handleDownloadPdf = () => {
    if (!pdfPreviewUrl) return
    const a = document.createElement('a')
    a.href = pdfPreviewUrl
    a.download = pdfFileName || 'akt-sample.pdf'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const phoneDialogPaperSx = phoneDialog
    ? { display: 'flex', flexDirection: 'column' as const, height: '100%' }
    : {
        maxHeight: '90dvh',
        display: 'flex',
        flexDirection: 'column' as const,
      }
  const phoneDialogContentSx = {
    flex: 1,
    minHeight: 0,
    overflow: 'auto' as const,
  }

  return (
    <>
      <Stack spacing={2.5}>
        {/* Company & Payment Information */}
        <Box sx={{ p: panelPad, ...surfaceSx }}>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            spacing={1}
            sx={{ mb: { xs: 1.25, sm: 1.75 } }}
          >
            <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
              <ReceiptLongIcon
                color="primary"
                sx={{ flexShrink: 0, fontSize: { xs: 22, sm: 24 } }}
              />
              <Typography
                fontWeight={700}
                sx={{
                  fontSize: { xs: '1rem', sm: '1.25rem' },
                  lineHeight: { xs: 1.25, sm: 1.35 },
                }}
              >
                Реквізити та інформація про оплату
              </Typography>
            </Stack>

            <Tooltip title="Редагувати">
              <IconButton
                color="primary"
                size="small"
                onClick={handleStartEdit}
                aria-label="Редагувати"
                sx={{
                  display: { xs: 'inline-flex', sm: 'none' },
                  flexShrink: 0,
                  border: '1px solid',
                  borderColor: 'primary.main',
                  borderRadius: 1.5,
                }}
              >
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Button
              variant="outlined"
              size="small"
              startIcon={<EditOutlinedIcon />}
              onClick={handleStartEdit}
              sx={{
                display: { xs: 'none', sm: 'inline-flex' },
                flexShrink: 0,
                textTransform: 'none',
                fontWeight: 600,
              }}
            >
              Редагувати
            </Button>
          </Stack>
          <Divider sx={{ mb: { xs: 1.75, sm: 2.5 } }} />

          <DetailFieldGrid columns={{ xs: 1, sm: 2 }}>
            <DetailField label="Назва компанії / бренду" value={viewForm.companyName} />
            <DetailField label="Продавець / Виконавець" value={viewForm.sellerName} />
            <DetailField label="Назва банку" value={viewForm.bankName} />
            <DetailField label="IBAN (розрахунковий рахунок)" value={viewForm.iban} />
            <DetailField label="Код ЄДРПОУ / ІПН" value={viewForm.edrpou} />
            <DetailField label="МФО банку" value={viewForm.mfo} />
            <DetailField label="Контактний телефон" value={viewForm.phone} />
            <DetailField label="Контактний e-mail" value={viewForm.email} />
            <DetailField fullWidth label="Юридична та фактична адреса" value={viewForm.address} />
            <DetailField
              label={inventoryLabels.installationWarrantyYears}
              value={`${viewForm.installationWarrantyYears}`}
            />
          </DetailFieldGrid>
        </Box>

        {/* Document Sheet Preview */}
        <Box sx={{ p: panelPad, ...surfaceSx }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ sm: 'center' }}
            spacing={1.5}
          >
            <Box>
              <Typography variant="h6" fontWeight={700}>
                Зразок документа: Акт приймання-передачі
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Точне відображення форми документа, як у згенерованому PDF.
              </Typography>
            </Box>
            <Button
              variant="outlined"
              color="primary"
              startIcon={pdfGenerating ? <CircularProgress size={16} color="inherit" /> : <PictureAsPdfIcon />}
              onClick={handleOpenPdfPreview}
              disabled={pdfGenerating}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              {pdfGenerating ? 'Генерація...' : 'Відкрити у форматі PDF'}
            </Button>
          </Stack>
        </Box>
      </Stack>

      <Dialog
        open={editing}
        onClose={handleRequestClose}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="md"
        slotProps={{
          paper: {
            sx: phoneDialogPaperSx,
          },
        }}
      >
        <AppDialogTitle
          onClose={handleRequestClose}
          closeDisabled={saving}
          sx={{ flexShrink: 0 }}
        >
          Редагувати реквізити
        </AppDialogTitle>
        <DialogContent sx={phoneDialogContentSx}>
          <Box
            component="form"
            id={SETTINGS_EDIT_FORM_ID}
            onSubmit={handleSaveSettings}
            noValidate
            sx={{ mt: 1 }}
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                columnGap: 2,
                rowGap: 0,
                alignItems: 'start',
              }}
            >
              <TextField
                label="Назва компанії / бренду"
                value={form.companyName}
                onChange={(e) => handleFieldChange('companyName', e.target.value)}
                required
                size="small"
                sx={fieldHelperSx}
                {...fieldErrorProps('companyName')}
              />
              <TextField
                label="Продавець / Виконавець"
                value={form.sellerName}
                onChange={(e) => handleFieldChange('sellerName', e.target.value)}
                required
                size="small"
                sx={fieldHelperSx}
                {...fieldErrorProps('sellerName')}
              />
              <TextField
                label="Назва банку"
                value={form.bankName}
                onChange={(e) => handleFieldChange('bankName', e.target.value)}
                required
                size="small"
                sx={fieldHelperSx}
                {...fieldErrorProps('bankName')}
              />
              <TextField
                label="IBAN (розрахунковий рахунок)"
                value={form.iban}
                onChange={(e) => handleFieldChange('iban', e.target.value)}
                required
                size="small"
                sx={fieldHelperSx}
                {...fieldErrorProps('iban')}
              />
              <TextField
                label="Код ЄДРПОУ / ІПН"
                value={form.edrpou}
                onChange={(e) => handleFieldChange('edrpou', digitsOnly(e.target.value))}
                required
                size="small"
                inputMode="numeric"
                inputProps={{ inputMode: 'numeric', pattern: '[0-9]*' }}
                sx={fieldHelperSx}
                {...fieldErrorProps('edrpou')}
              />
              <TextField
                label="МФО банку"
                value={form.mfo}
                onChange={(e) => handleFieldChange('mfo', digitsOnly(e.target.value))}
                required
                size="small"
                inputMode="numeric"
                inputProps={{ inputMode: 'numeric', pattern: '[0-9]*' }}
                sx={fieldHelperSx}
                {...fieldErrorProps('mfo')}
              />
              <TextField
                label="Контактний телефон"
                value={form.phone}
                onChange={(e) =>
                  handleFieldChange('phone', formatContactPhoneInput(e.target.value))
                }
                required
                size="small"
                type="tel"
                inputMode="tel"
                sx={fieldHelperSx}
                inputProps={{ inputMode: 'tel' }}
                {...fieldErrorProps('phone')}
              />
              <TextField
                label="Контактний e-mail"
                value={form.email}
                type="email"
                onChange={(e) => handleFieldChange('email', e.target.value)}
                required
                size="small"
                sx={fieldHelperSx}
                {...fieldErrorProps('email')}
              />
              <TextField
                label="Юридична та фактична адреса"
                value={form.address}
                onChange={(e) => handleFieldChange('address', e.target.value)}
                required
                size="small"
                multiline
                rows={2}
                sx={{ ...fieldHelperSx, gridColumn: '1 / -1' }}
                {...fieldErrorProps('address')}
              />
              <TextField
                label={inventoryLabels.installationWarrantyYears}
                type="number"
                value={form.installationWarrantyYears}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    installationWarrantyYears: Number(e.target.value),
                  }))
                }
                required
                size="small"
                inputProps={{ min: 1, max: 50, step: 1 }}
                helperText="Однакова для всіх проектів. Початок — дата введення в експлуатацію."
              />
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 2, gap: 1, flexShrink: 0 }}>
          <Button
            type="button"
            variant="text"
            color="primary"
            onClick={handleRequestClose}
            disabled={saving}
          >
            Скасувати
          </Button>
          <Button
            type="submit"
            form={SETTINGS_EDIT_FORM_ID}
            variant="contained"
            color="primary"
            disabled={saving || !canSave}
          >
            {saving ? 'Збереження…' : 'Зберегти'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={discardConfirmOpen}
        title="Скасувати зміни?"
        message="Незбережені зміни буде втрачено."
        confirmLabel="Скасувати зміни"
        cancelLabel="Продовжити редагування"
        confirmColor="warning"
        onCancel={() => setDiscardConfirmOpen(false)}
        onConfirm={closeEditor}
      />

      <Dialog
        open={pdfPreviewOpen}
        onClose={handleClosePdfPreview}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              height: { xs: '92dvh', sm: '88dvh' },
              maxHeight: 820,
              display: 'flex',
              flexDirection: 'column',
            },
          },
        }}
      >
        <AppDialogTitle onClose={handleClosePdfPreview} sx={{ flexShrink: 0 }}>
          Акт приймання-передачі
        </AppDialogTitle>
        <DialogContent
          sx={{
            pt: 1,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            flex: 1,
          }}
        >
          {pdfPreviewUrl ? (
            <Suspense
              fallback={
                <Stack alignItems="center" justifyContent="center" sx={{ minHeight: 280, py: 4 }}>
                  <CircularProgress size={28} />
                </Stack>
              }
            >
              <PdfPreview
                file={pdfPreviewUrl}
                title="Попередній перегляд акта"
                minHeight={isMobile ? 280 : 640}
                fill={isMobile}
              />
            </Suspense>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 2, gap: 1, flexShrink: 0 }}>
          <Button variant="text" color="primary" onClick={handleClosePdfPreview}>
            Закрити
          </Button>
          <Button
            variant="contained"
            color="primary"
            startIcon={<DownloadIcon />}
            onClick={handleDownloadPdf}
            disabled={!pdfPreviewUrl}
          >
            Завантажити PDF
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
          severity={snackbar.severity}
          variant="filled"
          sx={{ width: '100%' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </>
  )
}
