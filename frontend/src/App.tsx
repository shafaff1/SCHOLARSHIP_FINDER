import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from './components/ui';
import { ActivityPage } from './pages/ActivityPage';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { AutopilotPage } from './pages/AutopilotPage';
import { DashboardPage } from './pages/DashboardPage';
import { DiscoveryPage } from './pages/DiscoveryPage';
import { EligibilityPage } from './pages/EligibilityPage';
import { LandingPage } from './pages/LandingPage';
import { ProfilePage } from './pages/ProfilePage';
import { VaultPage } from './pages/VaultPage';

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/discover" element={<DiscoveryPage />} />
          <Route path="/eligibility" element={<EligibilityPage />} />
          <Route path="/eligibility/:id" element={<EligibilityPage />} />
          <Route path="/vault" element={<VaultPage />} />
          <Route path="/applications" element={<ApplicationsPage />} />
          <Route path="/autopilot" element={<AutopilotPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}

export default App;
