import { Navigate, Route, Routes, useNavigate } from 'react-router'
import { Onboarding } from '../features/onboarding/Onboarding.tsx'
import { Login } from '../features/auth/Login.tsx'
import { Invite } from '../features/auth/Invite.tsx'
import { Recover } from '../features/auth/Recover.tsx'
import { Dashboard } from '../features/dashboard/Dashboard.tsx'
import { AccountsPage } from '../features/accounts/AccountsPage.tsx'
import { TransactionsPage } from '../features/transactions/TransactionsPage.tsx'
import { useT } from '../lib/i18n/index.ts'
import { useMe, useSessionActions, useSetupStatus } from './session.ts'
import { Shell } from './Shell.tsx'
import { FamilyAdmin } from '../features/admin/FamilyAdmin.tsx'
import { FamilyHome } from '../features/family/FamilyHome.tsx'
import { DeadlinesPage } from '../features/family/Deadlines.tsx'
import { GoalsPage } from '../features/family/Goals.tsx'
import { RequestsPage } from '../features/family/Requests.tsx'
import { PaymentsPage } from '../features/payments/PaymentsPage.tsx'
import { BudgetPage } from '../features/budget/BudgetPage.tsx'
import { PersonalGoalsPage } from '../features/goals/PersonalGoals.tsx'
import { FamilyWishPage, FamilyWishesPage } from '../features/wishes/FamilyWishes.tsx'
import { WishPage } from '../features/wishes/WishPage.tsx'
import { WishesPage } from '../features/wishes/WishesPage.tsx'
import { PlanPage } from '../features/wishes/PlanPage.tsx'
import { Reset } from '../features/auth/Reset.tsx'
import { SecurityPage } from '../features/security/SecurityPage.tsx'
import { WealthPage } from '../features/wealth/WealthPage.tsx'

function Splash() {
  return <div style={{ minHeight: '100dvh' }} />
}

export function AppRoutes() {
  const t = useT()
  const setup = useSetupStatus()
  const me = useMe()
  const { refresh } = useSessionActions()
  const navigate = useNavigate()

  const enter = async () => {
    await refresh()
    // un link condiviso da un'altra app deve sopravvivere al login
    const { pathname, search } = window.location
    navigate(pathname === '/wishes' ? pathname + search : '/', { replace: true })
  }

  if (setup.isLoading || me.isLoading) return <Splash />
  if (setup.isError) return <p style={{ padding: 32 }}>{t('common.error')}</p>
  if (setup.data?.needsSetup) return <Onboarding onDone={enter} />

  if (!me.data) {
    return (
      <Routes>
        <Route path="/invite/:token" element={<Invite onDone={enter} />} />
        <Route path="/reset/:token" element={<Reset onDone={enter} />} />
        <Route path="/recover" element={<Recover onDone={enter} />} />
        <Route path="*" element={<Login onDone={enter} />} />
      </Routes>
    )
  }

  return (
    <Shell me={me.data}>
      <Routes>
        <Route path="/" element={<Dashboard me={me.data} />} />
        <Route path="/accounts" element={<AccountsPage me={me.data} />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/budget" element={<BudgetPage />} />
        <Route path="/goals" element={<PersonalGoalsPage />} />
        <Route path="/wishes" element={<WishesPage />} />
        <Route path="/wishes/plan" element={<PlanPage />} />
        <Route path="/wishes/:id" element={<WishPage />} />
        <Route path="/wealth" element={<WealthPage />} />
        <Route path="/home" element={<FamilyHome me={me.data} />} />
        <Route path="/home/deadlines" element={<DeadlinesPage />} />
        <Route path="/home/goals" element={<GoalsPage />} />
        <Route path="/home/wishes" element={<FamilyWishesPage me={me.data} />} />
        <Route path="/home/wishes/:id" element={<FamilyWishPage me={me.data} />} />
        <Route path="/home/requests" element={<RequestsPage me={me.data} />} />
        <Route path="/settings/security" element={<SecurityPage />} />
        {me.data.user.role === 'admin' ? (
          <Route path="/settings/family" element={<FamilyAdmin me={me.data} />} />
        ) : null}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}
