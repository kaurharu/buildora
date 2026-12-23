-- A person's own profile picture. It belongs to the login and has nothing to do with the logo of a business.
ALTER TABLE users ADD COLUMN avatar_id uuid;

-- The user manual behind Help: one PDF for everybody, uploaded by the Platform Admin
CREATE TABLE help_manual (
  only_one     boolean PRIMARY KEY DEFAULT true CHECK (only_one),
  file_id      uuid NOT NULL,
  file_name    text NOT NULL CHECK (char_length(file_name) <= 255),
  size_bytes   integer NOT NULL CHECK (size_bytes > 0),
  uploaded_by  uuid NOT NULL REFERENCES users (id),
  uploaded_at  timestamptz NOT NULL DEFAULT now()
);
