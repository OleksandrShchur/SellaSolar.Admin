import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import type { AppSettings } from '../api/types'
import { settingsApi } from '../api'
import { setActiveCurrency, formatMoney as formatMoneyUtil, getCurrencySymbol } from '../utils/labels'

/** Fixed company logo in client `public/` — not stored or uploaded via settings. */
export const STATIC_LOGO_URL = '/sella-solar-sticker.png'

interface SettingsContextValue {
  settings: AppSettings | null
  loading: boolean
  error: string | null
  reloadSettings: () => Promise<void>
  updateSettingsState: (newSettings: AppSettings) => void
  currency: string
  currencySymbol: string
  logoUrl: string
  companyName: string
  formatMoney: (value?: number | null) => string
}

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined)

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reloadSettings = useCallback(async () => {
    try {
      const data = await settingsApi.get()
      setSettings(data)
      setActiveCurrency(data.currency)
      setError(null)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Помилка завантаження налаштувань'
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reloadSettings()
  }, [reloadSettings])

  const updateSettingsState = useCallback((newSettings: AppSettings) => {
    setSettings(newSettings)
    setActiveCurrency(newSettings.currency)
  }, [])

  const currency = settings?.currency || 'USD'
  const currencySymbol = getCurrencySymbol(currency)
  const logoUrl = STATIC_LOGO_URL
  const companyName = settings?.companyName || 'SELLA SOLAR'

  const formattedMoney = useCallback(
    (value?: number | null) => formatMoneyUtil(value, currency),
    [currency],
  )

  return (
    <SettingsContext.Provider
      value={{
        settings,
        loading,
        error,
        reloadSettings,
        updateSettingsState,
        currency,
        currencySymbol,
        logoUrl,
        companyName,
        formatMoney: formattedMoney,
      }}
    >
      {children}
    </SettingsContext.Provider>
  )
}

export const useSettings = () => {
  const context = useContext(SettingsContext)
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider')
  }
  return context
}
