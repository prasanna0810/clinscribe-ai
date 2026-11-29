import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { NewReportModal } from './components/NewReportModal'
import { SetupProfile } from './components/SetupProfile'
import { AppProvider, useApp } from './context/AppContext'
import { Analytics } from './pages/Analytics'
import { ApprovalReports } from './pages/ApprovalReports'
import { Dashboard } from './pages/Dashboard'
import { LandingPage } from './pages/LandingPage'
import { Patients } from './pages/Patients'
import { ReportingStudio } from './pages/ReportingStudio'
import { ReportReview } from './pages/ReportReview'
import { Settings } from './pages/Settings'

function AppShell() {
  const { usersLoaded, users, currentUser, newReportOpen, setNewReportOpen } = useApp()
  const location = useLocation()

  if (!usersLoaded) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center text-xs text-[#64748B]">
        Loading ClinScribe AI...
      </div>
    )
  }

  if (location.pathname === '/welcome') {
    return <LandingPage />
  }

  if (location.pathname === '/login' || location.pathname === '/setup') {
    return <SetupProfile />
  }

  if (users.length === 0) {
    return <LandingPage />
  }

  if (!currentUser) {
    return <SetupProfile />
  }

  return (
    <>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/patients" element={<Patients />} />
          <Route path="/studio" element={<ReportingStudio />} />
          <Route path="/studio/:reportId" element={<ReportingStudio />} />
          <Route path="/review" element={<ReportReview />} />
          <Route path="/review/:reportId" element={<ReportReview />} />
          <Route path="/reports" element={<ApprovalReports />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/setup" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
      <NewReportModal open={newReportOpen} onClose={() => setNewReportOpen(false)} />
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </BrowserRouter>
  )
}
