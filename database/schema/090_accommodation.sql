-- =============================================================================
-- Eventide · 090_accommodation.sql — Module 9: hostel accommodation (SRS 3.9)
-- and the venue-use view behind the reports (SRS 3.10, FR-RPT-02).
--
-- The hostel is Eventide-wide and run by the Admin (decision 2026-12-10). A
-- participant confirmed in at least one event asks for a room type and dates,
-- pays like any other payment, and once the payment is verified a room is
-- allocated (or the request is wait-listed). Stay dates (decision 2026-12-10):
-- check-in from 1 day before the first event they are confirmed in; check-out
-- by 12:00 noon 1 day after the last; the stay is counted in nights.
-- =============================================================================

CREATE TYPE room_type            AS ENUM ('single', 'double', 'dormitory');
CREATE TYPE accommodation_status AS ENUM ('pending_payment', 'waitlisted', 'allocated', 'checked_in', 'checked_out', 'cancelled');

-- One row: where participants send the money for a stay, and the check-out time.
CREATE TABLE hostel_settings (
  settings_id     SMALLINT     PRIMARY KEY DEFAULT 1,
  payment_details VARCHAR(500) NOT NULL DEFAULT '',
  checkout_time   TIME         NOT NULL DEFAULT '12:00',
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT hostel_settings_single_row CHECK (settings_id = 1)
);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON hostel_settings
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- FR-ACC-02: the price of one night in each room type (the Admin sets it).
CREATE TABLE room_type_prices (
  room_type       room_type      PRIMARY KEY,
  price_per_night NUMERIC(10, 2) NOT NULL,
  updated_at      TIMESTAMPTZ    NOT NULL DEFAULT now(),

  CONSTRAINT room_type_prices_range CHECK (price_per_night BETWEEN 0 AND 100000)
);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON room_type_prices
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- -----------------------------------------------------------------------------
-- rooms: each room is for one gender; a Single holds 1, a Double 2 and a
-- Dormitory 3 to 12.
-- -----------------------------------------------------------------------------
CREATE TABLE rooms (
  room_id    SERIAL      PRIMARY KEY,
  name       VARCHAR(20) NOT NULL,
  room_type  room_type   NOT NULL,
  capacity   SMALLINT    NOT NULL,
  gender     gender_t    NOT NULL,
  is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT rooms_name_not_blank CHECK (length(btrim(name)) >= 1),
  CONSTRAINT rooms_capacity_fits_type CHECK (
       (room_type = 'single'    AND capacity = 1)
    OR (room_type = 'double'    AND capacity = 2)
    OR (room_type = 'dormitory' AND capacity BETWEEN 3 AND 12)
  )
);

CREATE UNIQUE INDEX rooms_name_key ON rooms (lower(name));

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON rooms
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- -----------------------------------------------------------------------------
-- The days a participant may stay: from the day before the first event they
-- are confirmed in to the day after the last (dates in Pakistan time).
-- NULLs when they are confirmed in nothing.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_stay_window(p_user_id INT, OUT earliest_check_in DATE, OUT latest_check_out DATE)
LANGUAGE sql
STABLE
AS $$
  SELECT (min(e.starts_at AT TIME ZONE 'Asia/Karachi'))::date - 1,
         (max(e.ends_at   AT TIME ZONE 'Asia/Karachi'))::date + 1
    FROM registration_members m
    JOIN registrations r ON r.registration_id = m.registration_id
    JOIN events e ON e.event_id = r.event_id
   WHERE m.user_id = p_user_id AND m.is_active AND r.status = 'confirmed' AND e.status <> 'cancelled';
$$;

-- -----------------------------------------------------------------------------
-- accommodation_requests (FR-ACC-01, FR-ACC-02). The nightly price is copied
-- when the request is made, so a later price change does not alter it.
-- -----------------------------------------------------------------------------
CREATE TABLE accommodation_requests (
  request_id      SERIAL               PRIMARY KEY,
  participant_id  INT                  NOT NULL REFERENCES users (user_id),
  room_type       room_type            NOT NULL,
  check_in        DATE                 NOT NULL,
  check_out       DATE                 NOT NULL,
  price_per_night NUMERIC(10, 2)       NOT NULL,
  nights          INT                  GENERATED ALWAYS AS (check_out - check_in) STORED,
  amount          NUMERIC(10, 2)       GENERATED ALWAYS AS (price_per_night * (check_out - check_in)) STORED,
  status          accommodation_status NOT NULL DEFAULT 'pending_payment',
  cancelled_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ          NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ          NOT NULL DEFAULT now(),

  CONSTRAINT accommodation_requests_dates_order CHECK (check_out > check_in),
  CONSTRAINT accommodation_requests_price_range CHECK (price_per_night >= 0),
  CONSTRAINT accommodation_requests_cancelled_since CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);

