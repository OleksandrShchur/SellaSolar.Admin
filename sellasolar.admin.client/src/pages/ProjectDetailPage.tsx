import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  FormControl,
  FormHelperText,
  IconButton,
  InputAdornment,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import AddIcon from '@mui/icons-material/Add'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import DownloadIcon from '@mui/icons-material/Download'
import IosShareIcon from '@mui/icons-material/IosShare'
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined'
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined'
import PlayArrowOutlinedIcon from '@mui/icons-material/PlayArrowOutlined'
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined'
import ReplayOutlinedIcon from '@mui/icons-material/ReplayOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { projectsApi, warehouseApi, usersApi } from '../api'
import type {
  InventoryCurrency,
  ProjectDetail,
  ProjectExpense,
  ProjectItem,
  ProjectPayment,
  ProjectPhoto,
  ProjectReportBlockingItem,
  ProjectStatus,
  ProjectWorker,
  WarehouseItemList,
  WarehouseStockLot,
  UserListItem,
} from '../api/types'
import {
  applyPhoneInputChange,
  digitsOnly,
  formatDate,
  formatDateTime,
  formatNumber,
  formatPhone,
  formatPhoneInput,
  getCurrencyLabel,
  getCurrencySymbol,
  hasInvalidNumericChars,
  INVENTORY_CURRENCIES,
  inventoryLabels,
  phoneInputHelperText,
  projectLabels,
  renderInventoryCurrencySelectValue,
  toTelHref,
} from '../utils/labels'
import { useAuth } from '../auth/AuthContext'
import AppDialogTitle from '../components/AppDialogTitle'
import ConfirmDialog from '../components/ConfirmDialog'
import DateField from '../components/DateField'
import CustomDataEditor, {
  isCustomDataValid,
  normalizeCustomData,
  type CustomDataRow,
} from '../components/CustomDataEditor'
import { DetailField, DetailFieldGrid, DetailPanel, DetailSection, nestedCardPad, nestedPanelPad, panelPad } from '../components/DetailPanel'
import { brandColors } from '../theme'
import { DetailPageSkeleton } from '../components/PageSkeletons'
import PhotoLightbox from '../components/PhotoLightbox'
import PhotoUploadDialog from '../components/PhotoUploadDialog'
import ProjectExpensesTab from '../components/ProjectExpensesTab'
import RowActionsMenu, { type RowActionItem } from '../components/RowActionsMenu'
import ScrollableTabs from '../components/ScrollableTabs'
import { ProjectStatusChip } from '../components/StatusChips'
import { springLayout } from '../motion/springs'

const PdfPreview = lazy(() => import('../components/PdfPreview'))

type PendingDelete =
  | { kind: 'item'; item: ProjectItem }
  | { kind: 'expense'; expense: ProjectExpense }
  | { kind: 'payment'; payment: ProjectPayment }
  | { kind: 'worker'; worker: ProjectWorker }
  | { kind: 'photo'; photo: ProjectPhoto }

interface TabPanelProps {
  value: number
  index: number
  direction: number
  children: React.ReactNode
}

function TabPanel({ value, index, direction, children }: TabPanelProps) {
  if (value !== index) return null
  return (
    <MotionTabPanel direction={direction}>
      {children}
    </MotionTabPanel>
  )
}

function MotionTabPanel({
  direction,
  children,
}: {
  direction: number
  children: React.ReactNode
}) {
  return (
    <Box
      component={motion.div}
      initial={{ opacity: 0, x: direction * 24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={springLayout}
      sx={{ width: '100%' }}
    >
      {children}
    </Box>
  )
}

/** Split unallocated qty into free-stock-to-allocate vs purchase shortfall (matches warehouse «Замовити»). */
function materialCoverage(item: ProjectItem) {
  const toOrder = Math.max(0, item.quantityNeeded - item.quantityAvailable)
  const unallocated = Math.max(0, item.quantityToPurchase - toOrder)
  return { toOrder, unallocated }
}

function collectLotAllocations(qtyByLot: Record<number, string>) {
  return Object.entries(qtyByLot)
    .map(([lotId, qty]) => ({
      warehouseStockLotId: Number(lotId),
      quantity: Number(qty),
    }))
    .filter((a) => Number.isFinite(a.quantity) && a.quantity > 0)
}

function LotFact({ label, value }: { label: string; value: string }) {
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography
        variant="body2"
        fontWeight={600}
        sx={{ fontVariantNumeric: 'tabular-nums', minWidth: 0 }}
      >
        {value}
      </Typography>
    </>
  )
}

function LotAllocationFields({
  lots,
  qtyByLot,
  onQtyChange,
  maxForLot,
  neededQty,
  warehouseItemId,
}: {
  lots: WarehouseStockLot[]
  qtyByLot: Record<number, string>
  onQtyChange: (lotId: number, value: string) => void
  maxForLot: (lot: WarehouseStockLot) => number
  neededQty: number
  warehouseItemId?: number | null
}) {
  const allocatedTotal = Object.values(qtyByLot).reduce((sum, v) => sum + (Number(v) || 0), 0)
  const over = allocatedTotal > neededQty
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {inventoryLabels.allocationHint} Нестача позначається як «Потрібно закупіти».
      </Typography>
      {lots.length === 0 && (
        <Alert severity="info">
          {inventoryLabels.noLots}{' '}
          {warehouseItemId != null && (
            <RouterLink to={`/warehouse/${warehouseItemId}`}>Відкрити склад</RouterLink>
          )}
        </Alert>
      )}
      {lots.map((lot) => {
        const current = Number(qtyByLot[lot.lotId] || 0) || 0
        const max = maxForLot(lot)
        return (
          <Box
            key={lot.lotId}
            sx={{
              p: nestedCardPad,
              borderRadius: 2,
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ sm: 'flex-start' }}
            >
              <Box
                sx={{
                  flex: 1,
                  minWidth: 0,
                  display: 'grid',
                  gridTemplateColumns: 'max-content minmax(0, 1fr)',
                  columnGap: 2.5,
                  rowGap: 0.75,
                  alignItems: 'baseline',
                }}
              >
                <Typography fontWeight={700} sx={{ gridColumn: '1 / -1' }}>
                  {formatDateTime(lot.receivedAt)}
                </Typography>
                <LotFact label={inventoryLabels.unitCost} value={formatNumber(lot.unitCost)} />
                <LotFact
                  label={inventoryLabels.unitSellPrice}
                  value={lot.unitSellPrice != null ? formatNumber(lot.unitSellPrice) : '—'}
                />
                <LotFact
                  label={inventoryLabels.onHand}
                  value={formatNumber(lot.quantityOnHand)}
                />
                <LotFact label={inventoryLabels.freeOnLot} value={formatNumber(max)} />
                {lot.supplier ? <LotFact label="Постачальник" value={lot.supplier} /> : null}
              </Box>
              <TextField
                label="Кількість"
                type="number"
                size="small"
                sx={{ width: { xs: '100%', sm: 160 }, flexShrink: 0 }}
                value={qtyByLot[lot.lotId] ?? ''}
                onChange={(e) => onQtyChange(lot.lotId, e.target.value)}
                inputProps={{ min: 0, max, step: 'any' }}
                helperText={current > max ? `Макс. ${formatNumber(max)}` : undefined}
                error={current > max}
              />
            </Stack>
          </Box>
        )
      })}
      <Typography
        variant="body2"
        color={over ? 'error' : undefined}
        fontWeight={over ? 700 : undefined}
      >
        Розподілено: {formatNumber(allocatedTotal)} / {formatNumber(neededQty)}
      </Typography>
    </>
  )
}

/** Lower rank = more urgent. Completed projects keep the API name order. */
function materialAttentionRank(item: ProjectItem, projectStatus: ProjectStatus): number {
  if (projectStatus === 'Completed') return 0
  if (item.isNonCatalog) return 0
  const { toOrder, unallocated } = materialCoverage(item)
  if (toOrder > 0) return 1
  if (unallocated > 0) return 2
  return 3
}

function neededRateCurrencies(project: ProjectDetail): string[] {
  const to = (project.currency ?? '').trim().toUpperCase()
  if (!to) return []
  const codes = new Set<string>()
  for (const item of project.items) {
    const from = (item.currency ?? '').trim().toUpperCase()
    if (from && from !== to) codes.add(from)
  }
  for (const expense of project.expenses ?? []) {
    const from = (expense.currency ?? '').trim().toUpperCase()
    if (from && from !== to) codes.add(from)
  }
  for (const rate of project.exchangeRates ?? []) {
    const from = rate.fromCurrency.trim().toUpperCase()
    if (from && from !== to) codes.add(from)
  }
  return [...codes].sort()
}

function displayedRatePair(fromCurrency: string, toCurrency: string) {
  const from = fromCurrency.trim().toUpperCase()
  const to = toCurrency.trim().toUpperCase()
  const allowed = new Set(['USD:EUR', 'USD:UAH', 'EUR:USD', 'EUR:UAH'])
  if (allowed.has(`${from}:${to}`)) return { from, to, inverted: false }
  if (allowed.has(`${to}:${from}`)) return { from: to, to: from, inverted: true }
  return null
}

function displayedRates(project: ProjectDetail) {
  return (project.exchangeRates ?? [])
    .flatMap((rate) => {
      const pair = displayedRatePair(rate.fromCurrency, project.currency ?? '')
      if (!pair || rate.rate <= 0) return []
      return [{
        fromCurrency: pair.from,
        toCurrency: pair.to,
        rate: pair.inverted ? 1 / rate.rate : rate.rate,
        rateDate: rate.rateDate,
      }]
    })
    .sort((a, b) => `${a.fromCurrency}:${a.toCurrency}`.localeCompare(`${b.fromCurrency}:${b.toCurrency}`))
}

function formatRateInput(rate: number): string {
  return new Intl.NumberFormat('uk-UA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
    useGrouping: false,
  }).format(rate)
}

function parseRateInput(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, '').replace(',', '.')
  if (!normalized) return null
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return parsed
}

function draftsFromProject(project: ProjectDetail): Record<string, string> {
  const drafts: Record<string, string> = {}
  for (const code of neededRateCurrencies(project)) {
    const rate = (project.exchangeRates ?? []).find(
      (row) => row.fromCurrency.trim().toUpperCase() === code,
    )
    const pair = displayedRatePair(code, project.currency ?? '')
    const displayRate = rate && rate.rate > 0 && pair
      ? (pair.inverted ? 1 / rate.rate : rate.rate)
      : null
    drafts[code] = displayRate ? formatRateInput(displayRate) : ''
  }
  return drafts
}

