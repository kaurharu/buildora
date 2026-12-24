// What the full data export contains (K7): one CSV file per entry. t is the table itself, $1 is the business.
// tests/export.test.js fails when a new table is in neither list, so nothing can be forgotten.
const own = (table, where = '') => [table, `SELECT t.* FROM ${table} t WHERE t.tenant_id = $1${where && ` AND ${where}`}`];
const child = (table, parent, key) => [table, `SELECT t.* FROM ${table} t JOIN ${parent} p ON p.id = t.${key} WHERE p.tenant_id = $1`];

export const EXPORTED = [
  ['business', `SELECT business_name, abn, acn, business_address, suburb, state, gst_registered, health_green_gap, health_yellow_gap, sub_requirements, created_at FROM tenants WHERE id = $1`],
  ['business_trades', `SELECT c.id, c.name FROM tenant_trades tt JOIN trade_categories c ON c.id = tt.trade_category_id WHERE tt.tenant_id = $1`],
  // Everyone with a login: staff and clients. Never the password, and no home address, which only the person sees.
  ['people', `SELECT u.id, u.full_name, u.preferred_name, u.email, u.phone, m.role, m.employee_type, m.status, m.business_name, m.abn, m.acn, m.business_address, m.gst_registered, m.created_at
                FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = $1
              UNION ALL SELECT u.id, c.full_name, NULL, u.email, c.phone, 'client', NULL, c.status, NULL, NULL, NULL, NULL, NULL, c.created_at
                FROM client_profiles c JOIN users u ON u.id = c.user_id WHERE c.tenant_id = $1`],
  // The app shows these contacts of staff to the owner, but not those of clients
  ['emergency_contacts', `SELECT c.* FROM emergency_contacts c JOIN memberships m ON m.user_id = c.user_id WHERE m.tenant_id = $1`],
  own('client_profiles'), own('employee_records'), own('pay_rates'), own('user_licences'), own('person_documents'),
  own('projects'), own('project_assignments'), own('stages'), own('stage_links'), own('jobs'), own('project_spec_items'), own('project_brochures'), own('marketing_profiles'),
  own('stage_templates'), own('stage_template_items'), own('spec_templates'), own('spec_template_items'),
  own('files'),
  own('suppliers'), own('material_categories'), own('item_types'), own('materials'), own('material_prices'), own('orders'), own('order_items'), own('order_emails'),
  own('cost_codes'), own('project_budgets'), own('budget_lines'), own('quotes'), own('quote_lines'), own('variations'), own('invoices'), own('invoice_lines'),
  own('roster_shifts'), own('time_entries'), own('leave_requests'), own('leave_days'), own('pay_runs'), child('payslips', 'pay_runs', 'pay_run_id'), own('pay_extras'),
  ['payslip_lines', 'SELECT t.* FROM payslip_lines t JOIN payslips p ON p.id = t.payslip_id WHERE p.tenant_id = $1'],
  own('worker_invoices'), own('worker_invoice_lines'), own('expense_categories'),
  own('expense_claims', `t.status <> 'draft'`), // only the worker sees a draft
  own('payment_events'),
  ['subcontractors', `SELECT s.id, s.business_name, s.abn, t.status, t.notes, t.created_at FROM tenant_subcontractors t JOIN tenants s ON s.id = t.sub_tenant_id WHERE t.main_tenant_id = $1`],
  own('work_packages'), own('progress_claims'), own('job_expenses', `t.status NOT IN ('draft', 'ready')`), own('ratings'), // the subcontractor alone sees its drafts
  own('defects'), child('defect_events', 'defects', 'defect_id'),
  // The jobs this business does for others: only what it sees on its own screen
  ['jobs_for_others', `SELECT w.id, m.business_name AS contractor, w.scope, w.starts_on, w.ends_on, w.agreed_price, w.retention_pct, w.status, w.accepted_at, w.completed_at
                         FROM work_packages w JOIN tenants m ON m.id = w.tenant_id WHERE w.sub_tenant_id = $1 AND w.status IN ('sent', 'accepted', 'working', 'complete')`],
  ['jobs_for_others_claims', 'SELECT t.* FROM progress_claims t WHERE t.sub_tenant_id = $1'],
  ['jobs_for_others_expenses', 'SELECT t.* FROM job_expenses t WHERE t.sub_tenant_id = $1'],
  own('swms'), own('swms_projects'), child('swms_project_history', 'swms', 'swms_id'), own('swms_revisions'), child('swms_signatures', 'swms_revisions', 'revision_id'),
  own('toolbox_talks'), child('toolbox_attendees', 'toolbox_talks', 'talk_id'),
  own('incidents'), child('incident_actions', 'incidents', 'incident_id'), child('incident_witnesses', 'incidents', 'incident_id'), own('site_inductions'), own('induction_records'),
  own('assets'), own('asset_bookings'), own('asset_checkouts'), own('asset_checks'), child('asset_check_log', 'asset_checks', 'check_id'), own('hires'),
  own('diary_entries'), own('calendar_events'), own('notices'), own('staff_messages'),
  ['enquiries', `SELECT e.id, f.business_name AS from_business, o.business_name AS to_business, e.subject, e.place, e.needed_from, e.closed_at, e.created_at
                   FROM enquiries e JOIN tenants f ON f.id = e.from_tenant_id JOIN tenants o ON o.id = e.to_tenant_id WHERE $1 IN (e.from_tenant_id, e.to_tenant_id)`],
  ['enquiry_messages', `SELECT t.id, t.enquiry_id, b.business_name AS from_business, t.body, t.created_at
                          FROM enquiry_messages t JOIN enquiries e ON e.id = t.enquiry_id JOIN tenants b ON b.id = t.tenant_id WHERE $1 IN (e.from_tenant_id, e.to_tenant_id)`],
  own('audit_log'),
];

// The tables above whose file has another name
export const RENAMED = ['tenants', 'tenant_trades', 'users', 'memberships', 'tenant_subcontractors', 'trade_categories'];
export const NOT_EXPORTED = [
  'help_manual', 'mail_connections', 'mail_connect_attempts', 'push_subscriptions', 'team_invitations', // keys and codes
  'notifications', 'message_reads', 'compliance_alerts', 'induction_alerts', 'payroll_reminders', // what was already read or sent
  'invitation_templates', 'pdf_templates', 'plans', 'tax_scales', 'tax_settings', 'job_roles', 'schema_migrations', // belong to Buildora, not to one business
];
// Columns that mean nothing outside Buildora
export const HIDDEN_COLUMNS = ['tenant_id', 'storage_path', 'provider_message_id', 'provider_thread_id', 'mailbox_user_id', 'rfc_message_id', 'in_request_id', 'out_request_id', 'delivery_request_id', 'link_code_hash', 'link_expires_at', 'link_attempts'];
