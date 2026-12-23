-- 042: Inviting a new business as a subcontractor (CT-07, CT-08, FR-PLT-09)
-- tenants.may_invite_subs and the status 'pending' exist since 001. This remembers who sent the invitation.
ALTER TABLE tenants ADD COLUMN invited_by_tenant_id uuid REFERENCES tenants (id);
CREATE INDEX tenants_invited_by_idx ON tenants (invited_by_tenant_id) WHERE invited_by_tenant_id IS NOT NULL;

-- New kinds of notification for Stage 6
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem',
  'order_reply', 'order_reminder', 'order_overdue', 'mailbox_expired', 'quote', 'variation', 'invoice', 'hours',
  'roster', 'leave', 'pay', 'expense', 'message', 'payroll_reminder',
  'subcontractor', 'work_package', 'compliance', 'progress_claim', 'defect', 'rating', 'safety'));
