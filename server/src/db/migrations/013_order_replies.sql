-- 013: Supplier replies come back into the order (CR-09, E5)

ALTER TABLE orders ADD COLUMN emails_checked_at timestamptz; -- when we last looked for replies

ALTER TABLE order_emails
  ADD COLUMN rfc_message_id   text,                        -- the email's own Message-ID, needed to answer it
  ADD COLUMN is_automatic     boolean NOT NULL DEFAULT false, -- "on holidays" and "could not deliver" messages
  ADD COLUMN attachment_names text[] NOT NULL DEFAULT '{}'; -- names only; the files stay in the mailbox
