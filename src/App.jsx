import { useEffect, useReducer } from 'react'
import './App.css'

const PERIODS = [
  { value: 'yearly', label: 'Yearly' },
  { value: 'monthly', label: 'Monthly' },
]

/** ISO codes Frankfurter supports (USD pivot). Dropdown labels include symbols like NIS (₪). */
const CURRENCY_DEFS = {
  USD: { label: 'USD ($) — US dollar', symbol: '$' },
  ILS: { label: 'NIS (₪) — Israeli shekel', symbol: '₪' },
  CAD: { label: 'CAD (CA$) — Canadian dollar', symbol: 'CA$' },
  GBP: { label: 'GBP (£) — British pound', symbol: '£' },
  EUR: { label: 'EUR (€) — Euro', symbol: '€' },
  AUD: { label: 'AUD (A$) — Australian dollar', symbol: 'A$' },
  BRL: { label: 'BRL (R$) — Brazilian real', symbol: 'R$' },
  CHF: { label: 'CHF (Fr.) — Swiss franc', symbol: 'Fr.' },
  CNY: { label: 'CNY (¥) — Chinese yuan', symbol: '¥' },
  CZK: { label: 'CZK (Kč) — Czech koruna', symbol: 'Kč' },
  DKK: { label: 'DKK (kr) — Danish krone', symbol: 'kr' },
  HKD: { label: 'HKD (HK$) — Hong Kong dollar', symbol: 'HK$' },
  HUF: { label: 'HUF (Ft) — Hungarian forint', symbol: 'Ft' },
  IDR: { label: 'IDR (Rp) — Indonesian rupiah', symbol: 'Rp' },
  INR: { label: 'INR (₹) — Indian rupee', symbol: '₹' },
  ISK: { label: 'ISK (kr) — Icelandic króna', symbol: 'kr' },
  JPY: { label: 'JPY (¥) — Japanese yen', symbol: '¥' },
  KRW: { label: 'KRW (₩) — South Korean won', symbol: '₩' },
  MXN: { label: 'MXN (MX$) — Mexican peso', symbol: 'MX$' },
  MYR: { label: 'MYR (RM) — Malaysian ringgit', symbol: 'RM' },
  NOK: { label: 'NOK (kr) — Norwegian krone', symbol: 'kr' },
  NZD: { label: 'NZD (NZ$) — New Zealand dollar', symbol: 'NZ$' },
  PHP: { label: 'PHP (₱) — Philippine peso', symbol: '₱' },
  PLN: { label: 'PLN (zł) — Polish złoty', symbol: 'zł' },
  RON: { label: 'RON (lei) — Romanian leu', symbol: 'lei' },
  SEK: { label: 'SEK (kr) — Swedish krona', symbol: 'kr' },
  SGD: { label: 'SGD (S$) — Singapore dollar', symbol: 'S$' },
  THB: { label: 'THB (฿) — Thai baht', symbol: '฿' },
  TRY: { label: 'TRY (₺) — Turkish lira', symbol: '₺' },
  ZAR: { label: 'ZAR (R) — South African rand', symbol: 'R' },
}

/** First optgroup — explicit order */
const PRIMARY_CODES = ['USD', 'ILS', 'CAD', 'GBP', 'EUR']

const ALL_CODES = Object.keys(CURRENCY_DEFS).sort((a, b) =>
  a.localeCompare(b, 'en', { sensitivity: 'base' }),
)

const SECONDARY_CODES = ALL_CODES.filter((c) => !PRIMARY_CODES.includes(c))

const FRANKFURTER_TARGETS = ALL_CODES.filter((c) => c !== 'USD').join(',')

const initialState = {
  rateInfo: null,
  rateError: null,
  rateLoading: true,
  driver: 'left',
  left: { raw: '150,000', currency: 'USD', period: 'yearly' },
  right: { raw: '', currency: 'ILS', period: 'monthly' },
}

function parseAmount(raw) {
  if (raw == null || raw === '') return NaN
  const normalized = String(raw).replace(/[\s,]/g, '')
  const n = Number.parseFloat(normalized)
  return Number.isFinite(n) ? n : NaN
}

function formatAmount(n) {
  if (!Number.isFinite(n)) return ''
  const rounded = Math.round(n * 100) / 100
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(rounded)
}

