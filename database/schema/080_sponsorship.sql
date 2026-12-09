-- =============================================================================
-- Eventide · 080_sponsorship.sql
-- Module 8: Sponsorship (SRS 3.8, FR-SPN-01..04, UC-15, UC-16).
-- A sponsor buys a package for ONE event (decided with the client: Eventide is
-- a multi-event platform). The Admin edits the packages; their slots count per
-- event. The event's organizer verifies the payment and delivers the benefits.
-- =============================================================================

-- FR-SPN-01: Title, Gold, Silver, Bronze, Media Partner (seeded in seed/080).
CREATE TABLE sponsorship_packages (
  package_id   SERIAL         PRIMARY KEY,
  name         VARCHAR(40)    NOT NULL,
  rank         SMALLINT       NOT NULL,           -- display order, Title first
  price        NUMERIC(10, 2) NOT NULL,
  max_sponsors SMALLINT       NOT NULL,           -- slots per event (FR-SPN-02)
  benefits     VARCHAR(120)[] NOT NULL,           -- each becomes a deliverable (FR-SPN-03)
  updated_at   TIMESTAMPTZ    NOT NULL DEFAULT now(),

  CONSTRAINT sponsorship_packages_name_key UNIQUE (name),
  CONSTRAINT sponsorship_packages_rank_key UNIQUE (rank),
  CONSTRAINT sponsorship_packages_price_range CHECK (price >= 0 AND price <= 10000000),
  CONSTRAINT sponsorship_packages_slots_range CHECK (max_sponsors BETWEEN 1 AND 20),
  CONSTRAINT sponsorship_packages_benefits_count CHECK (cardinality(benefits) BETWEEN 1 AND 10),
  CONSTRAINT sponsorship_packages_benefits_not_blank CHECK (array_position(benefits, '') IS NULL)
);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON sponsorship_packages
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

CREATE TYPE sponsorship_status AS ENUM ('pending_payment', 'active', 'cancelled');

CREATE TABLE sponsorships (
  sponsorship_id    SERIAL             PRIMARY KEY,
  sponsor_id        INT                NOT NULL REFERENCES users (user_id),
  event_id          INT                NOT NULL REFERENCES events (event_id),
  package_id        INT                NOT NULL REFERENCES sponsorship_packages (package_id),
  price             NUMERIC(10, 2)     NOT NULL,   -- the package price when the contract was accepted
  benefits          VARCHAR(120)[]     NOT NULL,   -- and its benefits then: a later edit by the Admin changes neither
  status            sponsorship_status NOT NULL DEFAULT 'pending_payment',
  terms_accepted_at TIMESTAMPTZ        NOT NULL,   -- FR-SPN-02: the time is recorded
  activated_at      TIMESTAMPTZ,
  cancelled_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ        NOT NULL DEFAULT now(),

  CONSTRAINT sponsorships_price_range CHECK (price >= 0),
  CONSTRAINT sponsorships_active_since CHECK (status <> 'active' OR activated_at IS NOT NULL),
  CONSTRAINT sponsorships_cancelled_since CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);

