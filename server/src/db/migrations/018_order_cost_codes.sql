-- 018: Which budget heading an order belongs to (E9, 2.21). Empty is allowed: older orders have none yet.
ALTER TABLE orders
  ADD COLUMN cost_code_id uuid,
  ADD CONSTRAINT orders_cost_code_fk FOREIGN KEY (tenant_id, cost_code_id) REFERENCES cost_codes (tenant_id, id);
CREATE INDEX orders_cost_code_idx ON orders (tenant_id, cost_code_id);
