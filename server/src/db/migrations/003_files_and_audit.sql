-- 003: Stage 2 file records and audit log (System Design section 8, SRS 7.1 K3)

-- One row per stored file. The file itself lives in Supabase Storage at storage_path.
CREATE TABLE files (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants (id),
  -- What the file belongs to: a project, a person (licence, document) or the business
  entity_type       text NOT NULL CHECK (entity_type IN ('project', 'user', 'tenant')),
  entity_id         uuid NOT NULL,
  -- Set for project files so scope checks are one simple lookup
  project_id        uuid,
  stage_id          uuid,
  kind              text NOT NULL CHECK (kind IN ('photo', 'document')),
  category          text,
  caption           text CHECK (char_length(caption) <= 500),
  storage_path      text NOT NULL UNIQUE,
  original_name     text NOT NULL,
  mime_type         text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf')),
  size_bytes        integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  share_with_client boolean NOT NULL DEFAULT false,
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready')),
  uploaded_by       uuid NOT NULL REFERENCES users (id),
  deleted_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, stage_id) REFERENCES stages (tenant_id, id) ON DELETE SET NULL (stage_id),
  CHECK (entity_type <> 'project' OR project_id = entity_id),
  CHECK (stage_id IS NULL OR project_id IS NOT NULL)
);
CREATE INDEX files_tenant_entity_idx ON files (tenant_id, entity_type, entity_id) WHERE deleted_at IS NULL;
CREATE INDEX files_project_stage_idx ON files (project_id, stage_id) WHERE deleted_at IS NULL;
CREATE TRIGGER files_updated_at BEFORE UPDATE ON files FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Append-only history of who created, changed or deleted which record, with before and after values
CREATE TABLE audit_log (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     uuid REFERENCES tenants (id),
  actor_user_id uuid REFERENCES users (id),
  action        text NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  entity_type   text NOT NULL,
  entity_id     uuid NOT NULL,
  summary       text,
  before_data   jsonb,
  after_data    jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_tenant_time_idx ON audit_log (tenant_id, created_at DESC);
CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id);

-- The database itself refuses to change or remove a log entry
CREATE OR REPLACE FUNCTION audit_log_is_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: entries cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_is_append_only();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_is_append_only();
