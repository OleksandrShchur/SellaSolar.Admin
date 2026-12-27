import type { ChipProps } from '@mui/material'
import type { ProjectStatus } from '../api/types'

export const formatFileSize = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  const mb = kb / 1024
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}

export const statusLabel = (status: string) => {
  switch (status) {
    case 'Awaiting':
      return 'Очікує'
    case 'Completed':
      return 'Завершено'
    case 'InProgress':
      return 'У роботі'
    default:
      return status
  }
}

export const statusChipColor = (status: string): ChipProps['color'] => {
  switch (status as ProjectStatus) {
    case 'Awaiting':
      return 'warning'
    case 'Completed':
      return 'success'
    case 'InProgress':
      return 'info'
    default:
      return 'default'
  }
}

export const appRoleLabel = (role: string) => {
  switch (role) {
    case 'Admin':
      return 'Адміністратор'
    case 'Worker':
      return 'Виконавець'
    default:
      return role
  }
}

export const formatDate = (value?: string | null) => {
  if (!value) return '—'
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (dateOnly) return `${dateOnly[3]}.${dateOnly[2]}.${dateOnly[1]}`
  return new Date(value).toLocaleDateString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

/** Project period: `з date по date` when finished, `з date` while unfinished. */
export const formatProjectPeriod = (
  startDate?: string | null,
  endDate?: string | null,
  status?: string | null,
) => {
  if (!startDate) return endDate && status === 'Completed' ? `по ${formatDate(endDate)}` : '—'
  if (status !== 'Completed' || !endDate) return `з ${formatDate(startDate)}`
  return `з ${formatDate(startDate)} по ${formatDate(endDate)}`
}

export const formatDateTime = (value?: string | null) => {
  if (!value) return '—'
  return new Date(value).toLocaleString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const formatNumber = (value?: number | null) => {
  if (value === null || value === undefined) return '—'
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(value)
}

/** Digits only (e.g. before sending phone/card to the API). */
export const digitsOnly = (value: string) => value.replace(/\D/g, '')

/** True when the value contains anything other than digits or spaces. */
export const hasInvalidNumericChars = (value: string) => /[^\d\s]/.test(value)

export const invalidNumericCharMessage = 'Введено недопустимий символ'

/** Keeps up to 16 digits for bank card input. */
export const normalizeCardDigits = (value: string) => digitsOnly(value).slice(0, 16)

const formatCardDigitsGrouped = (digits: string) => {
  const parts: string[] = []
  for (let i = 0; i < digits.length; i += 4) {
    parts.push(digits.slice(i, i + 4))
  }
  return parts.join(' ')
}

/** Formats card digits as `XXXX XXXX XXXX XXXX` for read-only display. */
export const formatCardNumber = (value?: string | null) => {
  const digits = normalizeCardDigits(value ?? '')
  if (!digits) return '—'
  return formatCardDigitsGrouped(digits)
}

/** Same grouping as <formatCardNumber> for form inputs (empty stays empty). */
export const formatCardNumberInput = (value?: string | null) => {
  const digits = normalizeCardDigits(value ?? '')
  if (!digits) return ''
  return formatCardDigitsGrouped(digits)
}

/**
 * Card field onChange: format digit groups, or keep raw text when invalid chars are present
 * so the user sees them and can get an error message.
 */
export const applyCardInputChange = (raw: string) => {
  if (hasInvalidNumericChars(raw)) return raw
  return formatCardNumberInput(raw)
}

export const isCardNumberValid = (value: string) => {
  if (hasInvalidNumericChars(value)) return false
  const digits = normalizeCardDigits(value)
  return digits.length === 0 || digits.length === 16
}

export const cardInputHelperText = (value: string) => {
  if (hasInvalidNumericChars(value)) return invalidNumericCharMessage
  if (!isCardNumberValid(value)) return 'Введіть усі 16 цифр або залиште порожнім'
  return 'Необовʼязково · 16 цифр'
}

/** Formats UA mobile digits as `0XX XXX XX XX` for form inputs. */
export const formatPhoneInput = (value?: string | null) => {
  const digits = digitsOnly(value ?? '').slice(0, 10)
  if (!digits) return ''
  const parts = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 8), digits.slice(8, 10)]
  return parts.filter((p) => p.length > 0).join(' ')
}

