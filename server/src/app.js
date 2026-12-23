// Builds the Express app. index.js starts it; tests import it directly.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { env } from './config/env.js';
import healthRoutes from './modules/health/health.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import tradeRoutes from './modules/trades/trades.routes.js';
import userRoutes from './modules/users/users.routes.js';
import leaveRoutes from './modules/leave/leave.routes.js';
import rosterRoutes from './modules/roster/roster.routes.js';
import timesheetRoutes from './modules/timeEntries/timesheets.routes.js';
import timeEntryRoutes from './modules/timeEntries/timeEntries.routes.js';
import employeeRoutes from './modules/employees/employees.routes.js';
import clientRoutes from './modules/clients/clients.routes.js';
import { projectRoutes, stageRoutes, jobRoutes } from './modules/projects/projects.routes.js';
import { projectFileRoutes, fileRoutes } from './modules/files/files.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';
import complianceRoutes from './modules/compliance/compliance.routes.js';
import { projectSpecRoutes, specItemRoutes, templateRoutes, specTemplateRoutes } from './modules/specs/specs.routes.js';
import { noticeRoutes, notificationRoutes } from './modules/notices/notices.routes.js';
import searchRoutes from './modules/search/search.routes.js';
import supplierRoutes from './modules/suppliers/suppliers.routes.js';
import { materialRoutes, materialCategoryRoutes, itemTypeRoutes } from './modules/materials/materials.routes.js';
import orderRoutes from './modules/orders/orders.routes.js';
import { categoryRoutes, claimRoutes } from './modules/expenses/expenses.routes.js';
import payRunRoutes from './modules/payRuns/payRuns.routes.js';
import payslipRoutes from './modules/payslips/payslips.routes.js';
import messageRoutes from './modules/messages/messages.routes.js';
import workerInvoiceRoutes from './modules/workerInvoices/workerInvoices.routes.js';
import invoiceRoutes from './modules/invoices/invoices.routes.js';
import reportRoutes from './modules/reports/reports.routes.js';
import variationRoutes from './modules/variations/variations.routes.js';
import quoteRoutes, { clientQuoteRoutes } from './modules/quotes/quotes.routes.js';
import budgetRoutes from './modules/budgets/budgets.routes.js';
import costCodeRoutes from './modules/costCodes/costCodes.routes.js';
import mailRoutes from './modules/mail/mail.routes.js';
import profileRoutes from './modules/profile/profile.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

export const app = express();

app.set('trust proxy', 1); // Render sits in front of the API
app.use(helmet());
app.use(cors({ origin: env.corsOrigin }));
app.use(compression()); // lists shrink to about a tenth; photos and PDFs are already compressed
app.use(express.json({ limit: '100kb' }));

app.use('/api/health', healthRoutes);

// Version 1 of the API. Personal data is never cached by browsers or proxies.
const v1 = express.Router();
v1.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
v1.use('/auth', authRoutes);
v1.use('/admin', adminRoutes);
v1.use('/trade-categories', tradeRoutes);
v1.use('/users', userRoutes);
v1.use('/employees', employeeRoutes);
v1.use('/time-entries', timeEntryRoutes);
v1.use('/timesheets', timesheetRoutes);
v1.use('/roster', rosterRoutes);
v1.use('/leave', leaveRoutes);
v1.use('/clients', clientRoutes);
v1.use('/projects', projectFileRoutes);
v1.use('/projects', projectSpecRoutes);
v1.use('/projects', budgetRoutes);
v1.use('/projects', projectRoutes);
v1.use('/files', fileRoutes);
v1.use('/spec-items', specItemRoutes);
v1.use('/stage-templates', templateRoutes);
v1.use('/spec-templates', specTemplateRoutes);
v1.use('/stages', stageRoutes);
v1.use('/jobs', jobRoutes);
v1.use('/dashboard', dashboardRoutes);
v1.use('/me', profileRoutes);
v1.use('/audit', auditRoutes);
v1.use('/compliance', complianceRoutes);
v1.use('/notices', noticeRoutes);
v1.use('/notifications', notificationRoutes);
v1.use('/search', searchRoutes);
v1.use('/suppliers', supplierRoutes);
v1.use('/materials', materialRoutes);
v1.use('/material-categories', materialCategoryRoutes);
v1.use('/item-types', itemTypeRoutes);
v1.use('/orders', orderRoutes);
v1.use('/quotes', quoteRoutes);
v1.use('/client-quotes', clientQuoteRoutes);
v1.use('/variations', variationRoutes);
v1.use('/invoices', invoiceRoutes);
v1.use('/worker-invoices', workerInvoiceRoutes);
v1.use('/pay-runs', payRunRoutes);
v1.use('/payslips', payslipRoutes);
v1.use('/messages', messageRoutes);
v1.use('/expense-claims', claimRoutes);
v1.use('/expense-categories', categoryRoutes);
v1.use('/reports', reportRoutes);
v1.use('/cost-codes', costCodeRoutes);
v1.use('/mail-connections', mailRoutes);
app.use('/api/v1', v1);

app.use('/api', notFound);
app.use(errorHandler);
