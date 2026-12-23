-- 060: Hired equipment (G4; features 4.8 to 4.11). A hire company is a supplier of the business.
CREATE TABLE hires (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  project_id   uuid NOT NULL,
  supplier_id  uuid NOT NULL,
  cost_code_id uuid,
  machine      text NOT NULL CHECK (char_length(machine) BETWEEN 2 AND 120),
  first_day    date NOT NULL,
  last_day     date NOT NULL, -- the last planned day
  notes        text CHECK (char_length(notes) BETWEEN 1 AND 1000),
  -- draft: not asked yet; requested: waiting for a price; quoted: price is known; booked: confirmed, it costs money from here on
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'requested', 'quoted', 'booked', 'returned', 'cancelled')),
  day_rate     numeric(12, 2) CHECK (day_rate >= 0),     -- AUD without GST, for every calendar day
  delivery_fee numeric(12, 2) CHECK (delivery_fee >= 0), -- AUD without GST, there and back
  asked_at     timestamptz,
  asked_email  text CHECK (char_length(asked_email) <= 254), -- empty when asked by phone
  returned_on  date,
  rating       smallint CHECK (rating BETWEEN 1 AND 5),
  rating_note  text CHECK (char_length(rating_note) BETWEEN 1 AND 500),
  told_back_for date, -- the last day the office was already reminded about
  created_by   uuid NOT NULL REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
  FOREIGN KEY (tenant_id, supplier_id) REFERENCES suppliers (tenant_id, id),
  FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id),
  CONSTRAINT hires_days_ck CHECK (last_day >= first_day),
  CONSTRAINT hires_price_ck CHECK (status NOT IN ('quoted', 'booked', 'returned') OR (day_rate IS NOT NULL AND delivery_fee IS NOT NULL)),
  CONSTRAINT hires_returned_ck CHECK ((status = 'returned') = (returned_on IS NOT NULL) AND returned_on >= first_day)
);
CREATE INDEX hires_list_idx ON hires (tenant_id, status, first_day);
CREATE INDEX hires_project_idx ON hires (tenant_id, project_id);
CREATE INDEX hires_supplier_idx ON hires (tenant_id, supplier_id);
CREATE TRIGGER hires_updated_at BEFORE UPDATE ON hires FOR EACH ROW EXECUTE FUNCTION set_updated_at();