/**
 * Phone field onChange: format while typing, or keep raw text when invalid chars are present.
 */
export const applyPhoneInputChange = (raw: string) => {
  if (hasInvalidNumericChars(raw)) return raw
  return formatPhoneInput(raw)
}

export const isPhoneInputValid = (value: string) => !hasInvalidNumericChars(value)

export const phoneInputHelperText = (value: string) => {
  if (hasInvalidNumericChars(value)) return invalidNumericCharMessage
  return 'Формат: 0XX XXX XX XX'
}

const CONTACT_PHONE_HINT = 'Формат: 0XXXXXXXXX, 380XXXXXXXXX або +380XXXXXXXXX'
const CONTACT_PHONE_MAX_DIGITS = 12

function formatIntlContactPhone(digits: string, withPlus: boolean): string {
  if (!digits.startsWith('380')) {
    return (withPlus ? '+' : '') + digits
  }

  const country = withPlus ? '+380' : '380'
  const rest = digits.slice(3, 12)
  if (!rest) return country

  const parts = [
    rest.slice(0, 2),
    rest.slice(2, 5),
    rest.slice(5, 7),
    rest.slice(7, 9),
  ].filter((part) => part.length > 0)

  return `${country} ${parts.join(' ')}`
}

/**
 * Formats contact phone for input/display.
 * Accepts `0…`, `380…`, and `+380…`; inserts spaces automatically.
 * Letters and other junk are dropped — spaces are not typed manually.
 */
export const formatContactPhoneInput = (raw?: string | null): string => {
  const input = raw ?? ''
  const wantsPlus = /^\s*\+/.test(input)
  const digits = digitsOnly(input).slice(0, CONTACT_PHONE_MAX_DIGITS)

  if (!digits) return wantsPlus ? '+' : ''

  if (wantsPlus) return formatIntlContactPhone(digits, true)
  if (digits.startsWith('380')) return formatIntlContactPhone(digits, false)
  if (digits.startsWith('0')) return formatPhoneInput(digits.slice(0, 10))

  return digits
}

/** @deprecated Prefer formatContactPhoneInput — kept as alias for existing call sites. */
export const sanitizeContactPhoneInput = formatContactPhoneInput

/** True when the contact phone is a complete UA mobile in 0… / 380… / +380… form. */
export const isContactPhoneValid = (value: string): boolean =>
  getContactPhoneValidationError(value) === null

/** Validation message for contact phone, or `null` when valid. */
export const getContactPhoneValidationError = (value: string): string | null => {
  const trimmed = value.trim()
  if (!trimmed) return "Обов'язкове поле"

  if (/[^\d\s+]/.test(trimmed) || (trimmed.includes('+') && !trimmed.startsWith('+'))) {
    return invalidNumericCharMessage
  }

  const hasPlus = trimmed.startsWith('+')
  const digits = digitsOnly(trimmed)

  if (!digits) return "Обов'язкове поле"

  if (hasPlus) {
    if (!digits.startsWith('380')) {
      return digits.length >= 3 ? 'За плюсом має бути код 380' : 'Неповний номер телефону'
    }
    if (digits.length < 12) return 'Неповний номер телефону'
    if (digits.length === 12) return null
    return CONTACT_PHONE_HINT
  }

  if (digits.startsWith('380')) {
    if (digits.length < 12) return 'Неповний номер телефону'
    if (digits.length === 12) return null
    return CONTACT_PHONE_HINT
  }

  if (digits.startsWith('0')) {
    if (digits.length < 10) return 'Неповний номер телефону'
    if (digits.length === 10) return null
    return 'Для локального номера потрібно рівно 10 цифр (0XXXXXXXXX)'
  }

  return CONTACT_PHONE_HINT
}

export const contactPhoneHelperText = (value: string): string =>
  getContactPhoneValidationError(value) ?? CONTACT_PHONE_HINT

/** Formats UA mobile as `0XX XXX XX XX`, or `380 XX XXX XX XX` when the stored value uses country code. */
export const formatPhone = (value?: string | null) => {
  if (!value) return '—'
  const digits = digitsOnly(value)
  const local = toLocalUaPhone(digits)
  if (local.length === 10 && local.startsWith('0')) {
    return formatPhoneInput(local)
  }
  const formatted = formatContactPhoneInput(value)
  return formatted || value
}

