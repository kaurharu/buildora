-- 009: A picture for each material (E3, CR-08). The picture is a files row like any other upload.
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_entity_type_check;
ALTER TABLE files ADD CONSTRAINT files_entity_type_check CHECK (entity_type IN ('project', 'user', 'tenant', 'licence', 'material'));

ALTER TABLE materials ADD COLUMN picture_file_id uuid;
ALTER TABLE materials ADD CONSTRAINT materials_picture_fk
  FOREIGN KEY (tenant_id, picture_file_id) REFERENCES files (tenant_id, id) ON DELETE SET NULL (picture_file_id);
