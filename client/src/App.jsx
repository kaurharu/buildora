import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ForClient, GuestOnly, RequireAuth } from './auth/guards.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import AppShell from './layout/AppShell.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ClientLoginPage from './pages/ClientLoginPage.jsx';
import AdminLoginPage from './pages/AdminLoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import NotAllowedPage from './pages/NotAllowedPage.jsx';
import HomePage from './pages/HomePage.jsx';

// Signing in and Home come with the first download. Every other screen is its own small file,
// downloaded the first time someone opens it.
const MyProjectsPage = lazy(() => import('./pages/MyProjectsPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const StaffListPage = lazy(() => import('./features/staff/StaffListPage.jsx'));
const NewStaffPage = lazy(() => import('./features/staff/NewStaffPage.jsx'));
const StaffDetailPage = lazy(() => import('./features/staff/StaffDetailPage.jsx'));
const ClockPage = lazy(() => import('./features/time/ClockPage.jsx'));
const CrewPage = lazy(() => import('./features/time/CrewPage.jsx'));
const TimesheetsPage = lazy(() => import('./features/time/TimesheetsPage.jsx'));
const PersonTimesheetPage = lazy(() => import('./features/time/PersonTimesheetPage.jsx'));
const RosterPage = lazy(() => import('./features/roster/RosterPage.jsx'));
const LeavePage = lazy(() => import('./features/leave/LeavePage.jsx'));
const EmployeesPage = lazy(() => import('./features/employees/EmployeesPage.jsx'));
const EmployeePage = lazy(() => import('./features/employees/EmployeePage.jsx'));
const ClientsPage = lazy(() => import('./features/clients/ClientsPage.jsx'));
const NewClientPage = lazy(() => import('./features/clients/NewClientPage.jsx'));
const ClientDetailPage = lazy(() => import('./features/clients/ClientDetailPage.jsx'));
const ProjectsPage = lazy(() => import('./features/projects/ProjectsPage.jsx'));
const NewProjectPage = lazy(() => import('./features/projects/NewProjectPage.jsx'));
const ProjectDetailPage = lazy(() => import('./features/projects/ProjectDetailPage.jsx'));
const ProjectsMapPage = lazy(() => import('./features/map/ProjectsMapPage.jsx'));
const InvitationPage = lazy(() => import('./features/invitation/InvitationPage.jsx'));
const AdminDashboard = lazy(() => import('./features/admin/AdminDashboard.jsx'));
const TenantsPage = lazy(() => import('./features/admin/TenantsPage.jsx'));
const NewTenantPage = lazy(() => import('./features/admin/NewTenantPage.jsx'));
const TenantDetailPage = lazy(() => import('./features/admin/TenantDetailPage.jsx'));
const TradesPage = lazy(() => import('./features/admin/TradesPage.jsx'));
const ActivityLogPage = lazy(() => import('./features/activity/ActivityLogPage.jsx'));
const CompliancePage = lazy(() => import('./features/compliance/CompliancePage.jsx'));
const NoticesPage = lazy(() => import('./features/notices/NoticesPage.jsx'));
const NotificationsPage = lazy(() => import('./features/notices/NotificationsPage.jsx'));
const SearchPage = lazy(() => import('./features/search/SearchPage.jsx'));
const SuppliersPage = lazy(() => import('./features/suppliers/SuppliersPage.jsx'));
const NewSupplierPage = lazy(() => import('./features/suppliers/NewSupplierPage.jsx'));
const SupplierDetailPage = lazy(() => import('./features/suppliers/SupplierDetailPage.jsx'));
const AssetsPage = lazy(() => import('./features/assets/AssetsPage.jsx'));
const NewAssetPage = lazy(() => import('./features/assets/NewAssetPage.jsx'));
const AssetPlanPage = lazy(() => import('./features/assets/AssetPlanPage.jsx'));
const DiaryPage = lazy(() => import('./features/diary/DiaryPage.jsx'));
const DiaryFormPage = lazy(() => import('./features/diary/DiaryFormPage.jsx'));
const DiaryEntryPage = lazy(() => import('./features/diary/DiaryEntryPage.jsx'));
const TimelinePage = lazy(() => import('./features/schedule/TimelinePage.jsx'));
const CalendarPage = lazy(() => import('./features/calendar/CalendarPage.jsx'));
const EventPage = lazy(() => import('./features/calendar/EventPage.jsx'));
const HiresPage = lazy(() => import('./features/hires/HiresPage.jsx'));
const HireFormPage = lazy(() => import('./features/hires/HireFormPage.jsx'));
const HireEmailPage = lazy(() => import('./features/hires/HireEmailPage.jsx'));
const HirePage = lazy(() => import('./features/hires/HirePage.jsx'));
const EquipmentPage = lazy(() => import('./features/assets/EquipmentPage.jsx'));
const CheckoutPage = lazy(() => import('./features/assets/CheckoutPage.jsx'));
const ChecksPage = lazy(() => import('./features/assets/ChecksPage.jsx'));
const CheckPage = lazy(() => import('./features/assets/CheckPage.jsx'));
const AssetPage = lazy(() => import('./features/assets/AssetPage.jsx'));
const SubcontractorsPage = lazy(() => import('./features/subcontractors/SubcontractorsPage.jsx'));
const SubcontractorPage = lazy(() => import('./features/subcontractors/SubcontractorPage.jsx'));
const RequirementsPage = lazy(() => import('./features/subcontractors/RequirementsPage.jsx'));
const DocumentRequestPage = lazy(() => import('./features/subcontractors/DocumentRequestPage.jsx'));
const InvitePage = lazy(() => import('./features/subcontractors/InvitePage.jsx'));
const NewPackagePage = lazy(() => import('./features/workPackages/NewPackagePage.jsx'));
const PackagePage = lazy(() => import('./features/workPackages/PackagePage.jsx'));
const JobsForOthersPage = lazy(() => import('./features/workPackages/JobsForOthersPage.jsx'));
const JobForOtherPage = lazy(() => import('./features/workPackages/JobForOtherPage.jsx'));
const NewProgressClaimPage = lazy(() => import('./features/progressClaims/NewProgressClaimPage.jsx'));
const ProgressClaimPage = lazy(() => import('./features/progressClaims/ProgressClaimPage.jsx'));
const RateSubcontractorsPage = lazy(() => import('./features/ratings/RateSubcontractorsPage.jsx'));
const RatingsPage = lazy(() => import('./features/ratings/RatingsPage.jsx'));
const WhsPage = lazy(() => import('./features/whs/WhsPage.jsx'));
const TalksPage = lazy(() => import('./features/whs/TalksPage.jsx'));
const TalkFormPage = lazy(() => import('./features/whs/TalkFormPage.jsx'));
const TalkPage = lazy(() => import('./features/whs/TalkPage.jsx'));
const IncidentsPage = lazy(() => import('./features/whs/IncidentsPage.jsx'));
const IncidentFormPage = lazy(() => import('./features/whs/IncidentFormPage.jsx'));
const IncidentPage = lazy(() => import('./features/whs/IncidentPage.jsx'));
const InductionsPage = lazy(() => import('./features/whs/InductionsPage.jsx'));
const InductionFormPage = lazy(() => import('./features/whs/InductionFormPage.jsx'));
const InductionPage = lazy(() => import('./features/whs/InductionPage.jsx'));
const InductionRecordPage = lazy(() => import('./features/whs/InductionRecordPage.jsx'));
const WorkingWithPage = lazy(() => import('./features/workspaces/WorkingWithPage.jsx'));
const ResetPasswordPage = lazy(() => import('./features/admin/ResetPasswordPage.jsx'));
const WhsRecordsPage = lazy(() => import('./features/whs/WhsRecordsPage.jsx'));
const WhsProjectPage = lazy(() => import('./features/whs/WhsProjectPage.jsx'));
const SwmsListPage = lazy(() => import('./features/whs/SwmsListPage.jsx'));
const SwmsPage = lazy(() => import('./features/whs/SwmsPage.jsx'));
const SwmsFormPage = lazy(() => import('./features/whs/SwmsFormPage.jsx'));
const SwmsRevisionPage = lazy(() => import('./features/whs/SwmsRevisionPage.jsx'));
const DefectFormPage = lazy(() => import('./features/defects/DefectFormPage.jsx'));
const DefectPage = lazy(() => import('./features/defects/DefectPage.jsx'));
const JobExpenseFormPage = lazy(() => import('./features/jobExpenses/JobExpenseFormPage.jsx'));
const JobExpensePage = lazy(() => import('./features/jobExpenses/JobExpensePage.jsx'));
const MaterialsPage = lazy(() => import('./features/materials/MaterialsPage.jsx'));
const NewMaterialPage = lazy(() => import('./features/materials/NewMaterialPage.jsx'));
const MaterialDetailPage = lazy(() => import('./features/materials/MaterialDetailPage.jsx'));
const MaterialSetupPage = lazy(() => import('./features/materials/MaterialSetupPage.jsx'));
const OrdersPage = lazy(() => import('./features/orders/OrdersPage.jsx'));
const OrderEditPage = lazy(() => import('./features/orders/OrderEditPage.jsx'));
const OrderEmailPage = lazy(() => import('./features/orders/OrderEmailPage.jsx'));
const OrderPricesPage = lazy(() => import('./features/orders/OrderPricesPage.jsx'));
const DeliveriesPage = lazy(() => import('./features/orders/DeliveriesPage.jsx'));
const DeliveryPage = lazy(() => import('./features/orders/DeliveryPage.jsx'));
const OrderDetailPage = lazy(() => import('./features/orders/OrderDetailPage.jsx'));
const ClientQuotesPage = lazy(() => import('./features/quotes/ClientQuotesPage.jsx'));
const ClientQuotePage = lazy(() => import('./features/quotes/ClientQuotePage.jsx'));
const MyExpensesPage = lazy(() => import('./features/expenses/MyExpensesPage.jsx'));
const ClaimFormPage = lazy(() => import('./features/expenses/ClaimFormPage.jsx'));
const ClaimPage = lazy(() => import('./features/expenses/ClaimPage.jsx'));
const ExpenseCategoriesPage = lazy(() => import('./features/expenses/ExpenseCategoriesPage.jsx'));
const MyInvoicesPage = lazy(() => import('./features/payments/MyInvoicesPage.jsx'));
const PayrollPage = lazy(() => import('./features/payroll/PayrollPage.jsx'));
const PayRunPage = lazy(() => import('./features/payroll/PayRunPage.jsx'));
const MyPayslipsPage = lazy(() => import('./features/payslips/MyPayslipsPage.jsx'));
const PayslipPage = lazy(() => import('./features/payslips/PayslipPage.jsx'));
const MessagesPage = lazy(() => import('./features/messages/MessagesPage.jsx'));
const ConversationPage = lazy(() => import('./features/messages/ConversationPage.jsx'));
const PaymentsPage = lazy(() => import('./features/payments/PaymentsPage.jsx'));
const WorkerInvoicePage = lazy(() => import('./features/payments/WorkerInvoicePage.jsx'));
const InvoicesPage = lazy(() => import('./features/invoices/InvoicesPage.jsx'));
const InvoiceEditPage = lazy(() => import('./features/invoices/InvoiceEditPage.jsx'));
const InvoicePage = lazy(() => import('./features/invoices/InvoicePage.jsx'));
const VariationsPage = lazy(() => import('./features/variations/VariationsPage.jsx'));
const NewVariationPage = lazy(() => import('./features/variations/NewVariationPage.jsx'));
const VariationPage = lazy(() => import('./features/variations/VariationPage.jsx'));
const QuotesPage = lazy(() => import('./features/quotes/QuotesPage.jsx'));
const QuoteEditPage = lazy(() => import('./features/quotes/QuoteEditPage.jsx'));
const QuoteDetailPage = lazy(() => import('./features/quotes/QuoteDetailPage.jsx'));
const ReportsPage = lazy(() => import('./features/reports/ReportsPage.jsx'));
const BudgetsPage = lazy(() => import('./features/budgets/BudgetsPage.jsx'));
const BudgetEditPage = lazy(() => import('./features/budgets/BudgetEditPage.jsx'));
const CostCodesPage = lazy(() => import('./features/costCodes/CostCodesPage.jsx'));
const EmailSettingsPage = lazy(() => import('./features/mail/EmailSettingsPage.jsx'));
const EmailCallbackPage = lazy(() => import('./features/mail/EmailCallbackPage.jsx'));
const PdfTemplatesPage = lazy(() => import('./features/admin/PdfTemplatesPage.jsx'));
const MarketingPage = lazy(() => import('./features/marketing/MarketingPage.jsx'));
const EnquiriesPage = lazy(() => import('./features/enquiries/EnquiriesPage.jsx'));
const NewEnquiryPage = lazy(() => import('./features/enquiries/NewEnquiryPage.jsx'));
const EnquiryPage = lazy(() => import('./features/enquiries/EnquiryPage.jsx'));
const UnsentPage = lazy(() => import('./pages/UnsentPage.jsx'));
const ExportPage = lazy(() => import('./features/settings/ExportPage.jsx'));
const HelpPage = lazy(() => import('./features/help/HelpPage.jsx'));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage.jsx'));
const MyDocumentsPage = lazy(() => import('./features/documents/MyDocumentsPage.jsx'));
const PlansPage = lazy(() => import('./features/admin/PlansPage.jsx'));
const PlatformAuditPage = lazy(() => import('./features/admin/PlatformAuditPage.jsx'));
const PortfolioPage = lazy(() => import('./features/marketing/PortfolioPage.jsx'));
const BrochurePage = lazy(() => import('./features/marketing/BrochurePage.jsx'));
const TaxSettingsPage = lazy(() => import('./features/admin/TaxSettingsPage.jsx'));
const InvitationMessagesPage = lazy(() => import('./features/admin/InvitationMessagesPage.jsx'));
const TENANT_ROLES = ['owner', 'office_admin', 'supervisor', 'employee', 'client'];
const STAFF_ADMINS = ['owner', 'office_admin'];
const ORDER_ROLES = ['owner', 'office_admin', 'supervisor'];
const ADMIN = ['platform_admin'];
const TEAM = ['owner', 'office_admin', 'supervisor', 'employee'];

const only = (roles, element) => <RequireAuth roles={roles}>{element}</RequireAuth>;

function Screens() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly roles={TEAM}><LoginPage /></GuestOnly>} />
      <Route path="/client-login" element={<GuestOnly roles={['client']}><ClientLoginPage /></GuestOnly>} />
      <Route path="/admin-login" element={<GuestOnly roles={ADMIN}><AdminLoginPage /></GuestOnly>} />
      <Route path="/change-password" element={<ChangePasswordPage />} />

      {/* Every signed-in screen sits inside the app shell (menu, tab bar, sidebar) */}
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/admin" element={only(ADMIN, <AdminDashboard />)} />
        <Route path="/admin/tenants" element={only(ADMIN, <TenantsPage />)} />
        <Route path="/admin/tenants/new" element={only(ADMIN, <NewTenantPage />)} />
        <Route path="/admin/tenants/:id" element={only(ADMIN, <TenantDetailPage />)} />
        <Route path="/admin/trades" element={only(ADMIN, <TradesPage />)} />
        <Route path="/admin/pdf-templates" element={only(ADMIN, <PdfTemplatesPage />)} />
        <Route path="/marketing" element={only(STAFF_ADMINS, <MarketingPage />)} />
        <Route path="/enquiries" element={only(STAFF_ADMINS, <EnquiriesPage />)} />
        <Route path="/enquiries/new/:contractorId" element={only(STAFF_ADMINS, <NewEnquiryPage />)} />
        <Route path="/enquiries/:id" element={only(STAFF_ADMINS, <EnquiryPage />)} />
        <Route path="/marketing/portfolio" element={only(STAFF_ADMINS, <PortfolioPage />)} />
        <Route path="/marketing/:projectId" element={only(STAFF_ADMINS, <BrochurePage />)} />
        <Route path="/admin/plans" element={only(ADMIN, <PlansPage />)} />
        <Route path="/admin/audit" element={only(ADMIN, <PlatformAuditPage />)} />
        <Route path="/settings" element={only(STAFF_ADMINS, <SettingsPage />)} />
        <Route path="/settings/export" element={only(['owner'], <ExportPage />)} />
        <Route path="/my-documents" element={only(['employee', 'supervisor'], <MyDocumentsPage />)} />
        <Route path="/admin/tax-rates" element={only(ADMIN, <TaxSettingsPage />)} />
        <Route path="/admin/invitation-messages" element={only(ADMIN, <InvitationMessagesPage />)} />
        <Route path="/admin/reset-password" element={only(ADMIN, <ResetPasswordPage />)} />
        <Route path="/working-with" element={only(TENANT_ROLES, <WorkingWithPage />)} />
        <Route path="/invitation" element={only([...ADMIN, ...STAFF_ADMINS], <InvitationPage />)} />

        <Route path="/" element={only(TENANT_ROLES, <HomePage />)} />
        <Route path="/projects" element={only(STAFF_ADMINS, <ProjectsPage />)} />
        <Route path="/projects/map" element={only(TENANT_ROLES, <ProjectsMapPage />)} />
        <Route path="/projects/new" element={only(STAFF_ADMINS, <NewProjectPage />)} />
        <Route path="/projects/:id" element={only(TENANT_ROLES, <ProjectDetailPage />)} />
        <Route path="/unsent" element={<UnsentPage />} />
        <Route path="/clock" element={only(['employee', 'supervisor'], <ClockPage />)} />
        <Route path="/timesheets" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <TimesheetsPage />)} />
        <Route path="/timesheets/:userId" element={only(STAFF_ADMINS, <PersonTimesheetPage />)} />
        <Route path="/roster" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <RosterPage />)} />
        <Route path="/leave" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <LeavePage />)} />
        <Route path="/crew" element={only(['supervisor'], <CrewPage />)} />
        <Route path="/employees" element={only(STAFF_ADMINS, <EmployeesPage />)} />
        <Route path="/employees/:id" element={only(STAFF_ADMINS, <EmployeePage />)} />
        <Route path="/clients" element={only(STAFF_ADMINS, <ClientsPage />)} />
        <Route path="/clients/new" element={only(STAFF_ADMINS, <NewClientPage />)} />
        <Route path="/clients/:id" element={only(STAFF_ADMINS, <ClientDetailPage />)} />
        <Route path="/suppliers" element={only(STAFF_ADMINS, <SuppliersPage />)} />
        <Route path="/suppliers/new" element={only(STAFF_ADMINS, <NewSupplierPage />)} />
        <Route path="/suppliers/:id" element={only(STAFF_ADMINS, <SupplierDetailPage />)} />
        <Route path="/assets" element={only(STAFF_ADMINS, <AssetsPage />)} />
        <Route path="/assets/new" element={only(STAFF_ADMINS, <NewAssetPage />)} />
        <Route path="/projects/:id/timeline" element={only(ORDER_ROLES, <TimelinePage />)} />
        <Route path="/diary" element={only(ORDER_ROLES, <DiaryPage />)} />
        <Route path="/diary/new" element={only(ORDER_ROLES, <DiaryFormPage />)} />
        <Route path="/diary/:id" element={only(ORDER_ROLES, <DiaryEntryPage />)} />
        <Route path="/diary/:id/edit" element={only(ORDER_ROLES, <DiaryFormPage />)} />
        <Route path="/calendar" element={only(STAFF_ADMINS, <CalendarPage />)} />
        <Route path="/calendar/new" element={only(STAFF_ADMINS, <EventPage />)} />
        <Route path="/calendar/events/:id" element={only(STAFF_ADMINS, <EventPage />)} />
        <Route path="/hires" element={only(STAFF_ADMINS, <HiresPage />)} />
        <Route path="/hires/new" element={only(STAFF_ADMINS, <HireFormPage />)} />
        <Route path="/hires/:id" element={only(STAFF_ADMINS, <HirePage />)} />
        <Route path="/hires/:id/edit" element={only(STAFF_ADMINS, <HireFormPage />)} />
        <Route path="/hires/:id/email" element={only(STAFF_ADMINS, <HireEmailPage />)} />
        <Route path="/equipment" element={only(ORDER_ROLES, <EquipmentPage />)} />
        <Route path="/equipment/:id" element={only(ORDER_ROLES, <CheckoutPage />)} />
        <Route path="/assets/checks" element={only(STAFF_ADMINS, <ChecksPage />)} />
        <Route path="/asset-checks/:id" element={only(STAFF_ADMINS, <CheckPage />)} />
        <Route path="/assets/plan" element={only(STAFF_ADMINS, <AssetPlanPage />)} />
        <Route path="/assets/:id" element={only(STAFF_ADMINS, <AssetPage />)} />
        <Route path="/subcontractors" element={only(STAFF_ADMINS, <SubcontractorsPage />)} />
        <Route path="/subcontractors/invite" element={only(STAFF_ADMINS, <InvitePage />)} />
        <Route path="/subcontractors/requirements" element={only(STAFF_ADMINS, <RequirementsPage />)} />
        <Route path="/document-requests/:id" element={only(STAFF_ADMINS, <DocumentRequestPage />)} />
        <Route path="/subcontractors/:id" element={only(STAFF_ADMINS, <SubcontractorPage />)} />
        <Route path="/projects/:id/subcontractors/new" element={only(STAFF_ADMINS, <NewPackagePage />)} />
        <Route path="/work-packages/:id" element={only(STAFF_ADMINS, <PackagePage />)} />
        <Route path="/jobs-for-others" element={only(STAFF_ADMINS, <JobsForOthersPage />)} />
        <Route path="/jobs-for-others/:id" element={only(STAFF_ADMINS, <JobForOtherPage />)} />
        <Route path="/jobs-for-others/:id/claim" element={only(STAFF_ADMINS, <NewProgressClaimPage />)} />
        <Route path="/progress-claims/:id" element={only(STAFF_ADMINS, <ProgressClaimPage />)} />
        <Route path="/jobs-for-others/:jobId/expenses/new" element={only(STAFF_ADMINS, <JobExpenseFormPage />)} />
        <Route path="/projects/:projectId/defects/new" element={only(ORDER_ROLES, <DefectFormPage />)} />
        <Route path="/ratings" element={only(STAFF_ADMINS, <RatingsPage />)} />
        <Route path="/rate-subcontractors" element={only(['client'], <RateSubcontractorsPage />)} />
        <Route path="/whs" element={only(STAFF_ADMINS, <WhsPage />)} />
        <Route path="/swms" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <SwmsListPage />)} />
        <Route path="/swms/new" element={only(STAFF_ADMINS, <SwmsFormPage />)} />
        <Route path="/swms/revisions/:id" element={only(STAFF_ADMINS, <SwmsRevisionPage />)} />
        <Route path="/swms/:id" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <SwmsPage />)} />
        <Route path="/swms/:id/edit" element={only(STAFF_ADMINS, <SwmsFormPage />)} />
        <Route path="/toolbox-talks" element={only(ORDER_ROLES, <TalksPage />)} />
        <Route path="/toolbox-talks/new" element={only(ORDER_ROLES, <TalkFormPage />)} />
        <Route path="/toolbox-talks/:id" element={only(ORDER_ROLES, <TalkPage />)} />
        <Route path="/toolbox-talks/:id/edit" element={only(ORDER_ROLES, <TalkFormPage />)} />
        <Route path="/incidents" element={only(ORDER_ROLES, <IncidentsPage />)} />
        <Route path="/incidents/new" element={only(ORDER_ROLES, <IncidentFormPage />)} />
        <Route path="/incidents/:id" element={only(ORDER_ROLES, <IncidentPage />)} />
        <Route path="/incidents/:id/edit" element={only(ORDER_ROLES, <IncidentFormPage />)} />
        <Route path="/inductions" element={only([...ORDER_ROLES, 'employee'], <InductionsPage />)} />
        <Route path="/inductions/records/:id" element={only([...ORDER_ROLES, 'employee'], <InductionRecordPage />)} />
        <Route path="/inductions/:projectId" element={only([...ORDER_ROLES, 'employee'], <InductionPage />)} />
        <Route path="/inductions/:projectId/edit" element={only(STAFF_ADMINS, <InductionFormPage />)} />
        <Route path="/whs/records" element={only(STAFF_ADMINS, <WhsRecordsPage />)} />
        <Route path="/whs/records/:projectId" element={only(STAFF_ADMINS, <WhsProjectPage />)} />
        <Route path="/defects/:id" element={only(ORDER_ROLES, <DefectPage />)} />
        <Route path="/defects/:id/edit" element={only(ORDER_ROLES, <DefectFormPage />)} />
        <Route path="/job-expenses/:id" element={only(STAFF_ADMINS, <JobExpensePage />)} />
        <Route path="/job-expenses/:id/edit" element={only(STAFF_ADMINS, <JobExpenseFormPage />)} />
        <Route path="/materials" element={only(STAFF_ADMINS, <MaterialsPage />)} />
        <Route path="/materials/new" element={only(STAFF_ADMINS, <NewMaterialPage />)} />
        <Route path="/materials/setup" element={only(STAFF_ADMINS, <MaterialSetupPage />)} />
        <Route path="/materials/:id" element={only(STAFF_ADMINS, <MaterialDetailPage />)} />
        <Route path="/settings/email" element={only(ORDER_ROLES, <EmailSettingsPage />)} />
        <Route path="/settings/email/callback" element={only(ORDER_ROLES, <EmailCallbackPage />)} />
        <Route path="/quotes" element={only([...STAFF_ADMINS, 'client'], <ForClient client={<ClientQuotesPage />} others={<QuotesPage />} />)} />
        <Route path="/quotes/new" element={only(STAFF_ADMINS, <QuoteEditPage />)} />
        <Route path="/quotes/:id" element={only([...STAFF_ADMINS, 'client'], <ForClient client={<ClientQuotePage />} others={<QuoteDetailPage />} />)} />
        <Route path="/quotes/:id/edit" element={only(STAFF_ADMINS, <QuoteEditPage />)} />
        <Route path="/variations" element={only([...STAFF_ADMINS, 'client'], <VariationsPage />)} />
        <Route path="/variations/new" element={only([...STAFF_ADMINS, 'client'], <NewVariationPage />)} />
        <Route path="/variations/:id" element={only([...STAFF_ADMINS, 'client'], <VariationPage />)} />
        <Route path="/my-expenses" element={only(['employee', 'supervisor'], <MyExpensesPage />)} />
        <Route path="/expense-claims/new" element={only(['employee', 'supervisor'], <ClaimFormPage />)} />
        <Route path="/expense-claims/:id" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <ClaimPage />)} />
        <Route path="/expense-claims/:id/edit" element={only(['employee', 'supervisor'], <ClaimFormPage />)} />
        <Route path="/expense-categories" element={only(STAFF_ADMINS, <ExpenseCategoriesPage />)} />
        <Route path="/my-invoices" element={only(['employee'], <MyInvoicesPage />)} />
        <Route path="/payroll" element={only(STAFF_ADMINS, <PayrollPage />)} />
        <Route path="/payroll/:id" element={only(STAFF_ADMINS, <PayRunPage />)} />
        <Route path="/payslips" element={only(['employee', 'supervisor'], <MyPayslipsPage />)} />
        <Route path="/payslips/:id" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <PayslipPage />)} />
        <Route path="/messages" element={only([...STAFF_ADMINS, 'employee', 'supervisor'], <MessagesPage />)} />
        <Route path="/messages/:id" element={only(STAFF_ADMINS, <ConversationPage />)} />
        <Route path="/payments" element={only(STAFF_ADMINS, <PaymentsPage />)} />
        <Route path="/worker-invoices/:id" element={only([...STAFF_ADMINS, 'employee'], <WorkerInvoicePage />)} />
        <Route path="/invoices" element={only([...STAFF_ADMINS, 'client'], <InvoicesPage />)} />
        <Route path="/invoices/new" element={only(STAFF_ADMINS, <InvoiceEditPage />)} />
        <Route path="/invoices/:id" element={only([...STAFF_ADMINS, 'client'], <InvoicePage />)} />
        <Route path="/invoices/:id/edit" element={only(STAFF_ADMINS, <InvoiceEditPage />)} />
        <Route path="/reports" element={only(STAFF_ADMINS, <ReportsPage />)} />
        <Route path="/budgets" element={only(STAFF_ADMINS, <BudgetsPage />)} />
        <Route path="/projects/:id/budget/edit" element={only(STAFF_ADMINS, <BudgetEditPage />)} />
        <Route path="/cost-codes" element={only(STAFF_ADMINS, <CostCodesPage />)} />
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
        <Route path="/stages" element={only(ORDER_ROLES, <MyProjectsPage key="stages" title="Stages" hint="Choose a project to update its stages and jobs." openOnly />)} />
        <Route path="/progress" element={only(['client'], <MyProjectsPage title="Progress" hint="Choose a project to see its progress." />)} />
        <Route path="/photos" element={only(['supervisor', 'client'], <MyProjectsPage title="Photos" hint="Choose a project to see its photos." tab="photos" />)} />
        <Route path="/documents" element={only(['owner', 'office_admin', 'supervisor', 'client'], <MyProjectsPage title="Documents" hint="Choose a project to see its documents." tab="documents" />)} />
        <Route path="/notices" element={only(TENANT_ROLES, <NoticesPage />)} />
        <Route path="/notifications" element={only(TENANT_ROLES, <NotificationsPage />)} />
        <Route path="/search" element={only(TENANT_ROLES, <SearchPage />)} />
        <Route path="/compliance" element={only(STAFF_ADMINS, <CompliancePage />)} />
        <Route path="/activity" element={only(['owner'], <ActivityLogPage />)} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/profile" element={<ProfilePage />} />

        <Route path="/not-allowed" element={<NotAllowedPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return <Suspense fallback={<LoadingScreen />}><Screens /></Suspense>;
}
