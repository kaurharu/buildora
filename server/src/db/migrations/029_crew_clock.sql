-- 029: A supervisor clocks a worker in or out, for example when a phone is flat (3.4)
-- Who did it and why are kept on the entry. Empty means the worker did it with their own phone.
ALTER TABLE time_entries
  ADD COLUMN in_by      uuid REFERENCES users (id),
  ADD COLUMN in_reason  text CHECK (char_length(in_reason) BETWEEN 3 AND 200),
  ADD COLUMN out_by     uuid REFERENCES users (id),
  ADD COLUMN out_reason text CHECK (char_length(out_reason) BETWEEN 3 AND 200),
  ADD CONSTRAINT time_entries_in_by_ck CHECK ((in_by IS NULL) = (in_reason IS NULL)),
  ADD CONSTRAINT time_entries_out_by_ck CHECK ((out_by IS NULL) = (out_reason IS NULL) AND (out_by IS NULL OR clocked_out_at IS NOT NULL));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem',
  'order_reply', 'order_reminder', 'order_overdue', 'mailbox_expired', 'quote', 'variation', 'invoice', 'hours'));
