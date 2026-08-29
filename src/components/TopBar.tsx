import { useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'

export function TopBar({
  title,
  back,
  right,
  onBack,
}: {
  title: string
  back?: boolean
  right?: ReactNode
  onBack?: () => void
}) {
  const nav = useNavigate()
  return (
    <div className="topbar">
      {back && (
        <button
          className="iconbtn"
          aria-label="back"
          onClick={() => (onBack ? onBack() : nav(-1))}
        >
          ←
        </button>
      )}
      <h1>{title}</h1>
      <div className="spacer" />
      {right}
    </div>
  )
}
