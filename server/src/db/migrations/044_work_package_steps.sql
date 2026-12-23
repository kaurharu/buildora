-- 044: The steps of a subcontractor's job (CR-06).
--   planned > sent > accepted > working > complete
-- sent can go back to planned (taken back) or to declined; accepted and working can become cancelled.
-- The subcontractor's business sees a row only after it was sent, through sub_tenant_id.
ALTER TABLE work_packages
  DROP CONSTRAINT work_packages_status_check,
  ADD CONSTRAINT work_packages_status_check CHECK (status IN (
    'not_assigned', 'in_house', 'planned', 'sent', 'accepted', 'working', 'complete', 'declined', 'cancelled')),
  ADD COLUMN reason       text CHECK (char_length(reason) <= 500), -- why it was declined or cancelled
  ADD COLUMN sent_by      uuid REFERENCES users (id),
  ADD COLUMN sent_at      timestamptz,
  ADD COLUMN accepted_by  uuid REFERENCES users (id),
  ADD COLUMN accepted_at  timestamptz,
  ADD COLUMN completed_at timestamptz,
  -- Nobody can be sent a job without knowing the work and the price
  ADD CONSTRAINT work_packages_terms_ck CHECK (
    status IN ('not_assigned', 'in_house', 'planned') OR (scope IS NOT NULL AND agreed_price IS NOT NULL AND sent_at IS NOT NULL)),
  ADD CONSTRAINT work_packages_accepted_ck CHECK (status NOT IN ('accepted', 'working', 'complete') OR accepted_at IS NOT NULL);
