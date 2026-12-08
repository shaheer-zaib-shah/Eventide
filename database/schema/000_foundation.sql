-- =============================================================================
-- Eventide · 000_foundation.sql
-- Module 0: extensions, shared helpers and application settings.
-- Files in database/schema/ run in name order; each later module adds its own.
-- =============================================================================

-- btree_gist lets an exclusion constraint combine "=" on venue_id with "&&" on
-- a time range. Needed by event_rounds (Module 2) to stop venue clashes (BR-01).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- -----------------------------------------------------------------------------
-- Shared trigger function: keeps an updated_at column current on every UPDATE.
-- Attached by later modules as trg_touch_updated_at on their tables.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- app_settings: one NASCON edition is managed at a time (SRS 2.5), so the
-- settings live in a single row (settings_id is always 1).
-- -----------------------------------------------------------------------------
CREATE TABLE app_settings (
  settings_id          SMALLINT     PRIMARY KEY DEFAULT 1,
  convention_name      VARCHAR(100) NOT NULL,
  convention_starts_on DATE         NOT NULL,
  convention_ends_on   DATE         NOT NULL,
  seat_hold_hours      SMALLINT     NOT NULL DEFAULT 48,   -- FR-REG-01
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT app_settings_single_row  CHECK (settings_id = 1),
  CONSTRAINT app_settings_dates_order CHECK (convention_ends_on >= convention_starts_on),
  CONSTRAINT app_settings_hold_range  CHECK (seat_hold_hours BETWEEN 1 AND 168)
);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON app_settings
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();