-- FR-ACC-01: one active request per participant.
CREATE UNIQUE INDEX accommodation_requests_one_active ON accommodation_requests (participant_id)
  WHERE status IN ('pending_payment', 'waitlisted', 'allocated', 'checked_in');

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON accommodation_requests
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- FR-ACC-01: only a participant confirmed in an event, and only inside the stay window.
CREATE FUNCTION fn_accommodation_request_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  win RECORD;
BEGIN
  SELECT * INTO win FROM fn_stay_window(NEW.participant_id);
  IF win.earliest_check_in IS NULL THEN
    RAISE EXCEPTION 'participant % has no confirmed registration', NEW.participant_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'accommodation_requests_needs_confirmed';
  END IF;
  IF NEW.check_in < win.earliest_check_in OR NEW.check_out > win.latest_check_out THEN
    RAISE EXCEPTION 'stay % to % is outside % to %', NEW.check_in, NEW.check_out, win.earliest_check_in, win.latest_check_out
      USING ERRCODE = 'check_violation', CONSTRAINT = 'accommodation_requests_dates_window';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_accommodation_request_rules
BEFORE INSERT ON accommodation_requests
FOR EACH ROW EXECUTE FUNCTION fn_accommodation_request_rules();

-- -----------------------------------------------------------------------------
-- room_allocations (FR-ACC-03..05). allocated_by is NULL when the system
-- placed the guest after their payment was verified.
-- -----------------------------------------------------------------------------
CREATE TABLE room_allocations (
  allocation_id  SERIAL      PRIMARY KEY,
  request_id     INT         NOT NULL UNIQUE REFERENCES accommodation_requests (request_id) ON DELETE CASCADE,
  room_id        INT         NOT NULL REFERENCES rooms (room_id),
  allocated_by   INT         REFERENCES users (user_id),
  allocated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_in_at  TIMESTAMPTZ,
  checked_in_by  INT         REFERENCES users (user_id),
  checked_out_at TIMESTAMPTZ,
  checked_out_by INT         REFERENCES users (user_id),

  CONSTRAINT room_allocations_out_after_in CHECK (checked_out_at IS NULL OR (checked_in_at IS NOT NULL AND checked_out_at >= checked_in_at)),
  CONSTRAINT room_allocations_in_by CHECK ((checked_in_at IS NULL) = (checked_in_by IS NULL)),
  CONSTRAINT room_allocations_out_by CHECK ((checked_out_at IS NULL) = (checked_out_by IS NULL))
);

CREATE INDEX idx_room_allocations_room ON room_allocations (room_id);

-- How many guests a room holds on one night (checked-out guests have left).
CREATE FUNCTION fn_room_guests_on(p_room_id INT, p_night DATE, p_except_request INT DEFAULT NULL)
RETURNS INT
LANGUAGE sql
STABLE
AS $$
  SELECT count(*)::int
    FROM room_allocations a
    JOIN accommodation_requests q ON q.request_id = a.request_id
   WHERE a.room_id = p_room_id
     AND a.checked_out_at IS NULL
     AND q.status IN ('allocated', 'checked_in')
     AND p_night >= q.check_in AND p_night < q.check_out
     AND q.request_id IS DISTINCT FROM p_except_request;
$$;

-- FR-ACC-03, FR-ACC-04 (trg_room_capacity): the room must be active, of the
-- requested type and for the guest's gender, with a free place on every
-- night. The room row is locked first, so two allocations to one room queue.
CREATE FUNCTION fn_room_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  r     RECORD;
  q     RECORD;
  guest gender_t;
  night DATE;
BEGIN
  SELECT * INTO r FROM rooms WHERE room_id = NEW.room_id FOR UPDATE;
  SELECT * INTO q FROM accommodation_requests WHERE request_id = NEW.request_id;
  SELECT gender INTO guest FROM users WHERE user_id = q.participant_id;

  IF NOT r.is_active THEN
    RAISE EXCEPTION 'room % is closed', r.name USING ERRCODE = 'check_violation', CONSTRAINT = 'room_allocations_room_open';
  END IF;
  IF r.room_type <> q.room_type THEN
    RAISE EXCEPTION 'room % is not a % room', r.name, q.room_type USING ERRCODE = 'check_violation', CONSTRAINT = 'room_allocations_type';
  END IF;
  IF guest IS DISTINCT FROM r.gender THEN
    RAISE EXCEPTION 'room % is for % guests', r.name, r.gender USING ERRCODE = 'check_violation', CONSTRAINT = 'room_allocations_gender';
  END IF;
  FOR night IN SELECT generate_series(q.check_in, q.check_out - 1, interval '1 day')::date LOOP
    IF fn_room_guests_on(r.room_id, night, q.request_id) >= r.capacity THEN
      RAISE EXCEPTION 'room % is full on %', r.name, night USING ERRCODE = 'check_violation', CONSTRAINT = 'room_allocations_capacity';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_room_capacity
