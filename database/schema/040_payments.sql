-- =============================================================================
-- Eventide · 040_payments.sql
-- Module 4: Payments and Finance (SRS 3.4, SDS 4.3).
-- Money is paid outside Eventide (bank transfer, JazzCash, EasyPaisa); a
-- payment row records the payer's claim, which staff verify against the
-- statement. One table for every kind of payment; payment_type selects the
-- Payment subclass. Sponsorship and accommodation payments add their item
-- columns in their own modules.
-- =============================================================================

-- Where participants send an event's fee: the accounts its organizer checks
-- when verifying. Required to publish a paid event (EventService).
ALTER TABLE events ADD COLUMN payment_details VARCHAR(500) NOT NULL DEFAULT '';

CREATE TYPE payment_type   AS ENUM ('registration', 'sponsorship', 'accommodation');
CREATE TYPE payment_method AS ENUM ('bank_transfer', 'jazzcash', 'easypaisa');
CREATE TYPE payment_status AS ENUM ('pending', 'verified', 'rejected', 'refund_pending');

CREATE TABLE payments (
  payment_id       SERIAL         PRIMARY KEY,
  payer_id         INT            NOT NULL REFERENCES users (user_id),
  payment_type     payment_type   NOT NULL,
  registration_id  INT            REFERENCES registrations (registration_id),
  amount           NUMERIC(10, 2) NOT NULL,           -- computed by the server (FR-PAY-01)
  method           payment_method NOT NULL,
  transaction_ref  VARCHAR(60)    NOT NULL,
  status           payment_status NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(300),
  reviewed_by      INT            REFERENCES users (user_id),
  reviewed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),

  CONSTRAINT payments_amount_range CHECK (amount >= 0),
  CONSTRAINT payments_ref_not_blank CHECK (length(btrim(transaction_ref)) >= 4),
  -- The item column matches the type (sponsorship / accommodation join later).
  CONSTRAINT payments_item_matches_type CHECK (payment_type <> 'registration' OR registration_id IS NOT NULL),
  -- A rejection always says why (FR-PAY-03); only a rejection has a reason.
  CONSTRAINT payments_reason_when_rejected CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)),
  CONSTRAINT payments_reviewed_together CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))
);

-- FR-PAY-05: a transaction reference is used once across all payments (any case).
CREATE UNIQUE INDEX payments_ref_key ON payments (lower(btrim(transaction_ref)));
-- FR-PAY-07: an item has at most one verified payment (kept while a refund is due).
CREATE UNIQUE INDEX payments_one_verified ON payments (registration_id) WHERE status IN ('verified', 'refund_pending');
-- One payment waits for verification at a time per item.
CREATE UNIQUE INDEX payments_one_pending ON payments (registration_id) WHERE status = 'pending';

CREATE INDEX idx_payments_payer ON payments (payer_id, created_at DESC);
CREATE INDEX idx_payments_status ON payments (status, created_at DESC);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON payments
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

-- -----------------------------------------------------------------------------
-- payment_receipts (FR-PAY-02): the screenshot of the transaction, JPG, PNG or
-- PDF up to 2 MB. Eventide requires one with every payment (decided with the
-- client; the SRS made it optional). The file itself is in object storage
-- (server/src/storage); this row says where and what it is.
-- -----------------------------------------------------------------------------
CREATE TABLE payment_receipts (
  payment_id  INT          PRIMARY KEY REFERENCES payments (payment_id) ON DELETE CASCADE,
  storage_key VARCHAR(120) NOT NULL,
  file_name   VARCHAR(120) NOT NULL,
  mime_type   VARCHAR(40)  NOT NULL,
  size_bytes  INT          NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),

  CONSTRAINT payment_receipts_key UNIQUE (storage_key),
  CONSTRAINT payment_receipts_type CHECK (mime_type IN ('image/jpeg', 'image/png', 'application/pdf')),
  CONSTRAINT payment_receipts_size CHECK (size_bytes BETWEEN 1 AND 2097152)
);

-- -----------------------------------------------------------------------------
-- Registration rules that involve payments (replacing the Module 3 versions).
-- -----------------------------------------------------------------------------

-- A cancelled registration's verified payment becomes REFUND_PENDING for the
-- organizer (FR-REG-07), whoever cancelled it: the participant or the event.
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
    IF NEW.status = 'cancelled' THEN
      UPDATE payments SET status = 'refund_pending'
       WHERE registration_id = NEW.registration_id AND status = 'verified';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- FR-REG-06, now aware of payments: a registration whose payment is waiting
-- for verification keeps its place until staff decide. After a rejection the
-- hold runs on and expires as before.
CREATE OR REPLACE FUNCTION fn_expire_holds()
RETURNS TABLE (event_id INT, expired_count INT)
LANGUAGE sql
AS $$
  WITH expired AS (
    UPDATE registrations
       SET status = 'expired'
     WHERE status = 'pending_payment' AND hold_expires_at <= now()
       AND NOT EXISTS (SELECT 1 FROM payments p
                        WHERE p.registration_id = registrations.registration_id AND p.status = 'pending')
    RETURNING registrations.event_id
  )
  SELECT expired.event_id, count(*)::int FROM expired GROUP BY expired.event_id;
$$;
