-- 037: Pay runs with tax and super for people on payroll (F6, F10)
-- The ATO's tables for income tax: tax = a * weekly pay - b, with the row where the pay is below "below".
-- A new year is a new set of rows with its own first day, so older pay runs keep the table of their own day.
CREATE TABLE tax_scales (
  effective_from date NOT NULL,
  -- threshold: claims the tax-free threshold; no_threshold: claims it at another job; no_tfn: gave no tax file number
  scale          text NOT NULL CHECK (scale IN ('threshold', 'no_threshold', 'no_tfn')),
  below          numeric        NOT NULL DEFAULT 'infinity', -- infinity: the highest row
  a              numeric(6, 4) NOT NULL CHECK (a >= 0 AND a < 1),
  b              numeric(10, 4) NOT NULL DEFAULT 0 CHECK (b >= 0),
  PRIMARY KEY (effective_from, scale, below)
);
-- Source: ATO, Taxation Administration (Withholding Schedules) Instrument, LI 2026/18, for payments from 1 July 2026
INSERT INTO tax_scales (effective_from, scale, below, a, b) VALUES
  ('2026-07-01', 'threshold', 362, 0, 0),
  ('2026-07-01', 'threshold', 538, 0.1500, 54.3462),
  ('2026-07-01', 'threshold', 673, 0.2500, 108.2135),
  ('2026-07-01', 'threshold', 721, 0.1700, 54.3473),
  ('2026-07-01', 'threshold', 865, 0.1790, 60.8377),
  ('2026-07-01', 'threshold', 1282, 0.3227, 185.1935),
  ('2026-07-01', 'threshold', 2596, 0.3200, 181.7319),
  ('2026-07-01', 'threshold', 3653, 0.3900, 363.4627),
  ('2026-07-01', 'threshold', 'infinity', 0.4700, 655.7704),
  ('2026-07-01', 'no_threshold', 188, 0.1500, 0.1500),
  ('2026-07-01', 'no_threshold', 371, 0.2084, 11.0185),
  ('2026-07-01', 'no_threshold', 515, 0.1790, 0.1066),
  ('2026-07-01', 'no_threshold', 932, 0.3227, 74.1674),
  ('2026-07-01', 'no_threshold', 2246, 0.3200, 71.6508),
  ('2026-07-01', 'no_threshold', 3303, 0.3900, 228.8816),
  ('2026-07-01', 'no_threshold', 'infinity', 0.4700, 493.1893),
  ('2026-07-01', 'no_tfn', 'infinity', 0.4700, 0);

-- What the person answered on their TFN declaration. The number itself is never stored.
ALTER TABLE employee_records
  ADD COLUMN tax_scale text CHECK (tax_scale IN ('threshold', 'no_threshold', 'no_tfn')),
  ADD COLUMN extra_tax integer NOT NULL DEFAULT 0 CHECK (extra_tax BETWEEN 0 AND 5000); -- whole dollars a week, when they ask for it

CREATE TABLE pay_runs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenants (id),
  run_number     integer NOT NULL CHECK (run_number > 0),
  first_day      date NOT NULL CHECK (extract(isodow FROM first_day) = 1),
  weeks          smallint NOT NULL CHECK (weeks IN (1, 2)),
  last_day       date GENERATED ALWAYS AS (first_day + weeks * 7 - 1) STORED,
  pay_on         date NOT NULL,
  include_claims boolean NOT NULL DEFAULT false, -- also pay back approved expense claims (F12)
  -- A draft is worked out again each time it is opened. A finalised run is fixed in payslips.
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalised')),
  finalised_at   timestamptz,
  finalised_by   uuid REFERENCES users (id),
  created_by     uuid NOT NULL REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, run_number),
  CONSTRAINT pay_runs_finalised_ck CHECK (num_nonnulls(finalised_at, finalised_by) = CASE WHEN status = 'finalised' THEN 2 ELSE 0 END)
);
CREATE INDEX pay_runs_period_idx ON pay_runs (tenant_id, first_day);
CREATE TRIGGER pay_runs_updated_at BEFORE UPDATE ON pay_runs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Typed in by the office: an allowance, a bonus, overtime or back pay
CREATE TABLE pay_extras (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  pay_run_id uuid NOT NULL,
  user_id    uuid NOT NULL,
  label      text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 80),
  amount     numeric(10, 2) NOT NULL CHECK (amount > 0),
  with_super boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, pay_run_id) REFERENCES pay_runs (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id)
);
CREATE INDEX pay_extras_run_idx ON pay_extras (pay_run_id);

