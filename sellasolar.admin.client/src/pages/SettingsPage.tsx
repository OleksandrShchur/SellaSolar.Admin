import {
  lazy,
  Suspense,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Paper,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import CloudUploadIcon from '@mui/icons-material/CloudUpload'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import AttachMoneyIcon from '@mui/icons-material/AttachMoney'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf'
import DownloadIcon from '@mui/icons-material/Download'
import { useSettings } from '../settings/SettingsContext'
import { settingsApi } from '../api'
import type { UpdateAppSettingsRequest } from '../api/types'
import { panelPad, surfaceSx } from '../components/DetailPanel'
import { formatMoney, getCurrencySymbol } from '../utils/labels'
import ConfirmDialog from '../components/ConfirmDialog'

const PdfPreview = lazy(() => import('../components/PdfPreview'))

const CURRENCY_OPTIONS = [
  { code: 'USD', symbol: '$', label: 'USD ($)', title: 'Долар США' },
  { code: 'UAH', symbol: '₴', label: 'UAH (₴)', title: 'Гривня' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)', title: 'Євро' },
]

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
}

const BRAND_ORANGE = '#E6670C'

export default function SettingsPage() {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const { settings, updateSettingsState } = useSettings()

  const [form, setForm] = useState<UpdateAppSettingsRequest>(DEFAULT_SETTINGS)

  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [confirmDeleteLogoOpen, setConfirmDeleteLogoOpen] = useState(false)
  const [deletingLogo, setDeletingLogo] = useState(false)
  const [saving, setSaving] = useState(false)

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

  useEffect(() => {
    if (settings) {
      setForm({
        companyName: settings.companyName || DEFAULT_SETTINGS.companyName,
        sellerName: settings.sellerName || DEFAULT_SETTINGS.sellerName,
        bankName: settings.bankName || DEFAULT_SETTINGS.bankName,
        iban: settings.iban || DEFAULT_SETTINGS.iban,
        edrpou: settings.edrpou || DEFAULT_SETTINGS.edrpou,
        mfo: settings.mfo || DEFAULT_SETTINGS.mfo,
        phone: settings.phone || DEFAULT_SETTINGS.phone,
        address: settings.address || DEFAULT_SETTINGS.address,
        email: settings.email || DEFAULT_SETTINGS.email,
        currency: settings.currency || DEFAULT_SETTINGS.currency,
      })
    }
  }, [settings])

  const handleFieldChange = (field: keyof UpdateAppSettingsRequest, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingLogo(true)
    try {
      const updated = await settingsApi.uploadLogo(file)
      updateSettingsState(updated)
      setSnackbar({
        open: true,
        message: 'Логотип успішно оновлено!',
        severity: 'success',
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Помилка завантаження логотипу'
      setSnackbar({
        open: true,
        message,
        severity: 'error',
      })
    } finally {
      setUploadingLogo(false)
      e.target.value = ''
    }
  }

  const handleConfirmDeleteLogo = async () => {
    setDeletingLogo(true)
    try {
      const updated = await settingsApi.deleteLogo()
      updateSettingsState(updated)
      setConfirmDeleteLogoOpen(false)
      setSnackbar({
        open: true,
        message: 'Логотип успішно видалено.',
        severity: 'info',
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Помилка видалення логотипу'
      setSnackbar({
        open: true,
        message,
        severity: 'error',
      })
    } finally {
      setDeletingLogo(false)
    }
  }

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const updated = await settingsApi.update(form)
      updateSettingsState(updated)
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
      const { blob, fileName } = await settingsApi.sampleReport(form)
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

  const activeCurrencySymbol = getCurrencySymbol(form.currency)
  const currentLogoSrc = settings?.logoUrl || null

  const formatPricePreview = (amount: number) => {
    return activeCurrencySymbol === '$' ? `${amount}$` : `${amount} ${activeCurrencySymbol}`
  }

  return (
    <>
      <form onSubmit={handleSaveSettings}>
        <Stack spacing={2.5}>
          {/* Section 1: Logo */}
          <Box sx={{ p: panelPad, ...surfaceSx }}>
            <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 2 }}>
              <ImageOutlinedIcon color="primary" />
              <Typography variant="h6" fontWeight={700}>
                Логотип порталу та актів
              </Typography>
            </Stack>
            <Divider sx={{ mb: 2.5 }} />

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '280px 1fr' },
                gap: 3,
                alignItems: 'center',
              }}
            >
              {/* Logo Display Box */}
              <Paper
                variant="outlined"
                sx={{
                  p: 2,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: '#FFFFFF',
                  borderRadius: 2,
                  minHeight: 140,
                  borderColor: 'divider',
                  borderStyle: currentLogoSrc ? 'solid' : 'dashed',
                }}
              >
                {currentLogoSrc ? (
                  <>
                    <Box
                      component="img"
                      src={currentLogoSrc}
                      alt="Логотип порталу"
                      sx={{
                        maxHeight: 70,
                        maxWidth: '100%',
                        objectFit: 'contain',
                        mb: 1.5,
                      }}
                    />
                    <Chip
                      size="small"
                      label="Логотип завантажено"
                      color="success"
                      variant="filled"
                    />
                  </>
                ) : (
                  <>
                    <ImageOutlinedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                    <Typography variant="body2" color="text.secondary" fontWeight={500} sx={{ mb: 1 }}>
                      Логотип не встановлено
                    </Typography>
                    <Chip
                      size="small"
                      label="Без логотипу"
                      color="default"
                      variant="outlined"
                    />
                  </>
                )}
              </Paper>

              {/* Upload Actions & Instructions */}
              <Stack spacing={1.5}>
                <Typography variant="body2" fontWeight={600}>
                  Керування логотипом
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Завантажене зображення використовується у навігаційній панелі, на екрані входу та у
                  згенерованих PDF-актах. Якщо логотип не завантажено — відображається лише назва компанії.
                </Typography>

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ pt: 1 }}>
                  <Button
                    variant="contained"
                    component="label"
                    startIcon={uploadingLogo ? <CircularProgress size={18} color="inherit" /> : <CloudUploadIcon />}
                    disabled={uploadingLogo}
                  >
                    {uploadingLogo
                      ? 'Завантаження...'
                      : currentLogoSrc
                        ? 'Завантажити новий логотип'
                        : 'Завантажити логотип'}
                    <input
                      type="file"
                      hidden
                      accept=".png,.jpg,.jpeg,.svg,.webp"
                      onChange={handleLogoUpload}
                    />
                  </Button>

                  {currentLogoSrc && (
                    <Button
                      variant="outlined"
                      color="error"
                      startIcon={<DeleteOutlineIcon />}
                      onClick={() => setConfirmDeleteLogoOpen(true)}
                      disabled={uploadingLogo || deletingLogo}
                    >
                      Видалити логотип
                    </Button>
                  )}
                </Stack>
                <Typography variant="caption" color="text.disabled">
                  Підтримуються формати PNG, JPEG, SVG, WebP (до 10 МБ). Рекомендовано прозорий фон.
                </Typography>
              </Stack>
            </Box>
          </Box>

          {/* Section 2: Currency */}
          <Box sx={{ p: panelPad, ...surfaceSx }}>
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', md: 'center' }}
              spacing={2}
            >
              <Box sx={{ maxWidth: 580 }}>
                <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 0.5 }}>
                  <AttachMoneyIcon color="primary" />
                  <Typography variant="h6" fontWeight={700}>
                    Основна валюта системи
                  </Typography>
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Валюта за замовчуванням для цін на складі, розрахунків у проєктах та формування друкованих актів.
                </Typography>
              </Box>

              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                alignItems={{ xs: 'stretch', sm: 'center' }}
                spacing={1.5}
                sx={{ width: { xs: '100%', md: 'auto' } }}
              >
                <ToggleButtonGroup
                  value={form.currency}
                  exclusive
                  onChange={(_, val) => {
                    if (val) handleFieldChange('currency', val)
                  }}
                  aria-label="Основна валюта системи"
                  sx={{
                    bgcolor: '#FFFFFF',
                    borderRadius: '9999px',
                    p: '4px',
                    border: '1px solid',
                    borderColor: 'divider',
                    display: 'flex',
                    '& .MuiToggleButton-root': {
                      flex: { xs: 1, sm: 'none' },
                      px: { xs: 2, sm: 2.25 },
                      py: 0.85,
                      textTransform: 'none',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      borderRadius: '9999px !important',
                      border: 'none',
                      color: 'text.secondary',
                      transition: 'all 0.15s ease-in-out',
                      '&:hover': {
                        bgcolor: 'action.hover',
                        color: 'text.primary',
                      },
                      '&.Mui-selected': {
                        bgcolor: 'primary.main',
                        color: 'primary.contrastText',
                        fontWeight: 700,
                        boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
                        '&:hover': {
                          bgcolor: 'primary.dark',
                        },
                      },
                    },
                  }}
                >
                  {CURRENCY_OPTIONS.map((item) => (
                    <Tooltip key={item.code} title={item.title} arrow placement="top">
                      <ToggleButton value={item.code}>
                        <Stack direction="row" alignItems="center" spacing={0.75} justifyContent="center">
                          <Typography component="span" fontWeight={800} fontSize="0.95rem">
                            {item.symbol}
                          </Typography>
                          <Typography component="span" fontWeight="inherit" fontSize="0.875rem">
                            {item.code}
                          </Typography>
                        </Stack>
                      </ToggleButton>
                    </Tooltip>
                  ))}
                </ToggleButtonGroup>

                <Paper
                  variant="outlined"
                  sx={{
                    px: 1.75,
                    py: 0.85,
                    bgcolor: '#FFFFFF',
                    borderRadius: '9999px',
                    borderColor: 'divider',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: { xs: 'space-between', sm: 'center' },
                    gap: 1,
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Зразок:
                  </Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {formatMoney(15800, form.currency)}
                  </Typography>
                </Paper>
              </Stack>
            </Stack>
          </Box>

          {/* Section 3: Company & Payment Information Form */}
          <Box sx={{ p: panelPad, ...surfaceSx }}>
            <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 2 }}>
              <ReceiptLongIcon color="primary" />
              <Typography variant="h6" fontWeight={700}>
                Реквізити та інформація про оплату
              </Typography>
            </Stack>
            <Divider sx={{ mb: 2.5 }} />

            <Stack spacing={2.5}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="Назва компанії / бренду"
                  value={form.companyName}
                  onChange={(e) => handleFieldChange('companyName', e.target.value)}
                  required
                  size="small"
                  helperText="Відображається у заголовку документів (напр. SELLA SOLAR)"
                />
                <TextField
                  label="Продавець / Виконавець"
                  value={form.sellerName}
                  onChange={(e) => handleFieldChange('sellerName', e.target.value)}
                  required
                  size="small"
                  helperText="Наприклад: ФОП Карлічук Я.В."
                />
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="Назва банку"
                  value={form.bankName}
                  onChange={(e) => handleFieldChange('bankName', e.target.value)}
                  required
                  size="small"
                  helperText="Наприклад: АТ «УНІВЕРСАЛ БАНК»"
                />
                <TextField
                  label="IBAN (розрахунковий рахунок)"
                  value={form.iban}
                  onChange={(e) => handleFieldChange('iban', e.target.value)}
                  required
                  size="small"
                  helperText="Наприклад: UA233220010000026000350064724"
                />
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="Код ЄДРПОУ / ІПН"
                  value={form.edrpou}
                  onChange={(e) => handleFieldChange('edrpou', e.target.value)}
                  required
                  size="small"
                  helperText="Наприклад: 3695303673"
                />
                <TextField
                  label="МФО банку"
                  value={form.mfo}
                  onChange={(e) => handleFieldChange('mfo', e.target.value)}
                  required
                  size="small"
                  helperText="Наприклад: 322001"
                />
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="Контактний телефон"
                  value={form.phone}
                  onChange={(e) => handleFieldChange('phone', e.target.value)}
                  required
                  size="small"
                  helperText="Наприклад: 068 66 96 774"
                />
                <TextField
                  label="Контактний e-mail"
                  value={form.email}
                  type="email"
                  onChange={(e) => handleFieldChange('email', e.target.value)}
                  required
                  size="small"
                  helperText="Наприклад: sella.solarix@gmail.com"
                />
              </Box>

              <TextField
                label="Юридична та фактична адреса"
                value={form.address}
                onChange={(e) => handleFieldChange('address', e.target.value)}
                required
                size="small"
                multiline
                rows={2}
                helperText="Наприклад: селище Товсте, вул.С.Наливайка 67"
              />
            </Stack>
          </Box>

          {/* Section 4: Authentic Full Document Sheet Preview */}
          <Box sx={{ p: panelPad, ...surfaceSx }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ sm: 'center' }}
              spacing={1.5}
              sx={{ mb: 2 }}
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
              >
                {pdfGenerating ? 'Генерація...' : 'Відкрити у форматі PDF'}
              </Button>
            </Stack>
            <Divider sx={{ mb: 3 }} />

            {/* Exact A4 Document Sheet Paper */}
            <Box sx={{ overflowX: 'auto', pb: 1 }}>
              <Paper
                elevation={2}
                sx={{
                  width: '100%',
                  minWidth: { xs: 580, sm: 680 },
                  maxWidth: 780,
                  mx: 'auto',
                  bgcolor: '#FFFFFF',
                  border: '1px solid #D5D5D5',
                  p: { xs: 2.5, sm: 4.5 },
                  fontFamily: '"Lato", "Roboto", "Helvetica", "Arial", sans-serif',
                  color: '#000000',
                }}
              >
                {/* Document Header */}
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                  <Box sx={{ flex: 1, textAlign: 'center', pl: currentLogoSrc ? 6 : 0 }}>
                    <Typography
                      sx={{
                        fontSize: '1.75rem',
                        fontWeight: 800,
                        color: BRAND_ORANGE,
                        letterSpacing: '0.04em',
                        lineHeight: 1.1,
                        fontFamily: 'inherit',
                      }}
                    >
                      {form.companyName || 'SELLA SOLAR'}
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        mt: 0.75,
                        lineHeight: 1.35,
                        fontFamily: 'inherit',
                        whiteSpace: 'pre-line',
                      }}
                    >
                      {'АКТ ПРИЙМАННЯ-ПЕРЕДАЧІ ОБЛАДНАННЯ\nТА ВИКОНАНИХ РОБІТ №2'}
                    </Typography>
                  </Box>
                  {currentLogoSrc && (
                    <Box sx={{ width: 60, flexShrink: 0, textAlign: 'right' }}>
                      <Box
                        component="img"
                        src={currentLogoSrc}
                        alt="Logo"
                        sx={{ maxHeight: 48, maxWidth: 60, objectFit: 'contain' }}
                      />
                    </Box>
                  )}
                </Box>

                {/* Orange brand bar */}
                <Box sx={{ height: '1.5px', bgcolor: BRAND_ORANGE, mt: 1, mb: 1.5 }} />

                {/* 1. СТОРОНИ ТА ОБ'ЄКТ */}
                <Box
                  sx={{
                    bgcolor: '#EEEEEE',
                    border: '0.6px solid #BDBDBD',
                    px: 1,
                    py: 0.4,
                    mb: 1.25,
                  }}
                >
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#000000', fontFamily: 'inherit' }}>
                    1. СТОРОНИ ТА ОБ'ЄКТ
                  </Typography>
                </Box>

                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, mb: 2, px: 0.5 }}>
                  {/* Left: ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ */}
                  <Box>
                    <Typography
                      sx={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: BRAND_ORANGE,
                        mb: 0.5,
                        fontFamily: 'inherit',
                      }}
                    >
                      ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ
                    </Typography>
                    <Typography sx={{ fontSize: '0.72rem', lineHeight: 1.45, color: '#000000', fontFamily: 'inherit' }}>
                      {form.sellerName || DEFAULT_SETTINGS.sellerName}<br />
                      {form.bankName || DEFAULT_SETTINGS.bankName}<br />
                      IBAN: {form.iban || DEFAULT_SETTINGS.iban}<br />
                      ЄДРПОУ: {form.edrpou || DEFAULT_SETTINGS.edrpou}<br />
                      МФО: {form.mfo || DEFAULT_SETTINGS.mfo}<br />
                      тел. {form.phone || DEFAULT_SETTINGS.phone}<br />
                      {form.address || DEFAULT_SETTINGS.address}<br />
                      e.mail: {form.email || DEFAULT_SETTINGS.email}
                    </Typography>
                  </Box>

                  {/* Right: КЛІЄНТ/ЗАМОВНИК */}
                  <Box>
                    <Typography
                      sx={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: BRAND_ORANGE,
                        mb: 0.5,
                        fontFamily: 'inherit',
                      }}
                    >
                      КЛІЄНТ/ЗАМОВНИК
                    </Typography>
                    <Typography sx={{ fontSize: '0.72rem', lineHeight: 1.45, color: '#000000', fontFamily: 'inherit' }}>
                      ТОВ «Сонячний Офіс»<br />
                      м. Київ, вул. Нижній Вал, 5<br />
                      тел.044 11 12 233
                    </Typography>
                  </Box>
                </Box>

                {/* 2. ПЕРЕДАНЕ ОБЛАДНАННЯ ТА МАТЕРІАЛИ. ВИКОНАНІ РОБОТИ */}
                <Box
                  sx={{
                    bgcolor: '#EEEEEE',
                    border: '0.6px solid #BDBDBD',
                    px: 1,
                    py: 0.4,
                    mb: 1.25,
                  }}
                >
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#000000', fontFamily: 'inherit' }}>
                    2. ПЕРЕДАНЕ ОБЛАДНАННЯ ТА МАТЕРІАЛИ. ВИКОНАНІ РОБОТИ
                  </Typography>
                </Box>

                {/* Table with sharp borders */}
                <Box sx={{ mb: 2 }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      fontSize: '0.72rem',
                      border: '0.6px solid #000000',
                    }}
                  >
                    <thead>
                      <tr style={{ backgroundColor: '#EEEEEE' }}>
                        <th style={{ border: '0.6px solid #000000', padding: '4px 3px', width: '30px', textAlign: 'center' }}>
                          №
                        </th>
                        <th style={{ border: '0.6px solid #000000', padding: '4px 6px', textAlign: 'left' }}>
                          Найменування
                        </th>
                        <th style={{ border: '0.6px solid #000000', padding: '4px 4px', width: '80px', textAlign: 'center' }}>
                          Ціна | {activeCurrencySymbol}
                        </th>
                        <th style={{ border: '0.6px solid #000000', padding: '4px 4px', width: '55px', textAlign: 'center' }}>
                          К-сть.
                        </th>
                        <th style={{ border: '0.6px solid #000000', padding: '4px 4px', width: '90px', textAlign: 'center' }}>
                          Сума | {activeCurrencySymbol}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 3px', textAlign: 'center' }}>1</td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 6px' }}>Сонячна панель 400Вт</td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 4px', textAlign: 'center' }}>
                          {formatPricePreview(5500)}
                        </td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 4px', textAlign: 'center' }}>36</td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 4px', textAlign: 'center' }}>
                          {formatPricePreview(198000)}
                        </td>
                      </tr>
                      <tr>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 3px', textAlign: 'center' }}>2</td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 6px' }}>Інвертор 5кВт</td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 4px', textAlign: 'center' }}>
                          {formatPricePreview(20000)}
                        </td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 4px', textAlign: 'center' }}>2</td>
                        <td style={{ border: '0.6px solid #000000', padding: '4px 4px', textAlign: 'center' }}>
                          {formatPricePreview(40000)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </Box>

                {/* 3. СЕРІЙНІ НОМЕРИ ТА ГАРАНТІЯ */}
                <Box
                  sx={{
                    bgcolor: '#EEEEEE',
                    border: '0.6px solid #BDBDBD',
                    px: 1,
                    py: 0.4,
                    mb: 1.25,
                  }}
                >
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#000000', fontFamily: 'inherit' }}>
                    3. СЕРІЙНІ НОМЕРИ ТА ГАРАНТІЯ
                  </Typography>
                </Box>

                <Box sx={{ px: 0.5, mb: 1.5 }}>
                  <Typography sx={{ fontSize: '0.7rem', color: '#000000', lineHeight: 1.5, fontFamily: 'inherit' }}>
                    Гарантія від виробника на обладнання Deye - 10 років.<br />
                    Серійний номер інвертора: ________________<br />
                    Серійний номер акумулятора: ________________<br />
                    Гарантія на монтаж 1 рік. (21.11.2026 - 21.11.2027) Введення в експлуатацію СЕС: 21 Листопада 2026
                  </Typography>
                </Box>

                {/* 4. ВАРТІСТЬ ТА РОЗРАХУНКИ */}
                <Box
                  sx={{
                    bgcolor: '#EEEEEE',
                    border: '0.6px solid #BDBDBD',
                    px: 1,
                    py: 0.4,
                    mb: 1.25,
                  }}
                >
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#000000', fontFamily: 'inherit' }}>
                    4. ВАРТІСТЬ ТА РОЗРАХУНКИ
                  </Typography>
                </Box>

                <Box sx={{ mb: 1.5 }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      fontSize: '0.72rem',
                      border: '0.6px solid #000000',
                    }}
                  >
                    <tbody>
                      <tr>
                        <td style={{ border: '0.6px solid #000000', padding: '5px 6px', width: '70%' }}>
                          Загальна вартість обладнання та робіт
                        </td>
                        <td style={{ border: '0.6px solid #000000', padding: '5px 6px', textAlign: 'right', fontWeight: 700 }}>
                          {formatPricePreview(238000)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </Box>

                {/* 5. ПІДТВЕРДЖЕННЯ ПРИЙМАННЯ */}
                <Box
                  sx={{
                    bgcolor: '#EEEEEE',
                    border: '0.6px solid #BDBDBD',
                    px: 1,
                    py: 0.4,
                    mb: 1.25,
                  }}
                >
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#000000', fontFamily: 'inherit' }}>
                    5. ПІДТВЕРДЖЕННЯ ПРИЙМАННЯ
                  </Typography>
                </Box>

                <Box sx={{ px: 0.5, mb: 2 }}>
                  <Typography sx={{ fontSize: '0.7rem', color: '#000000', lineHeight: 1.35, fontFamily: 'inherit' }}>
                    Замовник підтверджує, що роботи виконані в повному обсязі, а обладнання передане відповідно до погодженої специфікації. Зауважень щодо якості виконаних робіт, комплектності та стану обладнання Замовник не має.
                  </Typography>
                </Box>

                {/* Signatures */}
                <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 0.5, pt: 1 }}>
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#000000', fontFamily: 'inherit' }}>
                    ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ: ________________
                  </Typography>
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#000000', fontFamily: 'inherit' }}>
                    ЗАМОВНИК: ________________
                  </Typography>
                </Box>
              </Paper>
            </Box>
          </Box>

          {/* Action Bar */}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
            <Button
              type="submit"
              variant="contained"
              size="large"
              startIcon={saving ? <CircularProgress size={20} color="inherit" /> : <SaveOutlinedIcon />}
              disabled={saving}
              sx={{ px: 4, py: 1.25, fontWeight: 700 }}
            >
              {saving ? 'Збереження...' : 'Зберегти налаштування'}
            </Button>
          </Box>
        </Stack>
      </form>

      {/* Real PDF Preview Modal Dialog (matches Image 2 identically) */}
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
        <DialogTitle sx={{ flexShrink: 0 }}>Акт приймання-передачі</DialogTitle>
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

      {/* Confirm Delete Logo Dialog */}
      <ConfirmDialog
        open={confirmDeleteLogoOpen}
        title="Видалити логотип?"
        message="Ви впевнені, що хочете видалити логотип? Портал, екран входу та згенеровані акти відображатимуться без логотипу."
        confirmLabel="Видалити"
        confirmingLabel="Видалення…"
        cancelLabel="Скасувати"
        confirmColor="error"
        confirming={deletingLogo}
        onCancel={() => !deletingLogo && setConfirmDeleteLogoOpen(false)}
        onConfirm={handleConfirmDeleteLogo}
      />

      {/* Snackbar feedback */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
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
