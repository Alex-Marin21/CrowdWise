import { createContext, useCallback, useContext, useState } from 'react'
import en from './en.json'
import ro from './ro.json'

const DICTS = { en, ro }
const DEFAULT_LANG = 'ro'
const I18nContext = createContext(null)

function readSavedLang() {
  try {
    return localStorage.getItem('lang') || DEFAULT_LANG
  } catch {
    return DEFAULT_LANG
  }
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(readSavedLang)

  const setLang = (l) => {
    setLangState(l)
    try {
      localStorage.setItem('lang', l)
    } catch {
      /* storage not available */
    }
  }

  // t('alert.overcrowded', { zone: 'Arena', pct: 106 })
  const t = useCallback(
    (key, vars = {}) => {
      const text = DICTS[lang][key] ?? en[key] ?? key
      return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`))
    },
    [lang],
  )

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>
}

export const useI18n = () => useContext(I18nContext)
