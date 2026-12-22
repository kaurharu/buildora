-- 021: An accepted quote becomes a project (1.19, B3)
ALTER TABLE quotes
  ADD COLUMN stage_template_id uuid, -- the stages the new project starts with
  ADD COLUMN project_id        uuid, -- the project it became
  ADD CONSTRAINT quotes_template_fk FOREIGN KEY (tenant_id, stage_template_id)
    REFERENCES stage_templates (tenant_id, id) ON DELETE SET NULL (stage_template_id),
  ADD CONSTRAINT quotes_project_fk FOREIGN KEY (tenant_id, project_id)
    REFERENCES projects (tenant_id, id) ON DELETE SET NULL (project_id),
  ADD CONSTRAINT quotes_project_ck CHECK (project_id IS NULL OR status = 'accepted');
CREATE INDEX quotes_project_idx ON quotes (tenant_id, project_id);
