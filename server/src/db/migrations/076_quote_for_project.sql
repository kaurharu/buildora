-- 076: A quote can be for a project that exists already, or for new work.
ALTER TABLE quotes
  -- The project it was written for. Empty: new work, and accepting it creates the project.
  -- project_id stays what it was: the project it ended up in after the client accepted.
  ADD COLUMN for_project_id  uuid,
  ADD COLUMN own_dates       boolean NOT NULL DEFAULT false, -- false: the dates follow the project until the quote is sent
  ADD COLUMN replaces_budget boolean NOT NULL DEFAULT false, -- false: extra work, added to the budget the project has
  -- When that project is deleted, the quote goes on as one for new work. It has the address and dates already.
  ADD CONSTRAINT quotes_for_project_fk FOREIGN KEY (tenant_id, for_project_id)
    REFERENCES projects (tenant_id, id) ON DELETE SET NULL (for_project_id);
CREATE INDEX quotes_for_project_idx ON quotes (tenant_id, for_project_id);