/** `tel:+380…` href for click-to-call, or null if empty. */
export const toTelHref = (value?: string | null): string | null => {
  if (!value) return null
  const digits = value.replace(/\D/g, '')
  if (!digits) return null
  const local = toLocalUaPhone(digits)
  if (local.length === 10 && local.startsWith('0')) {
    return `tel:+38${local}`
  }
  return `tel:+${digits}`
}

function toLocalUaPhone(digits: string) {
  if (digits.length === 12 && digits.startsWith('38')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('8')) return `0${digits.slice(1)}`
  return digits
}

let activeCurrency = 'USD'

export const setActiveCurrency = (currency: string) => {
  activeCurrency = currency || 'USD'
}

export const getActiveCurrency = () => activeCurrency

export const INVENTORY_CURRENCIES = [
  { code: 'UAH', label: 'Гривня (₴)' },
  { code: 'USD', label: 'Долар ($)' },
  { code: 'EUR', label: 'Євро (€)' },
] as const

export const getCurrencyLabel = (currency?: string | null): string => {
  const code = (currency || '').toUpperCase()
  return INVENTORY_CURRENCIES.find((c) => c.code === code)?.label ?? (currency || '—')
}

/** MUI Select: empty selection shows only the floating label (no overlapping placeholder). */
export const renderInventoryCurrencySelectValue = (selected: unknown): string => {
  if (selected == null || selected === '') return ''
  return getCurrencyLabel(String(selected))
}

export const getCurrencySymbol = (currency?: string | null): string => {
  switch ((currency || activeCurrency).toUpperCase()) {
    case 'UAH':
      return '₴'
    case 'EUR':
      return '€'
    case 'USD':
    default:
      return '$'
  }
}

export const formatMoney = (value?: number | null, currency?: string) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const curr = (currency || activeCurrency).toUpperCase()
  const symbol = getCurrencySymbol(curr)
  const numStr = new Intl.NumberFormat('uk-UA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)

  return symbol === '$' ? `${numStr}$` : `${numStr} ${symbol}`
}

