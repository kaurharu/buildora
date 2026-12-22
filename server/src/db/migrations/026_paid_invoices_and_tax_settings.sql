-- 026: Paid and cancelled invoices (K1), and tax rates kept as settings (K2)
ALTER TABLE invoices
  ADD COLUMN paid_on       date,
  ADD COLUMN cancelled_on  date,
  ADD COLUMN cancel_reason text CHECK (char_length(cancel_reason) BETWEEN 3 AND 500);
ALTER TABLE invoices DROP CONSTRAINT invoices_status_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_status_check CHECK (status IN ('draft', 'issued', 'paid', 'cancelled'));
ALTER TABLE invoices ADD CONSTRAINT invoices_paid_ck CHECK ((status = 'paid') = (paid_on IS NOT NULL) AND paid_on >= issued_on);
-- A cancelled invoice is kept with its number and the reason, so the numbers have no gap
ALTER TABLE invoices ADD CONSTRAINT invoices_cancelled_ck CHECK (num_nonnulls(cancelled_on, cancel_reason) = CASE WHEN status = 'cancelled' THEN 2 ELSE 0 END);

-- One row per value and the day it starts. A change is a new row, so older documents still find the value of their own day.
CREATE TABLE tax_settings (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key            text NOT NULL CHECK (key IN ('gst_rate', 'super_rate', 'no_abn_rate', 'no_abn_threshold')),
  value          numeric(10, 2) NOT NULL CHECK (value >= 0),
  effective_from date NOT NULL,
  created_by     uuid REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key, effective_from),
  CONSTRAINT tax_settings_percent_ck CHECK (key = 'no_abn_threshold' OR value < 100)
);
-- The ATO's published values, checked in December 2026
INSERT INTO tax_settings (key, value, effective_from) VALUES
  ('gst_rate', 10, '2000-07-01'),
  ('super_rate', 11.5, '2024-07-01'),
  ('super_rate', 12, '2025-07-01'),
  ('no_abn_rate', 47, '2017-07-01'),
  ('no_abn_threshold', 75, '2017-07-01');

-- The value on a given day
CREATE FUNCTION tax_setting(setting text, on_date date) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT value FROM tax_settings WHERE key = setting AND effective_from <= on_date ORDER BY effective_from DESC LIMIT 1
$$;
