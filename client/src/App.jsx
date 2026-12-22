import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from './auth/guards.jsx';
import AppShell from './layout/AppShell.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AdminLoginPage from './pages/AdminLoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import HomePage from './pages/HomePage.jsx';
import NotAllowedPage from './pages/NotAllowedPage.jsx';
import MyProjectsPage from './pages/MyProjectsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import PreviewPage from './preview/PreviewPage.jsx';
import StaffListPage from './features/staff/StaffListPage.jsx';
import NewStaffPage from './features/staff/NewStaffPage.jsx';
import StaffDetailPage from './features/staff/StaffDetailPage.jsx';
import ClientsPage from './features/clients/ClientsPage.jsx';
import NewClientPage from './features/clients/NewClientPage.jsx';
import ClientDetailPage from './features/clients/ClientDetailPage.jsx';
import ProjectsPage from './features/projects/ProjectsPage.jsx';
import NewProjectPage from './features/projects/NewProjectPage.jsx';
import ProjectDetailPage from './features/projects/ProjectDetailPage.jsx';
import ProjectsMapPage from './features/map/ProjectsMapPage.jsx';
import InvitationPage from './features/invitation/InvitationPage.jsx';
import AdminDashboard from './features/admin/AdminDashboard.jsx';
import TenantsPage from './features/admin/TenantsPage.jsx';
import NewTenantPage from './features/admin/NewTenantPage.jsx';
import TenantDetailPage from './features/admin/TenantDetailPage.jsx';
import TradesPage from './features/admin/TradesPage.jsx';
import ActivityLogPage from './features/activity/ActivityLogPage.jsx';
import CompliancePage from './features/compliance/CompliancePage.jsx';
import NoticesPage from './features/notices/NoticesPage.jsx';
import NotificationsPage from './features/notices/NotificationsPage.jsx';
import SearchPage from './features/search/SearchPage.jsx';
import SuppliersPage from './features/suppliers/SuppliersPage.jsx';
import NewSupplierPage from './features/suppliers/NewSupplierPage.jsx';
import SupplierDetailPage from './features/suppliers/SupplierDetailPage.jsx';
import MaterialsPage from './features/materials/MaterialsPage.jsx';
import NewMaterialPage from './features/materials/NewMaterialPage.jsx';
import MaterialDetailPage from './features/materials/MaterialDetailPage.jsx';
import MaterialSetupPage from './features/materials/MaterialSetupPage.jsx';
import OrdersPage from './features/orders/OrdersPage.jsx';
import OrderEditPage from './features/orders/OrderEditPage.jsx';
import OrderEmailPage from './features/orders/OrderEmailPage.jsx';
import OrderPricesPage from './features/orders/OrderPricesPage.jsx';
import DeliveriesPage from './features/orders/DeliveriesPage.jsx';
import DeliveryPage from './features/orders/DeliveryPage.jsx';
import OrderDetailPage from './features/orders/OrderDetailPage.jsx';
import EmailSettingsPage from './features/mail/EmailSettingsPage.jsx';
import EmailCallbackPage from './features/mail/EmailCallbackPage.jsx';
import InvitationMessagesPage from './features/admin/InvitationMessagesPage.jsx';

const TENANT_ROLES = ['owner', 'office_admin', 'supervisor', 'employee', 'client'];
const STAFF_ADMINS = ['owner', 'office_admin'];
const ORDER_ROLES = ['owner', 'office_admin', 'supervisor'];
const ADMIN = ['platform_admin'];

