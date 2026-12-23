-- One row per address. signed_up_at, consent_version and page are the record of
-- when, to what wording (SIGNUP_CONSENT_VERSION in src/lib/signup.ts) and where
-- the person said yes. Deleting the row is how someone is taken off the list.
CREATE TABLE IF NOT EXISTS signups (
  email TEXT PRIMARY KEY,
  signed_up_at TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  page TEXT
);
