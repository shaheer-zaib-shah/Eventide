-- =============================================================================
-- Eventide · 020_events.sql
-- Module 2: Events & Venue Scheduling (SRS 3.2, SDS 4.3).
-- Eventide hosts many independent events; each event has its own time window
-- and is split into rounds. A round is what books a venue, so the clash rule
-- (BR-01) lives on event_rounds.
-- =============================================================================

CREATE TYPE venue_type     AS ENUM ('hall', 'auditorium', 'lab', 'classroom', 'outdoor');
CREATE TYPE event_category AS ENUM ('tech', 'business', 'gaming', 'general');
CREATE TYPE event_type     AS ENUM ('individual', 'team');
CREATE TYPE event_status   AS ENUM ('draft', 'published', 'ongoing', 'completed', 'cancelled');

-- -----------------------------------------------------------------------------
-- venues (FR-EV-08). Archived venues keep their history but take no new bookings.
-- -----------------------------------------------------------------------------
CREATE TABLE venues (
  venue_id    SERIAL       PRIMARY KEY,
  name        VARCHAR(60)  NOT NULL,
  venue_type  venue_type   NOT NULL,
  capacity    INT          NOT NULL,
  location    VARCHAR(120) NOT NULL,
  facilities  TEXT[]       NOT NULL DEFAULT '{}',
  is_archived BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT venues_name_not_blank  CHECK (length(btrim(name)) >= 2),
  CONSTRAINT venues_capacity_range  CHECK (capacity BETWEEN 1 AND 100000)
);

CREATE UNIQUE INDEX venues_name_lower_key ON venues (lower(name));

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON venues
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- -----------------------------------------------------------------------------
-- events (FR-EV-01, FR-EV-02, FR-EV-10). max_entries = maximum participants
-- (individual events) or maximum teams (team events).
-- -----------------------------------------------------------------------------
CREATE TABLE events (
  event_id         SERIAL         PRIMARY KEY,
  organizer_id     INT            NOT NULL REFERENCES users (user_id),
  title            VARCHAR(120)   NOT NULL,
  category         event_category NOT NULL,
  description      TEXT           NOT NULL DEFAULT '',
  rules            TEXT           NOT NULL DEFAULT '',
  event_type       event_type     NOT NULL,
  min_team_size    SMALLINT,
  max_team_size    SMALLINT,
  max_entries      INT            NOT NULL,
  fee              NUMERIC(10, 2) NOT NULL DEFAULT 0,
  prize_pool       NUMERIC(12, 2) NOT NULL DEFAULT 0,
  starts_at        TIMESTAMPTZ    NOT NULL,
  ends_at          TIMESTAMPTZ    NOT NULL,
  status           event_status   NOT NULL DEFAULT 'draft',
  created_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),

  CONSTRAINT events_title_not_blank CHECK (length(btrim(title)) >= 3),
  CONSTRAINT events_time_order      CHECK (ends_at > starts_at),
  CONSTRAINT events_fee_range       CHECK (fee >= 0),
  CONSTRAINT events_prize_range     CHECK (prize_pool >= 0),
  CONSTRAINT events_entries_range   CHECK (max_entries >= 1),
  -- Individual events have no team sizes; team events need 2 <= min <= max <= 10.
  CONSTRAINT events_team_sizes CHECK (
    (event_type = 'individual' AND min_team_size IS NULL AND max_team_size IS NULL)
    OR (event_type = 'team' AND min_team_size >= 2 AND max_team_size >= min_team_size AND max_team_size <= 10)
  )
);

-- Browse page: published events by category, soonest first.
CREATE INDEX idx_events_status_category ON events (status, category, starts_at);
CREATE INDEX idx_events_organizer ON events (organizer_id, starts_at DESC);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON events
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- -----------------------------------------------------------------------------
-- event_rounds (FR-EV-03, FR-EV-05). is_active is FALSE once the event is
-- cancelled, which frees the venue slot.
-- -----------------------------------------------------------------------------
CREATE TABLE event_rounds (
  round_id          SERIAL       PRIMARY KEY,
  event_id          INT          NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  venue_id          INT          NOT NULL REFERENCES venues (venue_id),
  name              VARCHAR(60)  NOT NULL,
  round_order       SMALLINT     NOT NULL,
  starts_at         TIMESTAMPTZ  NOT NULL,
  ends_at           TIMESTAMPTZ  NOT NULL,
  results_published BOOLEAN      NOT NULL DEFAULT FALSE,
  is_active         BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT event_rounds_time_order    CHECK (ends_at > starts_at),
  CONSTRAINT event_rounds_name_not_blank CHECK (length(btrim(name)) >= 1),
  CONSTRAINT event_rounds_order_key     UNIQUE (event_id, round_order),
  -- BR-01: database-level guarantee that no two active rounds overlap in one
  -- venue. '[)' makes back-to-back slots (12:00 end, 12:00 start) legal.
  CONSTRAINT event_rounds_no_overlap EXCLUDE USING gist (
    venue_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (is_active)
);

CREATE INDEX idx_event_rounds_venue_time ON event_rounds (venue_id, starts_at) WHERE is_active;

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON event_rounds
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- A round must lie inside its event's time window (FR-EV-05). Checked by the
-- service first; this trigger is the database's second line of defence.
CREATE OR REPLACE FUNCTION fn_round_within_event()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  ev events%ROWTYPE;
BEGIN
  SELECT * INTO ev FROM events WHERE event_id = NEW.event_id;
  IF NEW.starts_at < ev.starts_at OR NEW.ends_at > ev.ends_at THEN
    RAISE EXCEPTION 'Round times must lie inside the event''s time window.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'event_rounds_within_event';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_round_within_event
BEFORE INSERT OR UPDATE OF starts_at, ends_at ON event_rounds
FOR EACH ROW EXECUTE FUNCTION fn_round_within_event();

-- -----------------------------------------------------------------------------
-- round_criteria (FR-EV-05). Weights of one round sum to 100 — checked by the
-- service, which replaces a round's criteria in one transaction.
-- -----------------------------------------------------------------------------
CREATE TABLE round_criteria (
  criterion_id SERIAL        PRIMARY KEY,
  round_id     INT           NOT NULL REFERENCES event_rounds (round_id) ON DELETE CASCADE,
  name         VARCHAR(60)   NOT NULL,
  max_marks    NUMERIC(5, 2) NOT NULL,
  weight       NUMERIC(5, 2) NOT NULL,
  position     SMALLINT      NOT NULL,

  CONSTRAINT round_criteria_name_not_blank CHECK (length(btrim(name)) >= 1),
  CONSTRAINT round_criteria_marks_range    CHECK (max_marks > 0),
  CONSTRAINT round_criteria_weight_range   CHECK (weight > 0 AND weight <= 100),
  CONSTRAINT round_criteria_name_key       UNIQUE (round_id, name)
);
