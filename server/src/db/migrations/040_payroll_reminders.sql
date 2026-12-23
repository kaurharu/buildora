-- 040: Payroll reminders (F9): timesheets to check, a pay run that is due, and super that has to reach the funds
ALTER TABLE pay_runs
  ADD COLUMN super_paid_on date,
  ADD CONSTRAINT pay_runs_super_ck CHECK (super_paid_on IS NULL OR status = 'finalised');

-- One row per reminder that was given, so each is given once, however often the job runs
CREATE TABLE payroll_reminders (
  tenant_id  uuid NOT NULL REFERENCES tenants (id),
  kind       text NOT NULL CHECK (kind IN ('timesheets', 'pay_run', 'super_due', 'super_late')),
  about      text NOT NULL, -- the first day of the week or period, or the id of the pay run
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, kind, about)
);
