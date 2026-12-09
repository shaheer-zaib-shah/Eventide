-- =============================================================================
-- Eventide · 050_judging.sql
-- Module 5: Judge and Evaluation (SRS 3.5, SDS 4.3).
-- An organizer assigns judges to a round; each judge fills one score sheet per
-- confirmed entry (marks per criterion plus optional feedback). A judge's
-- total is sum(marks / max_marks * weight) / 10, so 0..10; the round score is
-- the average of the judges' totals; equal scores share a rank (1, 1, 3).
-- Publishing a round locks its scores; for the final round the top three
-- ranks are recorded in event_winners.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- judge_assignments (FR-JDG-01): a judge is assigned to a round once.
-- -----------------------------------------------------------------------------
CREATE TABLE judge_assignments (
  assignment_id SERIAL      PRIMARY KEY,
  round_id      INT         NOT NULL REFERENCES event_rounds (round_id) ON DELETE CASCADE,
  judge_id      INT         NOT NULL REFERENCES users (user_id),
  assigned_by   INT         REFERENCES users (user_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT judge_assignments_key UNIQUE (round_id, judge_id)
);

CREATE INDEX idx_judge_assignments_judge ON judge_assignments (judge_id);

-- Only Judge accounts can be assigned (checked by the service first).
CREATE OR REPLACE FUNCTION fn_assignment_is_judge()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE user_id = NEW.judge_id AND role = 'judge') THEN
    RAISE EXCEPTION 'Only Judge accounts can be assigned to a round.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'judge_assignments_is_judge';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_assignment_is_judge
BEFORE INSERT OR UPDATE OF judge_id ON judge_assignments
FOR EACH ROW EXECUTE FUNCTION fn_assignment_is_judge();

-- -----------------------------------------------------------------------------
-- score_sheets: one per judge (assignment) and entry, holding the feedback.
-- scores: the marks, one row per criterion (SDS "scores", feedback moved to
-- the sheet so it is stored once rather than on every mark).
-- -----------------------------------------------------------------------------
CREATE TABLE score_sheets (
  sheet_id        SERIAL        PRIMARY KEY,
  assignment_id   INT           NOT NULL REFERENCES judge_assignments (assignment_id),  -- RESTRICT: a judge who scored stays
  registration_id INT           NOT NULL REFERENCES registrations (registration_id),
  feedback        VARCHAR(1000) NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),

  CONSTRAINT score_sheets_key UNIQUE (assignment_id, registration_id)
);

CREATE INDEX idx_score_sheets_registration ON score_sheets (registration_id);

CREATE TRIGGER trg_touch_updated_at
BEFORE UPDATE ON score_sheets
FOR EACH ROW EXECUTE FUNCTION fn_touch_updated_at();

CREATE TABLE scores (
  score_id     SERIAL        PRIMARY KEY,
  sheet_id     INT           NOT NULL REFERENCES score_sheets (sheet_id) ON DELETE CASCADE,
  criterion_id INT           NOT NULL REFERENCES round_criteria (criterion_id),  -- RESTRICT: criteria fixed once scored
  marks        NUMERIC(5, 2) NOT NULL,

  CONSTRAINT scores_marks_min CHECK (marks >= 0),
  CONSTRAINT scores_key       UNIQUE (sheet_id, criterion_id)
);

-- A sheet is for a CONFIRMED entry of the round's event, and only while the
-- round's results are unpublished (BR-12, BR-15).
CREATE OR REPLACE FUNCTION fn_sheet_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  rnd event_rounds%ROWTYPE;
  reg registrations%ROWTYPE;
BEGIN
  SELECT r.* INTO rnd FROM event_rounds r JOIN judge_assignments a ON a.round_id = r.round_id
   WHERE a.assignment_id = NEW.assignment_id;
  IF rnd.results_published THEN
    RAISE EXCEPTION 'Results of this round are published; scores are locked.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'scores_round_published';
  END IF;
  SELECT * INTO reg FROM registrations WHERE registration_id = NEW.registration_id;
  IF reg.event_id <> rnd.event_id OR reg.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed entries of this event can be scored.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'score_sheets_confirmed_entry';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sheet_rules
