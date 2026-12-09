-- =============================================================================
-- Module 7 — Live Updates and Notifications (SRS 3.7, FR-LIVE-03)
-- In-app notifications shown under the bell. Each row belongs to one user and
-- is unread until read_at is set.
-- =============================================================================

CREATE TYPE notification_kind AS ENUM (
  'payment_submitted', 'payment_verified', 'payment_rejected',
  'registration_confirmed', 'registration_expired',
  'schedule_changed', 'event_cancelled', 'results_published',
  'room_allocated', 'sponsorship_activated'
);

CREATE TABLE notifications (
  notification_id SERIAL            PRIMARY KEY,
  user_id         INT               NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  kind            notification_kind NOT NULL,
  title           VARCHAR(120)      NOT NULL,
  body            VARCHAR(500)      NOT NULL DEFAULT '',
  link            VARCHAR(200),
  created_at      TIMESTAMPTZ       NOT NULL DEFAULT now(),
  read_at         TIMESTAMPTZ,

  CONSTRAINT notifications_title_not_blank CHECK (length(btrim(title)) >= 1),
  CONSTRAINT notifications_link_internal CHECK (link IS NULL OR link LIKE '/%')
);

-- The bell: a user's newest notifications, and the unread count.
CREATE INDEX idx_notifications_user ON notifications (user_id, notification_id DESC);
CREATE INDEX idx_notifications_unread ON notifications (user_id) WHERE read_at IS NULL;

-- -----------------------------------------------------------------------------
-- fn_expire_holds_list(): the FR-REG-06 rule from 040_payments.sql (a payment
-- under review keeps the place), returning each expired registration so its
-- members can be notified. fn_expire_holds() now counts from it, so the rule
-- is written once.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_expire_holds_list()
RETURNS TABLE (registration_id INT, event_id INT, event_title VARCHAR)
LANGUAGE sql
AS $$
  WITH expired AS (
    UPDATE registrations
       SET status = 'expired'
     WHERE status = 'pending_payment' AND hold_expires_at <= now()
       AND NOT EXISTS (SELECT 1 FROM payments p
                        WHERE p.registration_id = registrations.registration_id AND p.status = 'pending')
    RETURNING registrations.registration_id, registrations.event_id
  )
  SELECT x.registration_id, x.event_id, e.title FROM expired x JOIN events e ON e.event_id = x.event_id;
$$;

CREATE OR REPLACE FUNCTION fn_expire_holds()
RETURNS TABLE (event_id INT, expired_count INT)
LANGUAGE sql
AS $$
  SELECT l.event_id, count(*)::int FROM fn_expire_holds_list() l GROUP BY l.event_id;
$$;
