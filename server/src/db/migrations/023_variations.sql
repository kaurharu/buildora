-- 023: Variations (1.13, D1, D3): a change to the agreed work, with its cost and time impact
ALTER TABLE tenants ADD COLUMN last_variation_number integer NOT NULL DEFAULT 0;

CREATE TABLE variations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenants (id),
  project_id       uuid NOT NULL,
  variation_number integer NOT NULL CHECK (variation_number > 0),
  title            text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  description      text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 2000),
  status           text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'priced')),
  -- Filled in by the builder. Cost, markup and cost code are for the business only.
  cost_amount      numeric(12, 2) CHECK (cost_amount >= 0),
  markup_pct       numeric(4, 1) CHECK (markup_pct BETWEEN 0 AND 200),
  price_amount     numeric(12, 2) GENERATED ALWAYS AS (round(cost_amount * (100 + markup_pct) / 100, 2)) STORED,
  gst_rate         numeric(4, 2) CHECK (gst_rate BETWEEN 0 AND 100),
  extra_days       integer CHECK (extra_days BETWEEN 0 AND 365),
  cost_code_id     uuid,
  reply            text CHECK (char_length(reply) <= 2000),
  priced_at        timestamptz,
  created_by       uuid NOT NULL REFERENCES users (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, variation_number),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id),
  CONSTRAINT variations_priced_ck CHECK (
    status <> 'priced' OR num_nulls(cost_amount, markup_pct, gst_rate, extra_days, priced_at) = 0)
);
CREATE INDEX variations_project_idx ON variations (tenant_id, project_id);
CREATE INDEX variations_status_idx ON variations (tenant_id, status);
CREATE TRIGGER variations_updated_at BEFORE UPDATE ON variations FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Photos of a variation belong to it, not to the project's photo tab
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check
  CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order', 'variation'));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem',
  'order_reply', 'order_reminder', 'order_overdue', 'mailbox_expired', 'quote', 'variation'));
