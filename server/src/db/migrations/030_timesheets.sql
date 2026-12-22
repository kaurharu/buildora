-- 030: Timesheets: the office corrects and approves hours (3.2 to 3.13, F3, F6)
-- Only approved hours are paid or invoiced later. An approved entry cannot change until the approval is undone.
ALTER TABLE time_entries
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approved_by uuid REFERENCES users (id),
  ADD COLUMN edited_by   uuid REFERENCES users (id),
  ADD COLUMN edit_reason text CHECK (char_length(edit_reason) BETWEEN 3 AND 200),
  ADD CONSTRAINT time_entries_approved_ck CHECK ((approved_at IS NULL) = (approved_by IS NULL) AND (approved_at IS NULL OR clocked_out_at IS NOT NULL)),
  ADD CONSTRAINT time_entries_edited_ck CHECK ((edited_by IS NULL) = (edit_reason IS NULL));
CREATE INDEX time_entries_to_approve_idx ON time_entries (tenant_id, work_date) WHERE approved_at IS NULL;
