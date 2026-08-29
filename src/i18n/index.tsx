import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { dictionaries, type Lang, type StringKey } from './strings'
import { db } from '../lib/db'

type Vars = Record<string, string | number>

interface I18n {
  lang: Lang
  setLang: (l: Lang) => void
  t: (key: StringKey, vars?: Vars) => string
}

const Ctx = createContext<I18n | null>(null)

const STORE_KEY = 'khata.lang'

function initialLang(): Lang {
  const saved = localStorage.getItem(STORE_KEY)
  if (saved === 'hi' || saved === 'en') return saved
  return 'hi' // the shop owner is the primary user; English is one tap away in Settings
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang: (l) => {
        setLangState(l)
        localStorage.setItem(STORE_KEY, l)
        void db.settings.put({ key: 'language', value: l })
      },
      t: (key, vars) => {
        let s: string = dictionaries[lang][key] ?? dictionaries.en[key] ?? key
        if (vars) {
          for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
        }
        return s
      },
    }),
    [lang],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useI18n(): I18n {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useI18n used outside I18nProvider')
  return ctx
}
