-- 045: Compliance gate for subcontractors (H1). The documents themselves stay in user_licences (004), kept by the
-- subcontractor's owner. Another business sees them only after the subcontractor chose to share them.

-- What this business asks of every subcontractor before it gets work
ALTER TABLE tenants
  ADD COLUMN sub_requirements text[] NOT NULL DEFAULT '{public_liability,licence}'
    CHECK (sub_requirements <@ ARRAY['public_liability', 'licence', 'workers_comp']);

ALTER TABLE tenant_subcontractors
  ADD COLUMN docs_asked_at  timestamptz,
  ADD COLUMN docs_shared_at timestamptz, -- set and cleared only by the subcontractor
  ADD COLUMN docs_shared_by uuid REFERENCES users (id);

-- One row per alert that was given, so each is given once, however often the job runs
CREATE TABLE compliance_alerts (
  main_tenant_id uuid NOT NULL,
  sub_tenant_id  uuid NOT NULL,
  requirement    text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('soon', 'expired')),
  expires_on     date NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (main_tenant_id, sub_tenant_id, requirement, kind, expires_on),
  FOREIGN KEY (main_tenant_id, sub_tenant_id) REFERENCES tenant_subcontractors (main_tenant_id, sub_tenant_id)
);
