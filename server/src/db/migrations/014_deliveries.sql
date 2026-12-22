-- 014: What arrived for an order: docket photo, short and damaged items (E8, features 2.19 and 2.22)
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material', 'order'));

ALTER TABLE orders
  ADD COLUMN delivered_on   date,
  ADD COLUMN received_by    uuid REFERENCES users (id),
  ADD COLUMN delivery_notes text CHECK (char_length(delivery_notes) <= 2000),
  ADD COLUMN docket_file_id uuid,
  ADD CONSTRAINT orders_delivered_ck CHECK (status <> 'delivered' OR delivered_on IS NOT NULL),
  ADD CONSTRAINT orders_docket_fk FOREIGN KEY (tenant_id, docket_file_id)
    REFERENCES files (tenant_id, id) ON DELETE SET NULL (docket_file_id);

-- Empty until the delivery is recorded. Damaged items are part of the received ones.
ALTER TABLE order_items
  ADD COLUMN received_quantity numeric(10, 2) CHECK (received_quantity >= 0),
  ADD COLUMN damaged_quantity  numeric(10, 2) NOT NULL DEFAULT 0 CHECK (damaged_quantity >= 0),
  ADD CONSTRAINT order_items_damaged_ck CHECK (damaged_quantity <= coalesce(received_quantity, 0));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('assigned', 'shared_photo', 'shared_document', 'notice', 'delivery_problem'));
