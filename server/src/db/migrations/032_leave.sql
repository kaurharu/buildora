-- 032: Leave requests and balances (F2, 3.6)
CREATE TABLE leave_requests (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  user_id        uuid NOT NULL,
  -- unavailable: an ABN worker has no leave, they only say which days they cannot come
  type           text NOT NULL CHECK (type IN ('annual', 'personal', 'unpaid', 'unavailable')),
  first_day      date NOT NULL,
  last_day       date NOT NULL,
  paid_minutes   integer NOT NULL DEFAULT 0 CHECK (paid_minutes >= 0),
  note           text CHECK (char_length(note) <= 300),
  status         text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'declined', 'cancelled')),
  decided_by     uuid REFERENCES users (id),
  decided_at     timestamptz,
  decline_reason text CHECK (char_length(decline_reason) BETWEEN 3 AND 300),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  CONSTRAINT leave_requests_days_ck CHECK (last_day >= first_day),
  CONSTRAINT leave_requests_paid_ck CHECK ((type IN ('annual', 'personal')) = (paid_minutes > 0)),
  CONSTRAINT leave_requests_declined_ck CHECK ((status = 'declined') = (decline_reason IS NOT NULL))
);
CREATE INDEX leave_requests_user_idx ON leave_requests (tenant_id, user_id, first_day);
CREATE INDEX leave_requests_status_idx ON leave_requests (tenant_id, status, first_day);
CREATE TRIGGER leave_requests_updated_at BEFORE UPDATE ON leave_requests FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Paid leave split over its days, so a pay run finds the hours of its own week
CREATE TABLE leave_days (
  tenant_id  uuid NOT NULL,
  request_id uuid NOT NULL,
  day        date NOT NULL,
  minutes    integer NOT NULL CHECK (minutes >= 0),
  PRIMARY KEY (request_id, day),
  FOREIGN KEY (tenant_id, request_id) REFERENCES leave_requests (tenant_id, id) ON DELETE CASCADE
);

-- What someone had on the morning of a day, typed in by the owner. Everything after that day is counted.
ALTER TABLE employee_records
  ADD COLUMN leave_from             date,
  ADD COLUMN leave_annual_minutes   integer NOT NULL DEFAULT 0,
  ADD COLUMN leave_personal_minutes integer NOT NULL DEFAULT 0;