export const inventoryLabels = {
  addToCatalog: 'Додати в каталог',
  purchaseRequestsTitle: 'Запити на закупівлю',
  purchaseRequestsExpand: 'Показати запити на закупівлю',
  purchaseRequestsCollapse: 'Сховати запити на закупівлю',
  openOnWarehouse: 'Відкрити на складі',
  openProject: 'Відкрити проект',
  needsPurchase: 'Потрібно закупіти',
  needsAllocation: 'Потрібно розподілити',
  needsOrder: 'Потрібно замовити',
  notInWarehouse: 'Немає на складі',
  onHand: 'На складі',
  available: 'Вільно',
  availableStock: 'Вільно на складі',
  toOrder: 'Замовити',
  unallocated: 'Не розподілено зі складу',
  needed: 'Кількість',
  remainingStock: 'Залишок на складі',
  used: 'Використано',
  reserved: 'Зарезервовано',
  lots: 'Партії',
  serialNumber: 'Серійний номер',
  serialNumbers: 'Серійні номери',
  trackSerialNumber: 'Серійний номер',
  manufacturerWarranty: 'Гарантія виробника',
  warrantyYears: 'Років гарантії',
  installationWarrantyYears: 'Гарантія на монтаж, років',
  receive: 'Додати партію',
  receiveStock: 'Додати партію',
  unitCost: 'Закупівельна ціна',
  unitSellPrice: 'Ціна продажу',
  currency: 'Валюта',
  currencyRequired: 'Оберіть валюту позиції',
  projectCurrency: 'Валюта розрахунків',
  projectCurrencyRequired: 'Оберіть валюту розрахунків',
  exchangeRatesTitle: 'Курси валют',
  ownRatesTitle: 'Власні курси',
  exchangeRatesPrefix: 'Курси (',
  exchangeRatesGoverla: 'Говерла',
  exchangeRatesSuffix: ', купівля',
  refreshExchangeRates: 'Оновити курси',
  refreshingExchangeRates: 'Оновлення…',
  noExchangeRates: 'Курси з’являться після вибору валюти та наявності матеріалів в іншій валюті.',
  useOwnExchangeRates: 'Свій курс',
  exchangeRatesManual: 'Курси (вручну)',
  ownExchangeRateInvalid: 'Вкажіть курс більший за нуль.',
  noManualExchangeRates: 'Вкажіть курс для матеріалів в іншій валюті.',
  currencyChangeWarningTitle: 'Змінити валюту?',
  currencyChangeWarning:
    'Ціни не будуть конвертовані автоматично — зміниться лише позначення валюти. Переконайтеся, що суми відповідають новій валюті.',
  sellPriceBelowCost: 'Ціна продажу не може бути нижчою за закупівельну.',
  trackedQuantityLimitExceeded:
    'Для позицій із серійним номером або гарантією виробника можна додати не більше 10 одиниць за раз.',
  freeOnLot: 'Вільно в партії',
  costFromStock: 'Собівартість зі складу',
  sellFromStock: 'Продаж зі складу',
  expenseCurrencyRequired: 'Оберіть валюту витрати',
  paymentCurrencyRequired: 'Оберіть валюту оплати',
  paymentsTitle: 'Оплати / аванс від клієнта',
  paymentsEmpty: 'Авансів та оплат ще не додано',
  addPayment: 'Додати оплату',
  editPayment: 'Редагувати оплату',
  totalCostLabel: 'Загальна вартість',
  paidAdvanceLabel: 'Отриманий аванс / передоплата',
  remainingBalanceLabel: 'Залишок до оплати',
  overpaymentLabel: 'Переплата (до повернення)',
  materialsEmpty: 'Матеріали ще не додано',
  workEmpty: 'Виконаних робіт ще немає',
  allocated: 'Розподілено',
  /** Shorter labels when qty is already fully assigned from stock. */
  cost: 'Собівартість',
  sell: 'Продаж',
  margin: 'Маржа',
  editSellPrice: 'Змінити ціну продажу',
  fromStock: 'Зі складу',
  allocationHint:
    'Оберіть партії та кількість вручну. Собівартість і продаж рахуються лише за розподіленими партіями.',
  receiveHint:
    'Додавання на склад створює нову партію із закупівельною ціною та ціною продажу.',
  noLots: 'Партій ще немає. Додайте першу поставку.',
  cannotCompleteIncompleteAllocations:
    'Неможливо завершити: розподіліть усі матеріали зі складу по партіях.',
  generateReport: 'Згенерувати акт',
  generateReportTitle: 'Акт приймання-передачі',
  generateReportBlockedTitle: 'Акт ще не можна згенерувати',
  generateReportBlockedHint:
    'Не всі матеріали закуплені та розподілені по партіях, або проєкт не в статусі «У роботі» / «Завершено».',
  generateReportBlockedItems: 'Потребує уваги:',
  generateReportPreview: 'Попередній перегляд',
  generateReportPreviewLoading: 'Завантаження перегляду…',
  generateReportPreviewError:
    'Не вдалося відкрити попередній перегляд. Натисніть «Завантажити PDF», щоб відкрити акт.',
  generateReportDownload: 'Завантажити PDF',
  generateReportShare: 'Поділитися',
  generateReportShareError: 'Не вдалося поділитися актом. Спробуйте ще раз або завантажте PDF.',
  generateReportGenerating: 'Генерація…',
  generateReportClose: 'Закрити',
  deleteLot: 'Видалити партію',
  deleteLotConfirm: 'Видалити партію?',
  deleteLotInUseTitle: 'Партію неможливо видалити',
  deleteLotInUseHint:
    'Ця партія використовується в відкритих проектах. Спочатку зніміть розподіл.',
} as const

export const projectLabels = {
  delete: 'Видалити',
  deleteConfirmTitle: 'Видалити проект?',
  deleteConfirmMessage: (name: string) =>
    `Видалити «${name}»? Фото буде видалено, працівників буде знято з проекту.`,
  deleteBlockedTitle: 'Проект неможливо видалити',
  deleteBlockedHint:
    'До проекту призначені матеріали. Спочатку приберіть усі матеріали зі вкладки «Матеріали».',
  deleteClose: 'Зрозуміло',
} as const