BEFORE INSERT OR UPDATE OF room_id ON room_allocations
FOR EACH ROW EXECUTE FUNCTION fn_room_capacity();

-- FR-ACC-05: recording check-out frees the place for the nights left.
CREATE PROCEDURE sp_check_out_room(p_allocation_id INT, p_by INT)
LANGUAGE plpgsql
AS $$
DECLARE
  a RECORD;
BEGIN
  SELECT * INTO a FROM room_allocations WHERE allocation_id = p_allocation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'allocation % not found', p_allocation_id USING ERRCODE = 'no_data_found';
  END IF;
  IF a.checked_in_at IS NULL OR a.checked_out_at IS NOT NULL THEN
    RAISE EXCEPTION 'allocation % is not checked in', p_allocation_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'room_allocations_out_after_in';
  END IF;
  UPDATE room_allocations SET checked_out_at = now(), checked_out_by = p_by WHERE allocation_id = p_allocation_id;
  UPDATE accommodation_requests SET status = 'checked_out' WHERE request_id = a.request_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- Accommodation payments (Payment subclass AccommodationPayment).
-- -----------------------------------------------------------------------------
ALTER TABLE payments ADD COLUMN accommodation_request_id INT REFERENCES accommodation_requests (request_id);
ALTER TABLE payments DROP CONSTRAINT payments_item_matches_type;
ALTER TABLE payments ADD CONSTRAINT payments_item_matches_type CHECK (
  num_nonnulls(registration_id, sponsorship_id, accommodation_request_id) = 1 AND
  CASE payment_type
    WHEN 'registration'  THEN registration_id IS NOT NULL
    WHEN 'sponsorship'   THEN sponsorship_id IS NOT NULL
    WHEN 'accommodation' THEN accommodation_request_id IS NOT NULL
  END
);
CREATE UNIQUE INDEX payments_accommodation_one_verified ON payments (accommodation_request_id) WHERE status IN ('verified', 'refund_pending');
CREATE UNIQUE INDEX payments_accommodation_one_pending ON payments (accommodation_request_id) WHERE status = 'pending';

-- A cancelled request's verified payment is owed back (as for registrations).
CREATE FUNCTION fn_accommodation_cancel_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    UPDATE payments SET status = 'refund_pending'
     WHERE accommodation_request_id = NEW.request_id AND status = 'verified';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_accommodation_cancel_sync
AFTER UPDATE OF status ON accommodation_requests
FOR EACH ROW EXECUTE FUNCTION fn_accommodation_cancel_sync();

-- The Admins hear about a request that could not be placed (FR-ACC-03).
ALTER TYPE notification_kind ADD VALUE IF NOT EXISTS 'room_waitlisted';

-- -----------------------------------------------------------------------------
-- FR-RPT-02: minutes each round books in its venue per day, inside the
-- 08:00-20:00 opening hours (Pakistan time), and the utilisation per venue
-- and day: booked minutes ÷ 720 available minutes.
-- -----------------------------------------------------------------------------
CREATE VIEW v_round_venue_minutes AS
SELECT r.round_id, r.venue_id, r.event_id, e.organizer_id, d.day::date AS day,
       (extract(epoch FROM
          least(r.ends_at,   (d.day::date + time '20:00') AT TIME ZONE 'Asia/Karachi')
        - greatest(r.starts_at, (d.day::date + time '08:00') AT TIME ZONE 'Asia/Karachi')) / 60)::int AS minutes
  FROM event_rounds r
  JOIN events e ON e.event_id = r.event_id
  CROSS JOIN LATERAL generate_series(
    date_trunc('day', r.starts_at AT TIME ZONE 'Asia/Karachi'),
    date_trunc('day', r.ends_at   AT TIME ZONE 'Asia/Karachi'),
    interval '1 day') AS d(day)
 WHERE r.is_active AND e.status <> 'cancelled'
   AND least(r.ends_at, (d.day::date + time '20:00') AT TIME ZONE 'Asia/Karachi')
     > greatest(r.starts_at, (d.day::date + time '08:00') AT TIME ZONE 'Asia/Karachi');

CREATE VIEW v_venue_utilisation AS
SELECT v.venue_id, v.name AS venue_name, m.day,
       sum(m.minutes)::int AS booked_minutes,
       720 AS available_minutes,
       round(sum(m.minutes) * 100.0 / 720, 1) AS utilisation_pct
  FROM v_round_venue_minutes m
  JOIN venues v ON v.venue_id = m.venue_id
 GROUP BY v.venue_id, v.name, m.day;