BEFORE INSERT OR UPDATE ON score_sheets
FOR EACH ROW EXECUTE FUNCTION fn_sheet_rules();

-- trg_score_within_max (SDS 4.4): marks at most the criterion's maximum, the
-- criterion belongs to the sheet's round, and the round is not published.
CREATE OR REPLACE FUNCTION fn_score_within_max()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  crit round_criteria%ROWTYPE;
  rnd  event_rounds%ROWTYPE;
BEGIN
  SELECT * INTO crit FROM round_criteria WHERE criterion_id = NEW.criterion_id;
  SELECT r.* INTO rnd
    FROM score_sheets s
    JOIN judge_assignments a ON a.assignment_id = s.assignment_id
    JOIN event_rounds r ON r.round_id = a.round_id
   WHERE s.sheet_id = NEW.sheet_id;
  IF crit.round_id <> rnd.round_id THEN
    RAISE EXCEPTION 'That criterion belongs to another round.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'scores_criterion_in_round';
  END IF;
  IF rnd.results_published THEN
    RAISE EXCEPTION 'Results of this round are published; scores are locked.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'scores_round_published';
  END IF;
  IF NEW.marks > crit.max_marks THEN
    RAISE EXCEPTION '%: marks must be between 0 and %.', crit.name, crit.max_marks
      USING ERRCODE = 'check_violation', CONSTRAINT = 'scores_within_max';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_score_within_max
BEFORE INSERT OR UPDATE ON scores
FOR EACH ROW EXECUTE FUNCTION fn_score_within_max();

-- A published round cannot be un-published (results are locked).
CREATE OR REPLACE FUNCTION fn_results_stay_published()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.results_published AND NOT NEW.results_published THEN
    RAISE EXCEPTION 'Published results cannot be withdrawn.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'event_rounds_results_locked';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_results_stay_published
BEFORE UPDATE OF results_published ON event_rounds
FOR EACH ROW EXECUTE FUNCTION fn_results_stay_published();

-- -----------------------------------------------------------------------------
-- event_winners (FR-JDG-05): top three ranks of the final round, written when
-- it is published. Ties share a place, so two entries can both be 1st.
-- -----------------------------------------------------------------------------
CREATE TABLE event_winners (
  event_id        INT           NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  registration_id INT           NOT NULL REFERENCES registrations (registration_id),
  place           SMALLINT      NOT NULL,
  score           NUMERIC(4, 2) NOT NULL,

  PRIMARY KEY (event_id, registration_id),
  CONSTRAINT event_winners_place_range CHECK (place BETWEEN 1 AND 3)
);

-- -----------------------------------------------------------------------------
-- v_judge_totals: each COMPLETE sheet's weighted total, 0..10.
-- v_round_leaderboard (SDS 4.4): average of those totals per entry, ranked.
-- -----------------------------------------------------------------------------
CREATE VIEW v_judge_totals AS
SELECT a.round_id,
       s.registration_id,
       a.judge_id,
       s.sheet_id,
       round(sum(sc.marks / c.max_marks * c.weight) / 10, 4) AS total
  FROM score_sheets s
  JOIN judge_assignments a ON a.assignment_id = s.assignment_id
  JOIN scores sc           ON sc.sheet_id = s.sheet_id
  JOIN round_criteria c    ON c.criterion_id = sc.criterion_id
 GROUP BY a.round_id, s.registration_id, a.judge_id, s.sheet_id
HAVING count(*) = (SELECT count(*) FROM round_criteria rc WHERE rc.round_id = a.round_id);

CREATE VIEW v_round_leaderboard AS
SELECT round_id,
       registration_id,
       count(*)::INT                AS judges_scored,
       round(avg(total), 2)         AS score,
       rank() OVER (PARTITION BY round_id ORDER BY round(avg(total), 2) DESC)::INT AS rank
  FROM v_judge_totals
 GROUP BY round_id, registration_id;
