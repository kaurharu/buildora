-- 055: Safety records are kept (I5). The API has no way to delete them, and now the database refuses it too.
CREATE FUNCTION whs_record_is_kept() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Safety records cannot be deleted';
END $$;
CREATE TRIGGER incidents_kept BEFORE DELETE ON incidents FOR EACH ROW EXECUTE FUNCTION whs_record_is_kept();
CREATE TRIGGER induction_records_kept BEFORE DELETE ON induction_records FOR EACH ROW EXECUTE FUNCTION whs_record_is_kept();
CREATE TRIGGER toolbox_talks_kept BEFORE DELETE ON toolbox_talks FOR EACH ROW WHEN (OLD.finished_at IS NOT NULL) EXECUTE FUNCTION whs_record_is_kept();
CREATE TRIGGER swms_revisions_kept BEFORE DELETE ON swms_revisions FOR EACH ROW WHEN (OLD.status <> 'draft') EXECUTE FUNCTION whs_record_is_kept();
CREATE TRIGGER swms_signatures_kept BEFORE DELETE ON swms_signatures FOR EACH ROW EXECUTE FUNCTION whs_record_is_kept();

-- Which SWMS was ever used on a project. swms_projects only knows the ones in use now.
CREATE TABLE swms_project_history (
  swms_id       uuid NOT NULL REFERENCES swms (id) ON DELETE CASCADE,
  project_id    uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  first_used_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, swms_id)
);
INSERT INTO swms_project_history (swms_id, project_id, first_used_at)
  SELECT sp.swms_id, sp.project_id, s.created_at FROM swms_projects sp JOIN swms s ON s.id = sp.swms_id;
CREATE FUNCTION remember_swms_project() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO swms_project_history (swms_id, project_id) VALUES (NEW.swms_id, NEW.project_id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER swms_projects_remember AFTER INSERT ON swms_projects FOR EACH ROW EXECUTE FUNCTION remember_swms_project();
