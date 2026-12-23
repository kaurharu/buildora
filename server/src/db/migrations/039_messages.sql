-- 039: Messages between the office and each person on staff (3.15)
-- One conversation per person. The owner and the Office Admins share it, so nothing depends on who is in today.
-- Messages are a record: they are only added, never changed or deleted.
CREATE TABLE staff_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id  uuid NOT NULL,
  staff_id   uuid NOT NULL, -- whose conversation it is
  author_id  uuid NOT NULL REFERENCES users (id),
  -- note: what was said on the phone or on site, seen only by the office
  kind       text NOT NULL DEFAULT 'message' CHECK (kind IN ('message', 'note')),
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES memberships (user_id, tenant_id),
  CONSTRAINT staff_messages_note_ck CHECK (kind = 'message' OR author_id <> staff_id)
);
CREATE INDEX staff_messages_conversation_idx ON staff_messages (tenant_id, staff_id, id);

-- How far each reader has read. One row instead of a mark on every message.
CREATE TABLE message_reads (
  tenant_id    uuid NOT NULL,
  staff_id     uuid NOT NULL,
  reader_id    uuid NOT NULL REFERENCES users (id),
  last_read_id bigint NOT NULL,
  PRIMARY KEY (tenant_id, staff_id, reader_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES memberships (user_id, tenant_id)
);
