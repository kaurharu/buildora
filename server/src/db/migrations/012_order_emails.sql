-- 012: The email an order is sent with, and the conversation that follows (CR-09)

ALTER TABLE orders
  ADD COLUMN email_to      text CHECK (char_length(email_to) <= 254),
  ADD COLUMN email_subject text CHECK (char_length(email_subject) <= 200),
  ADD COLUMN email_body    text CHECK (char_length(email_body) <= 10000),
  ADD COLUMN sending_at    timestamptz, -- set while an email is on its way, so two presses cannot send it twice
  ADD COLUMN sent_at       timestamptz;

CREATE TABLE order_emails (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL,
  order_id            uuid NOT NULL,
  direction           text NOT NULL CHECK (direction IN ('out', 'in')),
  provider            text NOT NULL CHECK (provider IN ('gmail', 'microsoft')),
  mailbox_user_id     uuid NOT NULL REFERENCES users (id), -- whose mailbox holds this conversation
  provider_message_id text,
  provider_thread_id  text,
  from_email          text NOT NULL,
  to_email            text NOT NULL,
  subject             text NOT NULL,
  body_text           text NOT NULL,
  sent_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, mailbox_user_id, provider_message_id),
  FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX order_emails_order_idx ON order_emails (tenant_id, order_id, sent_at);
CREATE INDEX order_emails_thread_idx ON order_emails (mailbox_user_id, provider_thread_id);
