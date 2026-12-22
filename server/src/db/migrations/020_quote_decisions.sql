-- 020: Sending a quote and the client's answer (B2, B3)
ALTER TABLE quotes
  ADD COLUMN sent_at        timestamptz,
  ADD COLUMN decided_at     timestamptz,
  ADD COLUMN decline_reason text CHECK (char_length(decline_reason) <= 1000);

-- Rows from before this step have no date yet: fill it in first, or the rules below would refuse them
UPDATE quotes SET sent_at = updated_at WHERE status <> 'draft';
UPDATE quotes SET decided_at = updated_at WHERE status IN ('accepted', 'declined');

ALTER TABLE quotes
  ADD CONSTRAINT quotes_sent_ck CHECK (status = 'draft' OR sent_at IS NOT NULL),
  ADD CONSTRAINT quotes_decided_ck CHECK ((status IN ('accepted', 'declined')) = (decided_at IS NOT NULL));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem',
  'order_reply', 'order_reminder', 'order_overdue', 'mailbox_expired', 'quote'));
