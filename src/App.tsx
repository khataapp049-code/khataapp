import { Navigate, Route, Routes } from 'react-router-dom'
import { BottomNav } from './components/BottomNav'
import { Home } from './screens/Home'
import { Customers } from './screens/Customers'
import { CustomerForm } from './screens/CustomerForm'
import { Khata } from './screens/Khata'
import { TransactionForm } from './screens/TransactionForm'
import { Settings } from './screens/Settings'
import { Backup } from './screens/Backup'
import { Transactions } from './screens/Transactions'
import { useEffect } from 'react'
import { startAutoSync } from './lib/sync'

export default function App() {
  // Backup runs quietly in the background; nothing in the UI waits on it.
  useEffect(() => startAutoSync(), [])

  return (
    <div className="app">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/customers/new" element={<CustomerForm />} />
        <Route path="/c/:id" element={<Khata />} />
        <Route path="/c/:id/edit" element={<CustomerForm />} />
        <Route path="/c/:id/purchase" element={<TransactionForm kind="purchase" />} />
        <Route path="/c/:id/payment" element={<TransactionForm kind="payment" />} />
        <Route path="/c/:id/t/:txnId" element={<TransactionForm kind="edit" />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/backup" element={<Backup />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
    </div>
  )
}
