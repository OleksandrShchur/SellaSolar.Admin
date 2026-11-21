import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import CloudUploadIcon from '@mui/icons-material/CloudUpload'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import AttachMoneyIcon from '@mui/icons-material/AttachMoney'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import { useSettings } from '../settings/SettingsContext'
import { settingsApi } from '../api'
import { brandColors } from '../theme'
import { panelPad, surfaceSx } from '../components/DetailPanel'
import { formatMoney, getCurrencySymbol } from '../utils/labels'

const CURRENCY_OPTIONS = [
  { code: 'USD', symbol: '$', label: 'USD ($)', title: 'Долар США' },
  { code: 'UAH', symbol: '₴', label: 'UAH (₴)', title: 'Гривня' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)', title: 'Євро' },
]

export default function SettingsPage() {
  const { settings, updateSettingsState } = useSettings()

  const [form, setForm] = useState({
    companyName: '',
    sellerName: '',
    bankName: '',
    iban: '',
    edrpou: '',
    mfo: '',
    phone: '',
    address: '',
    email: '',
    currency: 'USD',
  })

  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [saving, setSaving] = useState(false)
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
        companyName: settings.companyName || '',
        sellerName: settings.sellerName || '',
        bankName: settings.bankName || '',
        iban: settings.iban || '',
        edrpou: settings.edrpou || '',
        mfo: settings.mfo || '',
        phone: settings.phone || '',
        address: settings.address || '',
        email: settings.email || '',
        currency: settings.currency || 'USD',
      })
    }
  }, [settings])

  const handleFieldChange = (field: keyof typeof form, value: string) => {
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

  const handleResetLogo = async () => {
    setUploadingLogo(true)
    try {
      const updated = await settingsApi.deleteLogo()
      updateSettingsState(updated)
      setSnackbar({
        open: true,
        message: 'Логотип скинуто до стандартного.',
        severity: 'info',
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Помилка скидання логотипу'
      setSnackbar({
        open: true,
        message,
        severity: 'error',
      })
    } finally {
      setUploadingLogo(false)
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

  const activeCurrencySymbol = getCurrencySymbol(form.currency)
  const currentLogoSrc = settings?.logoUrl || '/sella-solar-sticker.png'

  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto', pb: 6 }}>
      {/* Header */}
      <Box sx={{ mb: 3 }}>
        <Typography variant="h5" component="h1" fontWeight={700} gutterBottom>
          Налаштування системи
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Керування брендингом компанії, робочою валютою та реквізитами для формування актів і накладних.
        </Typography>
      </Box>

      <form onSubmit={handleSaveSettings}>
        <Stack spacing={3}>
          {/* Section 1: Logo */}
          <Card sx={{ ...surfaceSx, overflow: 'hidden' }}>
            <CardContent sx={{ p: panelPad }}>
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
                    bgcolor: 'background.default',
                    borderRadius: 2,
                    minHeight: 140,
                    borderColor: 'divider',
                  }}
                >
                  <Box
                    component="img"
                    src={currentLogoSrc}
                    alt="Current Logo"
                    sx={{
                      maxHeight: 70,
                      maxWidth: '100%',
                      objectFit: 'contain',
                      mb: 1.5,
                    }}
                  />
                  <Chip
                    size="small"
                    label={settings?.logoUrl ? 'Власне лого' : 'Стандартне лого'}
                    color={settings?.logoUrl ? 'primary' : 'default'}
                    variant={settings?.logoUrl ? 'filled' : 'outlined'}
                  />
                </Paper>

                {/* Upload Actions & Instructions */}
                <Stack spacing={1.5}>
                  <Typography variant="body2" fontWeight={600}>
                    Оновлення файлу логотипу
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Завантажене зображення автоматично замінює стандартний логотип у навігаційній панелі,
                    на екрані входу та у правому верхньому кутку згенерованих PDF-актів.
                  </Typography>

                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ pt: 1 }}>
                    <Button
                      variant="contained"
                      component="label"
                      startIcon={uploadingLogo ? <CircularProgress size={18} color="inherit" /> : <CloudUploadIcon />}
                      disabled={uploadingLogo}
                    >
                      {uploadingLogo ? 'Завантаження...' : 'Завантажити нове лого'}
                      <input
                        type="file"
                        hidden
                        accept=".png,.jpg,.jpeg,.svg,.webp"
                        onChange={handleLogoUpload}
                      />
                    </Button>

                    {settings?.logoUrl && (
                      <Button
                        variant="outlined"
                        color="secondary"
                        startIcon={<DeleteOutlineIcon />}
                        onClick={handleResetLogo}
                        disabled={uploadingLogo}
                      >
                        Скинути до стандартного
                      </Button>
                    )}
                  </Stack>
                  <Typography variant="caption" color="text.disabled">
                    Підтримуються формати PNG, JPEG, SVG, WebP (до 10 МБ). Рекомендовано прозорий фон.
                  </Typography>
                </Stack>
              </Box>
            </CardContent>
          </Card>

          {/* Section 2: Currency */}
          <Card sx={{ ...surfaceSx, overflow: 'hidden' }}>
            <CardContent sx={{ p: panelPad }}>
              <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 2 }}>
                <AttachMoneyIcon color="primary" />
                <Typography variant="h6" fontWeight={700}>
                  Основна валюта системи
                </Typography>
              </Stack>
              <Divider sx={{ mb: 2.5 }} />

              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Оберіть валюту, яка використовуватиметься для відображення вартості матеріалів, робіт,
                витрат та у підсумкових актах і накладних.
              </Typography>

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
                  gap: 2,
                  mb: 2.5,
                }}
              >
                {CURRENCY_OPTIONS.map((item) => {
                  const isSelected = form.currency === item.code
                  return (
                    <Paper
                      key={item.code}
                      onClick={() => handleFieldChange('currency', item.code)}
                      variant="outlined"
                      sx={{
                        p: 2,
                        cursor: 'pointer',
                        borderRadius: 2,
                        border: '2px solid',
                        borderColor: isSelected ? 'primary.main' : 'divider',
                        bgcolor: isSelected ? 'action.selected' : 'background.paper',
                        transition: 'all 0.15s ease-in-out',
                        '&:hover': {
                          borderColor: isSelected ? 'primary.dark' : 'primary.light',
                          bgcolor: 'action.hover',
                        },
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="subtitle1" fontWeight={700}>
                            {item.label}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {item.title}
                          </Typography>
                        </Box>
                        <Chip
                          label={item.symbol}
                          size="small"
                          color={isSelected ? 'primary' : 'default'}
                          sx={{ fontWeight: 700 }}
                        />
                      </Stack>
                    </Paper>
                  )
                })}
              </Box>

              {/* Currency Preview Bar */}
              <Paper
                variant="outlined"
                sx={{
                  p: 1.5,
                  bgcolor: 'background.default',
                  borderRadius: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 1.5,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  Приклад відображення суми в системі:
                </Typography>
                <Typography variant="body2" fontWeight={700}>
                  {formatMoney(15800, form.currency)} &nbsp;·&nbsp; {formatMoney(245.5, form.currency)}
                </Typography>
              </Paper>
            </CardContent>
          </Card>

          {/* Section 3: Company & Payment Information */}
          <Card sx={{ ...surfaceSx, overflow: 'hidden' }}>
            <CardContent sx={{ p: panelPad }}>
              <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 2 }}>
                <ReceiptLongIcon color="primary" />
                <Typography variant="h6" fontWeight={700}>
                  Реквізити та інформація про оплату для актів / накладних
                </Typography>
              </Stack>
              <Divider sx={{ mb: 2.5 }} />

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', lg: '1fr 380px' },
                  gap: 3,
                }}
              >
                {/* Form fields */}
                <Stack spacing={2}>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                    <TextField
                      label="Назва компанії / бренду"
                      value={form.companyName}
                      onChange={(e) => handleFieldChange('companyName', e.target.value)}
                      required
                      size="small"
                      helperText="Відображається у заголовку документів"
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
                    />
                    <TextField
                      label="МФО банку"
                      value={form.mfo}
                      onChange={(e) => handleFieldChange('mfo', e.target.value)}
                      required
                      size="small"
                    />
                  </Box>

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                    <TextField
                      label="Контактний телефон"
                      value={form.phone}
                      onChange={(e) => handleFieldChange('phone', e.target.value)}
                      required
                      size="small"
                    />
                    <TextField
                      label="Контактний e-mail"
                      value={form.email}
                      type="email"
                      onChange={(e) => handleFieldChange('email', e.target.value)}
                      required
                      size="small"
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

                {/* Live Preview Panel of Invoice Header */}
                <Paper
                  variant="outlined"
                  sx={{
                    p: 2.5,
                    bgcolor: '#FFFFFF',
                    borderColor: 'divider',
                    borderRadius: 2,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                  }}
                >
                  <Typography variant="overline" color="text.secondary" fontWeight={700} display="block" gutterBottom>
                    Попередній перегляд у PDF-акті
                  </Typography>

                  {/* Header preview */}
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5, pb: 1, borderBottom: '2px solid', borderColor: brandColors.secondary }}>
                    <Box>
                      <Typography variant="h6" fontWeight={800} color="secondary.main" sx={{ lineHeight: 1.1 }}>
                        {form.companyName || 'SELLA SOLAR'}
                      </Typography>
                      <Typography variant="caption" fontWeight={700} color="text.secondary">
                        АКТ ПРИЙМАННЯ-ПЕРЕДАЧІ ОБЛАДНАННЯ
                      </Typography>
                    </Box>
                    <Box
                      component="img"
                      src={currentLogoSrc}
                      alt="Logo Preview"
                      sx={{ height: 32, maxWidth: 60, objectFit: 'contain' }}
                    />
                  </Stack>

                  {/* Parties box */}
                  <Box sx={{ bgcolor: 'action.hover', p: 1, borderRadius: 1, mb: 1.5 }}>
                    <Typography variant="caption" fontWeight={700} color="secondary.main" display="block">
                      1. СТОРОНИ ТА ОБ'ЄКТ
                    </Typography>
                  </Box>

                  <Box sx={{ pl: 0.5 }}>
                    <Typography variant="caption" fontWeight={700} color="secondary.main" display="block">
                      ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ
                    </Typography>
                    <Typography variant="caption" display="block" sx={{ mt: 0.5, lineHeight: 1.35 }}>
                      {form.sellerName || 'ФОП'}<br />
                      {form.bankName || 'Банк'}<br />
                      IBAN: {form.iban || '—'}<br />
                      ЄДРПОУ: {form.edrpou || '—'}<br />
                      МФО: {form.mfo || '—'}<br />
                      тел. {form.phone || '—'}<br />
                      {form.address || '—'}<br />
                      e.mail: {form.email || '—'}
                    </Typography>
                  </Box>

                  {/* Sample table column preview */}
                  <Box sx={{ mt: 2, pt: 1.5, borderTop: '1px dashed', borderColor: 'divider' }}>
                    <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
                      Зразок стовпців таблиці:
                    </Typography>
                    <Paper
                      variant="outlined"
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 80px 80px',
                        p: 0.75,
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        bgcolor: 'action.hover',
                      }}
                    >
                      <Box>Найменування</Box>
                      <Box sx={{ textAlign: 'center' }}>Ціна | {activeCurrencySymbol}</Box>
                      <Box sx={{ textAlign: 'center' }}>Сума | {activeCurrencySymbol}</Box>
                    </Paper>
                  </Box>
                </Paper>
              </Box>
            </CardContent>
          </Card>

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
    </Box>
  )
}
