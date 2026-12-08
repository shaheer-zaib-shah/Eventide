-- =============================================================================
-- Eventide · 030_registrations.sql
-- Module 3: Participant Registration (SRS 3.3, SDS 4.3).
-- A registration is one entry in an event: one participant (individual event)
-- or one team (team event). It starts PENDING_PAYMENT with a seat hold and
-- becomes CONFIRMED once its payment is verified (Module 4).
-- =============================================================================

CREATE TYPE registration_status AS ENUM ('pending_payment', 'confirmed', 'cancelled', 'expired');

-- -----------------------------------------------------------------------------
-- teams (FR-REG-02, FR-REG-04). A team exists for one event. is_active follows
-- its registration, so a name is free again once that registration ends.
-- -----------------------------------------------------------------------------
CREATE TABLE teams (
  team_id    SERIAL      PRIMARY KEY,
  event_id   INT         NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  name       VARCHAR(60) NOT NULL,
  leader_id  INT         NOT NULL REFERENCES users (user_id),
  is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT teams_name_not_blank CHECK (length(btrim(name)) >= 2)
);

-- FR-REG-04: team names are unique within an event (ignoring case).
CREATE UNIQUE INDEX teams_event_name_key ON teams (event_id, lower(name)) WHERE is_active;

-- -----------------------------------------------------------------------------
-- registrations (FR-REG-01..07). Exactly one of user_id / team_id is set.
-- seat_count = people in the entry (1, or the team size).
-- -----------------------------------------------------------------------------
CREATE TABLE registrations (
  registration_id SERIAL              PRIMARY KEY,
  event_id        INT                 NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  user_id         INT                 REFERENCES users (user_id),
  team_id         INT                 UNIQUE REFERENCES teams (team_id),
  status          registration_status NOT NULL DEFAULT 'pending_payment',
  seat_count      SMALLINT            NOT NULL,
  hold_expires_at TIMESTAMPTZ,
  cancelled_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ         NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ         NOT NULL DEFAULT now(),

  CONSTRAINT registrations_one_owner  CHECK ((user_id IS NULL) <> (team_id IS NULL)),
  CONSTRAINT registrations_seat_count CHECK (seat_count > 0),
  -- A pending registration always has a hold end; the other states do not need one.
  CONSTRAINT registrations_hold_set   CHECK (status <> 'pending_payment' OR hold_expires_at IS NOT NULL)
);

CREATE INDEX idx_registrations_event ON registrations (event_id, status);
-- The expiry job looks only at pending registrations, soonest hold end first.
CREATE INDEX idx_reg_hold ON registrations (hold_expires_at) WHERE status = 'pending_payment';

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON registrations
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- -----------------------------------------------------------------------------
-- registration_members: every person in a registration (the participant of an
-- individual entry; the leader and members of a team). One table for both
-- kinds lets the database itself enforce BR-06 / FR-REG-03: a person has at
-- most one active registration per event, alone or in a team.
-- -----------------------------------------------------------------------------
CREATE TABLE registration_members (
  registration_id INT     NOT NULL REFERENCES registrations (registration_id) ON DELETE CASCADE,
  event_id        INT     NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  user_id         INT     NOT NULL REFERENCES users (user_id),
  is_leader       BOOLEAN NOT NULL DEFAULT FALSE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,

  PRIMARY KEY (registration_id, user_id)
);

CREATE UNIQUE INDEX registration_members_one_active ON registration_members (event_id, user_id) WHERE is_active;
CREATE INDEX idx_registration_members_user ON registration_members (user_id);

-- When a registration is cancelled or expires, its members and team name are
-- released at the same moment, so nobody can forget to do it.
CREATE OR REPLACE FUNCTION fn_registration_active_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  active BOOLEAN := NEW.status IN ('pending_payment', 'confirmed');
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE registration_members SET is_active = active WHERE registration_id = NEW.registration_id;
    IF NEW.team_id IS NOT NULL THEN
      UPDATE teams SET is_active = active WHERE team_id = NEW.team_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_registration_active_sync
AFTER UPDATE OF status ON registrations
FOR EACH ROW EXECUTE FUNCTION fn_registration_active_sync();

-- -----------------------------------------------------------------------------
-- v_event_seats (FR-EV-07, FR-REG-05): entries and people taken per event.
-- Confirmed plus pending registrations count; cancelled and expired do not.
-- -----------------------------------------------------------------------------
CREATE VIEW v_event_seats AS
SELECT e.event_id,
       e.max_entries,
       count(r.registration_id)::int                         AS entries_taken,
       COALESCE(sum(r.seat_count), 0)::int                   AS people_taken,
       GREATEST(e.max_entries - count(r.registration_id), 0)::int AS entries_left
  FROM events e
  LEFT JOIN registrations r
    ON r.event_id = e.event_id AND r.status IN ('pending_payment', 'confirmed')
 GROUP BY e.event_id, e.max_entries;

-- -----------------------------------------------------------------------------
-- fn_expire_holds() (FR-REG-06): sets unpaid registrations whose hold has ended
-- to EXPIRED (which frees their seats and members) and returns the events they
-- belonged to, so the server can push new seat counts. Run every 5 minutes.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_expire_holds()
RETURNS TABLE (event_id INT, expired_count INT)
LANGUAGE sql
AS $$
  WITH expired AS (
    UPDATE registrations
       SET status = 'expired'
     WHERE status = 'pending_payment' AND hold_expires_at <= now()
    RETURNING registrations.event_id
  )
  SELECT expired.event_id, count(*)::int FROM expired GROUP BY expired.event_id;
$$;