-- One live sponsorship per sponsor and event (cancel it to pick another package).
CREATE UNIQUE INDEX sponsorships_one_per_event ON sponsorships (sponsor_id, event_id) WHERE status <> 'cancelled';
CREATE INDEX idx_sponsorships_event ON sponsorships (event_id, status);
CREATE INDEX idx_sponsorships_sponsor ON sponsorships (sponsor_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- FR-SPN-02 / BR: a package cannot be sold beyond its slots for an event, and
-- only events that are published or ongoing take sponsors. The advisory lock
-- makes two sponsors racing for the last slot wait for each other, so exactly
-- one gets it. Sold out is a conflict (409), so it is raised as unique_violation.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_sponsorship_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  ev_status event_status;
  slots     SMALLINT;
  taken     INT;
BEGIN
  SELECT status INTO ev_status FROM events WHERE event_id = NEW.event_id;
  IF ev_status NOT IN ('published', 'ongoing') THEN
    RAISE EXCEPTION 'event % does not take sponsors (%)', NEW.event_id, ev_status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'sponsorships_event_open';
  END IF;

  PERFORM pg_advisory_xact_lock(NEW.event_id, NEW.package_id);
  SELECT max_sponsors INTO slots FROM sponsorship_packages WHERE package_id = NEW.package_id;
  SELECT count(*) INTO taken FROM sponsorships
   WHERE event_id = NEW.event_id AND package_id = NEW.package_id AND status <> 'cancelled';
  IF taken >= slots THEN
    RAISE EXCEPTION 'package % sold out for event %', NEW.package_id, NEW.event_id
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'sponsorships_package_sold_out';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sponsorship_rules
BEFORE INSERT ON sponsorships
FOR EACH ROW EXECUTE FUNCTION fn_sponsorship_rules();

-- FR-SPN-03, FR-SPN-04: one deliverable per package benefit, created when the
-- sponsorship becomes ACTIVE; the organizer moves each one along.
CREATE TYPE deliverable_status AS ENUM ('pending', 'in_progress', 'delivered');

CREATE TABLE sponsorship_deliverables (
  deliverable_id SERIAL             PRIMARY KEY,
  sponsorship_id INT                NOT NULL REFERENCES sponsorships (sponsorship_id) ON DELETE CASCADE,
  position       SMALLINT           NOT NULL,
  description    VARCHAR(120)       NOT NULL,
  status         deliverable_status NOT NULL DEFAULT 'pending',
  updated_by     INT                REFERENCES users (user_id),
  updated_at     TIMESTAMPTZ        NOT NULL DEFAULT now(),

  CONSTRAINT sponsorship_deliverables_position_key UNIQUE (sponsorship_id, position),
  CONSTRAINT sponsorship_deliverables_not_blank CHECK (length(btrim(description)) >= 2)
);

-- Deliverables exist only for an active sponsorship.
CREATE OR REPLACE FUNCTION fn_deliverable_needs_active()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (SELECT status FROM sponsorships WHERE sponsorship_id = NEW.sponsorship_id) <> 'active' THEN
    RAISE EXCEPTION 'sponsorship % is not active', NEW.sponsorship_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'sponsorship_deliverables_active';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_deliverable_needs_active
BEFORE INSERT OR UPDATE ON sponsorship_deliverables
FOR EACH ROW EXECUTE FUNCTION fn_deliverable_needs_active();

-- -----------------------------------------------------------------------------
-- Payments for sponsorships (UC-06 / UC-07 with payment_type 'sponsorship').
-- Exactly one item column is set, matching the type (SDS 4.2).
-- -----------------------------------------------------------------------------
ALTER TABLE payments ADD COLUMN sponsorship_id INT REFERENCES sponsorships (sponsorship_id);
ALTER TABLE payments DROP CONSTRAINT payments_item_matches_type;
ALTER TABLE payments ADD CONSTRAINT payments_item_matches_type CHECK (
     (payment_type = 'registration'  AND registration_id IS NOT NULL AND sponsorship_id IS NULL)
  OR (payment_type = 'sponsorship'   AND sponsorship_id IS NOT NULL AND registration_id IS NULL)
  OR (payment_type = 'accommodation' AND registration_id IS NULL AND sponsorship_id IS NULL)
);
CREATE UNIQUE INDEX payments_sponsorship_one_verified ON payments (sponsorship_id) WHERE status IN ('verified', 'refund_pending');
CREATE UNIQUE INDEX payments_sponsorship_one_pending ON payments (sponsorship_id) WHERE status = 'pending';

-- A cancelled sponsorship's verified payment is owed back (as for registrations).
CREATE OR REPLACE FUNCTION fn_sponsorship_cancel_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    UPDATE payments SET status = 'refund_pending'
     WHERE sponsorship_id = NEW.sponsorship_id AND status = 'verified';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sponsorship_cancel_sync
AFTER UPDATE OF status ON sponsorships
FOR EACH ROW EXECUTE FUNCTION fn_sponsorship_cancel_sync();

-- A cancelled event cancels its sponsorships too.
CREATE OR REPLACE FUNCTION fn_event_cancels_sponsorships()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    UPDATE sponsorships SET status = 'cancelled', cancelled_at = now()
     WHERE event_id = NEW.event_id AND status <> 'cancelled';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_cancels_sponsorships
AFTER UPDATE OF status ON events
FOR EACH ROW EXECUTE FUNCTION fn_event_cancels_sponsorships();

-- The sponsor hears when a deliverable is done (FR-SPN-04, FR-LIVE-03).
ALTER TYPE notification_kind ADD VALUE IF NOT EXISTS 'deliverable_delivered';