/** Thousands separators while typing; rounds like `formatAmount`; keeps a lone trailing "." */
function formatEditableAmount(rawInput) {
  const trimmed = String(rawInput).trim()
  if (trimmed === '') return ''

  const normalized = trimmed.replace(/,/g, '').replace(/\s/g, '')
  const preserveTrailingDot =
    normalized.endsWith('.') && /^-?\d*\.?\d*$/.test(normalized)

  const core = preserveTrailingDot ? normalized.slice(0, -1) : normalized
  if (core === '' || core === '-') return trimmed

  const n = Number.parseFloat(core)
  if (!Number.isFinite(n)) return trimmed

  let formatted = formatAmount(n)
  if (preserveTrailingDot && !formatted.includes('.')) formatted += '.'
  return formatted
}

function unitsPerUsd(code, unitsPerUsdMap) {
  if (code === 'USD') return 1
  const u = unitsPerUsdMap?.[code]
  return typeof u === 'number' && Number.isFinite(u) ? u : NaN
}

function convertBetweenSides(
  amount,
  fromCurr,
  fromPeriod,
  toCurr,
  toPeriod,
  unitsPerUsdMap,
) {
  const monthlyFrom = fromPeriod === 'yearly' ? amount / 12 : amount
  const fromU = unitsPerUsd(fromCurr, unitsPerUsdMap)
  const toU = unitsPerUsd(toCurr, unitsPerUsdMap)
  if (!Number.isFinite(fromU) || !Number.isFinite(toU)) return NaN

  let monthlyUsd
  if (fromCurr === 'USD') monthlyUsd = monthlyFrom
  else monthlyUsd = monthlyFrom / fromU

  let monthlyTo
  if (toCurr === 'USD') monthlyTo = monthlyUsd
  else monthlyTo = monthlyUsd * toU

  return toPeriod === 'yearly' ? monthlyTo * 12 : monthlyTo
}

function syncFromLeft(state) {
  const map = state.rateInfo?.unitsPerUsd
  if (map == null) return state
  const n = parseAmount(state.left.raw)
  if (!Number.isFinite(n)) return { ...state, right: { ...state.right, raw: '' } }
  const conv = convertBetweenSides(
    n,
    state.left.currency,
    state.left.period,
    state.right.currency,
    state.right.period,
    map,
  )
  if (!Number.isFinite(conv)) return { ...state, right: { ...state.right, raw: '' } }
  return {
    ...state,
    right: {
      ...state.right,
      raw: formatAmount(conv),
    },
  }
}

function syncFromRight(state) {
  const map = state.rateInfo?.unitsPerUsd
  if (map == null) return state
  const n = parseAmount(state.right.raw)
  if (!Number.isFinite(n)) return { ...state, left: { ...state.left, raw: '' } }
  const conv = convertBetweenSides(
    n,
    state.right.currency,
    state.right.period,
    state.left.currency,
    state.left.period,
    map,
  )
  if (!Number.isFinite(conv)) return { ...state, left: { ...state.left, raw: '' } }
  return {
    ...state,
    left: {
      ...state.left,
      raw: formatAmount(conv),
    },
  }
}

function syncFromDriver(state) {
  return state.driver === 'left' ? syncFromLeft(state) : syncFromRight(state)
}

function normalizeFrankfurterRates(rates) {
  const unitsPerUsdMap = { USD: 1 }
  for (const code of ALL_CODES) {
    if (code === 'USD') continue
    const v = rates?.[code]
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`Missing FX quote for ${code}`)
    }
    unitsPerUsdMap[code] = v
  }
  return unitsPerUsdMap
}

async function fetchFrankfurterTable(url, signal) {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  const d = data?.date
  const rates = data?.rates
  if (typeof d !== 'string' || !rates || typeof rates !== 'object') {
    throw new Error('Unexpected Frankfurter response')
  }
  return { unitsPerUsd: normalizeFrankfurterRates(rates), date: d }
}

