-- 027: Employee records and pay rates (3.1, 3.2, 3.3, F8)
-- TFN or ABN stays on the membership. This table holds what only the employer sees.
-- A person without a row simply has nothing filled in yet, so existing staff need no change.
CREATE TABLE employee_records (
  tenant_id        uuid NOT NULL,
  user_id          uuid NOT NULL,
  job_title        text CHECK (char_length(job_title) BETWEEN 2 AND 80),
  started_on       date,
  employment_basis text CHECK (employment_basis IN ('full_time', 'part_time', 'casual')),
  job_ready        boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id)
);
CREATE TRIGGER employee_records_updated_at BEFORE UPDATE ON employee_records FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One row per rate and the day it starts, like tax_settings. A pay rise is a new row,
-- so hours worked before it still find the old rate.
CREATE TABLE pay_rates (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  user_id        uuid NOT NULL,
  hourly_rate    numeric(8, 2) NOT NULL CHECK (hourly_rate > 0),
  effective_from date NOT NULL,
  created_by     uuid REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id, effective_from),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id)
);
