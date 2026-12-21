import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from './auth/guards.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AdminLoginPage from './pages/AdminLoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import HomePage from './pages/HomePage.jsx';
import NotAllowedPage from './pages/NotAllowedPage.jsx';

const TENANT_ROLES = ['owner', 'office_admin', 'supervisor', 'employee', 'client'];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/admin-login" element={<GuestOnly><AdminLoginPage /></GuestOnly>} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route path="/not-allowed" element={<RequireAuth><NotAllowedPage /></RequireAuth>} />

      <Route path="/admin" element={<RequireAuth roles={['platform_admin']}><HomePage /></RequireAuth>} />
      <Route path="/" element={<RequireAuth roles={TENANT_ROLES}><HomePage /></RequireAuth>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
