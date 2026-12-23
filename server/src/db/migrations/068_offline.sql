-- 068: Work without internet (K4). The phone keeps what a person did and sends it later, sometimes twice,
-- because it cannot know if the first try arrived. A request id lets the API recognise the second one.
ALTER TABLE time_entries
  ADD COLUMN in_request_id  uuid,
  ADD COLUMN out_request_id uuid,
  -- When a time that was recorded without internet reached us. Null = it came straight away.
  ADD COLUMN in_sent_at     timestamptz,
  ADD COLUMN out_sent_at    timestamptz;
CREATE UNIQUE INDEX time_entries_in_request_uq ON time_entries (tenant_id, user_id, in_request_id) WHERE in_request_id IS NOT NULL;
CREATE UNIQUE INDEX time_entries_out_request_uq ON time_entries (tenant_id, user_id, out_request_id) WHERE out_request_id IS NOT NULL;

-- The request that saved the delivery last. It is also the version: a phone says which one it replaces.
ALTER TABLE orders ADD COLUMN delivery_request_id uuid;
