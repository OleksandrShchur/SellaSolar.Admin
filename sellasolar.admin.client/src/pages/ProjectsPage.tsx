import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { DataGrid, type GridColDef } from '@mui/x-data-grid'
import AddIcon from '@mui/icons-material/Add'
import ClearIcon from '@mui/icons-material/Clear'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import SearchIcon from '@mui/icons-material/Search'
import { projectsApi } from '../api'
import type { InventoryCurrency, ProjectListItem, ProjectStatus } from '../api/types'
import {
  applyPhoneInputChange,
  digitsOnly,
  formatDate,
  hasInvalidNumericChars,
  getCurrencyLabel,
  INVENTORY_CURRENCIES,
  phoneInputHelperText,
  renderInventoryCurrencySelectValue,
} from '../utils/labels'
import { useSettings } from '../settings/SettingsContext'
import AppDialogTitle from '../components/AppDialogTitle'
import MobileListPagination, { MOBILE_LIST_PAGE_SIZE } from '../components/MobileListPagination'
import { ProjectStatusChip } from '../components/StatusChips'
import AddFab from '../components/AddFab'
import CustomDataEditor, {
  isCustomDataValid,
  normalizeCustomData,
  type CustomDataRow,
} from '../components/CustomDataEditor'
import { surfaceSx, panelPad, dataGridSx } from '../components/DetailPanel'
import { CardListSkeleton } from '../components/PageSkeletons'
import { AnimatePresence, AnimatedList, AnimatedListItem } from '../motion/AnimatedList'
import AnimatedNumber from '../motion/AnimatedNumber'
import SpotlightSurface from '../motion/SpotlightSurface'

type StatusFilter = '' | ProjectStatus

const toggleButtonSx = {
  flexShrink: 0,
  '& .MuiToggleButton-root': {
    px: 1.75,
    textTransform: 'none',
    fontWeight: 600,
  },
} as const

const emptyForm = {
  name: '',
  description: '',
  address: '',
  status: 'Awaiting' as ProjectStatus,
  currency: 'USD' as InventoryCurrency,
  customerName: '',
  customerPhone: '',
  customerEmail: '',
  customData: [] as CustomDataRow[],
}

function statusChip(status: ProjectStatus) {
  return <ProjectStatusChip status={status} />
}

