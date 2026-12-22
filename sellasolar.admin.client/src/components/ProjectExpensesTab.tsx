import { useMemo } from 'react'
import {
  Box,
  Button,
  Chip,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material'
import { DataGrid, type GridColDef } from '@mui/x-data-grid'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import type { ProjectDetail, ProjectExpense, ProjectItem, ProjectStatus } from '../api/types'
import { DetailSection, dataGridSx, surfaceSx } from './DetailPanel'
import RowActionsMenu from './RowActionsMenu'
import {
  formatDate,
  formatMoney,
  formatNumber,
  getCurrencyLabel,
  inventoryLabels,
} from '../utils/labels'
import { normalizeCurrency } from '../utils/projectMoney'

const CURRENCY_ORDER = ['USD', 'EUR', 'UAH']

type MaterialRow = {
  id: string
  kind: 'item' | 'total'
  showTotalLabel: boolean
  name: string
  quantityLabel: string
  status: string
  statusTone: 'default' | 'warning' | 'info' | 'error'
  currency: string
  cost: number | null
  sell: number | null
  margin: number | null
  breakdown: string | null
}

type WorkRow = {
  id: string
  kind: 'item' | 'total'
  showTotalLabel: boolean
  category: string
  dateLabel: string
  notes: string
  currency: string
  amount: number | null
  expense: ProjectExpense | null
}

function materialCoverage(item: ProjectItem) {
  const toOrder = Math.max(0, item.quantityNeeded - item.quantityAvailable)
  const unallocated = Math.max(0, item.quantityToPurchase - toOrder)
  return { toOrder, unallocated }
}

function materialStatus(item: ProjectItem, projectStatus: ProjectStatus): Pick<MaterialRow, 'status' | 'statusTone'> {
  if (item.isNonCatalog) return { status: inventoryLabels.notInWarehouse, statusTone: 'error' }
  const { toOrder, unallocated } = materialCoverage(item)
  if (projectStatus !== 'Completed' && toOrder > 0) {
    return { status: inventoryLabels.needsPurchase, statusTone: 'warning' }
  }
  if (projectStatus !== 'Completed' && unallocated > 0) {
    return { status: inventoryLabels.needsAllocation, statusTone: 'info' }
  }
  if (item.quantityFromStock > 0) {
    return {
      status: projectStatus === 'Completed' ? inventoryLabels.used : inventoryLabels.allocated,
      statusTone: 'default',
    }
  }
  return { status: inventoryLabels.needsAllocation, statusTone: 'info' }
}

function costBreakdown(item: ProjectItem): string | null {
  const allocs = item.allocations ?? []
  if (allocs.length === 0) return null
  return allocs
    .map((a) => {
      const sell = a.unitSellPrice != null ? `/${formatNumber(a.unitSellPrice)}` : '/—'
      return `${formatNumber(a.quantity)}×${formatNumber(a.unitCost)}${sell}`
    })
    .join(' + ')
}

function moneyOrDash(value: number | null | undefined, currency?: string | null) {
  if (value == null || !Number.isFinite(value)) return '—'
  if (!normalizeCurrency(currency)) return formatNumber(value)
  return formatMoney(value, currency ?? undefined)
}

function sortCurrencies(codes: string[]) {
  return [...codes].sort((a, b) => {
    const ai = CURRENCY_ORDER.indexOf(a)
    const bi = CURRENCY_ORDER.indexOf(b)
    if (ai === -1 && bi === -1) return a.localeCompare(b)
    if (ai === -1) return 1
    if (bi === -1) return -1
    return ai - bi
  })
}

function addAmount(map: Record<string, number>, currency: string, amount: number | null) {
  if (!currency || amount == null || !Number.isFinite(amount)) return
  map[currency] = (map[currency] ?? 0) + amount
}

type Props = {
  project: ProjectDetail
  isSmUp: boolean
  onAddExpense: () => void
  onEditExpense: (expense: ProjectExpense) => void
  onDeleteExpense: (expense: ProjectExpense) => void
}

export default function ProjectExpensesTab({
  project,
  isSmUp,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}: Props) {
  const canEdit = project.status !== 'Completed'

  const materialItemRows = useMemo<MaterialRow[]>(() => {
    return project.items.map((item) => {
      const { status, statusTone } = materialStatus(item, project.status)
      const cost = item.costFromStock ?? null
      const sell = item.sellFromStock ?? null
      const margin = cost != null && sell != null ? sell - cost : null
      return {
        id: `item-${item.id}`,
        kind: 'item',
        showTotalLabel: false,
        name: item.name,
        quantityLabel: `${formatNumber(item.quantityNeeded)} ${item.unit}`,
        status,
        statusTone,
        currency: normalizeCurrency(item.currency),
        cost,
        sell,
        margin,
        breakdown: costBreakdown(item),
      }
    })
  }, [project.items, project.status])

  const materialTotalRows = useMemo<MaterialRow[]>(() => {
    const costByCurrency: Record<string, number> = {}
    const sellByCurrency: Record<string, number> = {}
    const marginByCurrency: Record<string, number> = {}
    const currencies = new Set<string>()

    for (const row of materialItemRows) {
      if (!row.currency) continue
      const hasPrice = row.cost != null || row.sell != null || row.margin != null
      if (!hasPrice) continue
      currencies.add(row.currency)
      addAmount(costByCurrency, row.currency, row.cost)
      addAmount(sellByCurrency, row.currency, row.sell)
      addAmount(marginByCurrency, row.currency, row.margin)
    }

    return sortCurrencies([...currencies]).map((currency, index) => ({
      id: `total-${currency}`,
      kind: 'total' as const,
      showTotalLabel: index === 0,
      name: 'Разом',
      quantityLabel: '',
      status: '',
      statusTone: 'default' as const,
      currency,
      cost: costByCurrency[currency] ?? null,
      sell: sellByCurrency[currency] ?? null,
      margin: marginByCurrency[currency] ?? null,
      breakdown: null,
    }))
  }, [materialItemRows])

  const workItemRows = useMemo<WorkRow[]>(() => {
    return (project.expenses ?? []).map((expense) => ({
      id: `expense-${expense.id}`,
      kind: 'item' as const,
      showTotalLabel: false,
      category: expense.category,
      dateLabel: expense.expenseDate ? formatDate(expense.expenseDate) : 'Дата не вказана',
      notes: expense.notes ?? '—',
      currency: normalizeCurrency(expense.currency),
      amount: expense.amount,
      expense,
    }))
  }, [project.expenses])

  const workTotalRows = useMemo<WorkRow[]>(() => {
    const amountByCurrency: Record<string, number> = {}
    const currencies = new Set<string>()

    for (const row of workItemRows) {
      if (!row.currency || row.amount == null) continue
      currencies.add(row.currency)
      addAmount(amountByCurrency, row.currency, row.amount)
    }

    return sortCurrencies([...currencies]).map((currency, index) => ({
      id: `total-${currency}`,
      kind: 'total' as const,
      showTotalLabel: index === 0,
      category: 'Разом',
      dateLabel: '',
      notes: '',
      currency,
      amount: amountByCurrency[currency] ?? null,
      expense: null,
    }))
  }, [workItemRows])

  const materialColumns = useMemo<GridColDef<MaterialRow>[]>(
    () => [
      {
        field: 'name',
        headerName: 'Позиція',
        flex: 1.4,
        minWidth: 180,
        renderCell: (params) => {
          if (params.row.kind === 'total') {
            return (
              <Typography variant="body2" fontWeight={800}>
                {params.row.showTotalLabel ? 'Разом' : ''}
              </Typography>
            )
          }
          return (
            <Tooltip title={params.row.breakdown ?? ''} disableHoverListener={!params.row.breakdown}>
              <Typography variant="body2" fontWeight={700} noWrap>
                {params.row.name}
              </Typography>
            </Tooltip>
          )
        },
      },
      { field: 'quantityLabel', headerName: 'К-сть', width: 100 },
      {
        field: 'status',
        headerName: 'Стан',
        width: 170,
        renderCell: (params) =>
          params.row.kind === 'total' || !params.row.status ? null : (
            <Chip size="small" color={params.row.statusTone} variant="outlined" label={params.row.status} />
          ),
      },
      {
        field: 'cost',
        headerName: inventoryLabels.cost,
        width: 140,
        align: 'right',
        headerAlign: 'right',
        renderCell: (params) => (
          <Typography variant="body2" fontWeight={params.row.kind === 'total' ? 800 : 400}>
            {moneyOrDash(params.row.cost, params.row.currency)}
          </Typography>
        ),
      },
      {
        field: 'sell',
        headerName: inventoryLabels.sell,
        width: 140,
        align: 'right',
        headerAlign: 'right',
        renderCell: (params) => (
          <Typography variant="body2" fontWeight={params.row.kind === 'total' ? 800 : 400}>
            {moneyOrDash(params.row.sell, params.row.currency)}
          </Typography>
        ),
      },
      {
        field: 'margin',
        headerName: inventoryLabels.margin,
        width: 130,
        align: 'right',
        headerAlign: 'right',
        renderCell: (params) => (
          <Typography variant="body2" fontWeight={params.row.kind === 'total' ? 800 : 400}>
            {moneyOrDash(params.row.margin, params.row.currency)}
          </Typography>
        ),
      },
    ],
    [],
  )

  const workColumns = useMemo<GridColDef<WorkRow>[]>(() => {
    const columns: GridColDef<WorkRow>[] = [
      {
        field: 'category',
        headerName: 'Назва',
        flex: 1.2,
        minWidth: 160,
        renderCell: (params) => (
          <Typography variant="body2" fontWeight={params.row.kind === 'total' ? 800 : 700}>
            {params.row.kind === 'total' ? (params.row.showTotalLabel ? 'Разом' : '') : params.row.category}
          </Typography>
        ),
      },
      { field: 'dateLabel', headerName: 'Дата', width: 140 },
      { field: 'notes', headerName: 'Нотатки', flex: 1, minWidth: 140 },
      {
        field: 'currency',
        headerName: inventoryLabels.currency,
        width: 140,
        valueGetter: (_value, row) => (row.currency ? getCurrencyLabel(row.currency) : '—'),
      },
      {
        field: 'amount',
        headerName: 'Сума',
        width: 150,
        align: 'right',
        headerAlign: 'right',
        renderCell: (params) => (
          <Typography variant="body2" fontWeight={params.row.kind === 'total' ? 800 : 400}>
            {moneyOrDash(params.row.amount, params.row.currency)}
          </Typography>
        ),
      },
    ]

    if (canEdit) {
      columns.push({
        field: 'actions',
        headerName: '',
        width: 64,
        sortable: false,
        filterable: false,
        disableColumnMenu: true,
        renderCell: (params) =>
          params.row.expense ? (
            <RowActionsMenu
              items={[
                {
                  key: 'edit',
                  label: 'Редагувати',
                  icon: <EditOutlinedIcon fontSize="small" />,
                  onClick: () => onEditExpense(params.row.expense!),
                },
                { kind: 'divider', key: 'del-div' },
                {
                  key: 'delete',
                  label: 'Видалити',
                  icon: <DeleteIcon fontSize="small" />,
                  onClick: () => onDeleteExpense(params.row.expense!),
                  tone: 'danger',
                },
              ]}
            />
          ) : null,
      })
    }

    return columns
  }, [canEdit, onDeleteExpense, onEditExpense])

  const gridSx = {
    ...dataGridSx,
    '& .expense-total-row': {
      bgcolor: 'rgba(243, 235, 220, 0.7)',
    },
    '& .expense-total-row:hover': {
      bgcolor: 'rgba(243, 235, 220, 0.7)',
    },
  }

  return (
    <Stack spacing={2.5}>
      <DetailSection title="Матеріали зі складу" divided={false}>
        <Box sx={{ width: '100%', ...surfaceSx, overflow: 'hidden' }}>
          <DataGrid
            rows={[...materialItemRows, ...materialTotalRows]}
            columns={materialColumns}
            disableRowSelectionOnClick
            disableColumnSelector
            disableColumnMenu
            disableColumnSorting
            autoHeight
            hideFooter
            rowHeight={52}
            getRowClassName={(params) => (params.row.kind === 'total' ? 'expense-total-row' : '')}
            localeText={{ noRowsLabel: inventoryLabels.materialsEmpty }}
            sx={gridSx}
          />
        </Box>
      </DetailSection>

      <DetailSection>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
          <Typography variant="subtitle1" fontWeight={800} sx={{ letterSpacing: '-0.01em' }}>
            Виконані роботи
          </Typography>
          {canEdit && (
            <Button
              variant="contained"
              color="primary"
              size={isSmUp ? 'medium' : 'small'}
              onClick={onAddExpense}
              aria-label="Додати витрату"
              sx={!isSmUp ? { minWidth: 0, px: 1, flexShrink: 0, borderRadius: 1.5 } : undefined}
            >
              {isSmUp ? 'Додати витрату' : <AddIcon />}
            </Button>
          )}
        </Stack>
        <Box sx={{ width: '100%', ...surfaceSx, overflow: 'hidden' }}>
          <DataGrid
            rows={[...workItemRows, ...workTotalRows]}
            columns={workColumns}
            disableRowSelectionOnClick
            disableColumnSelector
            disableColumnMenu
            disableColumnSorting
            autoHeight
            hideFooter
            rowHeight={52}
            getRowClassName={(params) => (params.row.kind === 'total' ? 'expense-total-row' : '')}
            localeText={{ noRowsLabel: inventoryLabels.workEmpty }}
            sx={gridSx}
          />
        </Box>
      </DetailSection>
    </Stack>
  )
}
