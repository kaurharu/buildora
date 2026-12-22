-- 024: The answer to a variation (D2, D4)
-- approved: by the client, or by the builder when the client agreed outside the app
-- declined: by the client. rejected: by the builder, always with a reason
ALTER TABLE variations DROP CONSTRAINT variations_status_check, DROP CONSTRAINT variations_priced_ck;
ALTER TABLE variations
  ADD COLUMN decided_at      timestamptz,
  ADD COLUMN decided_by      uuid REFERENCES users (id),
  ADD COLUMN decision_reason text CHECK (char_length(decision_reason) <= 1000),
  ADD COLUMN new_end_date    date, -- the project's end date once this change was approved
  ADD CONSTRAINT variations_status_check CHECK (status IN ('requested', 'priced', 'approved', 'rejected', 'declined')),
  ADD CONSTRAINT variations_priced_ck CHECK (
    status IN ('requested', 'rejected') OR num_nulls(cost_amount, markup_pct, gst_rate, extra_days, priced_at) = 0),
  ADD CONSTRAINT variations_decided_ck CHECK (
    (status IN ('approved', 'rejected', 'declined')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL)),
  ADD CONSTRAINT variations_rejected_ck CHECK (status <> 'rejected' OR decision_reason IS NOT NULL),
  ADD CONSTRAINT variations_end_date_ck CHECK ((status = 'approved') = (new_end_date IS NOT NULL));