const only = (roles, element) => <RequireAuth roles={roles}>{element}</RequireAuth>;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/admin-login" element={<GuestOnly><AdminLoginPage /></GuestOnly>} />
      <Route path="/change-password" element={<ChangePasswordPage />} />

      {/* Every signed-in screen sits inside the app shell (menu, tab bar, sidebar) */}
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/admin" element={only(ADMIN, <AdminDashboard />)} />
        <Route path="/admin/tenants" element={only(ADMIN, <TenantsPage />)} />
        <Route path="/admin/tenants/new" element={only(ADMIN, <NewTenantPage />)} />
        <Route path="/admin/tenants/:id" element={only(ADMIN, <TenantDetailPage />)} />
        <Route path="/admin/trades" element={only(ADMIN, <TradesPage />)} />
        <Route path="/admin/invitation-messages" element={only(ADMIN, <InvitationMessagesPage />)} />
        <Route path="/invitation" element={only([...ADMIN, ...STAFF_ADMINS], <InvitationPage />)} />

        <Route path="/" element={only(TENANT_ROLES, <HomePage />)} />
        <Route path="/projects" element={only(STAFF_ADMINS, <ProjectsPage />)} />
        <Route path="/projects/map" element={only(TENANT_ROLES, <ProjectsMapPage />)} />
        <Route path="/projects/new" element={only(STAFF_ADMINS, <NewProjectPage />)} />
        <Route path="/projects/:id" element={only(TENANT_ROLES, <ProjectDetailPage />)} />
        <Route path="/clients" element={only(STAFF_ADMINS, <ClientsPage />)} />
        <Route path="/clients/new" element={only(STAFF_ADMINS, <NewClientPage />)} />
        <Route path="/clients/:id" element={only(STAFF_ADMINS, <ClientDetailPage />)} />
        <Route path="/suppliers" element={only(STAFF_ADMINS, <SuppliersPage />)} />
        <Route path="/suppliers/new" element={only(STAFF_ADMINS, <NewSupplierPage />)} />
        <Route path="/suppliers/:id" element={only(STAFF_ADMINS, <SupplierDetailPage />)} />
        <Route path="/materials" element={only(STAFF_ADMINS, <MaterialsPage />)} />
        <Route path="/materials/new" element={only(STAFF_ADMINS, <NewMaterialPage />)} />
        <Route path="/materials/setup" element={only(STAFF_ADMINS, <MaterialSetupPage />)} />
        <Route path="/materials/:id" element={only(STAFF_ADMINS, <MaterialDetailPage />)} />
        <Route path="/settings/email" element={only(ORDER_ROLES, <EmailSettingsPage />)} />
        <Route path="/settings/email/callback" element={only(ORDER_ROLES, <EmailCallbackPage />)} />
        <Route path="/orders" element={only(ORDER_ROLES, <OrdersPage />)} />
        <Route path="/orders/new" element={only(ORDER_ROLES, <OrderEditPage />)} />
        <Route path="/orders/:id" element={only(ORDER_ROLES, <OrderDetailPage />)} />
        <Route path="/orders/:id/email" element={only(ORDER_ROLES, <OrderEmailPage />)} />
        <Route path="/orders/:id/prices" element={only(ORDER_ROLES, <OrderPricesPage />)} />
        <Route path="/orders/:id/delivery" element={only(ORDER_ROLES, <DeliveryPage />)} />
        <Route path="/deliveries" element={only(ORDER_ROLES, <DeliveriesPage />)} />
        <Route path="/orders/:id/edit" element={only(ORDER_ROLES, <OrderEditPage />)} />
        <Route path="/users" element={only(STAFF_ADMINS, <StaffListPage />)} />
        <Route path="/users/new" element={only(STAFF_ADMINS, <NewStaffPage />)} />
        <Route path="/users/:id" element={only(STAFF_ADMINS, <StaffDetailPage />)} />
        <Route path="/stages" element={only(['supervisor'], <MyProjectsPage title="Stages" hint="Choose a site to update its stages and jobs." />)} />
        <Route path="/progress" element={only(['client'], <MyProjectsPage title="Progress" hint="Choose a project to see its progress." />)} />
        <Route path="/photos" element={only(['supervisor', 'client'], <MyProjectsPage title="Photos" hint="Choose a project to see its photos." tab="photos" />)} />
        <Route path="/documents" element={only(['owner', 'office_admin', 'supervisor', 'client'], <MyProjectsPage title="Documents" hint="Choose a project to see its documents." tab="documents" />)} />
        <Route path="/notices" element={only(TENANT_ROLES, <NoticesPage />)} />
        <Route path="/notifications" element={only(TENANT_ROLES, <NotificationsPage />)} />
        <Route path="/search" element={only(TENANT_ROLES, <SearchPage />)} />
        <Route path="/compliance" element={only(STAFF_ADMINS, <CompliancePage />)} />
        <Route path="/activity" element={only(['owner'], <ActivityLogPage />)} />
        <Route path="/profile" element={<ProfilePage />} />

        <Route path="/p/:slug" element={<PreviewPage />} />
        <Route path="/not-allowed" element={<NotAllowedPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