export default function ProjectsPage() {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const phoneDialog = useMediaQuery(theme.breakpoints.down('sm'))
  const navigate = useNavigate()
  const { currency: defaultCurrency } = useSettings()

  const [rows, setRows] = useState<ProjectListItem[]>([])
  const [mobilePage, setMobilePage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [customDataErrors, setCustomDataErrors] = useState(false)
  const [saving, setSaving] = useState(false)

  const openCreateDialog = () => {
    setForm({ ...emptyForm, currency: defaultCurrency as InventoryCurrency })
    setCustomDataErrors(false)
    setOpen(true)
  }

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await projectsApi.list(statusFilter || undefined, search || undefined))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити проекти')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const trimmed = searchInput.trim()
    const timer = window.setTimeout(() => {
      setSearch(trimmed.length >= 2 ? trimmed : '')
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    setMobilePage(1)
    void load()
  }, [statusFilter, search])

  const mobilePageCount = Math.max(1, Math.ceil(rows.length / MOBILE_LIST_PAGE_SIZE))
  const currentMobilePage = Math.min(mobilePage, mobilePageCount)
  const mobileRows = rows.slice(
    (currentMobilePage - 1) * MOBILE_LIST_PAGE_SIZE,
    currentMobilePage * MOBILE_LIST_PAGE_SIZE,
  )

  const columns: GridColDef<ProjectListItem>[] = [
    {
      field: 'name',
      headerName: 'Назва',
      flex: 1.2,
      minWidth: 180,
      renderCell: (params) => (
        <Box sx={{ display: 'flex', alignItems: 'center', height: '100%', overflow: 'hidden' }}>
          <Typography variant="body2" fontWeight={600} noWrap>
            {params.row.name}
          </Typography>
        </Box>
      ),
    },
    { field: 'address', headerName: 'Адреса', flex: 1.4, minWidth: 200 },
    {
      field: 'status',
      headerName: 'Статус',
      width: 140,
      renderCell: (params) => (
        <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
          {statusChip(params.value as ProjectStatus)}
        </Box>
      ),
    },
    {
      field: 'assignedWorkerCount',
      headerName: 'Працівники',
      width: 120,
      renderCell: (params) => (
        <Box sx={{ display: 'flex', alignItems: 'center', height: '100%', width: '100%', justifyContent: 'center' }}>
          <AnimatedNumber value={Number(params.value) || 0} />
        </Box>
      ),
      align: 'center',
      headerAlign: 'center',
    },
    {
      field: 'hasPurchaseNeeds',
      headerName: 'Закупівля',
      width: 140,
      renderCell: (params) =>
        params.value ? <Chip size="small" color="warning" label="Потрібно закупіти" /> : '—',
    },
    {
      field: 'createdAt',
      headerName: 'Створено',
      width: 120,
      valueFormatter: (value) => formatDate(value as string),
    },
  ]

  const handleCreate = async () => {
    if (!isCustomDataValid(form.customData)) {
      setCustomDataErrors(true)
      return
    }
    setCustomDataErrors(false)
    setSaving(true)
    setError(null)
    try {
      const created = await projectsApi.create({
        ...form,
        customerPhone: digitsOnly(form.customerPhone),
        customerEmail: form.customerEmail || null,
        customData: normalizeCustomData(form.customData),
      })
      setOpen(false)
      setForm({ ...emptyForm, currency: defaultCurrency as InventoryCurrency })
      setCustomDataErrors(false)
      if (created) navigate(`/projects/${created.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося створити проект')
    } finally {
      setSaving(false)
    }
  }

  const searchField = (sx: object) => (
    <TextField
      label="Назва, адреса або клієнт"
      size="small"
      value={searchInput}
      onChange={(e) => setSearchInput(e.target.value)}
      sx={sx}
      InputLabelProps={{ shrink: true }}
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <SearchIcon fontSize="small" color="action" />
          </InputAdornment>
        ),
        endAdornment: searchInput ? (
          <InputAdornment position="end">
            <IconButton
              size="small"
              aria-label="Очистити пошук"
              onClick={() => {
                setSearchInput('')
                setSearch('')
              }}
              edge="end"
            >
              <ClearIcon fontSize="small" />
            </IconButton>
          </InputAdornment>
        ) : undefined,
      }}
    />
  )

  return (
    <>
      <AddFab label="Новий проект" onClick={openCreateDialog} />
      <Stack spacing={2.5}>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Box
        sx={{
          p: panelPad,
          ...surfaceSx,
        }}
      >
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          spacing={1.5}
          alignItems={{ lg: 'center' }}
          flexWrap="wrap"
          useFlexGap
        >
          {isMobile ? (
            <Box sx={{ width: '100%' }}>
              <Stack direction="row" spacing={1} alignItems="center">
                {searchField({ flex: 1, minWidth: 0 })}
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setFiltersExpanded((v) => !v)}
                  aria-expanded={filtersExpanded}
                  aria-label={filtersExpanded ? 'Сховати фільтри' : 'Показати фільтри'}
                  endIcon={
                    <ExpandMoreIcon
                      sx={{
                        transform: filtersExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s ease',
                      }}
                    />
                  }
                  sx={{ textTransform: 'none', fontWeight: 600, flexShrink: 0 }}
                >
                  Фільтри
                </Button>
              </Stack>
              <Collapse in={filtersExpanded}>
                <Stack spacing={1.5} sx={{ pt: 1.5 }}>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={statusFilter}
                    onChange={(_, v) => {
                      if (v !== null) setStatusFilter(v as StatusFilter)
                    }}
                    sx={{ ...toggleButtonSx, width: '100%' }}
                  >
                    <ToggleButton value="" sx={{ flex: 1 }}>
                      Усі
                    </ToggleButton>
                    <ToggleButton value="Awaiting" sx={{ flex: 1 }}>
                      Очікує
                    </ToggleButton>
                    <ToggleButton value="InProgress" sx={{ flex: 1 }}>
                      У роботі
                    </ToggleButton>
                    <ToggleButton value="Completed" sx={{ flex: 1 }}>
                      Завершено
                    </ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
              </Collapse>
            </Box>
          ) : (
            <>
              {searchField({ width: 300, flexShrink: 0 })}

              <ToggleButtonGroup
                exclusive
                size="small"
                value={statusFilter}
                onChange={(_, v) => {
                  if (v !== null) setStatusFilter(v as StatusFilter)
                }}
                sx={toggleButtonSx}
              >
                <ToggleButton value="">Усі</ToggleButton>
                <ToggleButton value="Awaiting">Очікує</ToggleButton>
                <ToggleButton value="InProgress">У роботі</ToggleButton>
                <ToggleButton value="Completed">Завершено</ToggleButton>
              </ToggleButtonGroup>
            </>
          )}

          <Button
            variant="contained"
            color="primary"
            startIcon={<AddIcon />}
            onClick={openCreateDialog}
            sx={{
              display: { xs: 'none', lg: 'inline-flex' },
              flexShrink: 0,
              ml: { lg: 'auto' },
            }}
          >
            Новий проект
          </Button>
        </Stack>
      </Box>

      {isMobile ? (
        loading ? (
          <CardListSkeleton />
        ) : (
          <AnimatedList>
            <Stack spacing={1.5}>
              {rows.length === 0 && (
                <Typography color="text.secondary">Проектів не знайдено</Typography>
              )}
              <AnimatePresence initial={false} mode="popLayout">
                {mobileRows.map((row) => (
                  <AnimatedListItem key={row.id} id={row.id}>
                    <SpotlightSurface
                      radius={200}
                      intensity={0.12}
                      sx={{ borderRadius: 2 }}
                    >
                      <Card variant="outlined" sx={{ '&:hover': { boxShadow: 1 }, bgcolor: 'transparent' }}>
                        <CardActionArea onClick={() => navigate(`/projects/${row.id}`)}>
                          <CardContent>
                            <Typography fontWeight={700} noWrap>
                              {row.name}
                            </Typography>
                            <Typography variant="body2" color="text.secondary" noWrap mt={0.5}>
                              {row.address}
                            </Typography>
                            <Stack direction="row" spacing={1} mt={1.25} flexWrap="wrap" useFlexGap>
                              {statusChip(row.status)}
                              {row.hasPurchaseNeeds && (
                                <Chip size="small" color="warning" label="Потрібно закупіти" />
                              )}
                            </Stack>
                          </CardContent>
                        </CardActionArea>
                      </Card>
                    </SpotlightSurface>
                  </AnimatedListItem>
                ))}
              </AnimatePresence>
            </Stack>
            <MobileListPagination
              page={currentMobilePage}
              pageSize={MOBILE_LIST_PAGE_SIZE}
              total={rows.length}
              onChange={setMobilePage}
            />
          </AnimatedList>
        )
      ) : (
        <Box
          sx={{
            width: '100%',
            ...surfaceSx,
            overflow: 'hidden',
          }}
        >
          <DataGrid
            rows={rows}
            columns={columns}
            loading={loading}
            disableRowSelectionOnClick
            disableColumnSelector
            disableColumnMenu
            autoHeight
            rowHeight={52}
            pageSizeOptions={[10, 25, 50]}
            initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
            onRowClick={(params) => navigate(`/projects/${params.id}`)}
            sx={{ ...dataGridSx, cursor: 'pointer' }}
            localeText={{
              noRowsLabel: 'Проектів не знайдено',
              MuiTablePagination: {
                labelRowsPerPage: 'Рядків на сторінці:',
              },
            }}
          />
        </Box>
      )}

      <Dialog
        open={open}
        onClose={() => {
          setOpen(false)
          setCustomDataErrors(false)
        }}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="md"
        PaperProps={
          phoneDialog ? { sx: { display: 'flex', flexDirection: 'column', height: '100%' } } : undefined
        }
      >
        <AppDialogTitle
          onClose={() => {
            setOpen(false)
            setCustomDataErrors(false)
          }}
          sx={phoneDialog ? { flexShrink: 0 } : undefined}
        >
          Новий проект
        </AppDialogTitle>
        <DialogContent sx={phoneDialog ? { flex: 1, minHeight: 0, overflow: 'auto' } : undefined}>
          <Stack spacing={2} mt={1}>
            <TextField
              label="Назва"
              required
              fullWidth
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <TextField
              label="Опис"
              multiline
              minRows={2}
              fullWidth
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <TextField
              label="Адреса"
              required
              fullWidth
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <FormControl fullWidth>
                <InputLabel>Статус</InputLabel>
                <Select
                  label="Статус"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}
                >
                  <MenuItem value="Awaiting">Очікує</MenuItem>
                  <MenuItem value="InProgress">У роботі</MenuItem>
                  <MenuItem value="Completed">Завершено</MenuItem>
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>Валюта проєкту</InputLabel>
                <Select
                  label="Валюта проєкту"
                  value={form.currency}
                  renderValue={renderInventoryCurrencySelectValue}
                  onChange={(e) =>
                    setForm({ ...form, currency: e.target.value as InventoryCurrency })
                  }
                >
                  {INVENTORY_CURRENCIES.map((item) => (
                    <MenuItem key={item.code} value={item.code}>
                      {getCurrencyLabel(item.code)}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
            <TextField
              label="Ім'я клієнта"
              required
              fullWidth
              value={form.customerName}
              onChange={(e) => setForm({ ...form, customerName: e.target.value })}
            />
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ sm: 'flex-start' }}
            >
              <TextField
                label="Телефон клієнта"
                required
                fullWidth
                value={form.customerPhone}
                onChange={(e) =>
                  setForm({ ...form, customerPhone: applyPhoneInputChange(e.target.value) })
                }
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="098 244 11 70"
                helperText={phoneInputHelperText(form.customerPhone)}
                error={hasInvalidNumericChars(form.customerPhone)}
                inputProps={{ pattern: '[0-9 ]*' }}
              />
              <TextField
                label="Email клієнта"
                fullWidth
                value={form.customerEmail}
                onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
              />
            </Stack>
            <CustomDataEditor
              rows={form.customData}
              onChange={(customData) => {
                setForm({ ...form, customData })
                if (customDataErrors) setCustomDataErrors(false)
              }}
              showErrors={customDataErrors}
              disabled={saving}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={phoneDialog ? { flexShrink: 0 } : undefined}>
          <Button
            variant="text"
            onClick={() => {
              setOpen(false)
              setCustomDataErrors(false)
            }}
          >
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={() => void handleCreate()}
            disabled={saving}
          >
            Створити
          </Button>
        </DialogActions>
      </Dialog>
      </Stack>
    </>
  )
}
