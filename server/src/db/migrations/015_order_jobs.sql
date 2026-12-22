-- 015: Work Buildora does by itself: reply checks, one reminder, overdue alerts (E5, E6, E7)
ALTER TABLE orders
  ADD COLUMN reminder_on        date,        -- the day to remind a supplier who has not answered; empty = no reminder
  ADD COLUMN reminded_at        timestamptz,
  ADD COLUMN overdue_alerted_at timestamptz; -- so each late delivery is announced once

-- The jobs look at open orders of every business, which are few next to all the finished ones
CREATE INDEX orders_open_idx ON orders (emails_checked_at) WHERE status IN ('sent', 'replied', 'confirmed', 'dispatched');

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem',
  'order_reply', 'order_reminder', 'order_overdue', 'mailbox_expired'));
