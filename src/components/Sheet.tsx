import type { ReactNode } from 'react'

export function Sheet({
  title,
  children,
  onClose,
  actions,
}: {
  title: string
  children?: ReactNode
  onClose: () => void
  actions: ReactNode
}) {
  return (
    <div
      className="scrim"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true">
        <h2>{title}</h2>
        {children}
        <div className="actions">{actions}</div>
      </div>
    </div>
  )
}
