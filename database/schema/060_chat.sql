-- =============================================================================
-- Module 6 — Event Chat (SRS 3.6, FR-CHAT-01..10, BR-15)
-- One chat per event. Messages are plain text, 1–1000 characters after
-- trimming, and are never removed from the table: a deleted message keeps its
-- row with deleted_at / deleted_by set and is shown as "Message removed".
-- =============================================================================

CREATE TABLE chat_messages (
  message_id SERIAL        PRIMARY KEY,
  event_id   INT           NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  sender_id  INT           NOT NULL REFERENCES users (user_id),
  body       VARCHAR(1000) NOT NULL,
  sent_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  deleted_by INT           REFERENCES users (user_id),

  CONSTRAINT chat_messages_body_length CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
  CONSTRAINT chat_messages_deleted_pair CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- Latest-first paging inside one event (SDS: idx_chat_event).
CREATE INDEX idx_chat_event ON chat_messages (event_id, message_id DESC);

-- How far each member has read in each chat, for unread counts (FR-CHAT-10).
CREATE TABLE chat_reads (
  event_id             INT NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  user_id              INT NOT NULL REFERENCES users (user_id),
  last_read_message_id INT NOT NULL DEFAULT 0,

  PRIMARY KEY (event_id, user_id)
);

-- New messages only while the event is published or ongoing (FR-CHAT-01, FR-CHAT-09).
-- A soft delete is an UPDATE and stays allowed, so moderators can still clean
-- up a closed chat.
CREATE OR REPLACE FUNCTION fn_chat_message_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  ev_status event_status;
BEGIN
  SELECT status INTO ev_status FROM events WHERE event_id = NEW.event_id;
  IF ev_status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'This chat is read-only'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'chat_messages_read_only';
  END IF;
  IF ev_status = 'draft' THEN
    RAISE EXCEPTION 'The chat opens when the event is published.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'chat_messages_event_published';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_chat_message_rules
BEFORE INSERT ON chat_messages
FOR EACH ROW EXECUTE FUNCTION fn_chat_message_rules();

-- A message's text never changes after it is sent; only the delete marks may be set.
CREATE OR REPLACE FUNCTION fn_chat_message_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.body IS DISTINCT FROM OLD.body OR NEW.sender_id <> OLD.sender_id OR NEW.event_id <> OLD.event_id
     OR NEW.sent_at <> OLD.sent_at OR (OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Chat messages cannot be edited.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'chat_messages_immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_chat_message_immutable
BEFORE UPDATE ON chat_messages
FOR EACH ROW EXECUTE FUNCTION fn_chat_message_immutable();
