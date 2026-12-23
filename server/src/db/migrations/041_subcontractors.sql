-- 041: Contractor directory and each contractor's own list of subcontractors (CT-06, CT-09, 5.1)

-- Where a business works from, for the directory. Its full address stays private.
ALTER TABLE tenants
  ADD COLUMN suburb text CHECK (char_length(suburb) <= 80),
  ADD COLUMN state  text CHECK (state IN ('NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'));

-- How the main contractor sees another contractor. It never changes that contractor's own account.
CREATE TABLE tenant_subcontractors (
  main_tenant_id uuid NOT NULL REFERENCES tenants (id),
  sub_tenant_id  uuid NOT NULL REFERENCES tenants (id),
  -- expired: hidden from the list and not available for new work, while the history stays
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired')),
  expired_reason text CHECK (char_length(expired_reason) <= 500),
  notes          text CHECK (char_length(notes) <= 2000),
  created_by     uuid REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (main_tenant_id, sub_tenant_id),
  CHECK (main_tenant_id <> sub_tenant_id),
  CHECK (status = 'expired' OR expired_reason IS NULL)
);
CREATE INDEX tenant_subcontractors_sub_idx ON tenant_subcontractors (sub_tenant_id);
CREATE TRIGGER tenant_subcontractors_updated_at BEFORE UPDATE ON tenant_subcontractors FOR EACH ROW EXECUTE FUNCTION set_updated_at();
