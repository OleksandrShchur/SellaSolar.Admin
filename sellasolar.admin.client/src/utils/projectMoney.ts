import type { ProjectExchangeRate } from '../api/types'

export function normalizeCurrency(code?: string | null): string {
  return (code ?? '').trim().toUpperCase()
}

export function ratesMap(rates: ProjectExchangeRate[] | undefined): Record<string, number> {
  const map: Record<string, number> = {}
  for (const row of rates ?? []) {
    const from = normalizeCurrency(row.fromCurrency)
    if (from && Number.isFinite(row.rate) && row.rate > 0) map[from] = row.rate
  }
  return map
}

export function convertToProjectCurrency(
  amount: number,
  fromCurrency: string | null | undefined,
  projectCurrency: string | null | undefined,
  rates: Record<string, number>,
): number | null {
  if (!Number.isFinite(amount)) return null
  const from = normalizeCurrency(fromCurrency)
  const to = normalizeCurrency(projectCurrency)
  if (!from || !to) return null
  if (from === to) return roundMoney(amount)
  const rate = rates[from]
  if (!rate) return null
  return roundMoney(amount * rate)
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}