async function fetchCoinbaseTable(signal) {
  const res = await fetch(
    'https://api.coinbase.com/v2/exchange-rates?currency=USD',
    { signal },
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  const table = data?.data?.rates
  if (!table || typeof table !== 'object') throw new Error('Unexpected Coinbase response')

  const unitsPerUsdMap = { USD: 1 }
  for (const code of ALL_CODES) {
    if (code === 'USD') continue
    const v = Number(table[code])
    if (!Number.isFinite(v)) throw new Error(`Missing Coinbase quote for ${code}`)
    unitsPerUsdMap[code] = v
  }

  const d = new Date().toISOString().slice(0, 10)
  return { unitsPerUsd: unitsPerUsdMap, date: d }
}

async function fetchUsdPivotRates(signal) {
  const frankfurterPath = `/latest?from=USD&to=${FRANKFURTER_TARGETS}`
  const frankfurterDirect = `https://api.frankfurter.dev/v1${frankfurterPath}`

  const tries = []

  if (import.meta.env.DEV) {
    tries.push(() => fetchFrankfurterTable(`/fx${frankfurterPath}`, signal))
  }

  tries.push(() => fetchFrankfurterTable(frankfurterDirect, signal))
  tries.push(() => fetchCoinbaseTable(signal))

  let lastError = new Error('Could not load exchange rates')
  for (const attempt of tries) {
    try {
      return await attempt()
    } catch (e) {
      if (e.name === 'AbortError') throw e
      lastError = e
    }
  }
  throw lastError
}

function reducer(state, action) {
  switch (action.type) {
    case 'FX_LOADED':
      return syncFromDriver({
        ...state,
        rateInfo: { unitsPerUsd: action.unitsPerUsd, date: action.date },
        rateLoading: false,
        rateError: null,
      })
    case 'FX_FAILED':
      return {
        ...state,
        rateLoading: false,
        rateError: action.message,
        rateInfo: null,
      }
    case 'LEFT_RAW':
      return syncFromLeft({
        ...state,
        driver: 'left',
        left: { ...state.left, raw: formatEditableAmount(action.value) },
      })
    case 'RIGHT_RAW':
      return syncFromRight({
        ...state,
        driver: 'right',
        right: { ...state.right, raw: formatEditableAmount(action.value) },
      })
    case 'LEFT_CURRENCY':
      return syncFromLeft({
        ...state,
        driver: 'left',
        left: { ...state.left, currency: action.value },
      })
    case 'LEFT_PERIOD':
      return syncFromLeft({
        ...state,
        driver: 'left',
        left: { ...state.left, period: action.value },
      })
    case 'RIGHT_CURRENCY':
      return syncFromRight({
        ...state,
        driver: 'right',
        right: { ...state.right, currency: action.value },
      })
    case 'RIGHT_PERIOD':
      return syncFromRight({
        ...state,
        driver: 'right',
        right: { ...state.right, period: action.value },
      })
    case 'SWAP':
      return syncFromDriver({
        ...state,
        left: state.right,
        right: state.left,
        driver: state.driver === 'left' ? 'right' : 'left',
      })
    default:
      return state
  }
}

function CurrencySelect({ disabled, value, onChange }) {
  return (
    <select
      className="field__select"
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <optgroup label="Common">
        {PRIMARY_CODES.map((code) => (
          <option key={code} value={code}>
            {CURRENCY_DEFS[code].label}
          </option>
        ))}
      </optgroup>
      <optgroup label="All currencies">
        {SECONDARY_CODES.map((code) => (
          <option key={code} value={code}>
            {CURRENCY_DEFS[code].label}
          </option>
        ))}
      </optgroup>
    </select>
  )
}

function SalaryPanel({
  title,
  raw,
  currency,
  period,
  disabled,
  fxDate,
  unitsPerUsdMap,
  onRawChange,
  onCurrencyChange,
  onPeriodChange,
}) {
  const curMeta = CURRENCY_DEFS[currency]
  const perUsd = unitsPerUsd(currency, unitsPerUsdMap)
  const inv = Number.isFinite(perUsd) && perUsd > 0 ? 1 / perUsd : null

  return (
    <section className="salary-panel" aria-labelledby={`${title}-heading`}>
      <h2 id={`${title}-heading`} className="salary-panel__title">
        {title}
      </h2>

      <label className="field">
        <span className="field__label">Amount ({curMeta?.symbol})</span>
        <input
          className="field__input"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck="false"
          disabled={disabled}
          value={raw}
          onChange={(e) => onRawChange(e.target.value)}
          placeholder={period === 'yearly' ? 'e.g. 180000' : 'e.g. 15000'}
        />
      </label>

      <label className="field">
        <span className="field__label">Currency</span>
        <CurrencySelect
          disabled={disabled}
          value={currency}
          onChange={onCurrencyChange}
        />
        {unitsPerUsdMap && fxDate ? (
          <p className="field__hint" role="status">
            {currency === 'USD' ? (
              <>
                Benchmark currency — cross-rates pivot on USD · ECB daily when available ·{' '}
                {fxDate}
              </>
            ) : (
              <>
                1 USD = {formatAmount(perUsd)} {currency}
                <span className="field__hint-sep" aria-hidden="true">
                  {' '}
                  ·{' '}
                </span>
                1 {currency} = {formatAmount(inv)} USD
                <span className="field__hint-date"> · {fxDate}</span>
              </>
            )}
          </p>
        ) : null}
      </label>

      <label className="field">
        <span className="field__label">Basis</span>
        <select
          className="field__select"
          disabled={disabled}
          value={period}
          onChange={(e) => onPeriodChange(e.target.value)}
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
    </section>
  )
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState)

  const { rateInfo, rateError, rateLoading, left, right } = state
  const unitsPerUsdMap = rateInfo?.unitsPerUsd
  const fxDate = rateInfo?.date

  const ilsPerUsd = unitsPerUsdMap?.ILS
  const ilsInv =
    Number.isFinite(ilsPerUsd) && ilsPerUsd > 0 ? 1 / ilsPerUsd : null

  useEffect(() => {
    const ac = new AbortController()
    async function load() {
      try {
        const { unitsPerUsd: table, date } = await fetchUsdPivotRates(ac.signal)
        dispatch({ type: 'FX_LOADED', unitsPerUsd: table, date })
      } catch (e) {
        if (e.name === 'AbortError') return
        const msg =
          e instanceof TypeError && e.message === 'Failed to fetch'
            ? 'Network error (blocked request or offline)'
            : e.message || 'Could not load exchange rates'
        dispatch({
          type: 'FX_FAILED',
          message: msg,
        })
      }
    }
    load()
    return () => ac.abort()
  }, [])

  const disabled = rateLoading || unitsPerUsdMap == null

  return (
    <div className="app">
      <header className="app__header">
        <h1 className="app__title">Salary converter</h1>
        <p className="app__subtitle">
          Compare salaries across currencies (USD, NIS, CAD, GBP, EUR, and more). Primary quotes
          are ECB daily data via{' '}
          <a href="https://www.frankfurter.dev/" target="_blank" rel="noreferrer">
            Frankfurter
          </a>{' '}
          with an automatic fallback if your network blocks it.
        </p>
      </header>

      {rateError ? (
        <p className="banner banner--error" role="alert">
          {rateError}. Check your connection and reload.
        </p>
      ) : null}

      {rateLoading ? (
        <p className="banner banner--muted" role="status">
          Loading daily FX rates…
        </p>
      ) : null}

      {!rateLoading && unitsPerUsdMap != null ? (
        <div className="rate-strip" role="status">
          <span className="rate-strip__lead">
            USD pivot · cross-rates through USD ·{' '}
            <span className="rate-strip__date">Rate date: {fxDate}</span>
          </span>
          {Number.isFinite(ilsPerUsd) ? (
            <>
              <span className="rate-strip__sep" aria-hidden="true">
                ·
              </span>
              <span className="rate-strip__pair">
                Example: 1 USD = <strong>{formatAmount(ilsPerUsd)}</strong> ILS · 1 ILS ={' '}
                <strong>{formatAmount(ilsInv)}</strong> USD
              </span>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="panels">
        <SalaryPanel
          title="Offer / reference"
          raw={left.raw}
          currency={left.currency}
          period={left.period}
          disabled={disabled}
          fxDate={fxDate}
          unitsPerUsdMap={unitsPerUsdMap}
          onRawChange={(v) => dispatch({ type: 'LEFT_RAW', value: v })}
          onCurrencyChange={(v) => dispatch({ type: 'LEFT_CURRENCY', value: v })}
          onPeriodChange={(v) => dispatch({ type: 'LEFT_PERIOD', value: v })}
        />

        <button
          type="button"
          className="swap-btn"
          disabled={disabled}
          onClick={() => dispatch({ type: 'SWAP' })}
          aria-label="Swap sides"
          title="Swap both sides"
        >
          ⇄
        </button>

        <SalaryPanel
          title="Converted"
          raw={right.raw}
          currency={right.currency}
          period={right.period}
          disabled={disabled}
          fxDate={fxDate}
          unitsPerUsdMap={unitsPerUsdMap}
          onRawChange={(v) => dispatch({ type: 'RIGHT_RAW', value: v })}
          onCurrencyChange={(v) => dispatch({ type: 'RIGHT_CURRENCY', value: v })}
          onPeriodChange={(v) => dispatch({ type: 'RIGHT_PERIOD', value: v })}
        />
      </div>

      <footer className="app__footer">
        Figures are indicative (mid-market). Taxes, benefits, and cost of living are not
        included.
      </footer>
    </div>
  )
}
