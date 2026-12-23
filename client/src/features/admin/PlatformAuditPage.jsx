// What the Platform Admins changed: contractors, plans, trades, tax rates and templates
import ActivityLogPage from '../activity/ActivityLogPage.jsx';

const TYPES = [['', 'Everything'], ['tenant', 'Contractors'], ['plan', 'Plans'], ['trade', 'Trades'], ['tax_setting', 'Tax rates'], ['invitation_template', 'Invitation messages'], ['pdf_template', 'Brochure templates']];

export default function PlatformAuditPage() {
  return <ActivityLogPage url="/api/v1/admin/audit" title="Platform audit" types={TYPES}
    intro="Every change to the platform, newest first. What a contractor does inside their own business is private and not shown here." />;
}
