import { NavLink } from 'react-router-dom'
import { useI18n } from '../i18n'

export function BottomNav() {
  const { t } = useI18n()
  const tab = ({ isActive }: { isActive: boolean }) => 'tab' + (isActive ? ' active' : '')
  return (
    <nav className="bottomnav">
      <NavLink to="/" end className={tab}>
        <span className="ic">🏠</span>
        {t('home')}
      </NavLink>
      <NavLink to="/customers" className={tab}>
        <span className="ic">👥</span>
        {t('customers')}
      </NavLink>
      <NavLink to="/transactions" className={tab}>
        <span className="ic">📋</span>
        {t('transactions')}
      </NavLink>
      <NavLink to="/settings" className={tab}>
        <span className="ic">⚙️</span>
        {t('settings')}
      </NavLink>
    </nav>
  )
}
