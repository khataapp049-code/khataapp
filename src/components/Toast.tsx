import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

const Ctx = createContext<(msg: ReactNode) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ReactNode>(null)
  const timer = useRef<number | undefined>(undefined)

  const show = useCallback((m: ReactNode) => {
    setMsg(m)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMsg(null), 2600)
  }, [])

  const value = useMemo(() => show, [show])

  return (
    <Ctx.Provider value={value}>
      {children}
      {msg !== null && <div className="toast">{msg}</div>}
    </Ctx.Provider>
  )
}

export const useToast = () => useContext(Ctx)
