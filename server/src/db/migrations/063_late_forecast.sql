-- 063: Early warning when a project gets too slow (C4). What the office was last told, so it is not told again every day.
ALTER TABLE projects
  ADD COLUMN late_told_finish date,                      -- the finish day in the last warning; empty: nobody was warned
  ADD COLUMN stalled_told     boolean NOT NULL DEFAULT false; -- told that no job was finished for 4 weeks

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem', 'order_reply', 'order_reminder', 'order_overdue',
  'mailbox_expired', 'quote', 'variation', 'invoice', 'hours', 'roster', 'leave', 'pay',
  'expense', 'message', 'payroll_reminder', 'subcontractor', 'work_package', 'compliance', 'progress_claim', 'defect',
  'rating', 'safety', 'equipment', 'forecast'));
