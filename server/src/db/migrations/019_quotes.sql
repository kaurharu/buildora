-- 019: Quotes to clients (1.19, B2). Costs and markup are for the business only; the client sees prices.
ALTER TABLE tenants ADD COLUMN last_quote_number integer NOT NULL DEFAULT 0;

CREATE TABLE quotes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES tenants (id),
  quote_number    integer NOT NULL CHECK (quote_number > 0),
  client_id       uuid NOT NULL,
  -- Becomes the project's name, address and dates when the client accepts (B3)
  title           text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  street          text CHECK (char_length(street) <= 200),
  suburb          text CHECK (char_length(suburb) <= 80),
  state           text CHECK (state IN ('NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT')),
  postcode        text CHECK (postcode ~ '^[0-9]{4}$'),
  start_date      date NOT NULL,
  target_end_date date NOT NULL,
  valid_until     date NOT NULL,
  notes           text CHECK (char_length(notes) <= 2000),
  markup_pct      numeric(4, 1) NOT NULL DEFAULT 0 CHECK (markup_pct BETWEEN 0 AND 200),
  -- Empty while a draft. Fixed when the quote is sent, so a later change of rate never rewrites it
  gst_rate        numeric(4, 2) CHECK (gst_rate BETWEEN 0 AND 100),
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'declined')),
  created_by      uuid REFERENCES users (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, quote_number),
  FOREIGN KEY (client_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  CHECK (target_end_date >= start_date),
  CHECK (status = 'draft' OR gst_rate IS NOT NULL)
);
CREATE INDEX quotes_client_idx ON quotes (tenant_id, client_id);
CREATE INDEX quotes_status_idx ON quotes (tenant_id, status);
CREATE TRIGGER quotes_updated_at BEFORE UPDATE ON quotes FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE quote_lines (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  quote_id     uuid NOT NULL,
  sort_order   integer NOT NULL,
  description  text NOT NULL CHECK (char_length(description) BETWEEN 2 AND 200),
  cost_code_id uuid,
  cost_amount  numeric(12, 2) NOT NULL CHECK (cost_amount > 0),
  UNIQUE (quote_id, sort_order),
  FOREIGN KEY (tenant_id, quote_id) REFERENCES quotes (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id)
);
