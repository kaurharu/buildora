-- 049: Ratings of subcontractors (H5): stars for quality, timeliness and communication, per job.
-- Each finished job can get one rating of the main contractor and one of the client.
CREATE TABLE ratings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL, -- the main contractor
  sub_tenant_id   uuid NOT NULL REFERENCES tenants (id), -- who is rated
  work_package_id uuid NOT NULL,
  side            text NOT NULL CHECK (side IN ('builder', 'client')),
  rated_by        uuid NOT NULL REFERENCES users (id),
  quality         smallint NOT NULL CHECK (quality BETWEEN 1 AND 5),
  timeliness      smallint NOT NULL CHECK (timeliness BETWEEN 1 AND 5),
  communication   smallint NOT NULL CHECK (communication BETWEEN 1 AND 5),
  comment         text CHECK (char_length(comment) BETWEEN 1 AND 1000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (work_package_id, side),
  FOREIGN KEY (tenant_id, work_package_id) REFERENCES work_packages (tenant_id, id)
);
CREATE INDEX ratings_sub_idx ON ratings (sub_tenant_id, created_at);
CREATE TRIGGER ratings_updated_at BEFORE UPDATE ON ratings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
