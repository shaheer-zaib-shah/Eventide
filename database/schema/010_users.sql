-- =============================================================================
-- Eventide · 010_users.sql
-- Module 1: User Management (SRS 3.1, SDS 4.3 "users").
-- One table for all five roles; the role column selects the User subclass
-- in the server (UserFactory). Role-specific fields are nullable here and
-- required per role by the CHECK constraints below and by the service layer.
-- =============================================================================

CREATE TYPE user_role AS ENUM ('admin', 'organizer', 'participant', 'judge', 'sponsor');
CREATE TYPE gender_t  AS ENUM ('male', 'female');

CREATE TABLE users (
  user_id        SERIAL       PRIMARY KEY,
  full_name      VARCHAR(100) NOT NULL,
  email          VARCHAR(120) NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,             -- bcrypt, cost 10 (NFR-03)
  role           user_role    NOT NULL,
  gender         gender_t,                          -- participants (room allocation)
  university     VARCHAR(120),                      -- participants
  phone          VARCHAR(20),
  company_name   VARCHAR(120),                      -- sponsors
  is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
  failed_logins  SMALLINT     NOT NULL DEFAULT 0,   -- FR-UM-05 account lock
  locked_until   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT users_full_name_not_blank CHECK (length(btrim(full_name)) >= 2),
  CONSTRAINT users_email_format        CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  CONSTRAINT users_failed_logins_range CHECK (failed_logins >= 0),
  CONSTRAINT users_participant_fields  CHECK (
    role <> 'participant' OR (gender IS NOT NULL AND university IS NOT NULL AND phone IS NOT NULL)
  ),
  CONSTRAINT users_sponsor_fields      CHECK (role <> 'sponsor' OR company_name IS NOT NULL)
);

-- E-mail is unique regardless of letter case (FR-UM-02).
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

-- Admin user list: filter by role, newest first.
CREATE INDEX idx_users_role ON users (role, created_at DESC);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();