CREATE TABLE payslips (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  pay_run_id    uuid NOT NULL,
  user_id       uuid NOT NULL,
  -- Fixed on the day the run was finalised, even if a name, rate or setting changes later
  worker_name   text NOT NULL,
  employer_name text NOT NULL,
  employer_abn  char(11),
  tax_scale     text NOT NULL,
  gross         numeric(12, 2) NOT NULL CHECK (gross >= 0),
  tax           numeric(12, 2) NOT NULL CHECK (tax >= 0 AND tax <= gross),
  reimbursed    numeric(12, 2) NOT NULL DEFAULT 0 CHECK (reimbursed >= 0),
  net           numeric(12, 2) NOT NULL,
  super_rate    numeric(4, 2) NOT NULL,
  super_amount  numeric(12, 2) NOT NULL CHECK (super_amount >= 0), -- on top of the pay, goes to the fund
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (pay_run_id, user_id),
  FOREIGN KEY (tenant_id, pay_run_id) REFERENCES pay_runs (tenant_id, id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  CONSTRAINT payslips_net_ck CHECK (net = gross - tax + reimbursed)
);
CREATE INDEX payslips_user_idx ON payslips (tenant_id, user_id);

CREATE TABLE payslip_lines (
  payslip_id  uuid NOT NULL REFERENCES payslips (id) ON DELETE CASCADE,
  sort_order  integer NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('hours', 'annual', 'personal', 'extra', 'claim')),
  label       text NOT NULL,
  minutes     integer CHECK (minutes > 0),
  hourly_rate numeric(8, 2),
  amount      numeric(12, 2) NOT NULL,
  PRIMARY KEY (payslip_id, sort_order)
);

-- The same stamp as on a worker's invoice: hours, leave and claims point at the one payslip that paid them
ALTER TABLE time_entries
  ADD COLUMN payslip_id uuid,
  ADD CONSTRAINT time_entries_payslip_fk FOREIGN KEY (tenant_id, payslip_id) REFERENCES payslips (tenant_id, id),
  ADD CONSTRAINT time_entries_payslip_ck CHECK (payslip_id IS NULL OR (approved_at IS NOT NULL AND worker_invoice_id IS NULL));
ALTER TABLE leave_days
  ADD COLUMN payslip_id uuid,
  ADD CONSTRAINT leave_days_payslip_fk FOREIGN KEY (tenant_id, payslip_id) REFERENCES payslips (tenant_id, id);
ALTER TABLE expense_claims
  ADD COLUMN payslip_id uuid,
  ADD CONSTRAINT expense_claims_payslip_fk FOREIGN KEY (tenant_id, payslip_id) REFERENCES payslips (tenant_id, id),
  ADD CONSTRAINT expense_claims_payslip_ck CHECK (payslip_id IS NULL OR status = 'paid');
CREATE INDEX time_entries_payslip_idx ON time_entries (payslip_id) WHERE payslip_id IS NOT NULL;
CREATE INDEX leave_days_payslip_idx ON leave_days (payslip_id) WHERE payslip_id IS NOT NULL;
CREATE INDEX expense_claims_payslip_idx ON expense_claims (payslip_id) WHERE payslip_id IS NOT NULL;
