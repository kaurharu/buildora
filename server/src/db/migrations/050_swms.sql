-- 050: SWMS library (I1): safe work method statements per trade, with revisions and sign-off.
CREATE TABLE swms (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants (id),
  trade_category_id uuid NOT NULL REFERENCES trade_categories (id),
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by        uuid NOT NULL REFERENCES users (id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE INDEX swms_tenant_idx ON swms (tenant_id, status);
CREATE TRIGGER swms_updated_at BEFORE UPDATE ON swms FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE swms_revisions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  swms_id      uuid NOT NULL,
  number       int NOT NULL CHECK (number > 0),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'current', 'old')),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  steps        jsonb NOT NULL DEFAULT '[]', -- [{ task, hazards, controls }]
  gear         text CHECK (char_length(gear) BETWEEN 1 AND 500), -- helmets, gloves and so on
  change_note  text CHECK (char_length(change_note) BETWEEN 1 AND 500),
  review_on    date NOT NULL, -- after this day the SWMS has to be looked at again
  published_at timestamptz,
  published_by uuid REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (swms_id, number),
  FOREIGN KEY (tenant_id, swms_id) REFERENCES swms (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT swms_revisions_published_ck CHECK ((status = 'draft') = (published_at IS NULL))
);
-- At most one draft and one current revision of each SWMS
CREATE UNIQUE INDEX swms_one_draft_uq ON swms_revisions (swms_id) WHERE status = 'draft';
CREATE UNIQUE INDEX swms_one_current_uq ON swms_revisions (swms_id) WHERE status = 'current';
CREATE TRIGGER swms_revisions_updated_at BEFORE UPDATE ON swms_revisions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- People signed this exact text, so after publishing only the status can still change
CREATE FUNCTION swms_revision_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' AND (NEW.title, NEW.steps, NEW.gear, NEW.change_note, NEW.review_on, NEW.number, NEW.published_at)
     IS DISTINCT FROM (OLD.title, OLD.steps, OLD.gear, OLD.change_note, OLD.review_on, OLD.number, OLD.published_at) THEN
    RAISE EXCEPTION 'A published SWMS revision cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER swms_revisions_fixed BEFORE UPDATE ON swms_revisions FOR EACH ROW EXECUTE FUNCTION swms_revision_is_fixed();

CREATE TABLE swms_signatures (
  revision_id uuid NOT NULL REFERENCES swms_revisions (id),
  user_id     uuid NOT NULL REFERENCES users (id),
  signed_name text NOT NULL, -- the name on the day of signing
  signed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (revision_id, user_id)
);

-- The projects where a SWMS is used: their workers and supervisors have to sign it
CREATE TABLE swms_projects (
  tenant_id  uuid NOT NULL,
  swms_id    uuid NOT NULL,
  project_id uuid NOT NULL,
  PRIMARY KEY (swms_id, project_id),
  FOREIGN KEY (tenant_id, swms_id) REFERENCES swms (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX swms_projects_project_idx ON swms_projects (project_id);

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation', 'expense_claim', 'job_expense', 'defect', 'defect_fix', 'swms'));

-- A SWMS can be one of the documents that subcontractors need (H1)
ALTER TABLE tenants DROP CONSTRAINT tenants_sub_requirements_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_sub_requirements_check
  CHECK (sub_requirements <@ ARRAY['public_liability', 'licence', 'workers_comp', 'swms']);
