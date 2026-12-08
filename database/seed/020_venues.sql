-- Eventide · 020_venues.sql — starter venues; the Admin edits them in Venues.
INSERT INTO venues (name, venue_type, capacity, location, facilities) VALUES
  ('Main Auditorium', 'auditorium', 400, 'Block A, Ground floor', ARRAY['Projector', 'Sound system', 'Stage']),
  ('Lab 01',          'lab',         60, 'Block C, First floor',  ARRAY['60 PCs', 'Projector', 'Wi-Fi']),
  ('Lab 02',          'lab',         40, 'Block C, First floor',  ARRAY['40 PCs', 'Wi-Fi']),
  ('Seminar Hall',    'hall',       150, 'Block B, Second floor', ARRAY['Projector', 'Sound system']),
  ('Room 204',        'classroom',   35, 'Block B, Second floor', ARRAY['Whiteboard']),
  ('Sports Ground',   'outdoor',    500, 'Behind Block D',        ARRAY['Floodlights']);
