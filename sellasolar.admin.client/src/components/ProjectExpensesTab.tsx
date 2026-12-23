import { useMemo } from 'react'
import {
  Box,
  Button,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
  type SxProps,
  type Theme,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import type { ProjectDetail, ProjectExpense, ProjectItem, ProjectPayment } from '../api/types'
import { DetailSection, panelPad, surfaceSx } from './DetailPanel'
import RowActionsMenu from './RowActionsMenu'
import { brandColors } from '../theme'
import {
  formatDate,
  formatMoney,
  formatNumber,
  getCurrencyLabel,
  inventoryLabels,
} from '../utils/labels'
import { convertToProjectCurrency, normalizeCurrency, ratesMap } from '../utils/projectMoney'

const CURRENCY_ORDER = ['USD', 'EUR', 'UAH']

type MaterialRow = {
  id: string
  kind: 'item' | 'total'
  showTotalLabel: boolean
  name: string
  quantityLabel: string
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

type PaymentRow = {
  id: string
  kind: 'item' | 'total'
  showTotalLabel: boolean
  dateLabel: string
  notes: string
  currency: string
  amount: number | null
  payment: ProjectPayment | null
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

const tableContainerSx: SxProps<Theme> = [
  ...(Array.isArray(surfaceSx) ? surfaceSx : [surfaceSx]),
  {
    width: '100%',
    borderRadius: { xs: '16px', sm: 2.5 },
    overflowX: 'auto',
  },
]

const headerCellSx = {
  fontWeight: 700,
  fontSize: '0.8rem',
  bgcolor: 'action.hover',
  py: 1.25,
  px: panelPad,
  whiteSpace: 'nowrap' as const,
  borderColor: 'divider',
}

const bodyCellSx = {
  py: 0.75,
  px: panelPad,
  height: 52,
  borderColor: 'divider',
}

const nowrapCellSx = {
  ...bodyCellSx,
  whiteSpace: 'nowrap' as const,
}

const nowrapHeaderSx = {
  ...headerCellSx,
  whiteSpace: 'nowrap' as const,
}

const frozenColumnSx = {
  width: '40vw',
  maxWidth: '40vw',
  minWidth: 0,
  whiteSpace: 'normal' as const,
  overflowWrap: 'break-word' as const,
  wordBreak: 'break-word' as const,
}

const frozenHeaderSx = {
  ...headerCellSx,
  ...frozenColumnSx,
  position: 'sticky' as const,
  left: 0,
  zIndex: 3,
  bgcolor: brandColors.cream,
  backgroundImage: (theme: { palette: { action: { hover: string } } }) =>
    `linear-gradient(${theme.palette.action.hover}, ${theme.palette.action.hover})`,
  boxShadow: '6px 0 8px -6px rgba(21, 18, 14, 0.28)',
}

function frozenBodySx(isTotal: boolean) {
  return {
    ...bodyCellSx,
    ...frozenColumnSx,
    height: 'auto',
    position: 'sticky' as const,
    left: 0,
    zIndex: 2,
    bgcolor: isTotal ? brandColors.surface : brandColors.cream,
    boxShadow: '6px 0 8px -6px rgba(21, 18, 14, 0.28)',
    '.MuiTableRow-root:hover &': {
      bgcolor: isTotal ? brandColors.surface : brandColors.cream,
      backgroundImage: (theme: { palette: { action: { hover: string } } }) =>
        `linear-gradient(${theme.palette.action.hover}, ${theme.palette.action.hover})`,
    },
  }
}

type Props = {
  project: ProjectDetail
  isSmUp: boolean
  onAddExpense: () => void
  onEditExpense: (expense: ProjectExpense) => void
  onDeleteExpense: (expense: ProjectExpense) => void
  onAddPayment: () => void
  onEditPayment: (payment: ProjectPayment) => void
  onDeletePayment: (payment: ProjectPayment) => void
}

export default function ProjectExpensesTab({
  project,
  isSmUp,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
  onAddPayment,
  onEditPayment,
  onDeletePayment,
}: Props) {
  const canEdit = project.status !== 'Completed'

  const materialItemRows = useMemo<MaterialRow[]>(() => {
    return project.items.map((item) => {
      const cost = item.costFromStock ?? null
      const sell = item.sellFromStock ?? null
      const margin = cost != null && sell != null ? sell - cost : null
      return {
        id: `item-${item.id}`,
        kind: 'item',
        showTotalLabel: false,
        name: item.name,
        quantityLabel: `${formatNumber(item.quantityNeeded)} ${item.unit}`,
        currency: normalizeCurrency(item.currency),
        cost,
        sell,
        margin,
        breakdown: costBreakdown(item),
      }
    })
  }, [project.items])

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

  const materialRows = [...materialItemRows, ...materialTotalRows]
  const workRows = [...workItemRows, ...workTotalRows]

  const paymentItemRows = useMemo<PaymentRow[]>(() => {
    return (project.payments ?? []).map((payment) => ({
      id: `payment-${payment.id}`,
      kind: 'item' as const,
      showTotalLabel: false,
      dateLabel: payment.paymentDate ? formatDate(payment.paymentDate) : 'Дата не вказана',
      notes: payment.notes ?? '—',
      currency: normalizeCurrency(payment.currency),
      amount: payment.amount,
      payment,
    }))
  }, [project.payments])

  const paymentTotalRows = useMemo<PaymentRow[]>(() => {
    const amountByCurrency: Record<string, number> = {}
    const currencies = new Set<string>()

    for (const row of paymentItemRows) {
      if (!row.currency || row.amount == null) continue
      currencies.add(row.currency)
      addAmount(amountByCurrency, row.currency, row.amount)
    }

    return sortCurrencies([...currencies]).map((currency, index) => ({
      id: `total-${currency}`,
      kind: 'total' as const,
      showTotalLabel: index === 0,
      dateLabel: '',
      notes: '',
      currency,
      amount: amountByCurrency[currency] ?? null,
      payment: null,
    }))
  }, [paymentItemRows])

  const paymentRows = [...paymentItemRows, ...paymentTotalRows]

  const financeSummary = useMemo(() => {
    const rates = ratesMap(project.exchangeRates)
    const projectCurrency = normalizeCurrency(project.currency)

    const lineCurrencies = new Set<string>()
    for (const row of materialItemRows) {
      if (row.currency && row.sell != null) lineCurrencies.add(row.currency)
    }
    for (const row of workItemRows) {
      if (row.currency && row.amount != null) lineCurrencies.add(row.currency)
    }
    const paymentCurrencies = new Set<string>()
    for (const row of paymentItemRows) {
      if (row.currency && row.amount != null) paymentCurrencies.add(row.currency)
    }

    const allCurrencies = new Set([...lineCurrencies, ...paymentCurrencies])
    const singleCurrency = allCurrencies.size === 1 ? [...allCurrencies][0] : ''
    const displayCurrency = projectCurrency || singleCurrency

    if (!displayCurrency) {
      return {
        currency: '',
        total: null as number | null,
        paid: null as number | null,
        remaining: null as number | null,
        hasOverpayment: false,
        missingRate: false,
      }
    }

    let total = 0
    let paid = 0
    let missingRate = false

    for (const row of materialItemRows) {
      if (row.sell == null || !row.currency) continue
      const converted = convertToProjectCurrency(row.sell, row.currency, displayCurrency, rates)
      if (converted == null) missingRate = true
      else total += converted
    }
    for (const row of workItemRows) {
      if (row.amount == null || !row.currency) continue
      const converted = convertToProjectCurrency(row.amount, row.currency, displayCurrency, rates)
      if (converted == null) missingRate = true
      else total += converted
    }
    for (const row of paymentItemRows) {
      if (row.amount == null || !row.currency) continue
      const converted = convertToProjectCurrency(row.amount, row.currency, displayCurrency, rates)
      if (converted == null) missingRate = true
      else paid += converted
    }

    const diff = total - paid
    return {
      currency: displayCurrency,
      total: missingRate ? null : total,
      paid: missingRate ? null : paid,
      remaining: missingRate ? null : Math.abs(diff),
      hasOverpayment: !missingRate && diff < 0,
      missingRate,
    }
  }, [
    project.currency,
    project.exchangeRates,
    materialItemRows,
    workItemRows,
    paymentItemRows,
  ])

  return (
    <Stack spacing={2.5}>
      {(() => {
        const hasTotal = !financeSummary.missingRate && financeSummary.total != null && financeSummary.total > 0
        const hasPaid = !financeSummary.missingRate && financeSummary.paid != null && financeSummary.paid > 0
        const isFullyPaid =
          !financeSummary.missingRate &&
          financeSummary.total != null &&
          financeSummary.paid != null &&
          financeSummary.total > 0 &&
          !financeSummary.hasOverpayment &&
          financeSummary.remaining === 0
        const progressPct = hasTotal
          ? Math.min(100, Math.round(((financeSummary.paid ?? 0) / (financeSummary.total ?? 1)) * 100))
          : 0

        const balanceTint = financeSummary.hasOverpayment
          ? 'rgba(224, 123, 58, 0.10)'
          : isFullyPaid
            ? 'rgba(46, 125, 50, 0.08)'
            : 'rgba(240, 166, 31, 0.10)'

        const metrics = [
          {
            key: 'total',
            label: inventoryLabels.totalCostLabel,
            value: financeSummary.missingRate
              ? '—'
              : moneyOrDash(financeSummary.total, financeSummary.currency),
            valueColor: brandColors.slateInk,
            labelColor: 'text.secondary',
            emphasize: false,
            bgcolor: 'transparent',
          },
          {
            key: 'paid',
            label: isSmUp ? inventoryLabels.paidAdvanceLabel : 'Аванс / передоплата',
            value: financeSummary.missingRate
              ? '—'
              : moneyOrDash(financeSummary.paid, financeSummary.currency),
            valueColor: hasPaid ? 'success.dark' : 'text.secondary',
            labelColor: 'text.secondary',
            emphasize: false,
            bgcolor: 'transparent',
          },
          {
            key: 'remaining',
            label: financeSummary.hasOverpayment
              ? inventoryLabels.overpaymentLabel
              : isFullyPaid
                ? 'Стан оплати'
                : inventoryLabels.remainingBalanceLabel,
            value: financeSummary.missingRate
              ? '—'
              : isFullyPaid
                ? 'Оплачено'
                : moneyOrDash(financeSummary.remaining, financeSummary.currency),
            valueColor: financeSummary.hasOverpayment
              ? brandColors.secondaryDark
              : isFullyPaid
                ? 'success.dark'
                : brandColors.slateInk,
            labelColor: financeSummary.hasOverpayment
              ? brandColors.secondaryDark
              : isFullyPaid
                ? 'success.dark'
                : brandColors.slateInk,
            emphasize: true,
            bgcolor: balanceTint,
          },
        ]

        return (
          <Box
            sx={{
              borderRadius: '16px',
              border: '1px solid',
              borderColor: brandColors.borderStrong,
              bgcolor: brandColors.cream,
              boxShadow: `0 2px 8px -3px ${brandColors.softShadow}`,
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
              }}
            >
              {metrics.map((metric, idx) => {
                const isLast = idx === metrics.length - 1
                return (
                  <Box
                    key={metric.key}
                    sx={{
                      px: { xs: 2, sm: panelPad },
                      py: { xs: metric.emphasize ? 1.25 : 1.05, sm: 1.5 },
                      display: 'flex',
                      flexDirection: { xs: 'row', sm: 'column' },
                      alignItems: { xs: 'center', sm: 'flex-start' },
                      justifyContent: { xs: 'space-between', sm: 'flex-start' },
                      gap: { xs: 1.5, sm: 0.35 },
                      bgcolor: metric.bgcolor,
                      borderBottom: {
                        xs: isLast ? 'none' : `1px solid ${brandColors.border}`,
                        sm: 'none',
                      },
                      borderRight: {
                        xs: 'none',
                        sm: isLast ? 'none' : `1px solid ${brandColors.border}`,
                      },
                    }}
                  >
                    <Typography
                      variant="caption"
                      color={metric.labelColor}
                      fontWeight={metric.emphasize ? 700 : 600}
                      sx={{
                        fontSize: { xs: '0.8rem', sm: '0.75rem' },
                        lineHeight: 1.25,
                      }}
                    >
                      {metric.label}
                    </Typography>
                    <Typography
                      variant="subtitle1"
                      color={metric.valueColor}
                      noWrap
                      sx={{
                        fontWeight: metric.emphasize ? 800 : 700,
                        fontSize: {
                          xs: metric.emphasize ? '1rem' : '0.92rem',
                          sm: metric.emphasize ? '1.2rem' : '1.1rem',
                        },
                        lineHeight: 1.2,
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: '-0.01em',
                        flexShrink: 0,
                      }}
                    >
                      {metric.value}
                    </Typography>
                  </Box>
                )
              })}
            </Box>
            {hasTotal && (
              <Box
                sx={{
                  height: 4,
                  width: '100%',
                  bgcolor: 'rgba(21, 18, 14, 0.06)',
                }}
              >
                <Box
                  sx={{
                    height: '100%',
                    width: `${progressPct}%`,
                    bgcolor: financeSummary.hasOverpayment
                      ? brandColors.secondary
                      : isFullyPaid
                        ? 'success.main'
                        : brandColors.primary,
                    transition: 'width 0.3s ease',
                  }}
                />
              </Box>
            )}
          </Box>
        )
      })()}
      {financeSummary.missingRate && (
        <Typography variant="caption" color="warning.dark" sx={{ mt: -1.5 }}>
          Щоб порахувати підсумок у валюті проєкту, вкажіть курси валют на вкладці «Основне».
        </Typography>
      )}

      <DetailSection divided={false}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
          <Typography variant="subtitle1" fontWeight={800} sx={{ letterSpacing: '-0.01em' }}>
            {inventoryLabels.paymentsTitle}
          </Typography>
          {canEdit && (
            <Button
              variant="contained"
              color="primary"
              size={isSmUp ? 'medium' : 'small'}
              onClick={onAddPayment}
              aria-label={inventoryLabels.addPayment}
              sx={!isSmUp ? { minWidth: 0, px: 1, flexShrink: 0, borderRadius: 1.5 } : undefined}
            >
              {isSmUp ? inventoryLabels.addPayment : <AddIcon />}
            </Button>
          )}
        </Stack>
        <TableContainer sx={tableContainerSx}>
          <Table size="small" sx={{ minWidth: canEdit ? 620 : 540 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={frozenHeaderSx}>Дата</TableCell>
                <TableCell sx={headerCellSx}>Нотатки</TableCell>
                <TableCell sx={headerCellSx}>{inventoryLabels.currency}</TableCell>
                <TableCell sx={headerCellSx} align="right">
                  Сума
                </TableCell>
                {canEdit ? <TableCell sx={{ ...headerCellSx, width: 64 }} /> : null}
              </TableRow>
            </TableHead>
            <TableBody>
              {paymentRows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canEdit ? 5 : 4}
                    sx={{ ...bodyCellSx, color: 'text.secondary' }}
                  >
                    {inventoryLabels.paymentsEmpty}
                  </TableCell>
                </TableRow>
              ) : (
                paymentRows.map((row) => {
                  const isTotal = row.kind === 'total'
                  return (
                    <TableRow
                      key={row.id}
                      hover
                      sx={isTotal ? { bgcolor: 'rgba(243, 235, 220, 0.7)' } : undefined}
                    >
                      <TableCell sx={frozenBodySx(isTotal)}>
                        <Typography variant="body2" fontWeight={isTotal ? 800 : 700}>
                          {isTotal ? (row.showTotalLabel ? 'Разом' : '') : row.dateLabel}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ ...bodyCellSx, maxWidth: 260 }}>
                        <Typography variant="body2" noWrap>
                          {row.notes}
                        </Typography>
                      </TableCell>
                      <TableCell sx={bodyCellSx}>
                        {row.currency ? getCurrencyLabel(row.currency) : '—'}
                      </TableCell>
                      <TableCell sx={bodyCellSx} align="right">
                        <Typography variant="body2" fontWeight={isTotal ? 800 : 600}>
                          {moneyOrDash(row.amount, row.currency)}
                        </Typography>
                      </TableCell>
                      {canEdit ? (
                        <TableCell sx={{ ...bodyCellSx, width: 64 }} align="right">
                          {row.payment ? (
                            <RowActionsMenu
                              items={[
                                {
                                  key: 'edit',
                                  label: 'Редагувати',
                                  icon: <EditOutlinedIcon fontSize="small" />,
                                  onClick: () => onEditPayment(row.payment!),
                                },
                                { kind: 'divider', key: 'del-div' },
                                {
                                  key: 'delete',
                                  label: 'Видалити',
                                  icon: <DeleteIcon fontSize="small" />,
                                  onClick: () => onDeletePayment(row.payment!),
                                  tone: 'danger',
                                },
                              ]}
                            />
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </DetailSection>

      <DetailSection divided={false}>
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
        <TableContainer sx={tableContainerSx}>
          <Table size="small" sx={{ minWidth: canEdit ? 720 : 640 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={frozenHeaderSx}>Назва</TableCell>
                <TableCell sx={headerCellSx}>Дата</TableCell>
                <TableCell sx={headerCellSx}>Нотатки</TableCell>
                <TableCell sx={headerCellSx}>{inventoryLabels.currency}</TableCell>
                <TableCell sx={headerCellSx} align="right">
                  Сума
                </TableCell>
                {canEdit ? <TableCell sx={{ ...headerCellSx, width: 64 }} /> : null}
              </TableRow>
            </TableHead>
            <TableBody>
              {workRows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canEdit ? 6 : 5}
                    sx={{ ...bodyCellSx, color: 'text.secondary' }}
                  >
                    {inventoryLabels.workEmpty}
                  </TableCell>
                </TableRow>
              ) : (
                workRows.map((row) => {
                  const isTotal = row.kind === 'total'
                  return (
                    <TableRow
                      key={row.id}
                      hover
                      sx={isTotal ? { bgcolor: 'rgba(243, 235, 220, 0.7)' } : undefined}
                    >
                      <TableCell sx={frozenBodySx(isTotal)}>
                        <Typography variant="body2" fontWeight={isTotal ? 800 : 700}>
                          {isTotal ? (row.showTotalLabel ? 'Разом' : '') : row.category}
                        </Typography>
                      </TableCell>
                      <TableCell sx={bodyCellSx}>{row.dateLabel}</TableCell>
                      <TableCell sx={{ ...bodyCellSx, maxWidth: 220 }}>
                        <Typography variant="body2" noWrap>
                          {row.notes}
                        </Typography>
                      </TableCell>
                      <TableCell sx={bodyCellSx}>
                        {row.currency ? getCurrencyLabel(row.currency) : '—'}
                      </TableCell>
                      <TableCell sx={bodyCellSx} align="right">
                        <Typography variant="body2" fontWeight={isTotal ? 800 : 400}>
                          {moneyOrDash(row.amount, row.currency)}
                        </Typography>
                      </TableCell>
                      {canEdit ? (
                        <TableCell sx={{ ...bodyCellSx, width: 64 }} align="right">
                          {row.expense ? (
                            <RowActionsMenu
                              items={[
                                {
                                  key: 'edit',
                                  label: 'Редагувати',
                                  icon: <EditOutlinedIcon fontSize="small" />,
                                  onClick: () => onEditExpense(row.expense!),
                                },
                                { kind: 'divider', key: 'del-div' },
                                {
                                  key: 'delete',
                                  label: 'Видалити',
                                  icon: <DeleteIcon fontSize="small" />,
                                  onClick: () => onDeleteExpense(row.expense!),
                                  tone: 'danger',
                                },
                              ]}
                            />
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </DetailSection>

      <DetailSection title="Матеріали зі складу">
        <TableContainer sx={tableContainerSx}>
          <Table size="small" sx={{ width: '100%', minWidth: 640 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={frozenHeaderSx}>Позиція</TableCell>
                <TableCell sx={nowrapHeaderSx}>К-сть</TableCell>
                <TableCell sx={nowrapHeaderSx} align="right">
                  {inventoryLabels.cost}
                </TableCell>
                <TableCell sx={nowrapHeaderSx} align="right">
                  {inventoryLabels.sell}
                </TableCell>
                <TableCell sx={nowrapHeaderSx} align="right">
                  {inventoryLabels.margin}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {materialRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} sx={{ ...bodyCellSx, color: 'text.secondary' }}>
                    {inventoryLabels.materialsEmpty}
                  </TableCell>
                </TableRow>
              ) : (
                materialRows.map((row) => {
                  const isTotal = row.kind === 'total'
                  return (
                    <TableRow
                      key={row.id}
                      hover
                      sx={isTotal ? { bgcolor: 'rgba(243, 235, 220, 0.7)' } : undefined}
                    >
                      <TableCell sx={frozenBodySx(isTotal)}>
                        {isTotal ? (
                          <Typography variant="body2" fontWeight={800}>
                            {row.showTotalLabel ? 'Разом' : ''}
                          </Typography>
                        ) : (
                          <Tooltip title={row.breakdown ?? ''} disableHoverListener={!row.breakdown}>
                            <Typography variant="body2" fontWeight={700}>
                              {row.name}
                            </Typography>
                          </Tooltip>
                        )}
                      </TableCell>
                      <TableCell sx={nowrapCellSx}>{row.quantityLabel}</TableCell>
                      <TableCell sx={nowrapCellSx} align="right">
                        <Typography variant="body2" fontWeight={isTotal ? 800 : 400} noWrap>
                          {moneyOrDash(row.cost, row.currency)}
                        </Typography>
                      </TableCell>
                      <TableCell sx={nowrapCellSx} align="right">
                        <Typography variant="body2" fontWeight={isTotal ? 800 : 400} noWrap>
                          {moneyOrDash(row.sell, row.currency)}
                        </Typography>
                      </TableCell>
                      <TableCell sx={nowrapCellSx} align="right">
                        <Typography variant="body2" fontWeight={isTotal ? 800 : 400} noWrap>
                          {moneyOrDash(row.margin, row.currency)}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </DetailSection>
    </Stack>
  )
}
