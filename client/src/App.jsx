import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from './auth/guards.jsx';
import AppShell from './layout/AppShell.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AdminLoginPage from './pages/AdminLoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import HomePage from './pages/HomePage.jsx';
import NotAllowedPage from './pages/NotAllowedPage.jsx';
import ComingNextPage from './pages/ComingNextPage.jsx';
import PreviewPage from './preview/PreviewPage.jsx';

const TENANT_ROLES = ['owner', 'office_admin', 'supervisor', 'employee', 'client'];
const STAFF_ADMINS = ['owner', 'office_admin'];

const only = (roles, element) => <RequireAuth roles={roles}>{element}</RequireAuth>;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/admin-login" element={<GuestOnly><AdminLoginPage /></GuestOnly>} />
      <Route path="/change-password" element={<ChangePasswordPage />} />

      {/* Every signed-in screen sits inside the app shell (menu, tab bar, sidebar) */}
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/admin" element={only(['platform_admin'], <HomePage />)} />
        <Route path="/admin/tenants" element={only(['platform_admin'], <ComingNextPage title="Tenants" />)} />
        <Route path="/admin/trades" element={only(['platform_admin'], <ComingNextPage title="Trade categories" />)} />
        <Route path="/admin/invitation-messages" element={only(['platform_admin'], <ComingNextPage title="Invitation messages" />)} />

        <Route path="/" element={only(TENANT_ROLES, <HomePage />)} />
        <Route path="/projects" element={only(STAFF_ADMINS, <ComingNextPage title="Projects" />)} />
        <Route path="/clients" element={only(STAFF_ADMINS, <ComingNextPage title="Clients" />)} />
        <Route path="/users" element={only(STAFF_ADMINS, <ComingNextPage title="Users (Staff)" />)} />
        <Route path="/stages" element={only(['supervisor'], <ComingNextPage title="Stages" />)} />
        <Route path="/progress" element={only(['client'], <ComingNextPage title="Progress" />)} />
        <Route path="/profile" element={<ComingNextPage title="My profile" />} />

        <Route path="/p/:slug" element={<PreviewPage />} />
        <Route path="/not-allowed" element={<NotAllowedPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
