ALTER TABLE users
  ADD COLUMN credential_state VARCHAR(16) NOT NULL DEFAULT 'ready',
  ADD CONSTRAINT users_credential_state_check CHECK (credential_state IN ('ready','invited'));