function formatRateDisplay(rate: number): string {
  return new Intl.NumberFormat('uk-UA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(rate)
}

function ratesAsOfLabel(project: ProjectDetail): string | null {
  const dates = [
    ...new Set(
      (project.exchangeRates ?? [])
        .map((rate) => formatDate(rate.rateDate))
        .filter((value) => value && value !== '—'),
    ),
  ]
  return dates.length === 1 ? dates[0] : null
}

function CurrencyFlag({ code }: { code?: string | null }) {
  const currency = (code ?? '').toUpperCase()
  const frameSx = {
    width: 22,
    height: 16,
    borderRadius: '4px',
    overflow: 'hidden',
    display: 'inline-flex',
    flexShrink: 0,
    boxShadow: '0 0 0 1px rgba(21, 18, 14, 0.12)',
  } as const

  if (currency === 'UAH') {
    return (
      <Box component="span" sx={{ ...frameSx, flexDirection: 'column' }}>
        <Box sx={{ flex: 1, bgcolor: '#0057B7' }} />
        <Box sx={{ flex: 1, bgcolor: '#FFD700' }} />
      </Box>
    )
  }

  if (currency === 'EUR') {
    return (
      <Box
        component="span"
        sx={{
          ...frameSx,
          bgcolor: '#003399',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Box
          sx={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            border: '1.5px solid #FFCC00',
          }}
        />
      </Box>
    )
  }

  if (currency === 'USD') {
    return (
      <Box
        component="span"
        sx={{
          ...frameSx,
          background:
            'repeating-linear-gradient(to bottom, #B22234 0 1.6px, #fff 1.6px 3.2px)',
          position: 'relative',
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: 10,
            height: 8.5,
            bgcolor: '#3C3B6E',
          }}
        />
      </Box>
    )
  }

  return null
}

function ProjectPeriodText({
  startDate,
  endDate,
  status,
}: {
  startDate?: string | null
  endDate?: string | null
  status?: string | null
}) {
  const prep = (word: string) => (
    <Box component="span" sx={{ fontWeight: 400 }}>
      {word}
    </Box>
  )

  if (!startDate) {
    return endDate && status === 'Completed' ? (
      <>
        {prep('по')} {formatDate(endDate)}
      </>
    ) : (
      '—'
    )
  }

  if (status !== 'Completed' || !endDate) {
    return (
      <>
        {prep('з')} {formatDate(startDate)}
      </>
    )
  }

  return (
    <>
      {prep('з')} {formatDate(startDate)} {prep('по')} {formatDate(endDate)}
    </>
  )
}

function CurrencyOptionLabel({ code }: { code?: string | null }) {
  if (!code) return <>Не обрано</>
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
      <CurrencyFlag code={code} />
      <Box component="span">{getCurrencyLabel(code)}</Box>
    </Box>
  )
}

const ADMIN_PROJECT_TABS = ['info', 'materials', 'expenses', 'workers', 'photos'] as const
const WORKER_PROJECT_TABS = ['info', 'materials', 'photos'] as const

function tabIndexFromParam(param: string | null, tabs: readonly string[]): number {
  if (!param) return 0
  const idx = tabs.indexOf(param)
  return idx >= 0 ? idx : 0
}

export default function ProjectDetailPage() {
  const { id } = useParams()
  const projectId = Number(id)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { hasRole } = useAuth()
  const canManageProject = hasRole('Admin')
  const canManageUsers = canManageProject
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const isSmUp = useMediaQuery(theme.breakpoints.up('sm'))
  const phoneDialog = !isSmUp
  const phoneDialogPaperSx = phoneDialog
    ? { display: 'flex', flexDirection: 'column' as const, height: '100%' }
    : undefined
  const phoneDialogContentSx = phoneDialog
    ? { flex: 1, minHeight: 0, overflow: 'auto' }
    : undefined

  const projectTabs = canManageProject ? ADMIN_PROJECT_TABS : WORKER_PROJECT_TABS
  const tabLabels = canManageProject
    ? ['Основне', 'Матеріали', 'Фінанси', 'Працівники', 'Фото']
    : ['Основне', 'Матеріали', 'Фото']

  const [project, setProject] = useState<ProjectDetail | null>(null)
  const tab = tabIndexFromParam(searchParams.get('tab'), projectTabs)
  const prevTabRef = useRef(tab)
  const tabDirectionRef = useRef(1)
  if (tab !== prevTabRef.current) {
    tabDirectionRef.current = tab > prevTabRef.current ? 1 : -1
    prevTabRef.current = tab
  }
  const tabDirection = tabDirectionRef.current
  const setTab = (index: number) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        const key = projectTabs[index]
        if (!key || index === 0) next.delete('tab')
        else next.set('tab', key)
        return next
      },
      { replace: true },
    )
  }
  const [error, setError] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editCustomDataErrors, setEditCustomDataErrors] = useState(false)
  const [editForm, setEditForm] = useState({
    name: '',
    description: '',
    address: '',
    status: 'InProgress' as ProjectStatus,
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    startDate: '',
    endDate: '',
    currency: '' as '' | InventoryCurrency,
    customData: [] as CustomDataRow[],
  })
  const [currencySectionEditing, setCurrencySectionEditing] = useState(false)

  const [itemOpen, setItemOpen] = useState(false)
  const [itemMode, setItemMode] = useState<'catalog' | 'custom'>('catalog')
  const [warehouseItems, setWarehouseItems] = useState<WarehouseItemList[]>([])
  const [selectedItemId, setSelectedItemId] = useState<number | ''>('')
  const [quantityNeeded, setQuantityNeeded] = useState('1')
  const [addAllocLots, setAddAllocLots] = useState<WarehouseStockLot[]>([])
  const [addAllocQtyByLot, setAddAllocQtyByLot] = useState<Record<number, string>>({})
  const [addLotsLoading, setAddLotsLoading] = useState(false)
  const [addItemSaving, setAddItemSaving] = useState(false)
  const [addItemError, setAddItemError] = useState<string | null>(null)
  const [customName, setCustomName] = useState('')
  const [customCategory, setCustomCategory] = useState('')
  const [customUnit, setCustomUnit] = useState('шт')
  const [customCurrency, setCustomCurrency] = useState<'' | InventoryCurrency>('')
  const [currencySaving, setCurrencySaving] = useState(false)
  const [ratesRefreshing, setRatesRefreshing] = useState(false)
  const [ratesSaving, setRatesSaving] = useState(false)
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({})

  const [editItemOpen, setEditItemOpen] = useState(false)
  const [editingItemId, setEditingItemId] = useState<number | null>(null)
  const [editQuantityNeeded, setEditQuantityNeeded] = useState('1')
  const [editItemSaving, setEditItemSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [projectDeleteOpen, setProjectDeleteOpen] = useState(false)
  const [projectDeleteBlockedOpen, setProjectDeleteBlockedOpen] = useState(false)
  const [deletingProject, setDeletingProject] = useState(false)
  const [pendingStatus, setPendingStatus] = useState<ProjectStatus | null>(null)
  const [confirmingStatus, setConfirmingStatus] = useState(false)

  const [allocItem, setAllocItem] = useState<ProjectItem | null>(null)
  const [allocLots, setAllocLots] = useState<WarehouseStockLot[]>([])
  const [allocQtyByLot, setAllocQtyByLot] = useState<Record<number, string>>({})
  const [allocError, setAllocError] = useState<string | null>(null)
  const [serialItem, setSerialItem] = useState<ProjectItem | null>(null)
  const [serialRows, setSerialRows] = useState<{ unitId: number; serialNumber: string }[]>([])
  const [serialError, setSerialError] = useState<string | null>(null)
  const [serialSaving, setSerialSaving] = useState(false)

  const [workerOpen, setWorkerOpen] = useState(false)
  const [workers, setWorkers] = useState<UserListItem[]>([])
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('')
  const [roleOnProject, setRoleOnProject] = useState('')

  const [uploadFiles, setUploadFiles] = useState<File[] | null>(null)
  const [photoViewerIndex, setPhotoViewerIndex] = useState<number | null>(null)

  const [expenseOpen, setExpenseOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<ProjectExpense | null>(null)
  const [expenseForm, setExpenseForm] = useState({
    category: '',
    amount: '',
    expenseDate: '',
    notes: '',
    currency: '' as '' | InventoryCurrency,
  })
  const [expenseSaving, setExpenseSaving] = useState(false)
  const [expenseValidationAttempted, setExpenseValidationAttempted] = useState(false)
  const [validationToast, setValidationToast] = useState<string | null>(null)

  const [paymentOpen, setPaymentOpen] = useState(false)
  const [editingPayment, setEditingPayment] = useState<ProjectPayment | null>(null)
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentDate: '',
    notes: '',
    currency: '' as '' | InventoryCurrency,
  })
  const [paymentSaving, setPaymentSaving] = useState(false)
  const [paymentValidationAttempted, setPaymentValidationAttempted] = useState(false)

  const [reportBlockedOpen, setReportBlockedOpen] = useState(false)
  const [reportBlockedMessage, setReportBlockedMessage] = useState<string | null>(null)
  const [reportBlockedItems, setReportBlockedItems] = useState<ProjectReportBlockingItem[]>([])
  const [highlightMaterialId, setHighlightMaterialId] = useState<number | null>(null)
  const [reportPreviewOpen, setReportPreviewOpen] = useState(false)
  const [reportPreviewUrl, setReportPreviewUrl] = useState<string | null>(null)
  const [reportFile, setReportFile] = useState<File | null>(null)
  const [reportFileName, setReportFileName] = useState('akt.pdf')
  const [reportGenerating, setReportGenerating] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)

  const load = async () => {
    setError(null)
    try {
      const data = canManageProject
        ? await projectsApi.get(projectId)
        : await projectsApi.getMine(projectId)
      setProject(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити проект')
    }
  }

  useEffect(() => {
    if (!Number.isFinite(projectId)) return
    setProject(null)
    void load()
  }, [projectId, canManageProject])

  useEffect(() => {
    if (!project) {
      setRateDrafts({})
      return
    }
    setRateDrafts(draftsFromProject(project))
  }, [project])

  useEffect(() => {
    return () => {
      if (reportPreviewUrl) URL.revokeObjectURL(reportPreviewUrl)
    }
  }, [reportPreviewUrl])

  useEffect(() => {
    if (highlightMaterialId == null || tab !== 1) return
    const el = document.getElementById(`project-material-${highlightMaterialId}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const timer = window.setTimeout(() => setHighlightMaterialId(null), 2500)
    return () => window.clearTimeout(timer)
  }, [highlightMaterialId, tab, project?.items])

  useEffect(() => {
    if (tab !== 0) setCurrencySectionEditing(false)
  }, [tab])

  useEffect(() => {
    if (project?.status === 'Completed') setCurrencySectionEditing(false)
  }, [project?.status])

  const goToBlockingItem = (item: ProjectReportBlockingItem) => {
    setReportBlockedOpen(false)
    if (
      (item.reason === 'sellPrice' || item.reason === 'currency') &&
      item.warehouseItemId != null
    ) {
      navigate(`/warehouse/${item.warehouseItemId}`)
      return
    }

    const materialsTab = projectTabs.indexOf('materials')
    if (materialsTab >= 0) setTab(materialsTab)
    setHighlightMaterialId(item.projectItemId)

    const projectItem = project?.items.find((i) => i.id === item.projectItemId)
    if (
      projectItem &&
      !projectItem.isNonCatalog &&
      projectItem.warehouseItemId != null &&
      project?.status !== 'Completed'
    ) {
      const { toOrder, unallocated } = materialCoverage(projectItem)
      // Open the material edit dialog when stock can cover the gap; otherwise stay on materials.
      if (unallocated > 0 && toOrder <= 0) {
        void openEditItem(projectItem)
      }
    }
  }

  const canShareReport = useMemo(() => {
    if (!reportFile) return false
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
    if (typeof navigator.canShare !== 'function') return false
    try {
      return navigator.canShare({ files: [reportFile] })
    } catch {
      return false
    }
  }, [reportFile])

  const availableWorkers = useMemo(() => {
    if (!project) return []
    const assigned = new Set(project.workers.map((w) => w.userId))
    return workers.filter((w) => w.isActive && !assigned.has(w.id))
  }, [workers, project])

  const availableWarehouseItems = useMemo(() => {
    if (!project) return []
    const assigned = new Set(
      project.items.filter((i) => i.warehouseItemId != null).map((i) => i.warehouseItemId as number),
    )
    return warehouseItems.filter((w) => !assigned.has(w.id))
  }, [warehouseItems, project])

  const openEdit = () => {
    if (!project) return
    setEditForm({
      name: project.name,
      description: project.description ?? '',
      address: project.address,
      status: project.status,
      customerName: project.customerName,
      customerPhone: formatPhoneInput(project.customerPhone),
      customerEmail: project.customerEmail ?? '',
      startDate: project.startDate ? project.startDate.slice(0, 10) : '',
      endDate: project.endDate ? project.endDate.slice(0, 10) : '',
      currency: (project.currency as InventoryCurrency | null | undefined) ?? '',
      customData: project.customData.map((c) => ({ key: c.key, value: c.value })),
    })
    setEditCustomDataErrors(false)
    setEditOpen(true)
  }

  const saveEdit = async () => {
    setError(null)
    if (!isCustomDataValid(editForm.customData)) {
      setEditCustomDataErrors(true)
      return
    }
    setEditCustomDataErrors(false)
    try {
      let updated = await projectsApi.update(projectId, {
        name: editForm.name,
        description: editForm.description || null,
        address: editForm.address,
        status: editForm.status,
        customerName: editForm.customerName,
        customerPhone: digitsOnly(editForm.customerPhone),
        customerEmail: editForm.customerEmail || null,
        startDate: editForm.startDate || null,
        endDate: editForm.endDate || null,
        customData: normalizeCustomData(editForm.customData),
      })
      const nextCurrency = editForm.currency || null
      const prevCurrency = (project?.currency as string | null | undefined) ?? null
      if (project?.status !== 'Completed' && nextCurrency !== prevCurrency) {
        updated = await projectsApi.updateCurrency(projectId, nextCurrency)
      }
      setProject(updated ?? null)
      setEditOpen(false)
      setCurrencySectionEditing(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти')
    }
  }

  const confirmStatusChange = async () => {
    if (!pendingStatus) return
    setConfirmingStatus(true)
    setError(null)
    try {
      const updated = await projectsApi.updateStatus(projectId, pendingStatus)
      setProject(updated ?? null)
      setPendingStatus(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося змінити статус')
    } finally {
      setConfirmingStatus(false)
    }
  }

  const resetAddAllocations = () => {
    setAddAllocLots([])
    setAddAllocQtyByLot({})
    setAddLotsLoading(false)
    setAddItemError(null)
  }

  const closeAddItem = () => {
    if (addItemSaving) return
    setItemOpen(false)
    resetAddAllocations()
  }

  const openAddItem = async () => {
    setError(null)
    try {
      setWarehouseItems(await warehouseApi.list())
      setItemMode('catalog')
      setSelectedItemId('')
      setQuantityNeeded('1')
      resetAddAllocations()
      setAddItemSaving(false)
      setCustomName('')
      setCustomCategory('')
      setCustomUnit('шт')
      setCustomCurrency('')
      setItemOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити склад')
    }
  }

  useEffect(() => {
    if (!itemOpen || itemMode !== 'catalog' || selectedItemId === '') {
      setAddAllocLots([])
      setAddAllocQtyByLot({})
      setAddLotsLoading(false)
      return
    }

    let cancelled = false
    setAddLotsLoading(true)
    setAddItemError(null)
    void warehouseApi
      .lots(Number(selectedItemId))
      .then((lots) => {
        if (cancelled) return
        const visible = lots.filter((lot) => lot.quantityOnHand > 0)
        setAddAllocLots(visible)
        const initial: Record<number, string> = {}
        for (const lot of visible) initial[lot.lotId] = ''
        setAddAllocQtyByLot(initial)
      })
      .catch((err) => {
        if (cancelled) return
        setAddAllocLots([])
        setAddAllocQtyByLot({})
        setAddItemError(err instanceof Error ? err.message : 'Не вдалося завантажити партії')
      })
      .finally(() => {
        if (!cancelled) setAddLotsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [itemOpen, itemMode, selectedItemId])

  const ratesLocked = project?.status === 'Completed'

  const saveProjectCurrency = async (currency: '' | InventoryCurrency) => {
    if (ratesLocked) return
    setCurrencySaving(true)
    setError(null)
    try {
      const updated = await projectsApi.updateCurrency(projectId, currency || null)
      if (updated) setProject(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти валюту проєкту')
    } finally {
      setCurrencySaving(false)
    }
  }

  const refreshProjectRates = async () => {
    if (ratesLocked) return
    setRatesRefreshing(true)
    setError(null)
    try {
      const updated = await projectsApi.refreshExchangeRates(projectId, true)
      if (updated) setProject(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося оновити курси з Говерли')
    } finally {
      setRatesRefreshing(false)
    }
  }

  const saveOwnExchangeRates = async (current: ProjectDetail) => {
    if (ratesLocked) return false
    const codes = neededRateCurrencies(current)
    const rates: { fromCurrency: string; rate: number }[] = []
    for (const code of codes) {
      const parsed = parseRateInput(rateDrafts[code] ?? '')
      const pair = displayedRatePair(code, current.currency ?? '')
      if (parsed == null || !pair) {
        setError(inventoryLabels.ownExchangeRateInvalid)
        return false
      }
      rates.push({ fromCurrency: code, rate: pair.inverted ? 1 / parsed : parsed })
    }

    setRatesSaving(true)
    setError(null)
    try {
      const updated = await projectsApi.setManualExchangeRates(projectId, {
        useManualExchangeRates: true,
        rates,
      })
      if (updated) setProject(updated)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти свій курс')
      return false
    } finally {
      setRatesSaving(false)
    }
  }

  const toggleOwnExchangeRates = async (enabled: boolean) => {
    if (!project || ratesLocked) return
    setRatesSaving(true)
    setError(null)
    try {
      const updated = await projectsApi.setManualExchangeRates(projectId, {
        useManualExchangeRates: enabled,
      })
      if (updated) setProject(updated)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : enabled
            ? 'Не вдалося увімкнути свій курс'
            : 'Не вдалося повернути курси Говерли',
      )
    } finally {
      setRatesSaving(false)
    }
  }

  const finishCurrencyEditing = async () => {
    if (ratesLocked) {
      setCurrencySectionEditing(false)
      return
    }
    if (project?.useManualExchangeRates) {
      const saved = await saveOwnExchangeRates(project)
      if (!saved) return
    }
    setCurrencySectionEditing(false)
  }

  const addItem = async () => {
    const qty = Number(quantityNeeded)
    if (!Number.isFinite(qty) || qty <= 0) {
      setAddItemError('Кількість повинна бути більшою за нуль')
      return
    }

    const catalogAllocations = itemMode === 'catalog' ? collectLotAllocations(addAllocQtyByLot) : []
    if (itemMode === 'catalog') {
      for (const lot of addAllocLots) {
        const current = Number(addAllocQtyByLot[lot.lotId] || 0) || 0
        if (current > lot.quantityFree) {
          setAddItemError(
            `Недостатньо вільного залишку в партії від ${formatDateTime(lot.receivedAt)}: доступно ${formatNumber(lot.quantityFree)}.`,
          )
          return
        }
      }
      const total = catalogAllocations.reduce((sum, a) => sum + a.quantity, 0)
      if (total > qty) {
        setAddItemError(
          `Сума розподілу (${formatNumber(total)}) перевищує потрібну кількість (${formatNumber(qty)}).`,
        )
        return
      }
    }

    setAddItemSaving(true)
    setAddItemError(null)
    try {
      if (itemMode === 'catalog') {
        if (!selectedItemId) return
        const created = await projectsApi.addItem(projectId, {
          warehouseItemId: Number(selectedItemId),
          quantityNeeded: qty,
        })
        if (catalogAllocations.length > 0) {
          try {
            if (!created) {
              throw new Error('не вдалося отримати ідентифікатор рядка')
            }
            await projectsApi.setItemAllocations(projectId, created.id, catalogAllocations)
          } catch (err) {
            setItemOpen(false)
            resetAddAllocations()
            await load()
            setError(
              err instanceof Error
                ? `Матеріал додано, але розподіл не збережено: ${err.message}`
                : 'Матеріал додано, але розподіл не збережено. Відкрийте «Редагувати» і розподіліть партії.',
            )
            return
          }
        }
      } else {
        if (!customName.trim() || !customCategory.trim() || !customUnit.trim() || !customCurrency)
          return
        await projectsApi.addItem(projectId, {
          quantityNeeded: qty,
          requestedName: customName.trim(),
          requestedCategory: customCategory.trim(),
          requestedUnit: customUnit.trim(),
          currency: customCurrency,
        })
      }
      setItemOpen(false)
      resetAddAllocations()
      await load()
    } catch (err) {
      setAddItemError(err instanceof Error ? err.message : 'Не вдалося додати матеріал')
    } finally {
      setAddItemSaving(false)
    }
  }

  const canAllocateLots = (item: ProjectItem) =>
    !item.isNonCatalog && item.warehouseItemId != null

  const closeEditItem = () => {
    if (editItemSaving) return
    setEditItemOpen(false)
    setAllocError(null)
    setAllocItem(null)
    setEditingItemId(null)
  }

  const openEditItem = async (item: ProjectItem) => {
    setError(null)
    setAllocError(null)
    setEditingItemId(item.id)
    setEditQuantityNeeded(String(item.quantityNeeded))
    setAllocItem(item)

    if (canAllocateLots(item) && item.warehouseItemId != null) {
      try {
        const lots = (await warehouseApi.lots(item.warehouseItemId)).filter((lot) => {
          const existingQty =
            item.allocations?.find((a) => a.lotId === lot.lotId)?.quantity ?? 0
          // Empty lots stay in warehouse history, but hide them here unless this line already uses them.
          return lot.quantityOnHand > 0 || existingQty > 0
        })
        setAllocLots(lots)
        const initial: Record<number, string> = {}
        for (const lot of lots) {
          const existing = item.allocations?.find((a) => a.lotId === lot.lotId)
          initial[lot.lotId] = existing ? String(existing.quantity) : ''
        }
        setAllocQtyByLot(initial)
      } catch (err) {
        setAllocItem(null)
        setEditingItemId(null)
        setError(err instanceof Error ? err.message : 'Не вдалося завантажити партії')
        return
      }
    } else {
      setAllocLots([])
      setAllocQtyByLot({})
    }

    setEditItemOpen(true)
  }

  const collectDraftAllocations = () => collectLotAllocations(allocQtyByLot)

  const saveEditItem = async () => {
    if (!allocItem || editingItemId == null) return
    const qty = Number(editQuantityNeeded)
    if (!Number.isFinite(qty) || qty <= 0) {
      setAllocError('Кількість повинна бути більшою за нуль')
      return
    }

    const catalog = canAllocateLots(allocItem)
    const allocations = catalog ? collectDraftAllocations() : []

    if (catalog) {
      for (const lot of allocLots) {
        const current = Number(allocQtyByLot[lot.lotId] || 0) || 0
        const maxForLot =
          lot.quantityFree +
          (allocItem.allocations?.find((a) => a.lotId === lot.lotId)?.quantity ?? 0)
        if (current > maxForLot) {
          setAllocError(
            `Недостатньо вільного залишку в партії від ${formatDateTime(lot.receivedAt)}: доступно ${formatNumber(maxForLot)}.`,
          )
          return
        }
      }

      const total = allocations.reduce((sum, a) => sum + a.quantity, 0)
      if (total > qty) {
        setAllocError(
          `Сума розподілу (${formatNumber(total)}) перевищує потрібну кількість (${formatNumber(qty)}).`,
        )
        return
      }
    }

    setEditItemSaving(true)
    setAllocError(null)
    try {
      if (!catalog) {
        await projectsApi.updateItem(projectId, allocItem.id, qty)
      } else if (qty < allocItem.quantityNeeded) {
        // Allocations must shrink before needed qty can drop below the previously saved total.
        await projectsApi.setItemAllocations(projectId, allocItem.id, allocations)
        await projectsApi.updateItem(projectId, allocItem.id, qty)
      } else {
        // Needed qty must rise before allocations can exceed the previously saved total.
        if (qty !== allocItem.quantityNeeded) {
          await projectsApi.updateItem(projectId, allocItem.id, qty)
        }
        await projectsApi.setItemAllocations(projectId, allocItem.id, allocations)
      }
      setEditItemOpen(false)
      setEditingItemId(null)
      setAllocItem(null)
      await load()
    } catch (err) {
      setAllocError(err instanceof Error ? err.message : 'Не вдалося зберегти матеріал')
      await load()
    } finally {
      setEditItemSaving(false)
    }
  }

  const openSerials = (item: ProjectItem) => {
    const assigned = item.assignedSerials ?? []
    const available = item.availableSerials ?? []
    const needed = Math.max(0, Math.trunc(item.quantityFromStock || item.quantityNeeded))
    const rows = assigned.map((s) => ({
      unitId: s.unitId,
      serialNumber: s.serialNumber ?? '',
    }))
    for (const unit of available) {
      if (rows.length >= needed) break
      if (rows.some((r) => r.unitId === unit.unitId)) continue
      rows.push({ unitId: unit.unitId, serialNumber: unit.serialNumber ?? '' })
    }
    setSerialItem(item)
    setSerialRows(rows)
    setSerialError(null)
  }

  const saveSerials = async () => {
    if (!serialItem) return
    setSerialSaving(true)
    setSerialError(null)
    try {
      await projectsApi.setItemSerials(
        projectId,
        serialItem.id,
        serialRows.map((row) => ({
          unitId: row.unitId,
          serialNumber: row.serialNumber.trim() || null,
        })),
      )
      setSerialItem(null)
      await load()
    } catch (err) {
      setSerialError(err instanceof Error ? err.message : 'Не вдалося зберегти серійні номери')
    } finally {
      setSerialSaving(false)
    }
  }

  const confirmPendingDelete = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    setError(null)
    try {
      if (pendingDelete.kind === 'item') {
        await projectsApi.removeItem(projectId, pendingDelete.item.id)
      } else if (pendingDelete.kind === 'expense') {
        await projectsApi.removeExpense(projectId, pendingDelete.expense.id)
      } else if (pendingDelete.kind === 'payment') {
        await projectsApi.removePayment(projectId, pendingDelete.payment.id)
      } else if (pendingDelete.kind === 'worker') {
        await projectsApi.removeWorker(projectId, pendingDelete.worker.id)
      } else {
        await projectsApi.removePhoto(projectId, pendingDelete.photo.id)
      }
      setPendingDelete(null)
      await load()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : pendingDelete.kind === 'expense'
            ? 'Не вдалося видалити витрату'
            : pendingDelete.kind === 'payment'
              ? 'Не вдалося видалити оплату'
              : 'Помилка видалення',
      )
    } finally {
      setDeleting(false)
    }
  }

  const requestDeleteProject = () => {
    if (!project) return
    if (project.items.length > 0) {
      setProjectDeleteBlockedOpen(true)
      return
    }
    setProjectDeleteOpen(true)
  }

  const goBack = () => {
    // React Router stores a stack index on history.state; use it so deep links
    // still fall back to the list instead of leaving the app.
    const idx = (window.history.state as { idx?: number } | null)?.idx
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1)
    } else {
      navigate(canManageProject ? '/projects' : '/my-jobs')
    }
  }

  const confirmDeleteProject = async () => {
    setDeletingProject(true)
    setError(null)
    try {
      await projectsApi.remove(projectId)
      setProjectDeleteOpen(false)
      navigate('/projects')
    } catch (err) {
      setProjectDeleteOpen(false)
      const message = err instanceof Error ? err.message : 'Не вдалося видалити проект'
      if (message.includes('матеріали')) {
        setProjectDeleteBlockedOpen(true)
      } else {
        setError(message)
      }
    } finally {
      setDeletingProject(false)
    }
  }

  const pendingDeleteCopy: {
    title: string
    message: string
    confirmLabel?: string
    confirmingLabel?: string
  } | null =
    pendingDelete?.kind === 'item'
      ? {
          title: 'Видалити матеріал?',
          message: `Прибрати «${pendingDelete.item.name}» з цього проекту?`,
        }
      : pendingDelete?.kind === 'expense'
        ? {
            title: 'Видалити витрату?',
            message: `Видалити витрату «${pendingDelete.expense.category}»?`,
          }
        : pendingDelete?.kind === 'payment'
          ? {
              title: 'Видалити оплату?',
              message: `Видалити оплату ${formatNumber(pendingDelete.payment.amount)} ${getCurrencySymbol(pendingDelete.payment.currency)}?`,
            }
          : pendingDelete?.kind === 'worker'
          ? {
              title: 'Прибрати працівника?',
              message: `Прибрати «${pendingDelete.worker.fullName}» з цього проекту?`,
              confirmLabel: 'Прибрати',
              confirmingLabel: 'Прибирання…',
            }
          : pendingDelete?.kind === 'photo'
            ? {
                title: 'Видалити фото?',
                message: pendingDelete.photo.caption
                  ? `Видалити фото «${pendingDelete.photo.caption}»?`
                  : 'Видалити це фото?',
              }
            : null

  const openAddWorker = async () => {
    setError(null)
    try {
      setWorkers(await usersApi.workersForAssignment())
      setSelectedWorkerId('')
      setRoleOnProject('')
      setWorkerOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити працівників')
    }
  }

  const addWorker = async () => {
    if (!selectedWorkerId) return
    try {
      await projectsApi.assignWorker(projectId, selectedWorkerId, roleOnProject || undefined)
      setWorkerOpen(false)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося призначити працівника')
    }
  }

  const openPhotoUpload = (fileList?: FileList | null) => {
    const selected = Array.from(fileList ?? [])
    if (selected.length === 0) return
    setError(null)
    setUploadFiles(selected)
  }

  const openAddExpense = () => {
    setEditingExpense(null)
    setExpenseValidationAttempted(false)
    setValidationToast(null)
    setExpenseForm({
      category: '',
      amount: '',
      expenseDate: '',
      notes: '',
      currency: (project?.currency as InventoryCurrency | null | undefined) ?? '',
    })
    setExpenseOpen(true)
  }

  const openEditExpense = (expense: ProjectExpense) => {
    setEditingExpense(expense)
    setExpenseValidationAttempted(false)
    setValidationToast(null)
    setExpenseForm({
      category: expense.category,
      amount: String(expense.amount),
      expenseDate: expense.expenseDate ? expense.expenseDate.slice(0, 10) : '',
      notes: expense.notes ?? '',
      currency: (expense.currency as InventoryCurrency | null | undefined) ?? '',
    })
    setExpenseOpen(true)
  }

  const saveExpense = async () => {
    setExpenseValidationAttempted(true)
    const category = expenseForm.category.trim()
    const amount = Number(expenseForm.amount.replace(',', '.'))
    const validationMessage = !category
      ? 'Вкажіть назву витрати.'
      : !expenseForm.currency
        ? inventoryLabels.expenseCurrencyRequired
        : !Number.isFinite(amount) || amount <= 0
          ? expenseForm.amount.trim()
            ? 'Сума має бути числом більше за нуль.'
            : 'Вкажіть суму витрати.'
          : null
    if (validationMessage) {
      setError(null)
      setValidationToast(validationMessage)
      return
    }
    setExpenseSaving(true)
    setError(null)
    const body = {
      category,
      amount,
      expenseDate: expenseForm.expenseDate || null,
      notes: expenseForm.notes.trim() || null,
      currency: expenseForm.currency,
    }
    try {
      if (editingExpense) {
        await projectsApi.updateExpense(projectId, editingExpense.id, body)
      } else {
        await projectsApi.addExpense(projectId, body)
      }
      setExpenseOpen(false)
      setEditingExpense(null)
      setExpenseValidationAttempted(false)
      setValidationToast(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти витрату')
    } finally {
      setExpenseSaving(false)
    }
  }

  const openAddPayment = () => {
    setEditingPayment(null)
    setPaymentValidationAttempted(false)
    setValidationToast(null)
    setPaymentForm({
      amount: '',
      paymentDate: new Date().toISOString().slice(0, 10),
      notes: '',
      currency: (project?.currency as InventoryCurrency | null | undefined) ?? '',
    })
    setPaymentOpen(true)
  }

  const openEditPayment = (payment: ProjectPayment) => {
    setEditingPayment(payment)
    setPaymentValidationAttempted(false)
    setValidationToast(null)
    setPaymentForm({
      amount: String(payment.amount),
      paymentDate: payment.paymentDate ? payment.paymentDate.slice(0, 10) : '',
      notes: payment.notes ?? '',
      currency: (payment.currency as InventoryCurrency | null | undefined) ?? '',
    })
    setPaymentOpen(true)
  }

  const savePayment = async () => {
    setPaymentValidationAttempted(true)
    const amount = Number(paymentForm.amount.replace(',', '.'))
    const validationMessage = !paymentForm.currency
      ? inventoryLabels.paymentCurrencyRequired
      : !Number.isFinite(amount) || amount <= 0
        ? paymentForm.amount.trim()
          ? 'Сума має бути числом більше за нуль.'
          : 'Вкажіть суму оплати.'
        : null
    if (validationMessage) {
      setError(null)
      setValidationToast(validationMessage)
      return
    }
    setPaymentSaving(true)
    setError(null)
    const body = {
      amount,
      paymentDate: paymentForm.paymentDate || null,
      notes: paymentForm.notes.trim() || null,
      currency: paymentForm.currency,
    }
    try {
      if (editingPayment) {
        await projectsApi.updatePayment(projectId, editingPayment.id, body)
      } else {
        await projectsApi.addPayment(projectId, body)
      }
      setPaymentOpen(false)
      setEditingPayment(null)
      setPaymentValidationAttempted(false)
      setValidationToast(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти оплату')
    } finally {
      setPaymentSaving(false)
    }
  }

  if (!project) {
    if (error) return <Alert severity="error">{error}</Alert>
    return <DetailPageSkeleton variant="tabbed" />
  }

  const expenseAmount = Number(expenseForm.amount.replace(',', '.'))
  const expenseAmountInvalid = !Number.isFinite(expenseAmount) || expenseAmount <= 0
  const expenseAmountError = expenseForm.amount.trim()
    ? 'Сума має бути числом більше за нуль.'
    : 'Вкажіть суму витрати.'
  const expenseValidationMessage = !expenseForm.category.trim()
    ? 'Вкажіть назву витрати.'
    : !expenseForm.currency
      ? inventoryLabels.expenseCurrencyRequired
      : expenseAmountInvalid
        ? expenseAmountError
        : null
  const paymentAmount = Number(paymentForm.amount.replace(',', '.'))
  const paymentAmountInvalid = !Number.isFinite(paymentAmount) || paymentAmount <= 0
  const paymentAmountError = paymentForm.amount.trim()
    ? 'Сума має бути числом більше за нуль.'
    : 'Вкажіть суму оплати.'
  const paymentValidationMessage = !paymentForm.currency
    ? inventoryLabels.paymentCurrencyRequired
    : paymentAmountInvalid
      ? paymentAmountError
      : null

  const tryComplete = () => {
    const incomplete = project.items.some(
      (item) => !item.isNonCatalog && item.quantityFromStock < item.quantityNeeded,
    )
    if (incomplete) {
      setError(inventoryLabels.cannotCompleteIncompleteAllocations)
      return
    }
    setPendingStatus('Completed')
  }

  const statusConfirmCopy =
    pendingStatus === 'Completed'
      ? {
          title: 'Завершити проект?',
          message: `Завершити проект «${project.name}»?`,
          confirmLabel: 'Завершити',
          confirmingLabel: 'Завершення…',
          confirmColor: 'primary' as const,
        }
      : pendingStatus === 'Awaiting'
        ? {
            title: 'Повернути в очікування?',
            message: `Повернути проект «${project.name}» у статус «Очікує»?`,
            confirmLabel: 'Повернути',
            confirmingLabel: 'Оновлення…',
            confirmColor: 'warning' as const,
          }
        : pendingStatus === 'InProgress' && project.status === 'Completed'
          ? {
              title: 'Повернути в роботу?',
              message: `Повернути проект «${project.name}» у статус «В роботі»?`,
              confirmLabel: 'Повернути в роботу',
              confirmingLabel: 'Оновлення…',
              confirmColor: 'primary' as const,
            }
          : {
              title: 'Почати роботу?',
              message: `Перевести проект «${project.name}» у статус «В роботі»?`,
              confirmLabel: 'Почати роботу',
              confirmingLabel: 'Оновлення…',
              confirmColor: 'primary' as const,
            }

  const closeReportPreview = () => {
    setReportPreviewOpen(false)
    setReportFile(null)
    if (reportPreviewUrl) {
      URL.revokeObjectURL(reportPreviewUrl)
      setReportPreviewUrl(null)
    }
  }

  const handleGenerateReport = async () => {
    setError(null)
    setReportGenerating(true)
    try {
      const readiness = await projectsApi.reportReadiness(projectId)
      if (!readiness.canGenerate) {
        setReportBlockedMessage(readiness.message ?? inventoryLabels.generateReportBlockedHint)
        setReportBlockedItems(readiness.blockingItems ?? [])
        setReportBlockedOpen(true)
        return
      }

      const { blob, fileName } = await projectsApi.generateReport(projectId)
      if (reportPreviewUrl) URL.revokeObjectURL(reportPreviewUrl)
      // Ensure MIME type so PDF.js accepts the blob on all browsers.
      const pdfBlob =
        blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' })
      const resolvedName = fileName ?? `akt-project-${projectId}.pdf`
      const file = new File([pdfBlob], resolvedName, { type: 'application/pdf' })
      const url = URL.createObjectURL(file)
      setReportFile(file)
      setReportPreviewUrl(url)
      setReportFileName(resolvedName)
      setReportPreviewOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося згенерувати акт')
    } finally {
      setReportGenerating(false)
    }
  }

  const downloadReport = () => {
    if (!reportPreviewUrl) return
    const anchor = document.createElement('a')
    anchor.href = reportPreviewUrl
    anchor.download = reportFileName
    anchor.click()
  }

  const shareReport = async () => {
    if (!reportFile || !canShareReport) return
    try {
      // Files only — title/text often become a second Telegram message.
      await navigator.share({ files: [reportFile] })
    } catch (err) {
      // User cancelled the system share sheet — no toast.
      if (err instanceof DOMException && err.name === 'AbortError') return
      if (err instanceof Error && err.name === 'AbortError') return
      setShareError(inventoryLabels.generateReportShareError)
    }
  }

  const statusActions: RowActionItem[] = []
  if (project.status === 'Awaiting') {
    statusActions.push({
      key: 'start-work',
      label: 'Почати роботу',
      icon: <PlayArrowOutlinedIcon fontSize="small" />,
      onClick: () => setPendingStatus('InProgress'),
    })
  } else if (project.status === 'InProgress') {
    statusActions.push(
      {
        key: 'complete',
        label: 'Завершити',
        icon: <CheckCircleOutlinedIcon fontSize="small" />,
        onClick: tryComplete,
      },
      {
        key: 'revert-awaiting',
        label: 'Повернути в очікування',
        icon: <UndoOutlinedIcon fontSize="small" />,
        onClick: () => setPendingStatus('Awaiting'),
        tone: 'warning',
      },
    )
  } else {
    statusActions.push({
      key: 'return-to-work',
      label: 'Повернути в роботу',
      icon: <ReplayOutlinedIcon fontSize="small" />,
      onClick: () => setPendingStatus('InProgress'),
    })
  }

  const headerMenuItems: RowActionItem[] = [
    {
      key: 'edit',
      label: 'Редагувати',
      icon: <EditOutlinedIcon fontSize="small" />,
      onClick: openEdit,
    },
    {
      key: 'report',
      label: reportGenerating
        ? inventoryLabels.generateReportGenerating
        : inventoryLabels.generateReport,
      icon: reportGenerating ? (
        <CircularProgress size={16} color="inherit" />
      ) : (
        <ReceiptLongOutlinedIcon fontSize="small" />
      ),
      onClick: () => void handleGenerateReport(),
      disabled: reportGenerating,
    },
    { kind: 'divider', key: 'status-divider' },
    ...statusActions,
    ...(project.status === 'Awaiting'
      ? ([
          { kind: 'divider', key: 'danger-divider' },
          {
            key: 'delete',
            label: projectLabels.delete,
            icon: <DeleteOutlinedIcon fontSize="small" />,
            onClick: requestDeleteProject,
            tone: 'danger',
          },
        ] as RowActionItem[])
      : []),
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
          <IconButton onClick={goBack} sx={{ mt: -0.5 }}>
            <ArrowBackIcon />
          </IconButton>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="h6" fontWeight={700} sx={{ wordBreak: 'break-word' }}>
              {project.name}
            </Typography>
            <Box sx={{ mt: 0.5 }}>
              <ProjectStatusChip status={project.status} />
            </Box>
          </Box>
          {canManageProject && isMobile && (
            <RowActionsMenu trigger="icon" size="medium" items={headerMenuItems} />
          )}
        </Stack>
        {canManageProject && !isMobile && (
          <RowActionsMenu trigger="button" size="medium" items={headerMenuItems} />
        )}
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <DetailPanel sx={{ p: 0, overflow: 'hidden' }}>
        <Box sx={{ px: panelPad, pt: 0 }}>
          <ScrollableTabs
            value={tab}
            onChange={(_, v) => setTab(v)}
            labels={tabLabels}
          />
        </Box>
        <Box sx={{ borderBottom: '1px solid', borderColor: 'divider' }} />

        <Box sx={{ px: nestedPanelPad, pb: nestedPanelPad, pt: { xs: 1.5, sm: 2 } }}>
          <TabPanel value={tab} index={0} direction={tabDirection}>
            <Stack spacing={3}>
              <DetailSection divided={false}>
                <DetailFieldGrid columns={{ xs: 1, sm: 2 }}>
                  <DetailField fullWidth label="Адреса" value={project.address || '—'} />
                  <DetailField fullWidth label="Опис" value={project.description || '—'} />
                </DetailFieldGrid>
              </DetailSection>

              <DetailSection title="Контакти">
                <DetailFieldGrid columns={{ xs: 1, sm: 2 }}>
                  <DetailField label="Клієнт" value={project.customerName || '—'} />
                  <DetailField label="Телефон">
                    {project.customerPhone && toTelHref(project.customerPhone) ? (
                      <Link href={toTelHref(project.customerPhone)!} underline="hover" color="inherit">
                        {formatPhone(project.customerPhone)}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </DetailField>
                  <DetailField fullWidth label="Email" value={project.customerEmail || '—'} />
                </DetailFieldGrid>
              </DetailSection>

              <DetailSection title="Терміни">
                <DetailFieldGrid columns={{ xs: 1, sm: 2 }}>
                  <DetailField fullWidth label="Період">
                    <ProjectPeriodText
                      startDate={project.startDate}
                      endDate={project.endDate}
                      status={project.status}
                    />
                  </DetailField>
                  <DetailField label="Створено" value={formatDate(project.createdAt)} />
                  <DetailField label="Оновлено" value={formatDate(project.updatedAt)} />
                </DetailFieldGrid>
              </DetailSection>

              {canManageProject && (
                <DetailSection
                  title={inventoryLabels.projectCurrency}
                  spacing={1}
                  action={
                    ratesLocked ? undefined : currencySectionEditing ? (
                      <Button
                        variant="contained"
                        color="primary"
                        size="small"
                        disabled={ratesSaving}
                        onClick={() => void finishCurrencyEditing()}
                      >
                        Готово
                      </Button>
                    ) : (
                      <>
                        <Tooltip title="Редагувати">
                          <IconButton
                            color="primary"
                            size="small"
                            onClick={() => setCurrencySectionEditing(true)}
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
                          onClick={() => setCurrencySectionEditing(true)}
                          sx={{
                            display: { xs: 'none', sm: 'inline-flex' },
                            flexShrink: 0,
                            textTransform: 'none',
                            fontWeight: 600,
                          }}
                        >
                          Редагувати
                        </Button>
                      </>
                    )
                  }
                >
                  <Stack spacing={2}>
                    <Box>
                      {currencySectionEditing && !ratesLocked ? (
                        <FormControl fullWidth disabled={currencySaving}>
                          <Select
                            displayEmpty
                            value={(project.currency as InventoryCurrency | null | undefined) ?? ''}
                            renderValue={(selected) => (
                              <CurrencyOptionLabel code={selected ? String(selected) : null} />
                            )}
                            onChange={(e) =>
                              void saveProjectCurrency(e.target.value as '' | InventoryCurrency)
                            }
                            inputProps={{ 'aria-label': inventoryLabels.projectCurrency }}
                            sx={{
                              '& .MuiSelect-select': {
                                display: 'flex',
                                alignItems: 'center',
                                py: 1.5,
                                minHeight: 'unset',
                              },
                            }}
                          >
                            <MenuItem value="">
                              <em>Не обрано</em>
                            </MenuItem>
                            {INVENTORY_CURRENCIES.map((c) => (
                              <MenuItem key={c.code} value={c.code}>
                                <CurrencyOptionLabel code={c.code} />
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      ) : (
                        <Typography
                          sx={{
                            color: brandColors.slateInk,
                            fontWeight: 600,
                            fontSize: '0.9875rem',
                            lineHeight: 1.5,
                          }}
                        >
                          <CurrencyOptionLabel code={project.currency} />
                        </Typography>
                      )}
                    </Box>

                    {currencySectionEditing && !ratesLocked && project.currency && (
                      <Stack
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        spacing={1.5}
                      >
                        <Typography
                          sx={{
                            fontWeight: 600,
                            fontSize: '0.9875rem',
                            color: brandColors.slateInk,
                          }}
                        >
                          {inventoryLabels.useOwnExchangeRates}
                        </Typography>
                        <Switch
                          color="primary"
                          checked={Boolean(project.useManualExchangeRates)}
                          disabled={ratesSaving || currencySaving || ratesRefreshing}
                          onChange={(_, checked) => void toggleOwnExchangeRates(checked)}
                          inputProps={{ 'aria-label': inventoryLabels.useOwnExchangeRates }}
                        />
                      </Stack>
                    )}

                    <Box>
                      <Typography
                        sx={{
                          mb: 0.75,
                          color: brandColors.textMuted,
                          fontWeight: 600,
                          fontSize: '0.8125rem',
                          lineHeight: 1.35,
                        }}
                      >
                        {inventoryLabels.exchangeRatesTitle}
                      </Typography>
                      <Box
                        sx={{
                          p: nestedCardPad,
                          borderRadius: 2,
                          border: '1.5px solid',
                          borderColor: 'divider',
                          bgcolor: 'rgba(243, 235, 220, 0.45)',
                          boxSizing: 'border-box',
                        }}
                      >
                        <Stack
                          direction="row"
                          alignItems="baseline"
                          justifyContent="space-between"
                          spacing={1.5}
                          sx={{ mb: 1.5 }}
                        >
                          <Typography fontWeight={700} color="text.primary">
                            {project.useManualExchangeRates ? (
                              inventoryLabels.ownRatesTitle
                            ) : (
                              <>
                                <Link
                                  href="https://goverla.ua/"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  underline="hover"
                                  sx={{ color: 'inherit', fontWeight: 700 }}
                                >
                                  {inventoryLabels.exchangeRatesGoverla}
                                </Link>
                                {inventoryLabels.exchangeRatesSuffix}
                              </>
                            )}
                          </Typography>
                          {ratesAsOfLabel(project) && (
                            <Typography
                              variant="body2"
                              sx={{ color: brandColors.textMuted, whiteSpace: 'nowrap' }}
                            >
                              станом на {ratesAsOfLabel(project)}
                            </Typography>
                          )}
                        </Stack>

                        {currencySectionEditing && !ratesLocked && project.useManualExchangeRates ? (
                          neededRateCurrencies(project).length === 0 ? (
                            <Typography variant="body2" sx={{ color: brandColors.textSecondary }}>
                              {inventoryLabels.noManualExchangeRates}
                            </Typography>
                          ) : (
                            <Box
                              sx={{
                                display: 'grid',
                                gap: 1.5,
                                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                              }}
                            >
                              {neededRateCurrencies(project).map((code) => {
                                const saved = (project.exchangeRates ?? []).find(
                                  (row) => row.fromCurrency.trim().toUpperCase() === code,
                                )
                                const pair = displayedRatePair(code, project.currency ?? '')
                                const sharedDate = ratesAsOfLabel(project)
                                if (!pair) return null
                                return (
                                  <Box key={code} sx={{ minWidth: 0 }}>
                                    <Typography
                                      sx={{
                                        mb: 0.75,
                                        color: brandColors.textMuted,
                                        fontWeight: 600,
                                        fontSize: '0.8125rem',
                                        lineHeight: 1.35,
                                      }}
                                    >
                                      1 {pair.from} =
                                    </Typography>
                                    <TextField
                                      fullWidth
                                      value={rateDrafts[code] ?? ''}
                                      disabled={ratesSaving}
                                      onChange={(e) =>
                                        setRateDrafts((prev) => ({
                                          ...prev,
                                          [code]: e.target.value,
                                        }))
                                      }
                                      inputMode="decimal"
                                      inputProps={{
                                        'aria-label': `1 ${pair.from} = ${pair.to}`,
                                      }}
                                      helperText={
                                        !saved
                                          ? 'Введіть курс'
                                          : sharedDate
                                            ? undefined
                                            : `станом на ${formatDate(saved.rateDate)}`
                                      }
                                      InputProps={{
                                        endAdornment: (
                                          <InputAdornment position="end">
                                            {pair.to}
                                          </InputAdornment>
                                        ),
                                      }}
                                      sx={{
                                        '& .MuiOutlinedInput-input': {
                                          py: 1.5,
                                        },
                                        '& .MuiInputAdornment-root': {
                                          color: brandColors.textMuted,
                                        },
                                      }}
                                    />
                                  </Box>
                                )
                              })}
                            </Box>
                          )
                        ) : displayedRates(project).length === 0 ? (
                          <Typography variant="body2" sx={{ color: brandColors.textSecondary }}>
                            {inventoryLabels.noExchangeRates}
                          </Typography>
                        ) : (
                          <Box
                            sx={{
                              display: 'grid',
                              gap: 1.5,
                              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                            }}
                          >
                            {displayedRates(project).map((rate) => (
                              <Box key={rate.fromCurrency} sx={{ minWidth: 0 }}>
                                <Typography
                                  sx={{
                                    mb: 0.5,
                                    color: brandColors.slateInk,
                                    fontWeight: 700,
                                    fontSize: '0.9875rem',
                                    lineHeight: 1.35,
                                    fontVariantNumeric: 'tabular-nums',
                                  }}
                                >
                                  1 {rate.fromCurrency} = {formatRateDisplay(rate.rate)} {rate.toCurrency}
                                </Typography>
                                {!ratesAsOfLabel(project) && (
                                  <Typography
                                    variant="body2"
                                    sx={{ mt: 0.25, color: brandColors.textMuted }}
                                  >
                                    станом на {formatDate(rate.rateDate)}
                                  </Typography>
                                )}
                              </Box>
                            ))}
                          </Box>
                        )}
                      </Box>
                    </Box>

                    {currencySectionEditing &&
                      !ratesLocked &&
                      project.currency &&
                      !project.useManualExchangeRates && (
                        <Button
                          variant="outlined"
                          size="small"
                          disabled={ratesRefreshing || currencySaving || ratesSaving}
                          onClick={() => void refreshProjectRates()}
                          sx={{ alignSelf: 'flex-start' }}
                        >
                          {ratesRefreshing
                            ? inventoryLabels.refreshingExchangeRates
                            : inventoryLabels.refreshExchangeRates}
                        </Button>
                      )}
                  </Stack>
                </DetailSection>
              )}

              <DetailSection title="Додаткові дані">
                {project.customData.length === 0 ? (
                  <Typography color="text.secondary">Немає</Typography>
                ) : (
                  <Stack direction="row" flexWrap="wrap" gap={1}>
                    {project.customData.map((item) => (
                      <Chip
                        key={`${item.key}-${item.value}`}
                        size="small"
                        variant="outlined"
                        color="default"
                        label={
                          <Box component="span" sx={{ display: 'inline-flex', gap: 0.75, alignItems: 'baseline' }}>
                            <Box component="span" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                              {item.key}:
                            </Box>
                            <Box component="span" sx={{ color: 'text.primary', fontWeight: 700 }}>
                              {item.value}
                            </Box>
                          </Box>
                        }
                        sx={{
                          height: 'auto',
                          py: 0.75,
                          '& .MuiChip-label': { px: 1.25, py: 0.25 },
                        }}
                      />
                    ))}
                  </Stack>
                )}
              </DetailSection>
            </Stack>
          </TabPanel>

          <TabPanel value={tab} index={1} direction={tabDirection}>
            <Stack direction="row" justifyContent="space-between" mb={2} alignItems="center" gap={1}>
              <Typography
                variant="subtitle1"
                fontWeight={800}
                sx={{ letterSpacing: '-0.01em', minWidth: 0 }}
              >
                Матеріали проекту
              </Typography>
              {canManageProject && project.status !== 'Completed' && (
                <Button
                  variant="contained"
                  color="primary"
                  size={isSmUp ? 'medium' : 'small'}
                  onClick={() => void openAddItem()}
                  aria-label="Додати матеріал"
                  sx={!isSmUp ? { minWidth: 0, px: 1, flexShrink: 0, borderRadius: 1.5 } : undefined}
                >
                  {isSmUp ? 'Додати матеріал' : <AddIcon />}
                </Button>
              )}
            </Stack>
            <Stack spacing={1.25}>
              {(canManageProject && project.status !== 'Completed'
                ? [...project.items].sort(
                    (a, b) =>
                      materialAttentionRank(a, project.status) -
                      materialAttentionRank(b, project.status),
                  )
                : project.items
              ).map((item) => {
                if (!canManageProject) {
                  return (
                    <Box
                      key={item.id}
                      id={`project-material-${item.id}`}
                      sx={{
                        p: nestedCardPad,
                        borderRadius: 2,
                        border: '1.5px solid',
                        borderColor:
                          highlightMaterialId === item.id ? 'primary.main' : 'divider',
                        bgcolor: 'rgba(243, 235, 220, 0.45)',
                        boxShadow: highlightMaterialId === item.id ? 2 : 0,
                        transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                      }}
                    >
                      <Typography fontWeight={700}>
                        {item.name}{' '}
                        <Typography component="span" color="text.secondary">
                          ({item.category}, {item.unit})
                        </Typography>
                      </Typography>
                      <Typography variant="body2" mt={0.5}>
                        {inventoryLabels.needed}: {formatNumber(item.quantityNeeded)}
                      </Typography>
                      {item.trackSerialNumber && (item.assignedSerials?.length ?? 0) > 0 && (
                        <Typography variant="body2" color="text.secondary" mt={0.5}>
                          {inventoryLabels.serialNumbers}:{' '}
                          {item.assignedSerials!
                            .map((s) => s.serialNumber?.trim() || 'не вказано')
                            .join(', ')}
                        </Typography>
                      )}
                    </Box>
                  )
                }

                const { toOrder, unallocated } = materialCoverage(item)
                const showPurchaseHint = toOrder > 0
                const showAllocHint = !item.isNonCatalog && unallocated > 0
                const canManage = project.status !== 'Completed'
                const materialMenuItems: RowActionItem[] = [
                  {
                    key: 'edit',
                    label: 'Редагувати',
                    icon: <EditOutlinedIcon fontSize="small" />,
                    onClick: () => void openEditItem(item),
                  },
                  ...(item.trackSerialNumber
                    ? [
                        {
                          key: 'serials',
                          label: inventoryLabels.serialNumbers,
                          icon: <EditOutlinedIcon fontSize="small" />,
                          onClick: () => openSerials(item),
                        } satisfies RowActionItem,
                      ]
                    : []),
                  { kind: 'divider', key: 'del-div' },
                  {
                    key: 'delete',
                    label: 'Видалити',
                    icon: <DeleteIcon fontSize="small" />,
                    onClick: () => setPendingDelete({ kind: 'item', item }),
                    tone: 'danger',
                  },
                ]
                return (
                <Box
                  key={item.id}
                  id={`project-material-${item.id}`}
                  sx={{
                    p: nestedCardPad,
                    borderRadius: 2,
                    border: '1.5px solid',
                    borderColor:
                      highlightMaterialId === item.id
                        ? 'primary.main'
                        : showPurchaseHint
                          ? 'warning.main'
                          : showAllocHint
                            ? 'info.main'
                            : 'divider',
                    bgcolor: showPurchaseHint
                      ? 'rgba(237, 108, 2, 0.06)'
                      : showAllocHint
                        ? 'rgba(2, 136, 209, 0.06)'
                        : 'rgba(243, 235, 220, 0.45)',
                    boxShadow: highlightMaterialId === item.id ? 2 : undefined,
                    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                    '&:hover': { boxShadow: 1, borderColor: 'primary.dark' },
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <Box flex={1} sx={{ minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Typography fontWeight={700}>
                          {item.name}{' '}
                          <Typography component="span" color="text.secondary">
                            ({item.category}, {item.unit})
                          </Typography>
                        </Typography>
                        {item.isNonCatalog && (
                          <Chip size="small" color="error" variant="outlined" label={inventoryLabels.notInWarehouse} />
                        )}
                      </Stack>
                      <Typography variant="body2" mt={0.5}>
                        {project.status === 'Completed' ? (
                          <>
                            {inventoryLabels.used}: {formatNumber(item.quantityNeeded)}
                          </>
                        ) : (
                          <>
                            {inventoryLabels.needed}: {formatNumber(item.quantityNeeded)}
                            {unallocated > 0 && (
                              <>
                                {' '}
                                ·{' '}
                                <Box
                                  component="span"
                                  sx={{ color: 'info.dark', fontWeight: 700 }}
                                >
                                  {inventoryLabels.unallocated}: {formatNumber(unallocated)}
                                </Box>
                              </>
                            )}
                            {toOrder > 0 && (
                              <>
                                {' '}
                                ·{' '}
                                <Box
                                  component="span"
                                  sx={{ color: 'warning.dark', fontWeight: 700 }}
                                >
                                  {inventoryLabels.toOrder}: {formatNumber(toOrder)}
                                </Box>
                              </>
                            )}
                          </>
                        )}
                      </Typography>
                      {item.trackSerialNumber && (
                        <Typography variant="body2" color="text.secondary" mt={0.5}>
                          {inventoryLabels.serialNumbers}:{' '}
                          {(item.assignedSerials ?? []).length === 0
                            ? 'ще не призначено'
                            : item.assignedSerials!
                                .map((s) => s.serialNumber?.trim() || 'не вказано')
                                .join(', ')}
                        </Typography>
                      )}
                      {canManage && (showPurchaseHint || showAllocHint) && (
                        <Stack direction="row" spacing={0.75} mt={1} flexWrap="wrap" useFlexGap>
                          {showPurchaseHint && (
                            <Chip size="small" color="warning" label={inventoryLabels.needsPurchase} />
                          )}
                          {showAllocHint && (
                            <Chip size="small" color="info" label={inventoryLabels.needsAllocation} />
                          )}
                        </Stack>
                      )}
                    </Box>
                    {canManage && <RowActionsMenu items={materialMenuItems} />}
                  </Stack>
                </Box>
                )
              })}
              {project.items.length === 0 && (
                <Typography color="text.secondary">Матеріали ще не додано</Typography>
              )}
            </Stack>
          </TabPanel>

          {canManageProject && (
            <TabPanel value={tab} index={2} direction={tabDirection}>
              <ProjectExpensesTab
                project={project}
                isSmUp={isSmUp}
                onAddExpense={openAddExpense}
                onEditExpense={openEditExpense}
                onDeleteExpense={(expense) => setPendingDelete({ kind: 'expense', expense })}
                onAddPayment={openAddPayment}
                onEditPayment={openEditPayment}
                onDeletePayment={(payment) => setPendingDelete({ kind: 'payment', payment })}
              />
            </TabPanel>
          )}

          {canManageProject && (
            <TabPanel value={tab} index={3} direction={tabDirection}>
              <Stack direction="row" justifyContent="space-between" mb={2} alignItems="center" gap={1}>
                <Typography variant="subtitle1" fontWeight={800} sx={{ letterSpacing: '-0.01em' }}>
                  Призначені працівники
                </Typography>
                {project.status !== 'Completed' && (
                  <Button
                    variant="contained"
                    color="primary"
                    size={isSmUp ? 'medium' : 'small'}
                    onClick={() => void openAddWorker()}
                    aria-label="Призначити"
                    sx={!isSmUp ? { minWidth: 0, px: 1, flexShrink: 0, borderRadius: 1.5 } : undefined}
                  >
                    {isSmUp ? 'Призначити' : <AddIcon />}
                  </Button>
                )}
              </Stack>
              <Stack spacing={1.25}>
                {project.workers.map((worker) => (
                  <Box
                    key={worker.id}
                    sx={{
                      p: nestedCardPad,
                      borderRadius: 2,
                      border: '1.5px solid',
                      borderColor: 'divider',
                      bgcolor: 'rgba(243, 235, 220, 0.45)',
                    }}
                  >
                    <Stack direction="row" alignItems="flex-start" spacing={1}>
                      <Box flex={1} sx={{ minWidth: 0 }}>
                        <Typography fontWeight={700}>
                          {worker.fullName}
                        </Typography>
                        <Typography variant="body2">
                          {worker.phone && toTelHref(worker.phone) ? (
                            <Link
                              href={toTelHref(worker.phone)!}
                              underline="hover"
                              color="inherit"
                            >
                              {formatPhone(worker.phone)}
                            </Link>
                          ) : (
                            '—'
                          )}
                          {worker.roleOnProject ? ` · Роль: ${worker.roleOnProject}` : ''}
                        </Typography>
                      </Box>
                      <RowActionsMenu
                        items={[
                          {
                            key: 'details',
                            label: 'Переглянути деталі',
                            icon: <VisibilityOutlinedIcon fontSize="small" />,
                            onClick: () => navigate(`/users/${worker.userId}`),
                          },
                          ...(project.status !== 'Completed'
                            ? [
                                { kind: 'divider' as const, key: 'remove-div' },
                                {
                                  key: 'remove',
                                  label: 'Прибрати з проекту',
                                  icon: <DeleteIcon fontSize="small" />,
                                  onClick: () => setPendingDelete({ kind: 'worker', worker }),
                                  tone: 'danger' as const,
                                },
                              ]
                            : []),
                        ]}
                      />
                    </Stack>
                  </Box>
                ))}
                {project.workers.length === 0 && (
                  <Typography color="text.secondary">Працівників ще не призначено</Typography>
                )}
              </Stack>
            </TabPanel>
          )}

          <TabPanel value={tab} index={canManageProject ? 4 : 2} direction={tabDirection}>
            <Stack direction="row" justifyContent="space-between" mb={2} alignItems="center" gap={1}>
              <Typography color="text.secondary">
                {project.photos.length === 0
                  ? 'Фото ще немає'
                  : `Кількість: ${formatNumber(project.photos.length)}`}
              </Typography>
              {canManageProject && (
                <Button
                  variant="contained"
                  color="primary"
                  component="label"
                  size={isSmUp ? 'medium' : 'small'}
                  aria-label="Завантажити фото"
                  sx={!isSmUp ? { minWidth: 0, px: 1, flexShrink: 0, borderRadius: 1.5 } : undefined}
                >
                  {isSmUp ? 'Завантажити фото' : <AddIcon />}
                  <input
                    hidden
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      openPhotoUpload(e.target.files)
                      e.target.value = ''
                    }}
                  />
                </Button>
              )}
            </Stack>
            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr 1fr', md: '1fr 1fr 1fr' },
              }}
            >
              {project.photos.map((photo, photoIndex) => (
                <Box
                  key={photo.id}
                  sx={{
                    borderRadius: 2,
                    overflow: 'hidden',
                    border: '1.5px solid',
                    borderColor: 'divider',
                    bgcolor: 'rgba(243, 235, 220, 0.45)',
                  }}
                >
                  <Box
                    component="img"
                    src={photo.url}
                    alt={photo.caption ?? 'Фото проекту'}
                    role="button"
                    tabIndex={0}
                    onClick={() => setPhotoViewerIndex(photoIndex)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setPhotoViewerIndex(photoIndex)
                      }
                    }}
                    sx={{
                      width: '100%',
                      height: 180,
                      objectFit: 'cover',
                      display: 'block',
                      cursor: 'pointer',
                      '&:hover': { opacity: 0.92 },
                    }}
                  />
                  <Stack direction="row" alignItems="center" p={1.5} spacing={1}>
                    <Box flex={1}>
                      <Typography variant="body2">{photo.caption || 'Без підпису'}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {formatDateTime(photo.uploadedAt)}
                      </Typography>
                    </Box>
                    {canManageProject && (
                      <IconButton
                        color="error"
                        onClick={() => setPendingDelete({ kind: 'photo', photo })}
                        aria-label="Видалити фото"
                      >
                        <DeleteIcon />
                      </IconButton>
                    )}
                  </Stack>
                </Box>
              ))}
            </Box>
          </TabPanel>
        </Box>
      </DetailPanel>

      <Dialog
        open={editOpen}
        onClose={() => {
          setEditOpen(false)
          setEditCustomDataErrors(false)
        }}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="md"
        PaperProps={{ sx: phoneDialogPaperSx }}
      >
        <AppDialogTitle
          onClose={() => {
            setEditOpen(false)
            setEditCustomDataErrors(false)
          }}
          sx={{ flexShrink: 0 }}
        >
          Редагувати проект
        </AppDialogTitle>
        <DialogContent sx={phoneDialogContentSx}>
          <Stack spacing={2} mt={1}>
            <TextField
              label="Назва"
              fullWidth
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            />
            <TextField
              label="Опис"
              multiline
              minRows={2}
              fullWidth
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
            <TextField
              label="Адреса"
              fullWidth
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            />
            <TextField
              label="Ім'я клієнта"
              fullWidth
              value={editForm.customerName}
              onChange={(e) => setEditForm({ ...editForm, customerName: e.target.value })}
            />
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                gap: 2,
                alignItems: 'start',
              }}
            >
              <TextField
                label="Телефон"
                fullWidth
                value={editForm.customerPhone}
                onChange={(e) =>
                  setEditForm({ ...editForm, customerPhone: applyPhoneInputChange(e.target.value) })
                }
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="098 244 11 70"
                helperText={phoneInputHelperText(editForm.customerPhone)}
                error={hasInvalidNumericChars(editForm.customerPhone)}
                inputProps={{ pattern: '[0-9 ]*' }}
              />
              <TextField
                label="Email"
                fullWidth
                value={editForm.customerEmail}
                onChange={(e) => setEditForm({ ...editForm, customerEmail: e.target.value })}
              />
            </Box>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                gap: 2,
                alignItems: 'start',
              }}
            >
              <DateField
                label="Дата початку"
                fullWidth
                value={editForm.startDate}
                onChange={(value) => setEditForm({ ...editForm, startDate: value })}
              />
              <DateField
                label="Дата завершення"
                fullWidth
                value={editForm.endDate}
                onChange={(value) => setEditForm({ ...editForm, endDate: value })}
              />
            </Box>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                gap: 2,
                alignItems: 'start',
              }}
            >
              <FormControl fullWidth>
                <InputLabel>Статус</InputLabel>
                <Select
                  label="Статус"
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value as ProjectStatus })}
                >
                  <MenuItem value="Awaiting">Очікує</MenuItem>
                  <MenuItem value="InProgress">У роботі</MenuItem>
                  {editForm.status === 'Completed' && (
                    <MenuItem value="Completed">Завершено</MenuItem>
                  )}
                </Select>
              </FormControl>
              <Stack spacing={0.5}>
                <FormControl fullWidth disabled={project.status === 'Completed'}>
                  <InputLabel id="project-edit-currency-label">{inventoryLabels.projectCurrency}</InputLabel>
                  <Select
                    labelId="project-edit-currency-label"
                    label={inventoryLabels.projectCurrency}
                    value={editForm.currency}
                    displayEmpty
                    renderValue={renderInventoryCurrencySelectValue}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        currency: e.target.value as '' | InventoryCurrency,
                      })
                    }
                  >
                    <MenuItem value="">
                      <em>Не обрано</em>
                    </MenuItem>
                    {INVENTORY_CURRENCIES.map((c) => (
                      <MenuItem key={c.code} value={c.code}>
                        {c.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Typography variant="caption" color="text.secondary" sx={{ px: 1.75 }}>
                  Необов’язково. Потрібна лише для генерації акту.
                </Typography>
              </Stack>
            </Box>
            <CustomDataEditor
              rows={editForm.customData}
              onChange={(customData) => {
                setEditForm({ ...editForm, customData })
                if (editCustomDataErrors) setEditCustomDataErrors(false)
              }}
              showErrors={editCustomDataErrors}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexShrink: 0 }}>
          <Button
            variant="text"
            onClick={() => {
              setEditOpen(false)
              setEditCustomDataErrors(false)
            }}
          >
            Скасувати
          </Button>
          <Button variant="contained" color="primary" onClick={() => void saveEdit()}>
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={itemOpen}
        onClose={closeAddItem}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="md"
        PaperProps={{ sx: phoneDialogPaperSx }}
      >
        <AppDialogTitle
          onClose={closeAddItem}
          closeDisabled={addItemSaving}
          sx={{ flexShrink: 0 }}
        >
          Додати матеріал
        </AppDialogTitle>
        <DialogContent sx={phoneDialogContentSx}>
          <Stack spacing={2} mt={1}>
            {addItemError && (
              <Alert severity="error" onClose={() => setAddItemError(null)}>
                {addItemError}
              </Alert>
            )}
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={itemMode}
              onChange={(_, v) => {
                if (v !== null) {
                  setAddItemError(null)
                  setItemMode(v as 'catalog' | 'custom')
                }
              }}
            >
              <ToggleButton value="catalog" sx={{ textTransform: 'none', fontWeight: 600 }}>
                Зі складу
              </ToggleButton>
              <ToggleButton value="custom" sx={{ textTransform: 'none', fontWeight: 600 }}>
                Новий матеріал
              </ToggleButton>
            </ToggleButtonGroup>

            {itemMode === 'catalog' ? (
              <FormControl fullWidth>
                <InputLabel>Позиція складу</InputLabel>
                <Select
                  label="Позиція складу"
                  value={selectedItemId}
                  onChange={(e) => {
                    setAddItemError(null)
                    setSelectedItemId(e.target.value as number)
                  }}
                >
                  {availableWarehouseItems.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {item.name} ({inventoryLabels.available}:{' '}
                      {formatNumber(item.quantityAvailable)} {item.unit}
                      {item.quantityAvailable <= 0 ? ` · ${inventoryLabels.needsPurchase}` : ''})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ) : (
              <>
                <TextField
                  label="Назва"
                  required
                  fullWidth
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                />
                <TextField
                  label="Категорія"
                  required
                  fullWidth
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                />
                <TextField
                  label="Одиниця"
                  required
                  fullWidth
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                />
                <FormControl fullWidth required>
                  <InputLabel id="project-custom-currency-label">{inventoryLabels.currency}</InputLabel>
                  <Select
                    labelId="project-custom-currency-label"
                    label={inventoryLabels.currency}
                    value={customCurrency}
                    displayEmpty
                    renderValue={renderInventoryCurrencySelectValue}
                    onChange={(e) =>
                      setCustomCurrency(e.target.value as '' | InventoryCurrency)
                    }
                  >
                    {INVENTORY_CURRENCIES.map((c) => (
                      <MenuItem key={c.code} value={c.code}>
                        {c.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </>
            )}

            <TextField
              label="Потрібна кількість"
              type="number"
              fullWidth
              value={quantityNeeded}
              onChange={(e) => {
                setAddItemError(null)
                setQuantityNeeded(e.target.value)
              }}
              inputProps={{ min: 0.01, step: 'any' }}
            />
            {itemMode === 'catalog' && selectedItemId !== '' && (
              addLotsLoading ? (
                <Stack direction="row" spacing={1} alignItems="center">
                  <CircularProgress size={18} />
                  <Typography variant="body2" color="text.secondary">
                    Завантаження партій…
                  </Typography>
                </Stack>
              ) : (
                <LotAllocationFields
                  lots={addAllocLots}
                  qtyByLot={addAllocQtyByLot}
                  onQtyChange={(lotId, value) => {
                    setAddItemError(null)
                    setAddAllocQtyByLot({ ...addAllocQtyByLot, [lotId]: value })
                  }}
                  maxForLot={(lot) => lot.quantityFree}
                  neededQty={
                    Number.isFinite(Number(quantityNeeded)) && Number(quantityNeeded) > 0
                      ? Number(quantityNeeded)
                      : 0
                  }
                  warehouseItemId={Number(selectedItemId)}
                />
              )
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexShrink: 0 }}>
          <Button variant="text" onClick={closeAddItem} disabled={addItemSaving}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={() => void addItem()}
            disabled={
              addItemSaving ||
              addLotsLoading ||
              (itemMode === 'catalog'
                ? !selectedItemId
                : !customName.trim() ||
                  !customCategory.trim() ||
                  !customUnit.trim() ||
                  !customCurrency)
            }
          >
            {addItemSaving ? 'Додавання…' : 'Додати'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={editItemOpen}
        onClose={closeEditItem}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="md"
        PaperProps={{ sx: phoneDialogPaperSx }}
      >
        <AppDialogTitle
          onClose={closeEditItem}
          closeDisabled={editItemSaving}
          sx={{ flexShrink: 0 }}
        >
          Редагувати
          {allocItem ? ` — ${allocItem.name}` : ''}
        </AppDialogTitle>
        <DialogContent sx={phoneDialogContentSx}>
          <Stack spacing={2} mt={1}>
            {allocError && (
              <Alert severity="error" onClose={() => setAllocError(null)}>
                {allocError}
              </Alert>
            )}
            <TextField
              label="Потрібна кількість"
              type="number"
              fullWidth
              value={editQuantityNeeded}
              onChange={(e) => {
                setAllocError(null)
                setEditQuantityNeeded(e.target.value)
              }}
              inputProps={{ min: 0.01, step: 'any' }}
            />
            {allocItem && canAllocateLots(allocItem) ? (
              <LotAllocationFields
                lots={allocLots}
                qtyByLot={allocQtyByLot}
                onQtyChange={(lotId, value) => {
                  setAllocError(null)
                  setAllocQtyByLot({ ...allocQtyByLot, [lotId]: value })
                }}
                maxForLot={(lot) =>
                  lot.quantityFree +
                  (allocItem.allocations?.find((a) => a.lotId === lot.lotId)?.quantity ?? 0)
                }
                neededQty={
                  Number.isFinite(Number(editQuantityNeeded)) && Number(editQuantityNeeded) > 0
                    ? Number(editQuantityNeeded)
                    : allocItem.quantityNeeded
                }
                warehouseItemId={allocItem.warehouseItemId}
              />
            ) : (
              <Typography variant="body2" color="text.secondary">
                Нестача позначається як «Потрібно закупіти».
              </Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexShrink: 0 }}>
          <Button variant="text" onClick={closeEditItem} disabled={editItemSaving}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={() => void saveEditItem()}
            disabled={editItemSaving || !editQuantityNeeded || Number(editQuantityNeeded) <= 0}
          >
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={workerOpen} onClose={() => setWorkerOpen(false)} fullWidth maxWidth="sm">
        <AppDialogTitle onClose={() => setWorkerOpen(false)}>Призначити працівника</AppDialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <FormControl fullWidth>
              <InputLabel>Працівник</InputLabel>
              <Select
                label="Працівник"
                value={selectedWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
              >
                {availableWorkers.map((worker) => (
                  <MenuItem key={worker.id} value={worker.id}>
                    {worker.fullName}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Роль на проекті"
              fullWidth
              value={roleOnProject}
              onChange={(e) => setRoleOnProject(e.target.value)}
            />
            {canManageUsers && (
              <Typography variant="body2">
                Немає потрібного працівника?{' '}
                <RouterLink to="/users">Керувати співробітниками</RouterLink>
              </Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setWorkerOpen(false)}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={() => void addWorker()}
            disabled={!selectedWorkerId}
          >
            Призначити
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={expenseOpen}
        onClose={() => {
          if (!expenseSaving) setExpenseOpen(false)
        }}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="sm"
        PaperProps={{ sx: phoneDialogPaperSx }}
      >
        <AppDialogTitle
          onClose={() => {
            if (!expenseSaving) setExpenseOpen(false)
          }}
          closeDisabled={expenseSaving}
          sx={{ flexShrink: 0 }}
        >
          {editingExpense ? 'Редагувати витрату' : 'Додати витрату'}
        </AppDialogTitle>
        <DialogContent sx={phoneDialogContentSx}>
          {expenseValidationAttempted && expenseValidationMessage && (
            <Alert severity="error" sx={{ mt: 1, mb: 1 }}>
              {expenseValidationMessage}
            </Alert>
          )}
          <Stack spacing={2} mt={1}>
            <TextField
              label="Назва"
              placeholder="Роботи, непередбачені витрати…"
              fullWidth
              required
              value={expenseForm.category}
              onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
              error={expenseValidationAttempted && !expenseForm.category.trim()}
              helperText={
                expenseValidationAttempted && !expenseForm.category.trim()
                  ? 'Вкажіть назву витрати.'
                  : ' '
              }
            />
            <FormControl fullWidth required error={expenseValidationAttempted && !expenseForm.currency}>
              <InputLabel id="expense-currency-label">{inventoryLabels.currency}</InputLabel>
              <Select
                labelId="expense-currency-label"
                label={inventoryLabels.currency}
                value={expenseForm.currency}
                onChange={(e) =>
                  setExpenseForm({
                    ...expenseForm,
                    currency: e.target.value as '' | InventoryCurrency,
                  })
                }
              >
                {INVENTORY_CURRENCIES.map((c) => (
                  <MenuItem key={c.code} value={c.code}>
                    {c.label}
                  </MenuItem>
                ))}
              </Select>
              {expenseValidationAttempted && !expenseForm.currency && (
                <FormHelperText>{inventoryLabels.expenseCurrencyRequired}</FormHelperText>
              )}
            </FormControl>
            <TextField
              label={
                expenseForm.currency
                  ? `Сума (${getCurrencySymbol(expenseForm.currency)})`
                  : 'Сума'
              }
              fullWidth
              required
              value={expenseForm.amount}
              onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
              error={expenseValidationAttempted && expenseAmountInvalid}
              helperText={expenseValidationAttempted && expenseAmountInvalid ? expenseAmountError : ' '}
            />
            <DateField
              label="Дата"
              fullWidth
              value={expenseForm.expenseDate}
              onChange={(value) => setExpenseForm({ ...expenseForm, expenseDate: value })}
            />
            <TextField
              label="Нотатки"
              multiline
              minRows={2}
              fullWidth
              value={expenseForm.notes}
              onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexShrink: 0 }}>
          <Button variant="text" disabled={expenseSaving} onClick={() => setExpenseOpen(false)}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            disabled={expenseSaving}
            onClick={() => void saveExpense()}
          >
            {expenseSaving ? 'Збереження…' : 'Зберегти'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={paymentOpen}
        onClose={() => {
          if (!paymentSaving) setPaymentOpen(false)
        }}
        fullWidth
        fullScreen={phoneDialog}
        maxWidth="sm"
        PaperProps={{ sx: phoneDialogPaperSx }}
      >
        <AppDialogTitle
          onClose={() => {
            if (!paymentSaving) setPaymentOpen(false)
          }}
          closeDisabled={paymentSaving}
          sx={{ flexShrink: 0 }}
        >
          {editingPayment ? inventoryLabels.editPayment : inventoryLabels.addPayment}
        </AppDialogTitle>
        <DialogContent sx={phoneDialogContentSx}>
          {paymentValidationAttempted && paymentValidationMessage && (
            <Alert severity="error" sx={{ mt: 1, mb: 1 }}>
              {paymentValidationMessage}
            </Alert>
          )}
          <Stack spacing={2} mt={1}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ sm: 'flex-start' }}
            >
              <FormControl fullWidth required error={paymentValidationAttempted && !paymentForm.currency}>
                <InputLabel id="payment-currency-label">{inventoryLabels.currency}</InputLabel>
                <Select
                  labelId="payment-currency-label"
                  label={inventoryLabels.currency}
                  value={paymentForm.currency}
                  onChange={(e) =>
                    setPaymentForm({
                      ...paymentForm,
                      currency: e.target.value as '' | InventoryCurrency,
                    })
                  }
                >
                  {INVENTORY_CURRENCIES.map((c) => (
                    <MenuItem key={c.code} value={c.code}>
                      {c.label}
                    </MenuItem>
                  ))}
                </Select>
              {paymentValidationAttempted && !paymentForm.currency && (
                <FormHelperText>{inventoryLabels.paymentCurrencyRequired}</FormHelperText>
              )}
              </FormControl>
              <TextField
                label={
                  paymentForm.currency
                    ? `Сума (${getCurrencySymbol(paymentForm.currency)})`
                    : 'Сума'
                }
                fullWidth
                required
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                error={paymentValidationAttempted && paymentAmountInvalid}
                helperText={paymentValidationAttempted && paymentAmountInvalid ? paymentAmountError : ' '}
              />
            </Stack>
            <DateField
              label="Дата оплати"
              fullWidth
              value={paymentForm.paymentDate}
              onChange={(value) => setPaymentForm({ ...paymentForm, paymentDate: value })}
            />
            <TextField
              label="Нотатки"
              placeholder="Аванс готівкою, переказ на карту…"
              multiline
              minRows={2}
              fullWidth
              value={paymentForm.notes}
              onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexShrink: 0 }}>
          <Button variant="text" disabled={paymentSaving} onClick={() => setPaymentOpen(false)}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            color="primary"
            disabled={paymentSaving}
            onClick={() => void savePayment()}
          >
            {paymentSaving ? 'Збереження…' : 'Зберегти'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDeleteCopy?.title ?? ''}
        message={pendingDeleteCopy?.message}
        confirmLabel={pendingDeleteCopy?.confirmLabel}
        confirmingLabel={pendingDeleteCopy?.confirmingLabel}
        confirming={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmPendingDelete()}
      />

      <ConfirmDialog
        open={projectDeleteOpen}
        title={projectLabels.deleteConfirmTitle}
        message={project ? projectLabels.deleteConfirmMessage(project.name) : null}
        confirming={deletingProject}
        onCancel={() => {
          if (!deletingProject) setProjectDeleteOpen(false)
        }}
        onConfirm={() => void confirmDeleteProject()}
      />

      <Dialog
        open={projectDeleteBlockedOpen}
        onClose={() => setProjectDeleteBlockedOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <AppDialogTitle onClose={() => setProjectDeleteBlockedOpen(false)}>
          {projectLabels.deleteBlockedTitle}
        </AppDialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {projectLabels.deleteBlockedHint}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            variant="contained"
            color="primary"
            onClick={() => setProjectDeleteBlockedOpen(false)}
          >
            {projectLabels.deleteClose}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingStatus)}
        title={statusConfirmCopy.title}
        message={statusConfirmCopy.message}
        confirmLabel={statusConfirmCopy.confirmLabel}
        confirmingLabel={statusConfirmCopy.confirmingLabel}
        confirmColor={statusConfirmCopy.confirmColor}
        confirming={confirmingStatus}
        onCancel={() => {
          if (!confirmingStatus) setPendingStatus(null)
        }}
        onConfirm={() => void confirmStatusChange()}
      />

      {uploadFiles && (
        <PhotoUploadDialog
          open
          projectId={projectId}
          files={uploadFiles}
          onClose={() => setUploadFiles(null)}
          onComplete={async () => {
            setUploadFiles(null)
            await load()
          }}
        />
      )}

      {photoViewerIndex != null && project.photos.length > 0 && (
        <PhotoLightbox
          open
          photos={project.photos}
          index={Math.min(photoViewerIndex, project.photos.length - 1)}
          onClose={() => setPhotoViewerIndex(null)}
          onIndexChange={setPhotoViewerIndex}
        />
      )}

      <Dialog
        open={reportBlockedOpen}
        onClose={() => setReportBlockedOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <AppDialogTitle onClose={() => setReportBlockedOpen(false)}>
          {inventoryLabels.generateReportBlockedTitle}
        </AppDialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              {reportBlockedMessage ?? inventoryLabels.generateReportBlockedHint}
            </Typography>
            {reportBlockedItems.length > 0 && (
              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  {inventoryLabels.generateReportBlockedItems}
                </Typography>
                <Box
                  component="ul"
                  sx={{
                    m: 0,
                    pl: 2.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.75,
                  }}
                >
                  {reportBlockedItems.map((item) => (
                    <Typography key={item.projectItemId} component="li" variant="body2">
                      <Link
                        component="button"
                        type="button"
                        variant="body2"
                        underline="always"
                        onClick={() => goToBlockingItem(item)}
                        sx={{
                          textAlign: 'left',
                          fontWeight: 600,
                          cursor: 'pointer',
                          color: 'text.primary',
                          textDecorationColor: 'rgba(21, 18, 14, 0.35)',
                          '&:hover': {
                            color: 'text.primary',
                            textDecorationColor: 'text.primary',
                          },
                        }}
                      >
                        {item.name}
                      </Link>
                    </Typography>
                  ))}
                </Box>
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" color="primary" onClick={() => setReportBlockedOpen(false)}>
            {inventoryLabels.generateReportClose}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={reportPreviewOpen}
        onClose={closeReportPreview}
        fullWidth
        fullScreen={isMobile}
        maxWidth="md"
        PaperProps={{
          sx: {
            display: 'flex',
            flexDirection: 'column',
            height: isMobile ? '100%' : '88dvh',
            maxHeight: isMobile ? '100%' : '90dvh',
            overflow: 'hidden',
          },
        }}
      >
        <AppDialogTitle onClose={closeReportPreview} sx={{ flexShrink: 0 }}>
          {inventoryLabels.generateReportTitle}
        </AppDialogTitle>
        <DialogContent
          sx={{
            pt: 1,
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          {reportPreviewUrl ? (
            <Suspense
              fallback={
                <Stack alignItems="center" justifyContent="center" sx={{ minHeight: isMobile ? 280 : 640, py: 4 }}>
                  <CircularProgress size={28} />
                </Stack>
              }
            >
              <PdfPreview
                file={reportPreviewUrl}
                title={inventoryLabels.generateReportPreview}
                errorMessage={inventoryLabels.generateReportPreviewError}
                loadingLabel={inventoryLabels.generateReportPreviewLoading}
                minHeight={280}
                fill
                showScrollbar
              />
            </Suspense>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 2, gap: 1, flexShrink: 0, flexWrap: 'wrap' }}>
          <Button variant="text" color="primary" onClick={closeReportPreview}>
            {inventoryLabels.generateReportClose}
          </Button>
          {isMobile && canShareReport ? (
            <Button
              variant="contained"
              color="primary"
              startIcon={<IosShareIcon />}
              onClick={() => void shareReport()}
            >
              {inventoryLabels.generateReportShare}
            </Button>
          ) : (
            <Button
              variant="contained"
              color="primary"
              startIcon={<DownloadIcon />}
              onClick={downloadReport}
              disabled={!reportPreviewUrl}
            >
              {inventoryLabels.generateReportDownload}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(serialItem)}
        onClose={() => !serialSaving && setSerialItem(null)}
        fullWidth
        fullScreen={isMobile}
        maxWidth="sm"
        PaperProps={{
          sx: {
            display: 'flex',
            flexDirection: 'column',
            height: isMobile ? '100%' : undefined,
            maxHeight: isMobile ? '100%' : undefined,
            overflow: 'hidden',
          },
        }}
      >
        <AppDialogTitle onClose={() => setSerialItem(null)} closeDisabled={serialSaving}>
          {inventoryLabels.serialNumbers}
        </AppDialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            {serialItem && (
              <Typography variant="body2" color="text.secondary">
                {serialItem.name}
              </Typography>
            )}
            {serialError && (
              <Alert severity="error" onClose={() => setSerialError(null)}>
                {serialError}
              </Alert>
            )}
            {serialRows.length === 0 ? (
              <Typography color="text.secondary">
                Спочатку розподіліть цей матеріал по партіях складу.
              </Typography>
            ) : (
              serialRows.map((row, index) => (
                <Box
                  key={row.unitId}
                  sx={{
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 2,
                    p: 1.5,
                    display: 'grid',
                    gridTemplateColumns: {
                      xs: '1fr',
                      sm: 'minmax(180px, 0.8fr) minmax(220px, 1.2fr)',
                    },
                    gap: 1.5,
                  }}
                >
                  {(serialItem?.availableSerials?.length ?? 0) > 1 && (
                    <FormControl fullWidth>
                      <InputLabel id={`serial-unit-${row.unitId}`}>Одиниця</InputLabel>
                      <Select
                        labelId={`serial-unit-${row.unitId}`}
                        label="Одиниця"
                        value={row.unitId}
                        onChange={(e) => {
                          const unitId = Number(e.target.value)
                          const unit = serialItem?.availableSerials?.find((s) => s.unitId === unitId)
                          setSerialRows((prev) =>
                            prev.map((r, i) =>
                              i === index
                                ? { unitId, serialNumber: unit?.serialNumber ?? r.serialNumber }
                                : r,
                            ),
                          )
                        }}
                      >
                        {(serialItem?.availableSerials ?? []).map((unit) => (
                          <MenuItem
                            key={unit.unitId}
                            value={unit.unitId}
                            disabled={serialRows.some(
                              (r, i) => i !== index && r.unitId === unit.unitId,
                            )}
                          >
                            {`Одиниця #${unit.unitId}`}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                  {(serialItem?.availableSerials?.length ?? 0) <= 1 && (
                    <TextField
                      label="Одиниця"
                      fullWidth
                      value={`#${row.unitId}`}
                      InputProps={{ readOnly: true }}
                    />
                  )}
                  <TextField
                    label={`${inventoryLabels.serialNumber} для одиниці ${index + 1}`}
                    fullWidth
                    value={row.serialNumber}
                    onChange={(e) =>
                      setSerialRows((prev) =>
                        prev.map((r, i) =>
                          i === index ? { ...r, serialNumber: e.target.value } : r,
                        ),
                      )
                    }
                  />
                </Box>
              ))
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setSerialItem(null)} disabled={serialSaving}>
            Скасувати
          </Button>
          <Button
            variant="contained"
            onClick={() => void saveSerials()}
            disabled={serialSaving || serialRows.length === 0}
          >
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={validationToast != null}
        autoHideDuration={5000}
        onClose={() => setValidationToast(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ zIndex: theme.zIndex.snackbar + 1 }}
      >
        <Alert severity="error" variant="filled" onClose={() => setValidationToast(null)}>
          {validationToast}
        </Alert>
      </Snackbar>

      <Snackbar
        open={Boolean(shareError)}
        autoHideDuration={4000}
        onClose={() => setShareError(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity="error" onClose={() => setShareError(null)} variant="filled">
          {shareError}
        </Alert>
      </Snackbar>
    </Stack>
  )
}
