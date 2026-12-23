-- 062: The timeline of a project (1.10): when each stage is planned, and which stage waits for which
ALTER TABLE stages
  ADD COLUMN starts_on date,
  ADD COLUMN ends_on   date, -- the stage is still worked on this day
  ADD CONSTRAINT stages_days_ck CHECK (num_nonnulls(starts_on, ends_on) <> 1 AND ends_on >= starts_on);

-- stage_id can only start after after_id has ended. The service keeps both in one project and refuses circles.
CREATE TABLE stage_links (
  tenant_id uuid NOT NULL,
  stage_id  uuid NOT NULL,
  after_id  uuid NOT NULL,
  PRIMARY KEY (stage_id, after_id),
  FOREIGN KEY (tenant_id, stage_id) REFERENCES stages (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, after_id) REFERENCES stages (tenant_id, id) ON DELETE CASCADE,
  CHECK (stage_id <> after_id)
);
CREATE INDEX stage_links_after_idx ON stage_links (after_id);
